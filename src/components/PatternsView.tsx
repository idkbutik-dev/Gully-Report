import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BellRing,
  ClipboardList,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CATEGORY_LIST,
  CATEGORY_MAP,
  PATTERN_ALERT_META,
  SEVERITY_LIST,
  SEVERITY_META,
  STATUS_META,
} from '../lib/constants';
import { getOccurrenceMs } from '../lib/clustering';
import { formatRelativeTime } from '../lib/format';
import type {
  DeadZoneCluster,
  DeadZoneReport,
  PatternAlert,
  PatternAlertType,
  ReportSeverity,
  ServiceCategory,
} from '../types';
import { CategoryIcon } from './CategoryIcon';
import { DailyTrendBars, ReportTrendChart } from './MiniCharts';

interface AreaBriefingData {
  summary: string;
  possibleCauses: Array<{
    areaLabel: string;
    hypothesis: string;
    basis: string;
  }>;
  suggestedInspections: Array<{
    areaLabel: string;
    action: string;
    priority: 'immediate' | 'soon' | 'routine';
  }>;
}

interface PatternsViewProps {
  reports: DeadZoneReport[];
  zones: DeadZoneCluster[];
  patternAlerts: PatternAlert[];
  loading: boolean;
  radiusMeters: number;
  windowDays: number;
  onInspectZoneOnMap: (zone: DeadZoneCluster) => void;
  onInspectAlertOnMap: (alert: PatternAlert) => void;
  onLocateReport: (report: DeadZoneReport) => void;
  onOpenReport: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export function PatternsView({
  reports,
  zones,
  patternAlerts,
  loading,
  radiusMeters,
  windowDays,
  onInspectZoneOnMap,
  onInspectAlertOnMap,
  onLocateReport,
  onOpenReport,
}: PatternsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ServiceCategory | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<ReportSeverity | 'all'>('all');
  const [alertFilter, setAlertFilter] = useState<PatternAlertType | 'all'>('all');

  const [briefing, setBriefing] = useState<AreaBriefingData | null>(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);

  // Dashboard summary stats computed truthfully from loaded reports
  const summary = useMemo(() => {
    let openCount = 0;
    let criticalOpen = 0;
    let resolvedCount = 0;
    let resolveDaysSum = 0;
    let resolveDaysCount = 0;

    for (const r of reports) {
      if (r.status === 'resolved') {
        resolvedCount += 1;
        const startMs = getOccurrenceMs(r);
        const endMs = r.updatedAtMs || startMs;
        if (endMs >= startMs) {
          resolveDaysSum += (endMs - startMs) / DAY_MS;
          resolveDaysCount += 1;
        }
      } else {
        openCount += 1;
        if (r.severity === 'critical') criticalOpen += 1;
      }
    }

    const avgDaysToResolve =
      resolveDaysCount > 0 ? (resolveDaysSum / resolveDaysCount).toFixed(1) : null;

    return { openCount, criticalOpen, resolvedCount, avgDaysToResolve };
  }, [reports]);

  // Top 10 problem areas aggregated across all loaded reports
  const topProblemAreas = useMemo(() => {
    const map = new Map<
      string,
      {
        areaLabel: string;
        reportCount: number;
        openCount: number;
        criticalCount: number;
        topScore: number;
        sampleReport: DeadZoneReport;
        matchingZone?: DeadZoneCluster;
      }
    >();

    for (const r of reports) {
      const key = r.areaLabel.trim().toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.reportCount += 1;
        if (r.status !== 'resolved') existing.openCount += 1;
        if (r.severity === 'critical' && r.status !== 'resolved') existing.criticalCount += 1;
      } else {
        map.set(key, {
          areaLabel: r.areaLabel,
          reportCount: 1,
          openCount: r.status !== 'resolved' ? 1 : 0,
          criticalCount: r.severity === 'critical' && r.status !== 'resolved' ? 1 : 0,
          topScore: 0,
          sampleReport: r,
        });
      }
    }

    for (const z of zones) {
      const key = z.areaLabel.trim().toLowerCase();
      const entry = map.get(key);
      if (entry && z.priority.score >= entry.topScore) {
        entry.topScore = z.priority.score;
        entry.matchingZone = z;
      }
    }

    return Array.from(map.values())
      .sort((a, b) => {
        if (b.topScore !== a.topScore) return b.topScore - a.topScore;
        if (b.openCount !== a.openCount) return b.openCount - a.openCount;
        return b.reportCount - a.reportCount;
      })
      .slice(0, 10);
  }, [reports, zones]);

  // 8-week trend buckets (oldest -> newest)
  const trendBuckets = useMemo(() => {
    const now = Date.now();
    const buckets: Array<{ label: string; count: number; resolved: number; start: number; end: number }> = [];
    for (let i = 7; i >= 0; i--) {
      const end = now - i * WEEK_MS;
      const start = end - WEEK_MS;
      const d = new Date(end);
      const label = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
      buckets.push({ label, count: 0, resolved: 0, start, end });
    }

    for (const r of reports) {
      const t = getOccurrenceMs(r);
      for (const b of buckets) {
        if (t > b.start && t <= b.end) {
          b.count += 1;
          if (r.status === 'resolved') b.resolved += 1;
          break;
        }
      }
    }

    return buckets.map(({ label, count, resolved }) => ({ label, count, resolved }));
  }, [reports]);

  const filteredAlerts = useMemo(() => {
    if (alertFilter === 'all') return patternAlerts;
    return patternAlerts.filter((a) => a.type === alertFilter);
  }, [patternAlerts, alertFilter]);

  const filteredZones = useMemo(() => {
    const q = search.trim().toLowerCase();
    return zones.filter((z) => {
      if (categoryFilter !== 'all' && z.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && z.maxSeverity !== severityFilter) return false;
      if (alertFilter !== 'all' && !z.alerts.includes(alertFilter)) return false;
      if (!q) return true;
      return (
        z.areaLabel.toLowerCase().includes(q) ||
        z.dominantIssueType.toLowerCase().includes(q) ||
        CATEGORY_MAP[z.category].label.toLowerCase().includes(q)
      );
    });
  }, [zones, search, categoryFilter, severityFilter, alertFilter]);

  // Area briefing: sends ONLY computed statistics for top 5 zones
  const handleGenerateBriefing = async () => {
    const topFive = zones.slice(0, 5);
    if (topFive.length === 0) return;

    setBriefingLoading(true);
    setBriefingError(null);
    try {
      const payloadZones = topFive.map((z) => ({
        areaLabel: z.areaLabel,
        category: z.category,
        issueType: z.dominantIssueType,
        priorityScore: z.priority.score,
        severity: z.maxSeverity,
        status: z.status,
        reportCount: z.reportCount,
        confirmations: z.totalConfirmations,
        activeWeeksLast8: z.activeWeeksLast8,
        last30dCount: z.last30dCount,
        prev30dCount: z.prev30dCount,
        trend: z.trend,
        alerts: z.alerts,
        avgDurationMins: z.avgDurationMins,
        peakWindowLabel: z.peakWindowLabel,
        daysUnresolved: z.priority.daysUnresolved,
      }));

      const resp = await fetch('/api/area-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          radiusMeters,
          windowDays,
          zones: payloadZones,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as AreaBriefingData & { error?: string };
      if (!resp.ok) {
        setBriefingError(
          data.error || 'Could not generate briefing right now. Computed statistics remain accurate.'
        );
        return;
      }

      setBriefing({
        summary: data.summary || '',
        possibleCauses: Array.isArray(data.possibleCauses) ? data.possibleCauses : [],
        suggestedInspections: Array.isArray(data.suggestedInspections) ? data.suggestedInspections : [],
      });
    } catch {
      setBriefingError('Area briefing is temporarily unavailable. Dashboard statistics still work normally.');
    } finally {
      setBriefingLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="h-8 w-56 bg-[#D7E3E4] rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="civic-card rounded-2xl p-6 h-28 animate-pulse" />
          ))}
        </div>
        <div className="civic-card rounded-2xl p-6 h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Summary of {reports.length} reports grouped within{' '}
            <span className="font-semibold text-slate-900 tabular-nums">{radiusMeters}m</span> and{' '}
            <span className="font-semibold text-slate-900 tabular-nums">{windowDays} days</span>. Pattern alerts scan 90 days of history.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            disabled={briefingLoading || zones.length === 0}
            onClick={() => void handleGenerateBriefing()}
            className="civic-btn-secondary min-h-[44px] px-4 text-sm rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {briefingLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#0E8587]" />
                <span>Generating briefing...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#0E8587]" />
                <span>{briefing ? 'Refresh area briefing' : 'Area briefing (top 5)'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenReport}
            className="civic-btn-primary min-h-[44px] px-5 text-sm rounded-xl cursor-pointer whitespace-nowrap"
          >
            Report an issue
          </button>
        </div>
      </div>

      {/* Briefing Error */}
      {briefingError && (
        <div className="px-4 py-3 rounded-xl border border-[#C2D4D6] bg-[#EDF4F4] text-sm text-slate-800 flex items-center justify-between gap-3">
          <span>{briefingError}</span>
          <button
            type="button"
            onClick={() => setBriefingError(null)}
            aria-label="Dismiss briefing notice"
            className="h-9 w-9 flex items-center justify-center rounded-lg hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Structured Area Briefing Panel */}
      {briefing && (
        <section
          aria-label="Area briefing"
          className="civic-card rounded-2xl p-5 sm:p-6 border-[#B4DCDA] space-y-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B6D6F]">
                <ClipboardList className="w-4 h-4" />
                <span>Area briefing · Top 5 zones stats only</span>
              </div>
              <h2 className="text-xl font-bold text-slate-900">Operational snapshot</h2>
            </div>
            <button
              type="button"
              onClick={() => setBriefing(null)}
              aria-label="Close area briefing"
              className="h-10 w-10 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-[#F3F8F8] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{briefing.summary}</p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#F3F8F8] border border-[#D7E3E4] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-slate-900">Possible causes</h3>
                <span className="px-2 py-0.5 text-xs font-medium rounded-md bg-white border border-[#D7E3E4] text-slate-700">
                  Hypotheses to verify
                </span>
              </div>
              <ul className="space-y-3 divide-y divide-[#D7E3E4]">
                {briefing.possibleCauses.map((cause, idx) => (
                  <li key={`${cause.areaLabel}-${idx}`} className="pt-3 first:pt-0 text-sm space-y-1">
                    <div className="font-semibold text-slate-900">{cause.areaLabel}</div>
                    <div className="text-slate-700 leading-relaxed">
                      <span className="font-medium text-[#0B6D6F]">Hypothesis: </span>
                      {cause.hypothesis}
                    </div>
                    <div className="text-xs text-slate-500">Basis: {cause.basis}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-[#F3F8F8] border border-[#D7E3E4] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Suggested inspections</h3>
                <span className="text-xs text-slate-500">Field checklist</span>
              </div>
              <ul className="space-y-3 divide-y divide-[#D7E3E4]">
                {briefing.suggestedInspections.map((item, idx) => (
                  <li key={`${item.areaLabel}-${idx}`} className="pt-3 first:pt-0 text-sm space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{item.areaLabel}</span>
                      <span className="px-2 py-0.5 text-xs font-medium rounded-md bg-white border border-[#D7E3E4] text-slate-700 capitalize">
                        {item.priority}
                      </span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{item.action}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* 4 Summary Cards: Open, Critical, Resolved, Avg days to resolve */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="civic-card rounded-2xl p-5">
          <div className="text-sm font-medium text-slate-600">Open</div>
          <div className="tabular-nums text-3xl font-bold text-slate-900 mt-2">
            {summary.openCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Reported or in progress</div>
        </div>

        <div className="civic-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-600">Critical</span>
            <span className="px-2 py-0.5 text-xs font-semibold rounded-md border bg-red-50 text-red-800 border-red-200">
              Critical
            </span>
          </div>
          <div className="tabular-nums text-3xl font-bold text-red-700 mt-2">
            {summary.criticalOpen}
          </div>
          <div className="text-xs text-slate-500 mt-1">Open critical reports</div>
        </div>

        <div className="civic-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-600">Resolved</span>
            <span className="px-2 py-0.5 text-xs font-semibold rounded-md border bg-green-50 text-green-800 border-green-200">
              Resolved
            </span>
          </div>
          <div className="tabular-nums text-3xl font-bold text-green-700 mt-2">
            {summary.resolvedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Closed reports</div>
        </div>

        <div className="civic-card rounded-2xl p-5">
          <div className="text-sm font-medium text-slate-600">Avg days to resolve</div>
          <div className="tabular-nums text-3xl font-bold text-slate-900 mt-2">
            {summary.avgDaysToResolve !== null ? `${summary.avgDaysToResolve}d` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {summary.resolvedCount > 0 ? `Across ${summary.resolvedCount} resolved` : 'No resolved reports yet'}
          </div>
        </div>
      </section>

      {/* Trend Chart + Top 10 Problem Areas */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 civic-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">8-week report trend</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Weekly volume of newly reported and resolved issues.
            </p>
          </div>
          {reports.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-sm text-slate-500 bg-[#F3F8F8] rounded-xl">
              No reports available yet to chart.
            </div>
          ) : (
            <ReportTrendChart buckets={trendBuckets} />
          )}
        </div>

        <div className="lg:col-span-5 civic-card rounded-2xl p-5 sm:p-6 flex flex-col space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Top 10 problem areas</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ranked by peak priority score and open report count.
            </p>
          </div>

          {topProblemAreas.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 bg-[#F3F8F8] rounded-xl p-6 text-center">
              No problem areas recorded yet.
            </div>
          ) : (
            <ol className="divide-y divide-[#E3ECEC] flex-1 overflow-y-auto max-h-[300px] pr-1">
              {topProblemAreas.map((area, idx) => (
                <li key={area.areaLabel}>
                  <button
                    type="button"
                    onClick={() => {
                      if (area.matchingZone) onInspectZoneOnMap(area.matchingZone);
                      else onLocateReport(area.sampleReport);
                    }}
                    className="w-full min-h-[44px] py-2.5 px-2 -mx-2 rounded-lg hover:bg-[#F3F8F8] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs font-semibold tabular-nums text-slate-500 w-5 shrink-0">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {area.areaLabel}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {area.openCount} open · {area.reportCount} total
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {area.criticalCount > 0 && (
                        <span className="px-2 py-0.5 text-xs font-semibold rounded-md border bg-red-50 text-red-800 border-red-200 tabular-nums">
                          {area.criticalCount} Critical
                        </span>
                      )}
                      {area.topScore > 0 && (
                        <span className="text-xs font-bold tabular-nums text-[#0B6D6F]">
                          P{area.topScore}
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      {/* Pattern Alerts */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#0E8587]" />
              <h2 className="text-xl font-bold text-slate-900">Pattern alerts</h2>
            </div>
            <p className="text-sm text-slate-600">
              Recurring (3+ of last 8 weeks), compound (2+ open types within 500m), and 30-day trend shifts.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 civic-well rounded-xl overflow-x-auto no-scrollbar max-w-full">
            {(['all', 'recurring', 'compound', 'worsening', 'improving'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setAlertFilter(type)}
                className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  alertFilter === type ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {type === 'all' ? 'All alerts' : PATTERN_ALERT_META[type].label}
              </button>
            ))}
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="civic-card rounded-2xl px-6 py-10 text-center text-sm text-slate-500">
            No pattern alerts match this filter yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAlerts.slice(0, 12).map((alert) => {
              const meta = PATTERN_ALERT_META[alert.type];
              const cat = CATEGORY_MAP[alert.category];
              return (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onInspectAlertOnMap(alert)}
                  className="civic-card civic-card-hover rounded-2xl p-5 text-left flex flex-col justify-between gap-3 cursor-pointer"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-md border ${meta.badgeClass}`}
                      >
                        <span>{meta.shortCode}</span>
                        <span>{meta.label}</span>
                      </span>
                      <span className="tabular-nums text-xs font-semibold text-slate-700">
                        {alert.metricValue}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 leading-snug">
                      {alert.areaLabel}
                    </h3>
                    <div
                      className="inline-flex items-center gap-1.5 text-xs font-medium"
                      style={{ color: cat.fillColor }}
                    >
                      <CategoryIcon category={alert.category} className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{alert.issueType}</span>
                    </div>
                    <p className="text-sm text-slate-600 leading-relaxed">{alert.summary}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E8587]">
                    <span>View on map</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Ranked Incidents Table */}
      <section className="space-y-4">
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-slate-900">Ranked incidents</h2>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter area or issue..."
                aria-label="Filter incidents"
                className="w-full h-11 pl-10 pr-3 text-sm civic-input rounded-xl"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 civic-well rounded-xl overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === 'all' ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All services
              </button>
              {CATEGORY_LIST.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === cat.id ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.shortLabel}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 civic-well rounded-xl overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                onClick={() => setSeverityFilter('all')}
                className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  severityFilter === 'all' ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Any severity
              </button>
              {SEVERITY_LIST.map((sev) => (
                <button
                  key={sev.id}
                  type="button"
                  onClick={() => setSeverityFilter(sev.id)}
                  className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    severityFilter === sev.id ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sev.shortLabel}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredZones.length === 0 ? (
          <div className="civic-card rounded-2xl px-6 py-12 text-center space-y-2">
            <p className="text-base font-semibold text-slate-900">No matching incidents</p>
            <p className="text-sm text-slate-500">
              Adjust filters or widen the time window on the map to see more incidents.
            </p>
          </div>
        ) : (
          <div className="civic-card rounded-2xl overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[860px]">
              <thead>
                <tr className="border-b border-[#D7E3E4] text-xs font-semibold text-slate-600 bg-[#F8FBFB]">
                  <th className="py-3.5 pl-5 pr-3">Priority &amp; reason</th>
                  <th className="py-3.5 px-3">Incident &amp; area</th>
                  <th className="py-3.5 px-3">Severity</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 px-3">Alerts</th>
                  <th className="py-3.5 px-3 text-right">Reports</th>
                  <th className="py-3.5 px-3 w-24">14d</th>
                  <th className="py-3.5 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3ECEC] text-sm">
                {filteredZones.map((zone) => {
                  const cat = CATEGORY_MAP[zone.category];
                  const sev = SEVERITY_META[zone.maxSeverity];
                  const st = STATUS_META[zone.status];
                  return (
                    <tr key={zone.id} className="hover:bg-[#F3F8F8] transition-colors">
                      <td className="py-3.5 pl-5 pr-3 min-w-[220px]">
                        <div className="tabular-nums text-base font-bold text-slate-900 leading-none">
                          {zone.priority.score}
                          <span className="text-xs font-normal text-slate-500"> / 100</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 leading-snug max-w-[240px]">
                          {zone.priority.explanation}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-semibold text-slate-900">{zone.areaLabel}</div>
                        <div className="text-xs mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span style={{ color: cat.fillColor }}>{zone.dominantIssueType}</span>
                          <span className="text-slate-500">· {formatRelativeTime(zone.lastReportedAtMs)}</span>
                          {zone.hasSeededReports && (
                            <span className="text-[11px] font-medium text-slate-600 bg-[#EDF4F4] border border-[#D7E3E4] px-1.5 rounded">
                              Sample
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg border ${sev.badgeClass}`}>
                          {sev.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg border ${st.badgeClass}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-1 flex-wrap">
                          {zone.alerts.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            zone.alerts.map((a) => (
                              <span
                                key={a}
                                className={`px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${PATTERN_ALERT_META[a].badgeClass}`}
                              >
                                {PATTERN_ALERT_META[a].label}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {zone.reportCount}
                        {zone.totalConfirmations > 0 && (
                          <span className="text-xs font-normal text-slate-500"> +{zone.totalConfirmations}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <DailyTrendBars series={zone.dailySeries} color={cat.color} compact />
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectZoneOnMap(zone)}
                          className="min-h-[38px] px-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[#0E8587] hover:text-[#0B6D6F] cursor-pointer"
                        >
                          <span>View</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
