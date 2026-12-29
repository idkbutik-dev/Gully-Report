import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowUpRight, Mail, Search, ShieldCheck, X } from 'lucide-react';
import {
  CATEGORY_MAP,
  SEVERITY_META,
  STATUS_LIST,
  STATUS_META,
} from '../lib/constants';
import { getOccurrenceMs } from '../lib/clustering';
import { formatCoords, formatRelativeTime } from '../lib/format';
import type { DeadZoneCluster, DeadZoneReport, ReportStatus, ServiceCategory } from '../types';
import { CategoryIcon } from './CategoryIcon';

interface AdminViewProps {
  reports: DeadZoneReport[];
  zones: DeadZoneCluster[];
  user: User | null;
  localStatusOverrides: Record<string, ReportStatus>;
  onUpdateStatus: (report: DeadZoneReport, status: ReportStatus) => Promise<'saved' | 'local'>;
  onLocateReport: (report: DeadZoneReport) => void;
  onResetLocalOverrides: () => void;
}

const DEPARTMENT_EMAIL: Record<ServiceCategory, { team: string; email: string }> = {
  electricity: { team: 'Power & Grid Operations', email: 'power-ops@bengaluru-civic.example' },
  water: { team: 'Water Supply & Pipelines', email: 'water-board@bengaluru-civic.example' },
  internet: { team: 'Telecom & Connectivity Desk', email: 'connectivity@bengaluru-civic.example' },
  public_services: { team: 'Roads, Lighting & Sanitation', email: 'civic-works@bengaluru-civic.example' },
};

const DAY_MS = 24 * 60 * 60 * 1000;

function estimateReportPriority(report: DeadZoneReport, zone?: DeadZoneCluster): number {
  if (zone) return zone.priority.score;
  const sevPts = SEVERITY_META[report.severity].points;
  const volPts = Math.min(35, 6 + (report.confirmedCount || 0) * 2);
  if (report.status === 'resolved') return Math.min(20, Math.round((sevPts + volPts) * 0.25));
  const daysOpen = Math.max(0, Math.floor((Date.now() - getOccurrenceMs(report)) / DAY_MS));
  const agePts = Math.min(25, Math.round(daysOpen * 2.5));
  return Math.min(100, sevPts + volPts + agePts);
}

export function AdminView({
  reports,
  zones,
  user,
  localStatusOverrides,
  onUpdateStatus,
  onLocateReport,
  onResetLocalOverrides,
}: AdminViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ReportStatus | 'all'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewReportId, setPreviewReportId] = useState<string | null>(null);

  const reportToZone = useMemo(() => {
    const map: Record<string, DeadZoneCluster> = {};
    zones.forEach((z) => {
      z.reports.forEach((r) => {
        map[r.id] = z;
      });
    });
    return map;
  }, [zones]);

  const counts = useMemo(() => {
    let reported = 0;
    let inProgress = 0;
    let resolved = 0;
    for (const r of reports) {
      if (r.status === 'resolved') resolved += 1;
      else if (r.status === 'in_progress') inProgress += 1;
      else reported += 1;
    }
    return { reported, inProgress, resolved };
  }, [reports]);

  // Sorted strictly by priority score (highest first)
  const sortedFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports
      .filter((r) => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.areaLabel.toLowerCase().includes(q) ||
          r.issueType.toLowerCase().includes(q) ||
          CATEGORY_MAP[r.category].label.toLowerCase().includes(q)
        );
      })
      .map((report) => ({
        report,
        zone: reportToZone[report.id],
        priorityScore: estimateReportPriority(report, reportToZone[report.id]),
      }))
      .sort((a, b) => {
        if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
        return b.report.createdAtMs - a.report.createdAtMs;
      });
  }, [reports, reportToZone, search, statusFilter]);

  const previewEntry = useMemo(() => {
    if (previewReportId) {
      const explicit = sortedFiltered.find((e) => e.report.id === previewReportId);
      if (explicit) return explicit;
    }
    return sortedFiltered.find((e) => e.report.status !== 'resolved') || sortedFiltered[0] || null;
  }, [previewReportId, sortedFiltered]);

  const handleChange = async (report: DeadZoneReport, status: ReportStatus) => {
    setBusyId(report.id);
    setFeedback(null);
    try {
      const mode = await onUpdateStatus(report, status);
      setFeedback(
        mode === 'saved'
          ? `Saved "${STATUS_META[status].label}" to the database for ${report.areaLabel}.`
          : `Updated "${STATUS_META[status].label}" in local demo preview (owned by another account).`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const overrideCount = Object.keys(localStatusOverrides).length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header Banner */}
      <div className="civic-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B6D6F]">
            <ShieldCheck className="w-4 h-4" />
            <span>Department view · Demo mode</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Priority action queue
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sorted by priority score. Updates to your own reports save to the database; updates to other residents&apos; reports run locally as a safe demo preview.
          </p>
        </div>

        {overrideCount > 0 && (
          <button
            type="button"
            onClick={onResetLocalOverrides}
            className="civic-btn-secondary min-h-[44px] px-4 text-sm rounded-xl whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Reset {overrideCount} local edit{overrideCount === 1 ? '' : 's'}
          </button>
        )}
      </div>

      {/* Status Summary Row */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="civic-card rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs sm:text-sm font-medium text-slate-600">Reported</span>
            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-yellow-50 text-yellow-800 border-yellow-300">
              Pending
            </span>
          </div>
          <div className="tabular-nums text-2xl sm:text-3xl font-bold text-slate-900 mt-1.5">
            {counts.reported}
          </div>
        </div>

        <div className="civic-card rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs sm:text-sm font-medium text-slate-600">In progress</span>
            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-orange-50 text-orange-800 border-orange-200">
              Active
            </span>
          </div>
          <div className="tabular-nums text-2xl sm:text-3xl font-bold text-orange-700 mt-1.5">
            {counts.inProgress}
          </div>
        </div>

        <div className="civic-card rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs sm:text-sm font-medium text-slate-600">Resolved</span>
            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-green-50 text-green-800 border-green-200">
              Closed
            </span>
          </div>
          <div className="tabular-nums text-2xl sm:text-3xl font-bold text-green-700 mt-1.5">
            {counts.resolved}
          </div>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-3 text-sm text-[#0B6D6F] bg-[#EBF4F4] border border-[#C3DDDD] rounded-xl flex items-center justify-between gap-3">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search area or issue..."
            aria-label="Filter department queue"
            className="w-full h-11 pl-10 pr-3 text-sm civic-input rounded-xl"
          />
        </div>

        <div className="flex items-center gap-1 p-1 civic-well rounded-xl overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === 'all' ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All
          </button>
          {STATUS_LIST.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st.id ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Priority Table + Simulated Email Alert Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8">
          {sortedFiltered.length === 0 ? (
            <div className="civic-card rounded-2xl px-6 py-12 text-center space-y-2">
              <p className="text-base font-semibold text-slate-900">No reports match this filter</p>
              <p className="text-sm text-slate-500">Clear your search or choose another status tab.</p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block civic-card rounded-2xl overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[740px]">
                  <thead>
                    <tr className="border-b border-[#D7E3E4] text-xs font-semibold text-slate-600 bg-[#F8FBFB]">
                      <th className="py-3.5 pl-5 pr-3">Priority</th>
                      <th className="py-3.5 px-3">Issue &amp; area</th>
                      <th className="py-3.5 px-3">Severity</th>
                      <th className="py-3.5 px-3">Status control</th>
                      <th className="py-3.5 px-3">Alert</th>
                      <th className="py-3.5 pl-3 pr-5 text-right">Map</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3ECEC] text-sm">
                    {sortedFiltered.map(({ report, priorityScore }) => {
                      const cat = CATEGORY_MAP[report.category];
                      const sev = SEVERITY_META[report.severity];
                      const isOwner = Boolean(user && report.reporterId === user.uid);
                      const isSelectedPreview = previewEntry?.report.id === report.id;

                      return (
                        <tr
                          key={report.id}
                          className={`transition-colors ${
                            isSelectedPreview ? 'bg-[#EBF4F4]/70' : 'hover:bg-[#F3F8F8]'
                          }`}
                        >
                          <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                            <span className="tabular-nums text-base font-bold text-slate-900">
                              {priorityScore}
                            </span>
                            <span className="text-xs text-slate-500"> / 100</span>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span>{report.issueType}</span>
                              {report.isSeeded && (
                                <span className="text-[11px] font-medium text-slate-600 bg-[#EDF4F4] border border-[#D7E3E4] px-1.5 rounded">
                                  Sample
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span style={{ color: cat.fillColor }} className="font-medium inline-flex items-center gap-1">
                                <CategoryIcon category={report.category} className="w-3 h-3" />
                                {cat.shortLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{report.areaLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatRelativeTime(getOccurrenceMs(report))}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg border ${sev.badgeClass}`}>
                              {sev.label}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="space-y-1">
                              <select
                                aria-label={`Status for ${report.issueType} in ${report.areaLabel}`}
                                disabled={busyId === report.id}
                                value={report.status}
                                onChange={(e) => void handleChange(report, e.target.value as ReportStatus)}
                                className="civic-input rounded-lg h-10 px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {STATUS_LIST.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.label}
                                  </option>
                                ))}
                              </select>
                              <div className="text-[11px] text-slate-500">
                                {isOwner ? 'Saves live' : 'Demo preview'}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setPreviewReportId(report.id)}
                              className={`min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                                isSelectedPreview
                                  ? 'bg-[#0E8587] text-white'
                                  : 'text-[#0B6D6F] hover:bg-[#EBF4F4]'
                              }`}
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>Preview</span>
                            </button>
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onLocateReport(report)}
                              className="min-h-[38px] px-2 inline-flex items-center gap-1 text-xs font-semibold text-[#0E8587] hover:text-[#0B6D6F] cursor-pointer"
                            >
                              <span>Locate</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden space-y-3">
                {sortedFiltered.map(({ report, priorityScore }) => {
                  const sev = SEVERITY_META[report.severity];
                  const isOwner = Boolean(user && report.reporterId === user.uid);
                  return (
                    <div key={report.id} className="civic-card rounded-2xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900">{report.issueType}</div>
                          <div className="text-xs text-slate-500 mt-0.5">{report.areaLabel}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="tabular-nums text-lg font-bold text-slate-900 leading-none">
                            P{priorityScore}
                          </div>
                          <span className={`inline-block mt-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${sev.badgeClass}`}>
                            {sev.label}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Status for ${report.issueType}`}
                          disabled={busyId === report.id}
                          value={report.status}
                          onChange={(e) => void handleChange(report, e.target.value as ReportStatus)}
                          className="civic-input flex-1 h-11 px-3 rounded-xl text-sm font-medium"
                        >
                          {STATUS_LIST.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setPreviewReportId(report.id)}
                          className="civic-btn-secondary h-11 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Mail className="w-4 h-4 text-[#0E8587]" />
                          <span>Alert</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-[#E3ECEC]">
                        <span>{isOwner ? 'Saves to database' : 'Local demo preview'}</span>
                        <button
                          type="button"
                          onClick={() => onLocateReport(report)}
                          className="min-h-[36px] inline-flex items-center gap-1 font-semibold text-[#0E8587] cursor-pointer"
                        >
                          <span>Locate on map</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Simulated Email Alert Preview Panel */}
        <aside className="xl:col-span-4 civic-card rounded-2xl overflow-hidden xl:sticky xl:top-20">
          <div className="px-5 py-4 border-b border-[#D7E3E4] bg-[#F8FBFB] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0E8587]" />
              <h2 className="text-sm font-bold text-slate-900">Email alert preview</h2>
            </div>
            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-[#E6F4F4] text-[#0B6D6F] border border-[#B4DCDA]">
              Simulated
            </span>
          </div>

          {!previewEntry ? (
            <div className="p-6 text-sm text-slate-500 text-center">
              Select any report in the queue to preview the department alert email.
            </div>
          ) : (
            (() => {
              const { report, zone, priorityScore } = previewEntry;
              const dept = DEPARTMENT_EMAIL[report.category];
              const sev = SEVERITY_META[report.severity];
              const st = STATUS_META[report.status];
              return (
                <div className="p-5 space-y-4 text-sm">
                  <div className="space-y-2 pb-4 border-b border-[#E3ECEC] text-xs">
                    <div className="flex gap-2">
                      <span className="text-slate-500 w-16 shrink-0">To</span>
                      <span className="font-medium text-slate-900 break-all">
                        {dept.team} &lt;{dept.email}&gt;
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-slate-500 w-16 shrink-0">Subject</span>
                      <span className="font-semibold text-slate-900">
                        [{sev.label}] {report.issueType} — {report.areaLabel} (Priority {priorityScore}/100)
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-slate-500 w-16 shrink-0">Status</span>
                      <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${st.badgeClass}`}>
                        {st.label}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3 text-slate-700 leading-relaxed">
                    <p>Hello {dept.team},</p>
                    <p>
                      A <strong>{sev.label.toLowerCase()}</strong> severity infrastructure issue has been logged in{' '}
                      <strong>{report.areaLabel}</strong> with a priority score of{' '}
                      <strong className="tabular-nums">{priorityScore}/100</strong>.
                    </p>

                    <div className="p-3.5 rounded-xl bg-[#F3F8F8] border border-[#D7E3E4] space-y-1.5 text-xs">
                      <div>
                        <span className="text-slate-500">Issue: </span>
                        <span className="font-semibold text-slate-900">{report.issueType}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Coordinates: </span>
                        <span className="font-medium text-slate-900 tabular-nums">
                          {formatCoords(report.lat, report.lng)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Reports in cluster: </span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {zone ? `${zone.reportCount} (${zone.totalConfirmations} Me too)` : `1 (${report.confirmedCount} Me too)`}
                        </span>
                      </div>
                      {zone && (
                        <div>
                          <span className="text-slate-500">Score reason: </span>
                          <span className="text-slate-700">{zone.priority.explanation}</span>
                        </div>
                      )}
                    </div>

                    {report.description && (
                      <p className="text-xs text-slate-600">
                        <strong className="text-slate-800">Resident note:</strong> {report.description}
                      </p>
                    )}

                    <p className="text-xs text-slate-500 pt-2 border-t border-[#E3ECEC]">
                      Simulated preview only — no email is actually sent from this app.
                    </p>
                  </div>
                </div>
              );
            })()
          )}
        </aside>
      </div>
    </div>
  );
}
