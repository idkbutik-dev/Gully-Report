import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Download, MapPin, Search, ThumbsUp } from 'lucide-react';
import {
  CATEGORY_LIST,
  CATEGORY_MAP,
  SEVERITY_LIST,
  SEVERITY_META,
  STATUS_LIST,
  STATUS_META,
} from '../lib/constants';
import { exportReportsToCsv, formatDuration, formatRelativeTime } from '../lib/format';
import type {
  DeadZoneCluster,
  DeadZoneReport,
  ReportSeverity,
  ReportStatus,
  ServiceCategory,
} from '../types';
import { CategoryIcon } from './CategoryIcon';

interface ReportsViewProps {
  reports: DeadZoneReport[];
  zones: DeadZoneCluster[];
  user: User | null;
  loading: boolean;
  onLocateReport: (report: DeadZoneReport) => void;
  onConfirmReport: (reportId: string) => Promise<void>;
  onRequireSignIn: () => void;
}

export function ReportsView({
  reports,
  zones,
  user,
  loading,
  onLocateReport,
  onConfirmReport,
  onRequireSignIn,
}: ReportsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ServiceCategory | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<ReportSeverity | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<ReportStatus | 'all'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const reportToZone = useMemo(() => {
    const map: Record<string, DeadZoneCluster> = {};
    zones.forEach((z) => {
      z.reports.forEach((r) => {
        map[r.id] = z;
      });
    });
    return map;
  }, [zones]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && r.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.areaLabel.toLowerCase().includes(q) ||
        r.issueType.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        CATEGORY_MAP[r.category].label.toLowerCase().includes(q)
      );
    });
  }, [reports, search, categoryFilter, severityFilter, statusFilter]);

  const handleConfirm = async (reportId: string) => {
    if (!user) {
      onRequireSignIn();
      return;
    }
    setBusyId(reportId);
    try {
      await onConfirmReport(reportId);
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-8 w-52 bg-[#D7E3E4] rounded-lg animate-pulse" />
        <div className="civic-card rounded-2xl p-6 h-72 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Submitted reports</h1>
          <p className="text-sm text-slate-600">
            All individual reports across Bengaluru, linked to their grouped incident.
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportReportsToCsv(filtered)}
          disabled={filtered.length === 0}
          className="civic-btn-secondary min-h-[44px] px-4 text-sm rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search area, issue, or note..."
            aria-label="Search reports"
            className="w-full h-11 pl-10 pr-3 text-sm civic-input rounded-xl"
          />
        </div>

        <div className="flex items-center gap-1 p-1 civic-well rounded-xl overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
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

        <div className="flex items-center gap-1 p-1 civic-well rounded-xl overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === 'all' ? 'civic-tab-active' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All status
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

      {filtered.length === 0 ? (
        <div className="civic-card rounded-2xl px-6 py-12 text-center space-y-2">
          <p className="text-base font-semibold text-slate-900">No reports match these filters</p>
          <p className="text-sm text-slate-500">Clear filters or file a new report to add data.</p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block civic-card rounded-2xl overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[860px]">
              <thead>
                <tr className="border-b border-[#D7E3E4] text-xs font-semibold text-slate-600 bg-[#F8FBFB]">
                  <th className="py-3.5 pl-5 pr-3">Issue &amp; area</th>
                  <th className="py-3.5 px-3">Service</th>
                  <th className="py-3.5 px-3">Incident</th>
                  <th className="py-3.5 px-3">Severity</th>
                  <th className="py-3.5 px-3 text-right">Duration</th>
                  <th className="py-3.5 px-3 text-right">Me too</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 pl-3 pr-5 text-right">Reported</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3ECEC] text-sm">
                {filtered.map((report) => {
                  const cat = CATEGORY_MAP[report.category];
                  const sev = SEVERITY_META[report.severity];
                  const st = STATUS_META[report.status];
                  const parentZone = reportToZone[report.id];

                  return (
                    <tr key={report.id} className="hover:bg-[#F3F8F8] transition-colors">
                      <td className="py-3.5 pl-5 pr-3">
                        <button
                          type="button"
                          onClick={() => onLocateReport(report)}
                          className="text-left group cursor-pointer"
                        >
                          <div className="font-semibold text-slate-900 group-hover:text-[#0E8587] flex items-center gap-1.5 flex-wrap">
                            <span>{report.issueType}</span>
                            {report.isSeeded && (
                              <span className="text-[11px] font-medium text-slate-600 bg-[#EDF4F4] border border-[#D7E3E4] px-1.5 rounded">
                                Sample
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            <span>{report.areaLabel}</span>
                          </div>
                        </button>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1.5 font-medium"
                          style={{ color: cat.fillColor }}
                        >
                          <CategoryIcon category={report.category} className="w-3.5 h-3.5" />
                          {cat.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap text-slate-700">
                        {parentZone ? (
                          <button
                            type="button"
                            onClick={() => onLocateReport(report)}
                            className="hover:text-[#0E8587] cursor-pointer tabular-nums"
                          >
                            <span className="font-semibold">P{parentZone.priority.score}</span>
                            {' · '}
                            {parentZone.reportCount}r
                          </button>
                        ) : (
                          <span className="text-slate-400">Older log</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg border ${sev.badgeClass}`}>
                          {sev.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                        {formatDuration(report.durationMins)}
                      </td>
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busyId === report.id || report.status === 'resolved'}
                          onClick={() => void handleConfirm(report.id)}
                          className="min-h-[36px] px-2 rounded-lg inline-flex items-center gap-1 tabular-nums text-slate-700 hover:text-[#0E8587] hover:bg-[#EBF4F4] disabled:opacity-50 cursor-pointer"
                          title="Me too — I experienced this issue"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>{report.confirmedCount}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg border ${st.badgeClass}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right tabular-nums text-slate-500 whitespace-nowrap">
                        {formatRelativeTime(Date.parse(report.occurredAt) || report.createdAtMs)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden space-y-3">
            {filtered.map((report) => {
              const sev = SEVERITY_META[report.severity];
              const st = STATUS_META[report.status];
              return (
                <div key={report.id} className="civic-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onLocateReport(report)}
                      className="text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-sm font-bold text-slate-900">{report.issueType}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{report.areaLabel}</div>
                    </button>
                    <span className="text-xs text-slate-500 shrink-0 tabular-nums">
                      {formatRelativeTime(Date.parse(report.occurredAt) || report.createdAtMs)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 text-xs font-semibold rounded-md border ${sev.badgeClass}`}>
                      {sev.label}
                    </span>
                    <span className={`px-2 py-0.5 text-xs font-semibold rounded-md border ${st.badgeClass}`}>
                      {st.label}
                    </span>
                    <button
                      type="button"
                      disabled={busyId === report.id || report.status === 'resolved'}
                      onClick={() => void handleConfirm(report.id)}
                      className="ml-auto min-h-[38px] px-3 rounded-lg civic-btn-secondary inline-flex items-center gap-1.5 text-xs tabular-nums cursor-pointer disabled:opacity-50"
                    >
                      <ThumbsUp className="w-3.5 h-3.5 text-[#0E8587]" />
                      <span>Me too ({report.confirmedCount})</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
