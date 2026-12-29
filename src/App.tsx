import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import type { User } from 'firebase/auth';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AdminView } from './components/AdminView';
import { CategoryIcon } from './components/CategoryIcon';
import { DeadZoneMap } from './components/DeadZoneMap';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FrontPage } from './components/FrontPage';
import { PatternsView } from './components/PatternsView';
import { ReportDrawer } from './components/ReportDrawer';
import { ReportsView } from './components/ReportsView';
import { ZoneDetailPanel } from './components/ZoneDetailPanel';
import {
  clusterReportsIntoZones,
  computePatternAlerts,
  detectMultiFailureAreas,
} from './lib/clustering';
import {
  CATEGORY_LIST,
  CATEGORY_MAP,
  DEFAULT_RADIUS_METERS,
  DEFAULT_WINDOW_DAYS,
  PATTERN_ALERT_META,
  RADIUS_PRESETS,
  SEVERITY_LIST,
  SEVERITY_META,
  STATUS_META,
  WINDOW_PRESETS,
} from './lib/constants';
import {
  confirmReport,
  createReport,
  deleteOwnedReport,
  fetchPublicReports,
  isSampleSeedDone,
  loadSamplePatternData,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  updateOwnedReportStatus,
} from './lib/firebase';
import { formatRelativeTime } from './lib/format';
import type {
  ActiveView,
  DeadZoneCluster,
  DeadZoneReport,
  NewReportDraft,
  PatternAlert,
  ReportSeverity,
  ReportStatus,
  ServiceCategory,
} from './types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';
const LOCAL_OVERRIDE_KEY = 'deadzone_demo_status_overrides_v1';

function loadLocalOverrides(): Record<string, ReportStatus> {
  try {
    const raw = localStorage.getItem(LOCAL_OVERRIDE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ReportStatus>;
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch {
    return {};
  }
}

type SheetHeight = 'peek' | 'half' | 'full';

function DeadZoneWorkspace({ mapsApiError }: { mapsApiError: string | null }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [showFrontPage, setShowFrontPage] = useState(true);
  const [activeView, setActiveView] = useState<ActiveView>('map');
  const [reports, setReports] = useState<DeadZoneReport[]>([]);
  const [localStatusOverrides, setLocalStatusOverrides] = useState<Record<string, ReportStatus>>(
    () => loadLocalOverrides()
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sampleSeeded, setSampleSeeded] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<ServiceCategory | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<ReportSeverity | 'all'>('all');
  const [radiusMeters, setRadiusMeters] = useState<number>(DEFAULT_RADIUS_METERS);
  const [windowDays, setWindowDays] = useState<number>(DEFAULT_WINDOW_DAYS);
  const [showMultiOverlays, setShowMultiOverlays] = useState(true);
  const [showIndividualPins, setShowIndividualPins] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<SheetHeight>('peek');

  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const focusSeqRef = useRef(0);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draftPin, setDraftPin] = useState<{ lat: number; lng: number } | null>(null);
  const [draftCategory, setDraftCategory] = useState<ServiceCategory>('electricity');
  const [draftAreaLabel, setDraftAreaLabel] = useState('');

  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const showToast = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    const unsub = subscribeToAuth((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_OVERRIDE_KEY, JSON.stringify(localStatusOverrides));
    } catch {
      // Ignore storage errors
    }
  }, [localStatusOverrides]);

  const refreshData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [fetched, seeded] = await Promise.all([
        fetchPublicReports(),
        isSampleSeedDone(),
      ]);
      setReports(fetched);
      setSampleSeeded(seeded);
    } catch (err) {
      let msg = 'Unable to load reports from the database.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          if (parsed?.error) msg = parsed.error;
        } catch {
          msg = err.message;
        }
      }
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    void refreshData();
  }, [authReady, refreshData]);

  // Apply local-only demo admin status overrides on top of Firestore docs
  const effectiveReports = useMemo(
    () =>
      reports.map((r) => {
        const override = localStatusOverrides[r.id];
        return override ? { ...r, status: override } : r;
      }),
    [reports, localStatusOverrides]
  );

  // Layer 1: Incidents grouped by exact same issue type within radiusMeters (200m) & windowDays (7d)
  const allZones = useMemo(
    () => clusterReportsIntoZones(effectiveReports, radiusMeters, windowDays, true),
    [effectiveReports, radiusMeters, windowDays]
  );

  const visibleZones = useMemo(() => {
    return allZones.filter((z) => {
      if (categoryFilter !== 'all' && z.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && z.maxSeverity !== severityFilter) return false;
      return true;
    });
  }, [allZones, categoryFilter, severityFilter]);

  // Layer 2: Pattern Alerts across full 90-day report history
  const multiAreas = useMemo(
    () => detectMultiFailureAreas(effectiveReports, allZones, 500),
    [effectiveReports, allZones]
  );

  const patternAlerts = useMemo(
    () => computePatternAlerts(effectiveReports, allZones, multiAreas),
    [effectiveReports, allZones, multiAreas]
  );

  const selectedZone = useMemo(
    () => allZones.find((z) => z.id === selectedZoneId) || null,
    [allZones, selectedZoneId]
  );

  const highPriorityCount = useMemo(
    () => visibleZones.filter((z) => z.priority.score >= 70 && z.status !== 'resolved').length,
    [visibleZones]
  );

  const totalCombinedReports = useMemo(
    () => visibleZones.reduce((sum, z) => sum + z.reportCount, 0),
    [visibleZones]
  );

  const panTo = useCallback((lat: number, lng: number, zoom?: number) => {
    focusSeqRef.current += 1;
    setFocusTarget({ lat, lng, zoom, seq: focusSeqRef.current });
  }, []);

  const handleSelectZone = useCallback(
    (zoneId: string) => {
      setSelectedZoneId(zoneId);
      setMobileSheet('half');
      const found = allZones.find((z) => z.id === zoneId);
      if (found) panTo(found.centroid.lat, found.centroid.lng, 15);
    },
    [allZones, panTo]
  );

  const handleOpenReport = useCallback(
    (preset?: { category?: ServiceCategory; areaLabel?: string; pin?: { lat: number; lng: number } }) => {
      setDraftCategory(preset?.category ?? 'electricity');
      setDraftAreaLabel(preset?.areaLabel ?? '');
      if (preset?.pin) {
        setDraftPin(preset.pin);
      } else if (!draftPin) {
        setDraftPin(null);
      }
      setShowFrontPage(false);
      setActiveView('map');
      setDrawerOpen(true);
    },
    [draftPin]
  );

  const handlePickLocation = useCallback(
    (lat: number, lng: number, label?: string) => {
      panTo(lat, lng, 16);
      if (drawerOpen) {
        setDraftPin({ lat, lng });
        if (label) setDraftAreaLabel(label);
      }
    },
    [drawerOpen, panTo]
  );

  const handleSignIn = useCallback(async () => {
    await signInWithGoogle();
    showToast('Signed in with Google.');
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    showToast('Signed out.');
  }, [showToast]);

  const handleSubmitReport = useCallback(
    async (draft: NewReportDraft) => {
      await createReport(draft);
      const updated = await fetchPublicReports();
      setReports(updated);
      const updatedZones = clusterReportsIntoZones(updated, radiusMeters, windowDays, true);
      const matched = updatedZones.find(
        (z) =>
          z.category === draft.category &&
          z.reports.some(
            (r) =>
              Math.abs(r.lat - draft.lat) < 0.0001 &&
              Math.abs(r.lng - draft.lng) < 0.0001
          )
      );
      setDraftPin(null);
      if (matched) {
        setSelectedZoneId(matched.id);
        setMobileSheet('half');
        panTo(matched.centroid.lat, matched.centroid.lng, 16);
        showToast(
          matched.reportCount >= 2
            ? `Grouped into ${matched.areaLabel} (${matched.reportCount} matching reports · Priority ${matched.priority.score}/100).`
            : `Report logged in ${matched.areaLabel} (Priority ${matched.priority.score}/100).`
        );
      } else {
        showToast('Report submitted successfully.');
      }
    },
    [radiusMeters, windowDays, panTo, showToast]
  );

  const handleConfirmReport = useCallback(
    async (reportId: string) => {
      await confirmReport(reportId);
      const updated = await fetchPublicReports();
      setReports(updated);
      showToast('Added your "Me too" confirmation.');
    },
    [showToast]
  );

  const handleUpdateOwnedStatus = useCallback(
    async (reportId: string, status: ReportStatus) => {
      await updateOwnedReportStatus(reportId, status);
      const updated = await fetchPublicReports();
      setReports(updated);
      showToast(`Status updated to ${STATUS_META[status].label}.`);
    },
    [showToast]
  );

  const handleAdminUpdateStatus = useCallback(
    async (report: DeadZoneReport, status: ReportStatus): Promise<'saved' | 'local'> => {
      const isOwner = Boolean(user && report.reporterId === user.uid);
      if (isOwner) {
        await updateOwnedReportStatus(report.id, status);
        const updated = await fetchPublicReports();
        setReports(updated);
        setLocalStatusOverrides((prev) => {
          if (!prev[report.id]) return prev;
          const next = { ...prev };
          delete next[report.id];
          return next;
        });
        return 'saved';
      }
      setLocalStatusOverrides((prev) => ({ ...prev, [report.id]: status }));
      return 'local';
    },
    [user]
  );

  const handleDeleteReport = useCallback(
    async (reportId: string) => {
      await deleteOwnedReport(reportId);
      const updated = await fetchPublicReports();
      setReports(updated);
      setSelectedZoneId(null);
      showToast('Report deleted.');
    },
    [showToast]
  );

  const handleLoadSamples = useCallback(async () => {
    if (!user) {
      try {
        await handleSignIn();
      } catch {
        return;
      }
    }
    setSeeding(true);
    try {
      const count = await loadSamplePatternData();
      if (count > 0) {
        const updated = await fetchPublicReports();
        setReports(updated);
        setSampleSeeded(true);
        panTo(12.9616, 77.6285, 12);
        showToast(`Loaded ${count} sample Bengaluru reports spanning 90 days.`);
      } else {
        setSampleSeeded(true);
        showToast('Bengaluru sample reports were already loaded.');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to load sample reports.',
        'error'
      );
    } finally {
      setSeeding(false);
    }
  }, [user, handleSignIn, panTo, showToast]);

  const handleInspectZoneOnMap = useCallback(
    (zone: DeadZoneCluster) => {
      setActiveView('map');
      setCategoryFilter('all');
      setSeverityFilter('all');
      setSelectedZoneId(zone.id);
      setMobileSheet('half');
      panTo(zone.centroid.lat, zone.centroid.lng, 15);
    },
    [panTo]
  );

  const handleInspectAlertOnMap = useCallback(
    (alert: PatternAlert) => {
      setActiveView('map');
      setCategoryFilter('all');
      setSeverityFilter('all');
      setSelectedZoneId(alert.relatedZoneId || null);
      setMobileSheet(alert.relatedZoneId ? 'half' : 'peek');
      panTo(alert.centroid.lat, alert.centroid.lng, 14);
    },
    [panTo]
  );

  const handleLocateReport = useCallback(
    (report: DeadZoneReport) => {
      setActiveView('map');
      setCategoryFilter('all');
      setSeverityFilter('all');
      const foundZone = allZones.find((z) => z.reports.some((r) => r.id === report.id));
      if (foundZone) {
        setSelectedZoneId(foundZone.id);
        setMobileSheet('half');
        panTo(foundZone.centroid.lat, foundZone.centroid.lng, 15);
      } else {
        setSelectedZoneId(null);
        panTo(report.lat, report.lng, 15);
      }
    },
    [allZones, panTo]
  );

  const navItems: Array<{ id: ActiveView; label: string; icon: typeof MapIcon }> = [
    { id: 'map', label: 'Map', icon: MapIcon },
    { id: 'patterns', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'reports', label: 'Reports', icon: FileText },
    { id: 'admin', label: 'Department', icon: ShieldCheck },
  ];

  const cycleMobileSheet = () => {
    setMobileSheet((prev) => (prev === 'peek' ? 'half' : prev === 'half' ? 'full' : 'peek'));
  };

  const sheetHeightClass =
    mobileSheet === 'full'
      ? 'h-[78%]'
      : mobileSheet === 'half'
        ? 'h-[48%]'
        : 'h-[116px]';

  // Shared incident list content rendered inside Desktop Side Panel AND Mobile Bottom Sheet
  const renderPanelContent = () => {
    if (selectedZone) {
      return (
        <ZoneDetailPanel
          zone={selectedZone}
          user={user}
          onBack={() => setSelectedZoneId(null)}
          onAddReportHere={(z) =>
            handleOpenReport({
              category: z.category,
              areaLabel: z.areaLabel,
              pin: { lat: z.centroid.lat, lng: z.centroid.lng },
            })
          }
          onConfirmReport={handleConfirmReport}
          onUpdateStatus={handleUpdateOwnedStatus}
          onDeleteReport={handleDeleteReport}
          onRequireSignIn={() => {
            void handleSignIn().catch(() => {});
          }}
        />
      );
    }

    return (
      <div className="flex flex-col h-full bg-white">
        {/* Panel Header */}
        <div className="px-4 py-3 border-b border-[#D7E3E4] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">Top priority incidents</h2>
            <p className="text-xs text-slate-500 tabular-nums truncate">
              {visibleZones.length} incident{visibleZones.length === 1 ? '' : 's'} · {highPriorityCount} high priority · {totalCombinedReports} reports
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void refreshData()}
              disabled={loading}
              title="Refresh reports"
              aria-label="Refresh reports"
              className="h-10 w-10 flex items-center justify-center rounded-xl text-slate-600 hover:text-[#0E8587] hover:bg-[#F3F8F8] transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Scrollable List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#E3ECEC]">
          {loading && (
            <div className="p-5 space-y-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="animate-pulse space-y-2">
                  <div className="h-3 w-1/3 bg-[#E3ECEC] rounded" />
                  <div className="h-4 w-2/3 bg-[#DCE7E8] rounded" />
                  <div className="h-3 w-full bg-[#EDF4F4] rounded" />
                </div>
              ))}
            </div>
          )}

          {!loading && loadError && (
            <div className="p-5 space-y-3">
              <p className="text-sm font-semibold text-red-700">Could not load reports</p>
              <p className="text-sm text-slate-600 leading-relaxed">{loadError}</p>
              <button
                type="button"
                onClick={() => void refreshData()}
                className="civic-btn-secondary min-h-[44px] px-4 text-sm rounded-xl cursor-pointer"
              >
                Try again
              </button>
            </div>
          )}

          {!loading && !loadError && visibleZones.length === 0 && (
            <div className="p-6 space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900">
                  {effectiveReports.length === 0
                    ? 'No issues reported yet'
                    : 'No incidents match these filters'}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {effectiveReports.length === 0
                    ? 'Load 100 sample Bengaluru reports over 90 days, or report your first issue directly.'
                    : 'Clear category or severity filters, or widen the time window.'}
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => handleOpenReport()}
                  className="civic-btn-primary w-full min-h-[44px] px-4 text-sm rounded-xl cursor-pointer"
                >
                  Report an issue
                </button>
                {!sampleSeeded && (
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleLoadSamples()}
                    className="civic-btn-secondary w-full min-h-[44px] px-4 text-sm rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    {seeding ? 'Loading sample data...' : 'Load sample data (100)'}
                  </button>
                )}
              </div>
            </div>
          )}

          {!loading &&
            !loadError &&
            visibleZones.map((zone) => {
              const cat = CATEGORY_MAP[zone.category];
              const sev = SEVERITY_META[zone.maxSeverity];
              const st = STATUS_META[zone.status];
              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => handleSelectZone(zone.id)}
                  className="w-full min-h-[68px] text-left px-4 py-3.5 hover:bg-[#F3F8F8] transition-colors flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${sev.badgeClass}`}>
                        {sev.label}
                      </span>
                      <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${st.badgeClass}`}>
                        {st.label}
                      </span>
                      {zone.alerts.slice(0, 2).map((a) => (
                        <span
                          key={a}
                          className={`px-1.5 py-0.5 text-[11px] font-medium rounded-md border ${PATTERN_ALERT_META[a].badgeClass}`}
                        >
                          {PATTERN_ALERT_META[a].label}
                        </span>
                      ))}
                    </div>
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {zone.areaLabel}
                    </div>
                    <div className="text-xs flex items-center gap-1.5 flex-wrap text-slate-600">
                      <span className="inline-flex items-center gap-1 font-medium" style={{ color: cat.fillColor }}>
                        <CategoryIcon category={zone.category} className="w-3.5 h-3.5 shrink-0" />
                        {zone.dominantIssueType}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(zone.lastReportedAtMs)}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex items-center gap-1.5 pt-0.5">
                    <div>
                      <div className="tabular-nums text-lg font-bold text-slate-900 leading-none">
                        {zone.priority.score}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        {zone.reportCount}r{zone.totalConfirmations > 0 ? ` +${zone.totalConfirmations}` : ''}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
        </div>

        {/* Account Footer */}
        <div className="px-4 py-3 border-t border-[#D7E3E4] bg-[#F8FBFB] flex items-center justify-between gap-3 text-xs shrink-0">
          {user ? (
            <>
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 truncate">
                  {user.displayName || 'Signed in'}
                </div>
                <div className="text-slate-500 truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 hover:bg-white cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <>
              <span className="text-slate-600 truncate">Sign in to report or confirm</span>
              <button
                type="button"
                onClick={() => {
                  void handleSignIn().catch(() => {});
                }}
                className="min-h-[38px] px-3 rounded-lg font-semibold text-[#0E8587] hover:bg-[#E6F4F4] cursor-pointer shrink-0"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F8F8] text-[#0F172A]">
      {quotaExceeded && (
        <div className="bg-yellow-50 border-b border-yellow-300 text-yellow-900 px-4 py-2 text-xs text-center sticky top-0 z-50">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold hover:text-[#0E8587]"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {showFrontPage ? (
        <FrontPage
          onReportProblem={(category) => handleOpenReport(category ? { category } : undefined)}
          onExploreMap={(category) => {
            setCategoryFilter(category ?? 'all');
            setShowFrontPage(false);
            setActiveView('map');
            window.scrollTo({ top: 0 });
          }}
          onOpenDashboard={() => {
            setShowFrontPage(false);
            setActiveView('patterns');
            window.scrollTo({ top: 0 });
          }}
        />
      ) : (
        <>
      {/* Clean 3-Zone Top Header Bar */}
      <header className="civic-header sticky top-0 z-30 h-[56px] px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => {
            setShowFrontPage(true);
            window.scrollTo({ top: 0 });
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          GullyReport
        </button>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  window.scrollTo({ top: 0 });
                }}
                className={`h-[56px] px-1 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#0E8587] text-[#0B6D6F]'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => handleOpenReport()}
          className="civic-btn-primary h-10 px-4 text-xs sm:text-sm rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="hidden sm:inline">Report an issue</span>
          <span className="sm:hidden">Report</span>
        </button>
      </header>

      {/* SCREEN 1: HOME — Full-width map + filter bar + desktop side panel / mobile bottom sheet */}
      {activeView === 'map' && (
        <main className="flex-1 flex flex-col min-h-0 h-[calc(100vh-56px-58px)] md:h-[calc(100vh-56px)]">
          {/* Compact Filter Toolbar */}
          <div className="bg-white border-b border-[#D7E3E4] px-3 sm:px-5 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
            <div className="flex items-center gap-1 p-1 civic-well rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[34px] px-2.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
                  categoryFilter === 'all' ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              {CATEGORY_LIST.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`min-h-[34px] px-2.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
                    categoryFilter === cat.id ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.shortLabel}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 civic-well rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setSeverityFilter('all')}
                className={`min-h-[34px] px-2.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
                  severityFilter === 'all' ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Any sev
              </button>
              {SEVERITY_LIST.map((sev) => (
                <button
                  key={sev.id}
                  type="button"
                  onClick={() => setSeverityFilter(sev.id)}
                  className={`min-h-[34px] px-2.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
                    severityFilter === sev.id ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sev.shortLabel}
                </button>
              ))}
            </div>

            <label className="civic-input h-[42px] px-2.5 rounded-xl text-xs text-slate-600 inline-flex items-center gap-1.5 shrink-0">
              <span>Radius</span>
              <select
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                className="font-semibold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
              >
                {RADIUS_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="civic-input h-[42px] px-2.5 rounded-xl text-xs text-slate-600 inline-flex items-center gap-1.5 shrink-0">
              <span>Window</span>
              <select
                value={windowDays}
                onChange={(e) => setWindowDays(Number(e.target.value))}
                className="font-semibold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
              >
                {WINDOW_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setShowMultiOverlays((v) => !v)}
              className={`h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showMultiOverlays
                  ? 'bg-[#E6F4F4] text-[#0B6D6F] border-[#B4DCDA]'
                  : 'bg-white text-slate-600 border-[#C2D4D6]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Compound ({multiAreas.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowIndividualPins((v) => !v)}
              className={`h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showIndividualPins
                  ? 'bg-[#E6F4F4] text-[#0B6D6F] border-[#B4DCDA]'
                  : 'bg-white text-slate-600 border-[#C2D4D6]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>All pins</span>
            </button>

            {!sampleSeeded && (
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleLoadSamples()}
                className="civic-btn-secondary h-[42px] px-3 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer ml-auto disabled:opacity-50"
              >
                {seeding ? 'Loading...' : 'Load sample data'}
              </button>
            )}
          </div>

          {/* Full-Width Map Workspace */}
          <div className="flex-1 flex relative min-h-0 overflow-hidden">
            {/* Desktop Side Panel */}
            <aside className="hidden lg:flex w-[390px] xl:w-[420px] shrink-0 border-r border-[#D7E3E4] bg-white flex-col min-h-0">
              {renderPanelContent()}
            </aside>

            {/* Map Area — no CSS transform or backdrop-filter so WebGL/tiles always composite properly */}
            <div className="flex-1 min-w-0 relative">
              <DeadZoneMap
                apiKeyPresent={Boolean(MAPS_API_KEY)}
                apiError={mapsApiError}
                zones={visibleZones}
                multiAreas={multiAreas}
                selectedZoneId={selectedZoneId}
                onSelectZone={handleSelectZone}
                showMultiOverlays={showMultiOverlays}
                showIndividualPins={showIndividualPins}
                pickMode={drawerOpen}
                draftPin={draftPin}
                onPickLocation={handlePickLocation}
                focusTarget={focusTarget}
              />
            </div>

            {/* Mobile Expandable Bottom Sheet (<lg) */}
            <section
              aria-label="Top priority incidents"
              className={`lg:hidden fixed left-0 right-0 bottom-[58px] z-20 bg-white rounded-t-2xl border-t border-[#C2D4D6] shadow-[0_-8px_28px_-8px_rgba(15,23,42,0.16)] flex flex-col transition-[height] duration-200 ${sheetHeightClass}`}
            >
              <button
                type="button"
                onClick={cycleMobileSheet}
                aria-label={mobileSheet === 'full' ? 'Collapse incidents list' : 'Expand incidents list'}
                className="w-full py-2.5 px-4 flex flex-col items-center gap-1 border-b border-[#E3ECEC] shrink-0 cursor-pointer"
              >
                <span className="w-10 h-1 bg-[#C2D4D6] rounded-full" aria-hidden="true" />
                <div className="w-full flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>
                    {selectedZone
                      ? selectedZone.areaLabel
                      : `${visibleZones.length} incident${visibleZones.length === 1 ? '' : 's'} · ${highPriorityCount} high priority`}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#0E8587]">
                    <span>{mobileSheet === 'full' ? 'Show map' : mobileSheet === 'half' ? 'Expand' : 'View list'}</span>
                    {mobileSheet === 'full' ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronUp className="w-4 h-4" />
                    )}
                  </span>
                </div>
              </button>

              <div className="flex-1 min-h-0 overflow-hidden">{renderPanelContent()}</div>
            </section>
          </div>
        </main>
      )}

      {/* SCREEN 4: DASHBOARD */}
      {activeView === 'patterns' && (
        <main className="flex-1 pb-20 md:pb-12">
          <PatternsView
            reports={effectiveReports}
            zones={allZones}
            patternAlerts={patternAlerts}
            loading={loading}
            radiusMeters={radiusMeters}
            windowDays={windowDays}
            onInspectZoneOnMap={handleInspectZoneOnMap}
            onInspectAlertOnMap={handleInspectAlertOnMap}
            onLocateReport={handleLocateReport}
            onOpenReport={() => handleOpenReport()}
          />
        </main>
      )}

      {/* REPORTS LIST */}
      {activeView === 'reports' && (
        <main className="flex-1 pb-20 md:pb-12">
          <ReportsView
            reports={effectiveReports}
            zones={allZones}
            user={user}
            loading={loading}
            onLocateReport={handleLocateReport}
            onConfirmReport={handleConfirmReport}
            onRequireSignIn={() => {
              void handleSignIn().catch(() => {});
            }}
          />
        </main>
      )}

      {/* SCREEN 5: DEPARTMENT VIEW */}
      {activeView === 'admin' && (
        <main className="flex-1 pb-20 md:pb-12">
          <AdminView
            reports={effectiveReports}
            zones={allZones}
            user={user}
            localStatusOverrides={localStatusOverrides}
            onUpdateStatus={handleAdminUpdateStatus}
            onLocateReport={handleLocateReport}
            onResetLocalOverrides={() => {
              setLocalStatusOverrides({});
              showToast('Reset local demo status previews.');
            }}
          />
        </main>
      )}

      {/* Mobile Bottom Tab Bar (58px high + 56px header <= 15% of mobile viewport) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-[58px] bg-white border-t border-[#D7E3E4] grid grid-cols-4"
      >
        {navItems.map((item) => {
          const active = activeView === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                window.scrollTo({ top: 0 });
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                active ? 'text-[#0E8587]' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
        </>
      )}

      {/* SCREEN 2: 4-Step Report Flow */}
      <ReportDrawer
        open={drawerOpen}
        user={user}
        allReports={effectiveReports}
        radiusMeters={radiusMeters}
        initialCategory={draftCategory}
        initialAreaLabel={draftAreaLabel}
        draftPin={draftPin}
        onDraftPinChange={setDraftPin}
        onClose={() => setDrawerOpen(false)}
        onSignIn={handleSignIn}
        onConfirmReport={handleConfirmReport}
        onSubmit={handleSubmitReport}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-[72px] md:bottom-5 right-4 left-4 sm:left-auto sm:right-5 z-50 px-4 py-3 rounded-xl text-sm font-medium shadow-lg border max-w-sm ${
            toast.tone === 'error'
              ? 'bg-red-50 text-red-800 border-red-200'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [mapsApiError, setMapsApiError] = useState<string | null>(null);

  return (
    <ErrorBoundary>
      <APIProvider
        apiKey={MAPS_API_KEY}
        language="en"
        onError={(err) => {
          console.error('Google Maps APIProvider error:', err);
          setMapsApiError('Unable to load Google Maps. Check your network connection or key configuration.');
        }}
      >
        <DeadZoneWorkspace mapsApiError={mapsApiError} />
      </APIProvider>
    </ErrorBoundary>
  );
}
