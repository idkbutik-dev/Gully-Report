import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  BLUEPRINT_CONSTRAINTS,
  type DeadZoneReport,
  type NewReportDraft,
  type ReportSeverity,
  type ReportStatus,
  type ServiceCategory,
} from '../types';
import { buildBengaluruSampleReports } from './sampleData';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeToAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function normalizeStatus(raw: unknown): ReportStatus {
  if (raw === 'resolved') return 'resolved';
  if (raw === 'in_progress') return 'in_progress';
  return 'reported'; // Maps both 'reported' and legacy 'open'
}

function normalizeSeverity(raw: unknown): ReportSeverity {
  if (raw === 'critical' || raw === 'high' || raw === 'medium' || raw === 'low') {
    return raw;
  }
  return 'medium';
}

function mapDocToReport(snap: QueryDocumentSnapshot<DocumentData>): DeadZoneReport {
  const d = snap.data();
  return {
    id: snap.id,
    reporterId: String(d.reporterId ?? ''),
    reporterLabel: String(d.reporterLabel ?? 'Resident'),
    category: (d.category as ServiceCategory) || 'electricity',
    issueType: String(d.issueType ?? ''),
    description: String(d.description ?? ''),
    areaLabel: String(d.areaLabel ?? 'Unknown sector'),
    lat: Number(d.lat ?? 0),
    lng: Number(d.lng ?? 0),
    severity: normalizeSeverity(d.severity),
    status: normalizeStatus(d.status),
    timeOfDayHour: Number(d.timeOfDayHour ?? 12),
    durationMins: Number(d.durationMins ?? 0),
    confirmedCount: Number(d.confirmedCount ?? 0),
    visibility: 'public',
    isSeeded: Boolean(d.isSeeded),
    occurredAt: String(d.occurredAt ?? new Date().toISOString()),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

function sanitizeText(input: string, max: number): string {
  return input.trim().slice(0, max);
}

function getSafeReporterLabel(user: User): string {
  const raw = user.displayName?.trim().split(/\s+/)[0] || 'Resident';
  return sanitizeText(raw, BLUEPRINT_CONSTRAINTS.reporterLabelMax) || 'Resident';
}

export async function fetchPublicReports(): Promise<DeadZoneReport[]> {
  const path = 'reports';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(250)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapDocToReport);
  } catch {
    try {
      const fallbackQ = query(
        collection(db, path),
        where('visibility', '==', 'public'),
        limit(250)
      );
      const snap = await getDocs(fallbackQ);
      return snap.docs
        .map(mapDocToReport)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, path);
    }
  }
}

export async function createReport(draft: NewReportDraft): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to submit a report.');
  if (!user.emailVerified) {
    throw new Error('Your Google account email must be verified to submit reports.');
  }

  const issueType = sanitizeText(draft.issueType, BLUEPRINT_CONSTRAINTS.issueTypeMax);
  const areaLabel = sanitizeText(draft.areaLabel, BLUEPRINT_CONSTRAINTS.areaLabelMax);
  const description = sanitizeText(draft.description, BLUEPRINT_CONSTRAINTS.descriptionMax);

  if (issueType.length < BLUEPRINT_CONSTRAINTS.issueTypeMin) {
    throw new Error('Please choose or enter a specific issue type.');
  }
  if (areaLabel.length < BLUEPRINT_CONSTRAINTS.areaLabelMin) {
    throw new Error('Please enter an area or neighborhood label.');
  }

  const lat = Number(draft.lat);
  const lng = Number(draft.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error('Please pick a valid location on the map.');
  }

  const reportRef = doc(collection(db, 'reports'));
  const path = `reports/${reportRef.id}`;
  const timeOfDayHour = Math.min(23, Math.max(0, Math.round(draft.timeOfDayHour)));
  const durationMins = Math.min(
    BLUEPRINT_CONSTRAINTS.durationMax,
    Math.max(0, Math.round(draft.durationMins || 0))
  );

  try {
    const batch = writeBatch(db);
    batch.set(reportRef, {
      reporterId: user.uid,
      reporterLabel: getSafeReporterLabel(user),
      category: draft.category,
      issueType,
      description,
      areaLabel,
      lat,
      lng,
      severity: normalizeSeverity(draft.severity),
      status: 'reported',
      timeOfDayHour,
      durationMins,
      confirmedCount: 0,
      visibility: 'public',
      isSeeded: false,
      occurredAt: draft.occurredAt || new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return reportRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function confirmReport(reportId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to confirm a report.');
  if (!user.emailVerified) {
    throw new Error('A verified Google account is required to confirm reports.');
  }

  const reportRef = doc(db, 'reports', reportId);
  const confRef = doc(db, 'reports', reportId, 'confirmations', user.uid);
  const path = `reports/${reportId}/confirmations/${user.uid}`;

  try {
    const existingConf = await getDoc(confRef);
    if (existingConf.exists()) {
      return;
    }

    const batch = writeBatch(db);
    batch.set(confRef, {
      userId: user.uid,
      reportId,
      confirmedAt: serverTimestamp(),
    });
    batch.update(reportRef, {
      confirmedCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function hasUserConfirmedReport(reportId: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  const path = `reports/${reportId}/confirmations/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'reports', reportId, 'confirmations', user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateOwnedReportStatus(
  reportId: string,
  status: ReportStatus
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const path = `reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resolveOwnedReport(reportId: string): Promise<void> {
  return updateOwnedReportStatus(reportId, 'resolved');
}

export async function deleteOwnedReport(reportId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const path = `reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function isSampleSeedDone(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'meta', 'sample_seed_v2'));
    return snap.exists();
  } catch (error) {
    console.warn('Could not read sample seed status:', error);
    return false;
  }
}

/**
 * Loads ~100 realistic synthetic Bengaluru reports over the last 90 days in
 * chunked write batches so users can immediately inspect Recurring, Compound,
 * Worsening, and Improving patterns. Every record is flagged isSeeded: true.
 */
export async function loadSamplePatternData(): Promise<number> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to load sample data.');
  if (!user.emailVerified) {
    throw new Error('A verified Google account is required to load sample data.');
  }

  const alreadySeeded = await isSampleSeedDone();
  if (alreadySeeded) return 0;

  const samples = buildBengaluruSampleReports();
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const label = getSafeReporterLabel(user);
  const stamp = Date.now();

  const CHUNK_SIZE = 20;
  try {
    for (let start = 0; start < samples.length; start += CHUNK_SIZE) {
      const slice = samples.slice(start, start + CHUNK_SIZE);
      const batch = writeBatch(db);
      slice.forEach((s, offset) => {
        const idx = start + offset;
        const reportRef = doc(db, 'reports', `blr_sample_${stamp}_${idx}`);
        const d = new Date(now - s.daysAgo * dayMs);
        d.setHours(s.hour, (idx * 7) % 60, 0, 0);
        batch.set(reportRef, {
          reporterId: user.uid,
          reporterLabel: label,
          category: s.category,
          issueType: s.issueType,
          description: s.description,
          areaLabel: s.areaLabel,
          lat: s.lat,
          lng: s.lng,
          severity: s.severity,
          status: s.status,
          timeOfDayHour: s.hour,
          durationMins: s.durationMins,
          confirmedCount: s.confirmedCount,
          visibility: 'public',
          isSeeded: true,
          occurredAt: d.toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }

    const metaBatch = writeBatch(db);
    metaBatch.set(doc(db, 'meta', 'sample_seed_v2'), {
      seededBy: user.uid,
      count: samples.length,
      seededAt: serverTimestamp(),
    });
    await metaBatch.commit();

    return samples.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'reports (bengaluru sample seed)');
  }
}
