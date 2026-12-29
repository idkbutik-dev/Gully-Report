interface DailyTrendBarsProps {
  series: number[];
  color: string;
  compact?: boolean;
}

export function DailyTrendBars({ series, color, compact = false }: DailyTrendBarsProps) {
  const max = Math.max(1, ...series);
  const heightClass = compact ? 'h-6' : 'h-14';

  return (
    <div
      className={`flex items-end gap-1 ${heightClass} w-full`}
      aria-label="14-day incident frequency"
      role="img"
    >
      {series.map((count, idx) => {
        const pct = count === 0 ? 10 : Math.max(20, Math.round((count / max) * 100));
        return (
          <div
            key={idx}
            title={`${13 - idx === 0 ? 'Today' : `${13 - idx}d ago`}: ${count} report${count === 1 ? '' : 's'}`}
            className="flex-1 rounded-sm"
            style={{
              height: `${pct}%`,
              backgroundColor: count === 0 ? '#E2ECEC' : color,
              opacity: count === 0 ? 1 : 0.65 + (count / max) * 0.35,
            }}
          />
        );
      })}
    </div>
  );
}

interface HourlyPeakStripProps {
  series: number[];
  color: string;
  peakHour: number;
}

export function HourlyPeakStrip({ series, color, peakHour }: HourlyPeakStripProps) {
  const max = Math.max(1, ...series);
  const isInPeakWindow = (h: number) =>
    h === peakHour || h === (peakHour + 1) % 24 || h === (peakHour + 2) % 24;

  return (
    <div className="space-y-1.5">
      <div
        className="grid gap-[2px] h-11 items-end"
        style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
        aria-label="24-hour distribution of reports"
        role="img"
      >
        {series.map((count, hour) => {
          const activePeak = isInPeakWindow(hour);
          const pct = count === 0 ? 14 : Math.max(24, Math.round((count / max) * 100));
          const label =
            hour === 0 ? '12 AM' : hour === 12 ? '12 PM' : hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
          return (
            <div
              key={hour}
              title={`${label}: ${count} report${count === 1 ? '' : 's'}`}
              className="w-full rounded-sm"
              style={{
                height: `${pct}%`,
                backgroundColor:
                  count === 0
                    ? activePeak
                      ? '#CDE7E5'
                      : '#E2ECEC'
                    : color,
                opacity: count === 0 ? 1 : activePeak ? 1 : 0.55,
              }}
            />
          );
        })}
      </div>
      <div className="flex justify-between text-xs tabular-nums text-slate-500">
        <span>12 AM</span>
        <span>6 AM</span>
        <span>12 PM</span>
        <span>6 PM</span>
        <span>12 AM</span>
      </div>
    </div>
  );
}

interface ReportTrendChartProps {
  buckets: Array<{ label: string; count: number; resolved: number }>;
}

/**
 * Clean 30-day (or multi-week) civic trend chart showing total incoming reports vs resolved.
 */
export function ReportTrendChart({ buckets }: ReportTrendChartProps) {
  const maxVal = Math.max(1, ...buckets.map((b) => Math.max(b.count, b.resolved)));
  const totalCount = buckets.reduce((s, b) => s + b.count, 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="text-sm text-slate-600 tabular-nums">
          <strong className="font-semibold text-slate-900">{totalCount}</strong> reports logged in the displayed period
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#0E8587]" aria-hidden="true" />
            <span>Reported</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#9EC9C9]" aria-hidden="true" />
            <span>Resolved</span>
          </span>
        </div>
      </div>

      <div className="flex gap-3">
        {/* Y-axis scale */}
        <div className="flex flex-col justify-between text-xs tabular-nums text-slate-500 pb-6 shrink-0 text-right w-6">
          <span>{maxVal}</span>
          <span>{Math.round(maxVal / 2)}</span>
          <span>0</span>
        </div>

        {/* Bars */}
        <div className="flex-1 min-w-0">
          <div
            className="h-44 flex items-end gap-1.5 sm:gap-2 border-b border-[#D7E3E4] pb-0.5 relative"
            style={{
              backgroundImage:
                'linear-gradient(to bottom, #EDF4F4 1px, transparent 1px), linear-gradient(to bottom, transparent calc(50% - 1px), #EDF4F4 50%, transparent calc(50% + 1px))',
            }}
            role="img"
            aria-label="Report trend over time"
          >
            {buckets.map((bucket, idx) => {
              const totalPct = bucket.count === 0 ? 0 : Math.max(4, Math.round((bucket.count / maxVal) * 100));
              const resolvedPct = bucket.resolved === 0 ? 0 : Math.max(4, Math.round((bucket.resolved / maxVal) * 100));
              return (
                <div
                  key={`${bucket.label}-${idx}`}
                  className="flex-1 h-full flex items-end justify-center gap-0.5 sm:gap-1 group relative"
                  title={`${bucket.label}: ${bucket.count} reported, ${bucket.resolved} resolved`}
                >
                  <div
                    className="flex-1 max-w-[18px] rounded-t-sm bg-[#0E8587] transition-opacity group-hover:opacity-85"
                    style={{ height: `${totalPct}%` }}
                  />
                  <div
                    className="flex-1 max-w-[18px] rounded-t-sm bg-[#9EC9C9] transition-opacity group-hover:opacity-85"
                    style={{ height: `${resolvedPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between gap-1 pt-2 text-[11px] tabular-nums text-slate-500">
            {buckets.map((bucket, idx) => {
              // Keep x-axis tidy on small screens
              const show = idx === 0 || idx === buckets.length - 1 || idx % 2 === 0;
              return (
                <span key={`${bucket.label}-lbl-${idx}`} className="flex-1 text-center truncate">
                  {show ? bucket.label : ''}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
