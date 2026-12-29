import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Crosshair,
  Loader2,
  MapPin,
  SearchCheck,
  Sparkles,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_LIST,
  CATEGORY_MAP,
  SEVERITY_LIST,
  SEVERITY_META,
  STATUS_META,
} from '../lib/constants';
import { distanceMeters, previewDraftMatch } from '../lib/clustering';
import { formatCoords } from '../lib/format';
import {
  BLUEPRINT_CONSTRAINTS,
  type DeadZoneReport,
  type NewReportDraft,
  type ReportSeverity,
  type ServiceCategory,
} from '../types';
import { CategoryIcon } from './CategoryIcon';
import { PlaceSearchInput, type SelectedPlaceResult } from './PlaceSearchInput';

interface ReportDrawerProps {
  open: boolean;
  user: User | null;
  allReports: DeadZoneReport[];
  radiusMeters: number;
  initialCategory?: ServiceCategory;
  initialAreaLabel?: string;
  draftPin: { lat: number; lng: number } | null;
  onDraftPinChange: (pin: { lat: number; lng: number } | null) => void;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onConfirmReport: (reportId: string) => Promise<void>;
  onSubmit: (draft: NewReportDraft) => Promise<void>;
}

interface DuplicateMatchResult {
  id: string;
  isDuplicate: boolean;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

const STEPS = [
  { id: 1, label: 'Location' },
  { id: 2, label: 'Issue & severity' },
  { id: 3, label: 'Details & photo' },
  { id: 4, label: 'Review' },
] as const;

function getLocalDateTimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function compressImageForAnalysis(file: File): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const previewUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image.'));
      el.src = previewUrl;
    });

    const maxEdge = 1024;
    let { width, height } = img;
    if (width > maxEdge || height > maxEdge) {
      const ratio = Math.min(maxEdge / width, maxEdge / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] || '';
    return { base64, mimeType: 'image/jpeg', previewUrl };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}

export function ReportDrawer({
  open,
  user,
  allReports,
  radiusMeters,
  initialCategory = 'electricity',
  initialAreaLabel = '',
  draftPin,
  onDraftPinChange,
  onClose,
  onSignIn,
  onConfirmReport,
  onSubmit,
}: ReportDrawerProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [category, setCategory] = useState<ServiceCategory>(initialCategory);
  const [issueType, setIssueType] = useState(CATEGORY_MAP[initialCategory].issueTypes[0]);
  const [areaLabel, setAreaLabel] = useState(initialAreaLabel);
  const [description, setDescription] = useState('');
  const [englishSummary, setEnglishSummary] = useState('');
  const [severity, setSeverity] = useState<ReportSeverity>('high');
  const [durationMins, setDurationMins] = useState('60');
  const [occurredLocal, setOccurredLocal] = useState(() => getLocalDateTimeValue(new Date()));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  // "Me too" state
  const [meTooBusyId, setMeTooBusyId] = useState<string | null>(null);
  const [meTooDoneIds, setMeTooDoneIds] = useState<Record<string, boolean>>({});

  // Smart report (multilingual text + optional photo) state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoPayload, setPhotoPayload] = useState<{ base64: string; mimeType: string } | null>(null);
  const [analyzingSmart, setAnalyzingSmart] = useState(false);
  const [smartNote, setSmartNote] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);

  // Duplicate check state (open reports within 200 m)
  const [checkingDupes, setCheckingDupes] = useState(false);
  const [dupeMatches, setDupeMatches] = useState<Record<string, DuplicateMatchResult>>({});
  const [dupeChecked, setDupeChecked] = useState(false);
  const [dupeNote, setDupeNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setCategory(initialCategory);
    setIssueType(CATEGORY_MAP[initialCategory].issueTypes[0]);
    if (initialAreaLabel) setAreaLabel(initialAreaLabel);
    setOccurredLocal(getLocalDateTimeValue(new Date()));
    setErrorMsg(null);
    setMeTooDoneIds({});
    setDupeMatches({});
    setDupeChecked(false);
    setDupeNote(null);
  }, [open, initialCategory, initialAreaLabel]);

  // Reset duplicate check results when pin moves
  useEffect(() => {
    setDupeMatches({});
    setDupeChecked(false);
    setDupeNote(null);
  }, [draftPin?.lat, draftPin?.lng]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const handleCategoryChange = (next: ServiceCategory) => {
    setCategory(next);
    setIssueType(CATEGORY_MAP[next].issueTypes[0]);
  };

  // Deterministic preview (computed in normal code)
  const matchPreview = useMemo(() => {
    if (!draftPin) return null;
    return previewDraftMatch(
      draftPin.lat,
      draftPin.lng,
      category,
      issueType,
      allReports,
      radiusMeters
    );
  }, [draftPin, category, issueType, allReports, radiusMeters]);

  // Open reports strictly within 200 m for duplicate check
  const openNearby200m = useMemo(() => {
    if (!draftPin) return [];
    return allReports
      .filter((r) => r.status !== 'resolved')
      .map((r) => ({
        report: r,
        distanceMeters: Math.round(distanceMeters(draftPin.lat, draftPin.lng, r.lat, r.lng)),
      }))
      .filter((item) => item.distanceMeters <= 200)
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 8);
  }, [draftPin, allReports]);

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Location access is not available in this browser. Tap the map instead.');
      return;
    }
    setLocating(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onDraftPinChange({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (!areaLabel.trim()) setAreaLabel('Current neighborhood');
        setLocating(false);
      },
      () => {
        setErrorMsg('Location permission denied. Search an area or tap directly on the map.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePlaceSelect = (place: SelectedPlaceResult) => {
    onDraftPinChange({ lat: place.lat, lng: place.lng });
    setAreaLabel(place.label.slice(0, BLUEPRINT_CONSTRAINTS.areaLabelMax));
    setErrorMsg(null);
  };

  const clearPhoto = () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoPreviewUrl(null);
    setPhotoPayload(null);
    setSmartNote(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Unified Smart Report call (extends existing /api/analyze-photo)
  const runSmartReportAnalysis = async (
    overridePhoto?: { base64: string; mimeType: string } | null
  ) => {
    const photoToSend = overridePhoto === undefined ? photoPayload : overridePhoto;
    const textToSend = description.trim();

    if (!photoToSend && textToSend.length < 3) {
      setSmartNote({
        tone: 'warn',
        text: 'Type a short description (any language) or attach a photo first.',
      });
      return;
    }

    setAnalyzingSmart(true);
    setSmartNote(null);

    try {
      const resp = await fetch('/api/analyze-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: textToSend,
          imageBase64: photoToSend?.base64 || '',
          mimeType: photoToSend?.mimeType || '',
        }),
      });

      const payload = (await resp.json().catch(() => ({}))) as {
        category?: ServiceCategory;
        issueType?: string;
        severity?: ReportSeverity;
        summary?: string;
        reason?: string;
        error?: string;
      };

      if (!resp.ok) {
        setSmartNote({
          tone: 'warn',
          text:
            payload.error ||
            'Smart suggestions are unavailable right now. You can still complete and submit manually.',
        });
        return;
      }

      if (payload.category && CATEGORY_MAP[payload.category]) {
        setCategory(payload.category);
        const allowed = CATEGORY_MAP[payload.category].issueTypes;
        if (payload.issueType && allowed.includes(payload.issueType)) {
          setIssueType(payload.issueType);
        } else {
          setIssueType(allowed[0]);
        }
      }
      if (payload.severity && SEVERITY_META[payload.severity]) {
        setSeverity(payload.severity);
      }
      if (payload.summary) {
        setEnglishSummary(payload.summary);
      }

      setSmartNote({
        tone: 'info',
        text: `Suggested ${payload.issueType || ''} · ${SEVERITY_META[payload.severity || severity].label}.${payload.reason ? ` ${payload.reason}` : ''} You can edit any field before submitting.`,
      });
    } catch {
      setSmartNote({
        tone: 'warn',
        text: 'Smart suggestions could not load. The form still works normally.',
      });
    } finally {
      setAnalyzingSmart(false);
    }
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setSmartNote({
        tone: 'warn',
        text: 'Use a JPEG, PNG, or WebP photo. You can still submit manually.',
      });
      return;
    }

    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setSmartNote(null);

    try {
      const { base64, mimeType, previewUrl } = await compressImageForAnalysis(file);
      setPhotoPreviewUrl(previewUrl);
      const nextPayload = { base64, mimeType };
      setPhotoPayload(nextPayload);
      await runSmartReportAnalysis(nextPayload);
    } catch {
      setSmartNote({
        tone: 'warn',
        text: 'Could not read photo. You can still type a description and submit normally.',
      });
    }
  };

  // Semantic Duplicate Check across open reports within 200 m
  const handleCheckDuplicates = async () => {
    if (openNearby200m.length === 0) return;

    setCheckingDupes(true);
    setDupeNote(null);
    try {
      const textToCompare = englishSummary.trim() || description.trim() || issueType;
      const resp = await fetch('/api/check-duplicates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: textToCompare,
          category,
          issueType,
          areaLabel: areaLabel.trim(),
          candidates: openNearby200m.map((item) => ({
            id: item.report.id,
            category: item.report.category,
            issueType: item.report.issueType,
            description: item.report.description,
            areaLabel: item.report.areaLabel,
            distanceMeters: item.distanceMeters,
            status: item.report.status,
            severity: item.report.severity,
          })),
        }),
      });

      const payload = (await resp.json().catch(() => ({}))) as {
        matches?: DuplicateMatchResult[];
        error?: string;
      };

      if (!resp.ok) {
        setDupeNote(
          payload.error || 'Duplicate check unavailable right now. Review nearby open reports manually.'
        );
        return;
      }

      const map: Record<string, DuplicateMatchResult> = {};
      let flaggedCount = 0;
      (payload.matches || []).forEach((m) => {
        map[m.id] = m;
        if (m.isDuplicate) flaggedCount += 1;
      });
      setDupeMatches(map);
      setDupeChecked(true);
      setDupeNote(
        flaggedCount > 0
          ? `${flaggedCount} likely matching open report${flaggedCount === 1 ? '' : 's'} found within 200m. Tap "Me too" or submit separately.`
          : 'No likely duplicate found among the open reports within 200m.'
      );
    } catch {
      setDupeNote('Could not run duplicate check. You can review the list below or submit normally.');
    } finally {
      setCheckingDupes(false);
    }
  };

  const handleMeToo = async (reportId: string) => {
    if (!user) {
      try {
        await onSignIn();
      } catch {
        setErrorMsg('Sign in with Google to add a "Me too" confirmation.');
        return;
      }
    }
    setMeTooBusyId(reportId);
    setErrorMsg(null);
    try {
      await onConfirmReport(reportId);
      setMeTooDoneIds((prev) => ({ ...prev, [reportId]: true }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record "Me too".');
    } finally {
      setMeTooBusyId(null);
    }
  };

  const validateStep = (targetStep: number): string | null => {
    if (targetStep === 1) {
      if (!draftPin) {
        return 'Choose a location by searching, tapping the map, or using your location.';
      }
      if (areaLabel.trim().length < BLUEPRINT_CONSTRAINTS.areaLabelMin) {
        return 'Enter an area or street label (at least 2 characters).';
      }
    }
    return null;
  };

  const handleNext = () => {
    const err = validateStep(step);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s));
  };

  const handleBack = () => {
    setErrorMsg(null);
    setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s));
  };

  const handleSubmitFinal = async () => {
    setErrorMsg(null);

    if (!user) {
      setErrorMsg('Please sign in with Google to submit a report.');
      return;
    }
    const locErr = validateStep(1);
    if (locErr) {
      setStep(1);
      setErrorMsg(locErr);
      return;
    }

    const parsedDate = new Date(occurredLocal);
    const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    const rawDesc = description.trim();
    const cleanSummary = englishSummary.trim();
    let finalDescription = rawDesc;
    if (cleanSummary) {
      if (rawDesc && rawDesc.toLowerCase() !== cleanSummary.toLowerCase()) {
        finalDescription = `${cleanSummary} (${rawDesc})`.slice(0, BLUEPRINT_CONSTRAINTS.descriptionMax);
      } else {
        finalDescription = cleanSummary.slice(0, BLUEPRINT_CONSTRAINTS.descriptionMax);
      }
    }

    setSubmitting(true);
    try {
      await onSubmit({
        category,
        issueType: issueType.trim(),
        description: finalDescription,
        areaLabel: areaLabel.trim(),
        lat: draftPin!.lat,
        lng: draftPin!.lng,
        severity,
        timeOfDayHour: safeDate.getHours(),
        durationMins: Math.max(0, Math.min(BLUEPRINT_CONSTRAINTS.durationMax, Number(durationMins) || 0)),
        occurredAt: safeDate.toISOString(),
      });
      setDescription('');
      setEnglishSummary('');
      clearPhoto();
      setDupeMatches({});
      setDupeChecked(false);
      setDupeNote(null);
      setErrorMsg(null);
      setStep(1);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  const activeCategoryMeta = CATEGORY_MAP[category];
  const activeSeverityMeta = SEVERITY_META[severity];
  const flaggedDupes = openNearby200m.filter((item) => dupeMatches[item.report.id]?.isDuplicate);
  const nonFlaggedNearby = openNearby200m.filter((item) => !dupeMatches[item.report.id]?.isDuplicate);
  const progressPct = Math.round((step / 4) * 100);

  const renderNearbyMatches = () => {
    if (!draftPin) return null;
    if (openNearby200m.length === 0) {
      return (
        <div className="p-4 rounded-xl bg-[#F3F8F8] border border-[#D7E3E4] text-sm text-slate-600">
          No open reports within 200m. Submitting creates a fresh incident.
          {matchPreview && matchPreview.crossServiceCategories.length > 0 && (
            <p className="mt-1.5 text-xs text-[#0B6D6F] font-medium">
              Note: {matchPreview.crossServiceCategories.map((c) => CATEGORY_MAP[c].label).join(', ')} issues are also open within 500m.
            </p>
          )}
        </div>
      );
    }

    return (
      <div className="p-4 rounded-xl bg-[#EBF4F4] border border-[#C3DDDD] space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="text-sm font-semibold text-slate-900">
              {openNearby200m.length} open report{openNearby200m.length === 1 ? '' : 's'} within 200m
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Tap &quot;Me too&quot; if it&apos;s the same problem, or continue to submit your own.
            </p>
          </div>
          <button
            type="button"
            disabled={checkingDupes}
            onClick={() => void handleCheckDuplicates()}
            className="civic-btn-secondary min-h-[40px] px-3 text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {checkingDupes ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0E8587]" />
                <span>Checking...</span>
              </>
            ) : (
              <>
                <SearchCheck className="w-3.5 h-3.5 text-[#0E8587]" />
                <span>{dupeChecked ? 'Recheck duplicates' : 'Check duplicates'}</span>
              </>
            )}
          </button>
        </div>

        {dupeNote && (
          <div className="px-3 py-2 rounded-lg bg-white border border-[#C2D4D6] text-xs text-slate-700">
            {dupeNote}
          </div>
        )}

        <div className="space-y-2.5">
          {[...flaggedDupes, ...nonFlaggedNearby].slice(0, 5).map(({ report, distanceMeters: dist }) => {
            const aiMatch = dupeMatches[report.id];
            const isLikelyDupe = Boolean(aiMatch?.isDuplicate);
            const done = Boolean(meTooDoneIds[report.id]);
            const busy = meTooBusyId === report.id;
            const sevMeta = SEVERITY_META[report.severity];
            const stMeta = STATUS_META[report.status];

            return (
              <div
                key={report.id}
                className={`p-3 rounded-xl border bg-white flex items-start justify-between gap-3 ${
                  isLikelyDupe ? 'border-[#0E8587] ring-1 ring-[#0E8587]/25' : 'border-[#D7E3E4]'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900">
                      {report.issueType}
                    </span>
                    {isLikelyDupe && (
                      <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-[#E6F4F4] text-[#0B6D6F] border border-[#B4DCDA]">
                        Likely match ({aiMatch.confidence})
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap tabular-nums">
                    <span>{report.areaLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{dist}m away</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${sevMeta.textColor}`}>{sevMeta.label}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${stMeta.textColor}`}>{stMeta.label}</span>
                  </div>
                  {report.description && (
                    <p className="text-xs text-slate-600 line-clamp-2">{report.description}</p>
                  )}
                  {aiMatch?.reason && (
                    <p className="text-xs text-[#0B6D6F] font-medium">{aiMatch.reason}</p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busy || done}
                  onClick={() => void handleMeToo(report.id)}
                  className={`shrink-0 min-h-[40px] px-3 text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    done
                      ? 'bg-green-50 text-green-800 border border-green-200 font-semibold'
                      : 'civic-btn-primary'
                  }`}
                >
                  {done ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Added</span>
                    </>
                  ) : (
                    <>
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{busy ? '...' : 'Me too'}</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end pointer-events-none">
      {/* Subtle scrim on desktop/tablet when opened */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/20 pointer-events-auto lg:bg-transparent lg:pointer-events-none"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Report an issue"
        className="relative w-full sm:max-w-[460px] h-full bg-white border-l border-[#D7E3E4] shadow-2xl flex flex-col pointer-events-auto"
      >
        {/* Header + Step Progress Bar */}
        <div className="px-5 pt-4 pb-4 border-b border-[#D7E3E4] space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Report an issue</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Step {step} of 4 · {STEPS[step - 1].label}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report form"
              className="h-11 w-11 -mr-2 -mt-1 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-[#F3F8F8] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-2">
            <div
              className="h-2 w-full bg-[#E6F1F1] rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={step}
              aria-valuemin={1}
              aria-valuemax={4}
              aria-label="Report progress"
            >
              <div
                className="h-full bg-[#0E8587] rounded-full transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="grid grid-cols-4 gap-1">
              {STEPS.map((s) => {
                const isCurrent = s.id === step;
                const isDone = s.id < step;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      if (s.id <= step) {
                        setErrorMsg(null);
                        setStep(s.id);
                      }
                    }}
                    className={`text-left text-[11px] font-medium py-1 rounded transition-colors truncate ${
                      isCurrent
                        ? 'text-[#0B6D6F] font-semibold'
                        : isDone
                          ? 'text-slate-700 hover:text-[#0E8587] cursor-pointer'
                          : 'text-slate-400 cursor-default'
                    }`}
                  >
                    {s.id}. {s.label.split(' ')[0]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {!user && (
            <div className="p-4 rounded-xl bg-[#EBF4F4] border border-[#C3DDDD] space-y-3">
              <div className="text-sm font-semibold text-slate-900">Sign in to publish your report</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Google sign-in verifies your report and enables &quot;Me too&quot; confirmations. Your email is never shown publicly.
              </p>
              <button
                type="button"
                onClick={async () => {
                  setErrorMsg(null);
                  try {
                    await onSignIn();
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Sign-in cancelled.');
                  }
                }}
                className="civic-btn-primary min-h-[44px] px-4 py-2 text-sm rounded-xl cursor-pointer"
              >
                Continue with Google
              </button>
            </div>
          )}

          {/* STEP 1: LOCATION */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-slate-900">Where is the issue?</label>
                  <button
                    type="button"
                    onClick={handleUseLocation}
                    disabled={locating}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-xs font-semibold text-[#0E8587] hover:text-[#0B6D6F] cursor-pointer disabled:opacity-50"
                  >
                    <Crosshair className="w-4 h-4" />
                    <span>{locating ? 'Locating...' : 'Use my location'}</span>
                  </button>
                </div>
                <PlaceSearchInput
                  placeholder="Search street, landmark, or area..."
                  onSelectPlace={handlePlaceSelect}
                />
                <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#0E8587] shrink-0" />
                    {draftPin ? (
                      <span className="font-medium text-slate-900 tabular-nums">
                        Pin set: {formatCoords(draftPin.lat, draftPin.lng)}
                      </span>
                    ) : (
                      <span>Or tap directly on the map behind this panel</span>
                    )}
                  </span>
                  {draftPin && (
                    <button
                      type="button"
                      onClick={() => onDraftPinChange(null)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 underline cursor-pointer"
                    >
                      Clear pin
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-area" className="block text-sm font-semibold text-slate-900">
                  Area or neighborhood name
                </label>
                <input
                  id="report-area"
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.areaLabelMax}
                  value={areaLabel}
                  onChange={(e) => setAreaLabel(e.target.value)}
                  placeholder="e.g., Indiranagar 100ft Rd, Koramangala 4th Block"
                  className="w-full h-11 px-3.5 text-sm civic-input rounded-xl"
                />
              </div>

              {draftPin && renderNearbyMatches()}
            </div>
          )}

          {/* STEP 2: ISSUE TYPE & SEVERITY */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                <label className="block text-sm font-semibold text-slate-900">
                  Which service is affected?
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {CATEGORY_LIST.map((cat) => {
                    const active = cat.id === category;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleCategoryChange(cat.id)}
                        className={`min-h-[56px] px-3.5 py-3 rounded-xl text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0E8587] text-white font-semibold shadow-sm'
                            : 'civic-btn-secondary'
                        }`}
                      >
                        <CategoryIcon category={cat.id} className="w-5 h-5 shrink-0" />
                        <span className="text-sm truncate">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-issue-type" className="block text-sm font-semibold text-slate-900">
                  Specific issue type
                </label>
                <select
                  id="report-issue-type"
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value)}
                  className="w-full h-11 px-3.5 text-sm civic-input rounded-xl"
                >
                  {activeCategoryMeta.issueTypes.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2.5">
                <span className="block text-sm font-semibold text-slate-900">
                  How severe is it?
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {SEVERITY_LIST.map((sev) => {
                    const active = severity === sev.id;
                    return (
                      <button
                        key={sev.id}
                        type="button"
                        onClick={() => setSeverity(sev.id)}
                        className={`min-h-[52px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                          active
                            ? `${sev.badgeClass} ring-2 ring-offset-1 ring-slate-300 font-semibold`
                            : 'bg-white border-[#D7E3E4] text-slate-700 hover:bg-[#F3F8F8]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: sev.dotColor }}
                          aria-hidden="true"
                        />
                        <span className="text-sm">{sev.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500">
                  Severity helps rank incidents. Choose Critical only for safety hazards or complete outages.
                </p>
              </div>
            </div>
          )}

          {/* STEP 3: DETAILS & PHOTO */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="report-desc" className="text-sm font-semibold text-slate-900">
                    Describe what happened
                  </label>
                  <span className="text-xs tabular-nums text-slate-500">
                    {description.length}/{BLUEPRINT_CONSTRAINTS.descriptionMax}
                  </span>
                </div>
                <textarea
                  id="report-desc"
                  rows={4}
                  maxLength={BLUEPRINT_CONSTRAINTS.descriptionMax}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Write in English, Hinglish, Kannada, or any language (e.g. 'Kal raat se light nahi hai' or 'ನೀರು ಬರುತ್ತಿಲ್ಲ')..."
                  className="w-full px-3.5 py-3 text-sm civic-input rounded-xl resize-none"
                />
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={(e) => void handlePhotoSelected(e)}
                className="hidden"
              />

              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  disabled={analyzingSmart}
                  onClick={() => fileInputRef.current?.click()}
                  className="civic-btn-secondary min-h-[44px] px-4 text-sm rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4 text-[#0E8587]" />
                  <span>{photoPreviewUrl ? 'Change photo' : 'Add photo (optional)'}</span>
                </button>

                <button
                  type="button"
                  disabled={analyzingSmart || (!photoPayload && description.trim().length < 3)}
                  onClick={() => void runSmartReportAnalysis()}
                  className="civic-btn-secondary min-h-[44px] px-4 text-sm rounded-xl inline-flex items-center gap-2 text-[#0B6D6F] border-[#B4DCDA] bg-[#F2F9F9] hover:bg-[#E6F4F4] cursor-pointer disabled:opacity-50"
                >
                  {analyzingSmart ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Suggesting...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Suggest details</span>
                    </>
                  )}
                </button>
              </div>

              {photoPreviewUrl && (
                <div className="relative rounded-xl overflow-hidden border border-[#D7E3E4] bg-[#EDF4F4]">
                  <img
                    src={photoPreviewUrl}
                    alt="Uploaded issue preview"
                    className="w-full h-40 object-cover"
                  />
                  <button
                    type="button"
                    onClick={clearPhoto}
                    aria-label="Remove photo"
                    className="absolute top-2.5 right-2.5 h-10 w-10 rounded-xl bg-white/95 text-slate-800 border border-[#D7E3E4] shadow-sm hover:text-red-700 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}

              {smartNote && (
                <div className="px-3.5 py-2.5 rounded-xl border border-[#C3DDDD] bg-[#EBF4F4] text-xs text-slate-800 leading-relaxed">
                  {smartNote.text}
                </div>
              )}

              {(englishSummary || smartNote?.tone === 'info') && (
                <div className="space-y-1.5">
                  <label htmlFor="report-summary" className="block text-sm font-semibold text-slate-900">
                    One-line English summary (editable)
                  </label>
                  <input
                    id="report-summary"
                    type="text"
                    maxLength={180}
                    value={englishSummary}
                    onChange={(e) => setEnglishSummary(e.target.value)}
                    placeholder="Plain English one-line summary..."
                    className="w-full h-11 px-3.5 text-sm civic-input rounded-xl"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="report-time" className="block text-sm font-semibold text-slate-900">
                    When did it start?
                  </label>
                  <input
                    id="report-time"
                    type="datetime-local"
                    value={occurredLocal}
                    onChange={(e) => setOccurredLocal(e.target.value)}
                    className="w-full h-11 px-3 text-sm tabular-nums civic-input rounded-xl [color-scheme:light]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="report-duration" className="block text-sm font-semibold text-slate-900">
                    Duration (minutes)
                  </label>
                  <input
                    id="report-duration"
                    type="number"
                    min={0}
                    max={BLUEPRINT_CONSTRAINTS.durationMax}
                    value={durationMins}
                    onChange={(e) => setDurationMins(e.target.value)}
                    placeholder="60"
                    className="w-full h-11 px-3.5 text-sm tabular-nums civic-input rounded-xl"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: REVIEW */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="civic-card rounded-2xl p-4 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500">Issue summary</div>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{issueType}</h3>
                    <div className="text-sm text-slate-600 mt-0.5">{activeCategoryMeta.label}</div>
                  </div>
                  <span className={`px-2.5 py-1 text-xs font-semibold rounded-lg border ${activeSeverityMeta.badgeClass}`}>
                    {activeSeverityMeta.label}
                  </span>
                </div>

                <div className="border-t border-[#E3ECEC] pt-3 space-y-2.5 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Area</span>
                    <span className="font-medium text-slate-900 text-right">{areaLabel || '—'}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Coordinates</span>
                    <span className="font-medium text-slate-900 tabular-nums text-right">
                      {draftPin ? formatCoords(draftPin.lat, draftPin.lng) : 'Not set'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Started</span>
                    <span className="font-medium text-slate-900 tabular-nums text-right">
                      {occurredLocal.replace('T', ' ')}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Duration</span>
                    <span className="font-medium text-slate-900 tabular-nums text-right">
                      {Number(durationMins) || 0} mins
                    </span>
                  </div>
                </div>

                {(englishSummary.trim() || description.trim()) && (
                  <div className="border-t border-[#E3ECEC] pt-3 space-y-1">
                    <div className="text-xs text-slate-500">Description</div>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {englishSummary.trim() || description.trim()}
                    </p>
                  </div>
                )}

                {photoPreviewUrl && (
                  <div className="border-t border-[#E3ECEC] pt-3">
                    <img
                      src={photoPreviewUrl}
                      alt="Attached report photo"
                      className="w-full h-32 object-cover rounded-xl border border-[#D7E3E4]"
                    />
                  </div>
                )}
              </div>

              {renderNearbyMatches()}
            </div>
          )}

          {errorMsg && (
            <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Sticky Footer Navigation */}
        <div className="px-5 py-4 border-t border-[#D7E3E4] bg-[#F8FBFB] flex items-center justify-between gap-3">
          {step === 1 ? (
            <button
              type="button"
              onClick={onClose}
              className="civic-btn-secondary min-h-[44px] px-4 text-sm rounded-xl cursor-pointer"
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={handleBack}
              className="civic-btn-secondary min-h-[44px] px-4 text-sm rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="civic-btn-primary min-h-[44px] px-5 text-sm rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Next: {(STEPS.find((s) => s.id === step + 1)?.label || '').split(' ')[0]}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSubmitFinal()}
              disabled={submitting || !user}
              className="civic-btn-primary min-h-[44px] px-6 text-sm rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? 'Submitting...' : 'Submit report'}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
