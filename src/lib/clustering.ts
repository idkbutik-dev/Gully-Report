import type {
  DeadZoneCluster,
  DeadZoneReport,
  DraftMatchPreview,
  MultiFailureArea,
  PatternAlert,
  PatternAlertType,
  PriorityBreakdown,
  ReportSeverity,
  ReportStatus,
  ServiceCategory,
  SimilarOpenIncident,
  ZoneLevel,
  ZoneTrend,
} from '../types';
import { CATEGORY_MAP, SEVERITY_META } from './constants';

const EARTH_RADIUS_M = 6371000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function getOccurrenceMs(report: DeadZoneReport): number {
  const parsed = Date.parse(report.occurredAt);
  if (!Number.isNaN(parsed)) return parsed;
  return report.createdAtMs || Date.now();
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatHourShort(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function computePeakWindow(hourlySeries: number[]): { label: string; peakHour: number } {
  let bestStart = 0;
  let bestSum = -1;
  for (let h = 0; h < 24; h++) {
    const sum =
      hourlySeries[h] + hourlySeries[(h + 1) % 24] + hourlySeries[(h + 2) % 24];
    if (sum > bestSum) {
      bestSum = sum;
      bestStart = h;
    }
  }
  return {
    label: `${formatHourShort(bestStart)}–${formatHourShort(bestStart + 3)}`,
    peakHour: bestStart,
  };
}

function severityRank(sev: ReportSeverity): number {
  if (sev === 'critical') return 4;
  if (sev === 'high') return 3;
  if (sev === 'medium') return 2;
  return 1;
}

function computeMaxSeverity(reports: DeadZoneReport[]): ReportSeverity {
  let best: ReportSeverity = 'low';
  for (const r of reports) {
    if (severityRank(r.severity) > severityRank(best)) best = r.severity;
  }
  return best;
}

function computeIncidentStatus(reports: DeadZoneReport[]): ReportStatus {
  if (reports.some((r) => r.status === 'in_progress')) return 'in_progress';
  if (reports.some((r) => r.status === 'reported')) return 'reported';
  return 'resolved';
}

function computeLevel(
  reportCount: number,
  activeWeeksLast8: number,
  maxSeverity: ReportSeverity
): ZoneLevel {
  if (maxSeverity === 'critical' || reportCount >= 5) return 'critical';
  if (activeWeeksLast8 >= 3 || reportCount >= 3) return 'recurring';
  if (reportCount >= 2) return 'emerging';
  return 'isolated';
}

function getIsoWeekKey(ms: number): string {
  const d = new Date(ms);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function computePriorityScore(
  maxSeverity: ReportSeverity,
  reportCount: number,
  totalConfirmations: number,
  unresolvedReports: DeadZoneReport[],
  nowMs: number
): PriorityBreakdown {
  const severityPts = SEVERITY_META[maxSeverity].points;
  const volumePts = Math.min(35, reportCount * 6 + totalConfirmations * 2);

  if (unresolvedReports.length === 0) {
    const score = Math.min(20, Math.round((severityPts + volumePts) * 0.25));
    return {
      score,
      severityPts,
      volumePts,
      agePts: 0,
      daysUnresolved: 0,
      explanation: `Resolved · ${SEVERITY_META[maxSeverity].label} severity, ${reportCount} report${reportCount === 1 ? '' : 's'}`,
    };
  }

  const oldestOpenMs = unresolvedReports.reduce(
    (min, r) => Math.min(min, getOccurrenceMs(r)),
    nowMs
  );
  const daysUnresolved = Math.max(
    0,
    Math.floor((nowMs - oldestOpenMs) / DAY_MS)
  );
  const agePts = Math.min(25, Math.round(daysUnresolved * 2.5));
  const score = Math.min(100, severityPts + volumePts + agePts);

  const countLabel =
    totalConfirmations > 0
      ? `${reportCount} report${reportCount === 1 ? '' : 's'}, ${totalConfirmations} Me too`
      : `${reportCount} report${reportCount === 1 ? '' : 's'}`;

  return {
    score,
    severityPts,
    volumePts,
    agePts,
    daysUnresolved,
    explanation: `${SEVERITY_META[maxSeverity].label} (+${severityPts}) · ${countLabel} (+${volumePts}) · ${daysUnresolved}d open (+${agePts})`,
  };
}

function computeTrendFrom30d(last30d: number, prev30d: number): ZoneTrend {
  if (last30d >= 2 && last30d > prev30d && (prev30d === 0 || last30d / prev30d >= 1.25)) {
    return 'worsening';
  }
  if (prev30d >= 2 && prev30d > last30d && (last30d === 0 || prev30d / last30d >= 1.25)) {
    return 'improving';
  }
  return 'steady';
}

function formatCadenceShort(avgGapHours: number | null): string {
  if (avgGapHours === null) return '';
  if (avgGapHours < 24) return `every ~${Math.max(1, Math.round(avgGapHours))}h`;
  return `every ~${(avgGapHours / 24).toFixed(1)}d`;
}

function buildZone(
  group: DeadZoneReport[],
  allReports: DeadZoneReport[],
  index: number,
  nowMs: number
): DeadZoneCluster {
  const category = group[0].category;
  const latSum = group.reduce((sum, r) => sum + r.lat, 0);
  const lngSum = group.reduce((sum, r) => sum + r.lng, 0);
  const centroid = {
    lat: latSum / group.length,
    lng: lngSum / group.length,
  };

  let maxDist = 0;
  for (const r of group) {
    const d = distanceMeters(centroid.lat, centroid.lng, r.lat, r.lng);
    if (d > maxDist) maxDist = d;
  }
  const radiusMeters = Math.round(Math.min(900, Math.max(180, maxDist + 100)));

  const sortedByTime = [...group].sort((a, b) => getOccurrenceMs(a) - getOccurrenceMs(b));
  const times = sortedByTime.map((r) => getOccurrenceMs(r));
  const firstReportedAtMs = times[0];
  const lastReportedAtMs = times[times.length - 1];
  const spanDays = Math.max(1, Math.ceil((lastReportedAtMs - firstReportedAtMs) / DAY_MS));

  const uniqueDaySet = new Set(
    sortedByTime.map((r) => new Date(getOccurrenceMs(r)).toISOString().slice(0, 10))
  );
  const activeDays = uniqueDaySet.size;
  const uniqueReporters = new Set(group.map((r) => r.reporterId)).size;

  let avgGapHours: number | null = null;
  if (times.length >= 2) {
    let gapSum = 0;
    for (let i = 1; i < times.length; i++) {
      gapSum += Math.max(0.5, (times[i] - times[i - 1]) / (1000 * 60 * 60));
    }
    avgGapHours = gapSum / (times.length - 1);
  }

  const hourlySeries = new Array(24).fill(0);
  for (const r of group) {
    const h = Math.min(23, Math.max(0, Math.round(r.timeOfDayHour)));
    hourlySeries[h] += 1;
  }
  const peak = computePeakWindow(hourlySeries);

  const dailySeries = new Array(14).fill(0);
  for (const r of group) {
    const ageDays = Math.floor((nowMs - getOccurrenceMs(r)) / DAY_MS);
    if (ageDays >= 0 && ageDays < 14) {
      dailySeries[13 - ageDays] += 1;
    }
  }

  const issueCounts: Record<string, number> = {};
  const areaCounts: Record<string, number> = {};
  let reportedCount = 0;
  let inProgressCount = 0;
  let resolvedCount = 0;
  let totalConfirmations = 0;
  let durationSum = 0;
  let durationCount = 0;
  let hasSeededReports = false;
  const unresolvedReports: DeadZoneReport[] = [];

  for (const r of group) {
    issueCounts[r.issueType] = (issueCounts[r.issueType] || 0) + 1;
    areaCounts[r.areaLabel] = (areaCounts[r.areaLabel] || 0) + 1;
    if (r.status === 'resolved') {
      resolvedCount += 1;
    } else if (r.status === 'in_progress') {
      inProgressCount += 1;
      unresolvedReports.push(r);
    } else {
      reportedCount += 1;
      unresolvedReports.push(r);
    }
    totalConfirmations += r.confirmedCount || 0;
    if (r.isSeeded) hasSeededReports = true;
    if (r.durationMins > 0) {
      durationSum += r.durationMins;
      durationCount += 1;
    }
  }

  const openCount = reportedCount + inProgressCount;
  const issueBreakdown = Object.entries(issueCounts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  const areaLabel =
    Object.entries(areaCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unlabeled sector';
  const dominantIssueType = issueBreakdown[0]?.label || CATEGORY_MAP[category].label;
  const dominantIssueNorm = normalizeText(dominantIssueType);
  const areaNorm = normalizeText(areaLabel);

  // Layer 2: Pattern analysis across ALL loaded reports (90-day history)
  const eightWeeksAgoMs = nowMs - 8 * WEEK_MS;
  const weeksSet = new Set<string>();
  let last30dCount = 0;
  let prev30dCount = 0;
  const compoundIssueSet = new Set<string>();

  for (const r of allReports) {
    const t = getOccurrenceMs(r);
    const dist = distanceMeters(centroid.lat, centroid.lng, r.lat, r.lng);
    const sameIssue = normalizeText(r.issueType) === dominantIssueNorm;
    const sameCorridor = dist <= 500 || normalizeText(r.areaLabel) === areaNorm;

    if (sameIssue && sameCorridor) {
      if (t >= eightWeeksAgoMs && t <= nowMs) {
        weeksSet.add(getIsoWeekKey(t));
      }
      const ageDays = (nowMs - t) / DAY_MS;
      if (ageDays >= 0 && ageDays < 30) {
        last30dCount += 1;
      } else if (ageDays >= 30 && ageDays < 60) {
        prev30dCount += 1;
      }
    }

    // Compound: 2+ distinct open issue types within 500 m
    if (r.status !== 'resolved' && dist <= 500) {
      compoundIssueSet.add(r.issueType);
    }
  }

  const activeWeeksLast8 = weeksSet.size;
  const trend = computeTrendFrom30d(last30dCount, prev30dCount);
  const compoundIssueTypes = Array.from(compoundIssueSet);

  const alerts: PatternAlertType[] = [];
  if (activeWeeksLast8 >= 3) alerts.push('recurring');
  if (compoundIssueTypes.length >= 2 && openCount > 0) alerts.push('compound');
  if (trend === 'worsening') alerts.push('worsening');
  if (trend === 'improving') alerts.push('improving');

  const maxSeverity = computeMaxSeverity(group);
  const status = computeIncidentStatus(group);
  const priority = computePriorityScore(
    maxSeverity,
    group.length,
    totalConfirmations,
    unresolvedReports,
    nowMs
  );
  const level = computeLevel(group.length, activeWeeksLast8, maxSeverity);
  const avgDurationMins = durationCount > 0 ? Math.round(durationSum / durationCount) : 0;

  let similaritySummary = '';
  if (group.length === 1) {
    similaritySummary = `Single "${dominantIssueType}" report. Matches within range and 7 days merge automatically here.`;
  } else {
    const spreadText = `${Math.round(maxDist)}m spread`;
    const cadenceText = formatCadenceShort(avgGapHours);
    similaritySummary = `${group.length} matching "${dominantIssueType}" reports within ${spreadText} across ${activeDays} day${activeDays === 1 ? '' : 's'}${cadenceText ? ` (${cadenceText})` : ''}. Peaks ${peak.label}.`;
  }

  const idPrefix = `${category}-${index}-${centroid.lat.toFixed(4)}-${centroid.lng.toFixed(4)}`;

  return {
    id: idPrefix,
    category,
    areaLabel,
    centroid,
    radiusMeters,
    reports: [...sortedByTime].reverse(),
    reportCount: group.length,
    reportedCount,
    inProgressCount,
    openCount,
    resolvedCount,
    uniqueReporters,
    totalConfirmations,
    activeDays,
    activeWeeksLast8,
    spanDays,
    avgGapHours,
    peakWindowLabel: peak.label,
    peakHour: peak.peakHour,
    avgDurationMins,
    dominantIssueType,
    issueBreakdown,
    level,
    trend,
    status,
    priority,
    alerts,
    compoundIssueTypes,
    lastReportedAtMs,
    firstReportedAtMs,
    last30dCount,
    prev30dCount,
    similaritySummary,
    dailySeries,
    hourlySeries,
    maxSeverity,
    hasSeededReports,
  };
}

/**
 * Layer 1: Groups reports of the SAME issue type within radiusMeters (default 200m)
 * and windowDays (default 7d) into actionable incidents ranked by Priority Score.
 * Pattern alerts (Recurring 3+/8w, Compound 500m, Worsening/Improving 30d vs prev 30d)
 * are always computed across ALL loaded reports so tightening the incident window
 * never hides long-term failure patterns.
 */
export function clusterReportsIntoZones(
  reports: DeadZoneReport[],
  radiusMeters = 200,
  windowDays = 7,
  includeResolved = true
): DeadZoneCluster[] {
  const nowMs = Date.now();
  const cutoffMs = nowMs - windowDays * DAY_MS;

  const filtered = reports.filter((r) => {
    if (!includeResolved && r.status === 'resolved') return false;
    return getOccurrenceMs(r) >= cutoffMs;
  });

  // Bucket strictly by category + normalized issueType so only matching issue types merge
  const buckets = new Map<string, DeadZoneReport[]>();
  for (const r of filtered) {
    const key = `${r.category}::${normalizeText(r.issueType)}`;
    const list = buckets.get(key);
    if (list) list.push(r);
    else buckets.set(key, [r]);
  }

  const zones: DeadZoneCluster[] = [];
  let idx = 0;

  buckets.forEach((items) => {
    const visited = new Array(items.length).fill(false);

    for (let i = 0; i < items.length; i++) {
      if (visited[i]) continue;
      const queue = [i];
      visited[i] = true;
      const group: DeadZoneReport[] = [];

      while (queue.length > 0) {
        const cur = queue.shift()!;
        const curTime = getOccurrenceMs(items[cur]);
        group.push(items[cur]);

        for (let j = 0; j < items.length; j++) {
          if (visited[j]) continue;
          const d = distanceMeters(
            items[cur].lat,
            items[cur].lng,
            items[j].lat,
            items[j].lng
          );
          if (d <= radiusMeters) {
            const dtDays = Math.abs(curTime - getOccurrenceMs(items[j])) / DAY_MS;
            // Respect 7-day merge chaining limit for tight incident grouping
            if (dtDays <= Math.max(7, windowDays)) {
              visited[j] = true;
              queue.push(j);
            }
          }
        }
      }

      zones.push(buildZone(group, reports, idx++, nowMs));
    }
  });

  // Sort primarily by Priority Score (0..100), then report count, then recency
  return zones.sort((a, b) => {
    if (b.priority.score !== a.priority.score) {
      return b.priority.score - a.priority.score;
    }
    if (b.reportCount !== a.reportCount) return b.reportCount - a.reportCount;
    return b.lastReportedAtMs - a.lastReportedAtMs;
  });
}

/**
 * Computes compound areas where 2+ distinct open issue types cluster within 500 m.
 */
export function detectMultiFailureAreas(
  reports: DeadZoneReport[],
  zones: DeadZoneCluster[],
  overlapRadiusMeters = 500
): MultiFailureArea[] {
  const openReports = reports.filter((r) => r.status !== 'resolved');
  const visited = new Array(openReports.length).fill(false);
  const multiAreas: MultiFailureArea[] = [];

  for (let i = 0; i < openReports.length; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = true;
    const group: DeadZoneReport[] = [];

    while (queue.length > 0) {
      const cur = queue.shift()!;
      group.push(openReports[cur]);
      for (let j = 0; j < openReports.length; j++) {
        if (visited[j]) continue;
        const d = distanceMeters(
          openReports[cur].lat,
          openReports[cur].lng,
          openReports[j].lat,
          openReports[j].lng
        );
        if (d <= overlapRadiusMeters) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }

    const issueTypes = Array.from(new Set(group.map((r) => r.issueType)));
    if (issueTypes.length < 2) continue;

    const categories = Array.from(new Set(group.map((r) => r.category)));
    const lat = group.reduce((s, r) => s + r.lat, 0) / group.length;
    const lng = group.reduce((s, r) => s + r.lng, 0) / group.length;

    const areaCounts: Record<string, number> = {};
    for (const r of group) {
      areaCounts[r.areaLabel] = (areaCounts[r.areaLabel] || 0) + 1;
    }
    const areaLabel =
      Object.entries(areaCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Multi-issue sector';

    const relatedZones = zones.filter(
      (z) => distanceMeters(lat, lng, z.centroid.lat, z.centroid.lng) <= overlapRadiusMeters + 150
    );

    const maxSpread = group.reduce(
      (m, r) => Math.max(m, distanceMeters(lat, lng, r.lat, r.lng)),
      220
    );

    multiAreas.push({
      id: `compound-${i}-${lat.toFixed(3)}-${lng.toFixed(3)}`,
      areaLabel,
      centroid: { lat, lng },
      categories,
      issueTypes,
      zones: relatedZones.sort((a, b) => b.priority.score - a.priority.score),
      totalReports: group.length,
      radiusMeters: Math.round(Math.min(600, Math.max(280, maxSpread + 80))),
    });
  }

  return multiAreas.sort((a, b) => {
    if (b.issueTypes.length !== a.issueTypes.length) {
      return b.issueTypes.length - a.issueTypes.length;
    }
    return b.totalReports - a.totalReports;
  });
}

/**
 * Generates the deduplicated dashboard list of Pattern Alerts computed across
 * the full 90-day report history (independent of the active 7-day incident window).
 */
export function computePatternAlerts(
  allReports: DeadZoneReport[],
  zones: DeadZoneCluster[],
  compoundAreas: MultiFailureArea[]
): PatternAlert[] {
  const nowMs = Date.now();
  const eightWeeksAgoMs = nowMs - 8 * WEEK_MS;
  const alerts: PatternAlert[] = [];

  // Group all reports by normalized (areaLabel + issueType)
  const byAreaIssue = new Map<string, DeadZoneReport[]>();
  for (const r of allReports) {
    const key = `${normalizeText(r.areaLabel)}::${normalizeText(r.issueType)}`;
    const list = byAreaIssue.get(key);
    if (list) list.push(r);
    else byAreaIssue.set(key, [r]);
  }

  byAreaIssue.forEach((items, key) => {
    const sample = items[0];
    const lat = items.reduce((s, r) => s + r.lat, 0) / items.length;
    const lng = items.reduce((s, r) => s + r.lng, 0) / items.length;
    const centroid = { lat, lng };

    const matchingZone = zones.find(
      (z) =>
        normalizeText(z.dominantIssueType) === normalizeText(sample.issueType) &&
        distanceMeters(centroid.lat, centroid.lng, z.centroid.lat, z.centroid.lng) <= 550
    );

    // 1. Recurring: 3+ separate weeks in last 8
    const weeks = new Set<string>();
    let last30d = 0;
    let prev30d = 0;

    for (const r of items) {
      const t = getOccurrenceMs(r);
      if (t >= eightWeeksAgoMs && t <= nowMs) {
        weeks.add(getIsoWeekKey(t));
      }
      const ageDays = (nowMs - t) / DAY_MS;
      if (ageDays >= 0 && ageDays < 30) last30d += 1;
      else if (ageDays >= 30 && ageDays < 60) prev30d += 1;
    }

    if (weeks.size >= 3) {
      alerts.push({
        id: `rec-${key}`,
        type: 'recurring',
        label: 'Recurring',
        areaLabel: sample.areaLabel,
        category: sample.category,
        issueType: sample.issueType,
        summary: `Reported in ${weeks.size} separate weeks out of the last 8 (${items.length} total logs).`,
        metricValue: `${weeks.size}/8 wks`,
        centroid,
        relatedZoneId: matchingZone?.id,
      });
    }

    // 2. Worsening / Improving: last 30d vs previous 30d
    const trend = computeTrendFrom30d(last30d, prev30d);
    if (trend === 'worsening') {
      alerts.push({
        id: `wor-${key}`,
        type: 'worsening',
        label: 'Worsening',
        areaLabel: sample.areaLabel,
        category: sample.category,
        issueType: sample.issueType,
        summary: `Up from ${prev30d} report${prev30d === 1 ? '' : 's'} (days 31–60) to ${last30d} in the last 30 days.`,
        metricValue: `${prev30d} → ${last30d}`,
        centroid,
        relatedZoneId: matchingZone?.id,
      });
    } else if (trend === 'improving') {
      alerts.push({
        id: `imp-${key}`,
        type: 'improving',
        label: 'Improving',
        areaLabel: sample.areaLabel,
        category: sample.category,
        issueType: sample.issueType,
        summary: `Down from ${prev30d} report${prev30d === 1 ? '' : 's'} (days 31–60) to ${last30d} in the last 30 days.`,
        metricValue: `${prev30d} → ${last30d}`,
        centroid,
        relatedZoneId: matchingZone?.id,
      });
    }
  });

  // 3. Compound: 2+ open issue types within 500 m
  compoundAreas.forEach((area) => {
    alerts.push({
      id: `cmp-${area.id}`,
      type: 'compound',
      label: 'Compound',
      areaLabel: area.areaLabel,
      category: area.categories[0],
      issueType: area.issueTypes.slice(0, 3).join(' + '),
      summary: `${area.issueTypes.length} distinct open issue types within 500m (${area.totalReports} active reports).`,
      metricValue: `${area.issueTypes.length} types`,
      centroid: area.centroid,
      relatedZoneId: area.zones[0]?.id,
    });
  });

  const typeOrder: Record<PatternAlertType, number> = {
    compound: 4,
    worsening: 3,
    recurring: 2,
    improving: 1,
  };

  return alerts.sort((a, b) => typeOrder[b.type] - typeOrder[a.type]);
}

/**
 * Finds matching open incidents nearby BEFORE submit so users can click "Me too"
 * instead of filing duplicate reports.
 */
export function previewDraftMatch(
  lat: number,
  lng: number,
  category: ServiceCategory,
  issueType: string,
  allReports: DeadZoneReport[],
  radiusMeters = 200
): DraftMatchPreview {
  const nowMs = Date.now();
  const issueNorm = normalizeText(issueType);
  const openRecentZones = clusterReportsIntoZones(allReports, radiusMeters, 30, false);

  let matchingZone: DeadZoneCluster | null = null;
  let nearestDistanceMeters: number | null = null;
  const crossServiceSet = new Set<ServiceCategory>();
  const similarOpenIncidents: SimilarOpenIncident[] = [];

  for (const zone of openRecentZones) {
    const dist = Math.round(distanceMeters(lat, lng, zone.centroid.lat, zone.centroid.lng));
    const exactIssueMatch = normalizeText(zone.dominantIssueType) === issueNorm;

    if (zone.category === category) {
      if (nearestDistanceMeters === null || dist < nearestDistanceMeters) {
        nearestDistanceMeters = dist;
      }
      if (
        exactIssueMatch &&
        dist <= radiusMeters &&
        (!matchingZone || zone.reportCount > matchingZone.reportCount)
      ) {
        matchingZone = zone;
      }
    } else if (dist <= 500) {
      crossServiceSet.add(zone.category);
    }

    // Suggest "Me too" for open same-issue within 250m OR same-category within 500m
    if ((exactIssueMatch && dist <= Math.max(250, radiusMeters)) || (zone.category === category && dist <= 500)) {
      const openReports = zone.reports.filter((r) => r.status !== 'resolved');
      const primary = openReports[0] || zone.reports[0];
      if (primary && nowMs - getOccurrenceMs(primary) <= 30 * DAY_MS) {
        similarOpenIncidents.push({
          zoneId: zone.id,
          primaryReportId: primary.id,
          category: zone.category,
          issueType: zone.dominantIssueType,
          areaLabel: zone.areaLabel,
          distanceMeters: dist,
          reportCount: zone.reportCount,
          confirmedCount: zone.totalConfirmations,
          severity: zone.maxSeverity,
          status: zone.status,
          priorityScore: zone.priority.score,
          exactIssueMatch,
        });
      }
    }
  }

  similarOpenIncidents.sort((a, b) => {
    if (a.exactIssueMatch !== b.exactIssueMatch) return a.exactIssueMatch ? -1 : 1;
    return a.distanceMeters - b.distanceMeters;
  });

  return {
    matchingZone,
    nearbySameCategoryCount: matchingZone ? matchingZone.reportCount : 0,
    nearestDistanceMeters,
    crossServiceCategories: Array.from(crossServiceSet),
    similarOpenIncidents: similarOpenIncidents.slice(0, 4),
  };
}
