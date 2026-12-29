import type { DeadZoneReport } from '../types';

export function formatRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'yesterday';
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatDuration(mins: number): string {
  if (!mins || mins <= 0) return '—';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) return `${hrs}h`;
  return `${hrs}h ${rem}m`;
}

export function formatCadence(avgGapHours: number | null): string {
  if (avgGapHours === null) return 'Single incident';
  if (avgGapHours < 2) return 'Every < 2 hrs';
  if (avgGapHours < 24) return `Every ${Math.round(avgGapHours)} hrs`;
  const days = avgGapHours / 24;
  return `Every ${days.toFixed(1)} days`;
}

export function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12:00 AM';
  if (h === 12) return '12:00 PM';
  return h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`;
}

export function exportReportsToCsv(reports: DeadZoneReport[]): void {
  const headers = [
    'ID',
    'Category',
    'Issue Type',
    'Area',
    'Latitude',
    'Longitude',
    'Severity',
    'Status',
    'Duration (mins)',
    'Confirmations',
    'Occurred At',
    'Description',
  ];

  const escape = (val: string | number) => {
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = reports.map((r) =>
    [
      r.id,
      r.category,
      r.issueType,
      r.areaLabel,
      r.lat.toFixed(6),
      r.lng.toFixed(6),
      r.severity,
      r.status,
      r.durationMins,
      r.confirmedCount,
      r.occurredAt,
      r.description,
    ]
      .map(escape)
      .join(',')
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `gullyreport-reports-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
