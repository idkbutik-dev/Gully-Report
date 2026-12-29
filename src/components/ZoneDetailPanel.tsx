import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  Plus,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_MAP,
  PATTERN_ALERT_META,
  SEVERITY_META,
  STATUS_META,
} from '../lib/constants';
import { hasUserConfirmedReport } from '../lib/firebase';
import {
  formatCadence,
  formatCoords,
  formatDuration,
  formatRelativeTime,
} from '../lib/format';
import type { DeadZoneCluster, ReportStatus } from '../types';
import { CategoryIcon } from './CategoryIcon';
import { DailyTrendBars, HourlyPeakStrip } from './MiniCharts';

interface ZoneDetailPanelProps {
  zone: DeadZoneCluster;
  user: User | null;
  onBack: () => void;
  onAddReportHere: (zone: DeadZoneCluster) => void;
  onConfirmReport: (reportId: string) => Promise<void>;
  onUpdateStatus: (reportId: string, status: ReportStatus) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onRequireSignIn: () => void;
}

export function ZoneDetailPanel({
  zone,
  user,
  onBack,
  onAddReportHere,
  onConfirmReport,
  onUpdateStatus,
  onDeleteReport,
  onRequireSignIn,
}: ZoneDetailPanelProps) {
  const cat = CATEGORY_MAP[zone.category];
  const sev = SEVERITY_META[zone.maxSeverity];
  const statusMeta = STATUS_META[zone.status];

  const [confirmedMap, setConfirmedMap] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const uid = user?.uid;

  useEffect(() => {
    let active = true;
    if (!uid) {
      setConfirmedMap({});
      return;
    }
    const toCheck = zone.reports.slice(0, 12);
    Promise.all(
      toCheck.map(async (r) => {
        const done = await hasUserConfirmedReport(r.id);
        return [r.id, done] as const;
      })
    )
      .then((entries) => {
        if (!active) return;
        const next: Record<string, boolean> = {};
        entries.forEach(([id, done]) => {
          next[id] = done;
        });
        setConfirmedMap(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [uid, zone.id, zone.reports]);

  const handleConfirm = async (reportId: string) => {
    if (!user) {
      onRequireSignIn();
      return;
    }
    setBusyId(reportId);
    setActionError(null);
    try {
      await onConfirmReport(reportId);
      setConfirmedMap((prev) => ({ ...prev, [reportId]: true }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record Me too.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (reportId: string, nextStatus: ReportStatus) => {
    setBusyId(reportId);
    setActionError(null);
    try {
      await onUpdateStatus(reportId, nextStatus);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (reportId: string) => {
    setBusyId(reportId);
    setActionError(null);
    try {
      await onDeleteReport(reportId);
      setPendingDeleteId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete report.');
    } finally {
      setBusyId(null);
    }
  };

  // Primary report for the prominent header "Me too" action
  const primaryOpenReport =
    zone.reports.find((r) => r.status !== 'resolved') || zone.reports[0] || null;
  const primaryConfirmed = primaryOpenReport ? Boolean(confirmedMap[primaryOpenReport.id]) : false;
  const primaryBusy = primaryOpenReport ? busyId === primaryOpenReport.id : false;

  const scoreBarColor = sev.dotColor;

  // Real lifecycle timeline derived strictly from actual cluster report statuses
  const timelineSteps: Array<{
    id: ReportStatus;
    label: string;
    detail: string;
    done: boolean;
    active: boolean;
    dotColor: string;
  }> = [
    {
      id: 'reported',
      label: 'Reported',
      detail: `First logged ${formatRelativeTime(zone.firstReportedAtMs)} · ${zone.reportCount} total report${zone.reportCount === 1 ? '' : 's'}`,
      done: true,
      active: zone.status === 'reported',
      dotColor: STATUS_META.reported.dotColor,
    },
    {
      id: 'in_progress',
      label: 'In progress',
      detail:
        zone.status === 'in_progress'
          ? `${zone.inProgressCount} report${zone.inProgressCount === 1 ? '' : 's'} marked in progress`
          : zone.status === 'resolved'
            ? 'Issue progressed through active review'
            : 'Awaiting department action',
      done: zone.status === 'in_progress' || zone.status === 'resolved',
      active: zone.status === 'in_progress',
      dotColor: STATUS_META.in_progress.dotColor,
    },
    {
      id: 'resolved',
      label: 'Resolved',
      detail:
        zone.status === 'resolved'
          ? `All ${zone.resolvedCount} report${zone.resolvedCount === 1 ? '' : 's'} resolved`
          : `${zone.openCount} report${zone.openCount === 1 ? '' : 's'} still open`,
      done: zone.status === 'resolved',
      active: zone.status === 'resolved',
      dotColor: STATUS_META.resolved.dotColor,
    },
  ];

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Sticky Detail Header */}
      <div className="px-5 pt-4 pb-4 border-b border-[#D7E3E4] space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] -ml-2 px-2 inline-flex items-center gap-1.5 text-sm font-medium text-[#0B6D6F] hover:text-[#0E8587] rounded-lg hover:bg-[#F3F8F8] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Top incidents</span>
          </button>
          {zone.hasSeededReports && (
            <span className="text-xs font-medium text-slate-600 bg-[#EDF4F4] border border-[#D7E3E4] px-2.5 py-0.5 rounded-lg">
              Sample data
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg border ${sev.badgeClass}`}>
              {sev.label} severity
            </span>
            <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg border ${statusMeta.badgeClass}`}>
              {statusMeta.label}
            </span>
          </div>

          <h2 className="text-xl font-bold text-slate-900 leading-snug pt-0.5">
            {zone.areaLabel}
          </h2>
          <div className="flex items-center gap-1.5 text-sm font-medium" style={{ color: cat.fillColor }}>
            <CategoryIcon category={zone.category} className="w-4 h-4 shrink-0" />
            <span>{zone.dominantIssueType}</span>
          </div>
          <p className="text-xs tabular-nums text-slate-500">
            {formatCoords(zone.centroid.lat, zone.centroid.lng)} · {zone.radiusMeters}m cluster
          </p>
        </div>

        {/* Prominent "Me too" & "Add report" actions */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={!primaryOpenReport || primaryBusy || primaryConfirmed || zone.status === 'resolved'}
            onClick={() => primaryOpenReport && void handleConfirm(primaryOpenReport.id)}
            className={`min-h-[44px] px-3 text-sm rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-default ${
              primaryConfirmed
                ? 'bg-green-50 text-green-800 border border-green-200 font-semibold'
                : 'civic-btn-primary disabled:opacity-50'
            }`}
          >
            {primaryConfirmed ? (
              <>
                <Check className="w-4 h-4" />
                <span>Me too added</span>
              </>
            ) : (
              <>
                <ThumbsUp className="w-4 h-4" />
                <span>{primaryBusy ? 'Saving...' : 'Me too'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onAddReportHere(zone)}
            className="civic-btn-secondary min-h-[44px] px-3 text-sm rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add report</span>
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
        {actionError && (
          <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl">
            {actionError}
          </div>
        )}

        {/* Priority Score + Explanation */}
        <section className="p-4 rounded-2xl bg-[#F3F8F8] border border-[#D7E3E4] space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Priority score</h3>
            <span className="tabular-nums text-2xl font-bold text-slate-900 leading-none">
              {zone.priority.score}
              <span className="text-xs font-medium text-slate-500"> / 100</span>
            </span>
          </div>
          <div className="h-2 w-full bg-[#D7E3E4] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full"
              style={{ width: `${zone.priority.score}%`, backgroundColor: scoreBarColor }}
            />
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">
            {zone.priority.explanation}
          </p>
        </section>

        {/* Key Facts Grid: Report Count, Days Open, Recurrence, Avg Duration */}
        <section className="grid grid-cols-2 gap-3">
          <div className="p-3.5 rounded-xl border border-[#D7E3E4] bg-white">
            <div className="text-xs text-slate-500">Report count</div>
            <div className="tabular-nums text-xl font-bold text-slate-900 mt-1">
              {zone.reportCount}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {zone.totalConfirmations} Me too
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-[#D7E3E4] bg-white">
            <div className="text-xs text-slate-500">Days open</div>
            <div className="tabular-nums text-xl font-bold text-slate-900 mt-1">
              {zone.status === 'resolved' ? '0' : `${zone.priority.daysUnresolved}d`}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {zone.status === 'resolved' ? 'Closed' : `${zone.openCount} active`}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-[#D7E3E4] bg-white">
            <div className="text-xs text-slate-500">8-week recurrence</div>
            <div className="tabular-nums text-sm font-semibold text-slate-900 mt-1.5">
              {zone.activeWeeksLast8} / 8 weeks
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {formatCadence(zone.avgGapHours)}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-[#D7E3E4] bg-white">
            <div className="text-xs text-slate-500">Avg duration</div>
            <div className="tabular-nums text-sm font-semibold text-slate-900 mt-1.5">
              {formatDuration(zone.avgDurationMins)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Peaks {zone.peakWindowLabel}
            </div>
          </div>
        </section>

        {/* Status Timeline */}
        <section className="space-y-3 pb-5 border-b border-[#E3ECEC]">
          <h3 className="text-sm font-semibold text-slate-900">Status timeline</h3>
          <ol className="space-y-3">
            {timelineSteps.map((st, idx) => (
              <li key={st.id} className="flex items-start gap-3">
                <div className="flex flex-col items-center shrink-0">
                  <div
                    className="w-6 h-6 rounded-full flex items-center justify-center border-2"
                    style={{
                      backgroundColor: st.done ? st.dotColor : '#FFFFFF',
                      borderColor: st.done ? st.dotColor : '#CBD5E1',
                      color: '#FFFFFF',
                    }}
                    aria-hidden="true"
                  >
                    {st.done && <Check className="w-3.5 h-3.5" />}
                  </div>
                  {idx < timelineSteps.length - 1 && (
                    <div
                      className="w-0.5 h-6 mt-1"
                      style={{
                        backgroundColor: timelineSteps[idx + 1].done ? '#9EC9C9' : '#E2E8F0',
                      }}
                    />
                  )}
                </div>
                <div className="min-w-0 pt-0.5">
                  <div className={`text-sm ${st.active ? 'font-bold text-slate-900' : st.done ? 'font-semibold text-slate-800' : 'font-medium text-slate-400'}`}>
                    {st.label}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{st.detail}</div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Pattern Alerts */}
        {zone.alerts.length > 0 && (
          <section className="space-y-2 pb-5 border-b border-[#E3ECEC]">
            <h3 className="text-sm font-semibold text-slate-900">Pattern alerts</h3>
            <div className="flex items-center gap-2 flex-wrap">
              {zone.alerts.map((alertType) => {
                const meta = PATTERN_ALERT_META[alertType];
                return (
                  <span
                    key={alertType}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border ${meta.badgeClass}`}
                  >
                    <span>{meta.shortCode}</span>
                    <span>{meta.label}</span>
                  </span>
                );
              })}
            </div>
            {zone.compoundIssueTypes.length >= 2 && (
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                Also open within 500m: {zone.compoundIssueTypes.join(', ')}
              </p>
            )}
          </section>
        )}

        {/* Charts */}
        <section className="space-y-2 pb-5 border-b border-[#E3ECEC]">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-slate-900">14-day frequency</h3>
            <span className="text-xs text-slate-500">Reports in cluster</span>
          </div>
          <DailyTrendBars series={zone.dailySeries} color={cat.color} />
        </section>

        <section className="space-y-2 pb-5 border-b border-[#E3ECEC]">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Time-of-day pattern</h3>
            <span className="text-xs text-slate-500">Peaks {zone.peakWindowLabel}</span>
          </div>
          <HourlyPeakStrip
            series={zone.hourlySeries}
            color={cat.color}
            peakHour={zone.peakHour}
          />
        </section>

        {/* Grouped Individual Reports */}
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Grouped reports ({zone.reports.length})
            </h3>
            <span className="text-xs text-slate-500">Newest first</span>
          </div>

          <div className="divide-y divide-[#E3ECEC]">
            {zone.reports.map((report) => {
              const isOwner = Boolean(user && report.reporterId === user.uid);
              const isConfirmed = Boolean(confirmedMap[report.id]);
              const isBusy = busyId === report.id;
              const sevMeta = SEVERITY_META[report.severity];
              const stMeta = STATUS_META[report.status];

              return (
                <article key={report.id} className="py-4 first:pt-0 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900 leading-snug">
                      {report.issueType}
                    </div>
                    <span className={`px-2 py-0.5 text-xs font-medium rounded-lg border shrink-0 ${stMeta.badgeClass}`}>
                      {stMeta.label}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap tabular-nums">
                    <span>{formatRelativeTime(Date.parse(report.occurredAt) || report.createdAtMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${sevMeta.textColor}`}>{sevMeta.label}</span>
                    {report.durationMins > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatDuration(report.durationMins)}</span>
                      </>
                    )}
                    {report.isSeeded && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Sample</span>
                      </>
                    )}
                  </div>

                  {report.description && (
                    <p className="text-sm text-slate-600 leading-relaxed">{report.description}</p>
                  )}

                  <div className="flex items-center gap-3 pt-1 flex-wrap">
                    <button
                      type="button"
                      disabled={isBusy || isConfirmed || report.status === 'resolved'}
                      onClick={() => void handleConfirm(report.id)}
                      className={`min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default ${
                        isConfirmed
                          ? 'text-green-800 bg-green-50 border border-green-200'
                          : 'text-[#0B6D6F] hover:bg-[#EBF4F4] disabled:opacity-50'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span className="tabular-nums">
                        {isConfirmed ? 'Me too added' : 'Me too'}
                        {report.confirmedCount > 0 ? ` (${report.confirmedCount})` : ''}
                      </span>
                    </button>

                    {isOwner && report.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(report.id, 'resolved')}
                        className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-semibold text-green-800 hover:bg-green-50 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark resolved</span>
                      </button>
                    )}

                    {isOwner && pendingDeleteId !== report.id && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setPendingDeleteId(report.id)}
                        className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700 hover:bg-red-50 ml-auto cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}

                    {isOwner && pendingDeleteId === report.id && (
                      <span className="inline-flex items-center gap-2 ml-auto text-xs">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(report.id)}
                          className="min-h-[38px] px-2 font-semibold text-red-700 hover:underline cursor-pointer"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(null)}
                          className="min-h-[38px] px-2 text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
