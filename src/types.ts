export type ServiceCategory = 'electricity' | 'water' | 'internet' | 'public_services';
export type ReportSeverity = 'low' | 'medium' | 'high' | 'critical';
export type ReportStatus = 'reported' | 'in_progress' | 'resolved';
export type ZoneLevel = 'critical' | 'recurring' | 'emerging' | 'isolated';
export type ZoneTrend = 'worsening' | 'steady' | 'improving';
export type PatternAlertType = 'recurring' | 'compound' | 'worsening' | 'improving';
export type ActiveView = 'map' | 'patterns' | 'reports' | 'admin';

export const BLUEPRINT_CONSTRAINTS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  reporterLabelMin: 1,
  reporterLabelMax: 60,
  issueTypeMin: 2,
  issueTypeMax: 80,
  descriptionMax: 500,
  areaLabelMin: 2,
  areaLabelMax: 120,
  durationMax: 10080,
  maxSampleSeedCount: 120,
} as const;

export interface DeadZoneReport {
  id: string;
  reporterId: string;
  reporterLabel: string;
  category: ServiceCategory;
  issueType: string;
  description: string;
  areaLabel: string;
  lat: number;
  lng: number;
  severity: ReportSeverity;
  status: ReportStatus;
  timeOfDayHour: number;
  durationMins: number;
  confirmedCount: number;
  visibility: 'public';
  isSeeded: boolean;
  occurredAt: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface NewReportDraft {
  category: ServiceCategory;
  issueType: string;
  description: string;
  areaLabel: string;
  lat: number;
  lng: number;
  severity: ReportSeverity;
  timeOfDayHour: number;
  durationMins: number;
  occurredAt: string;
}

export interface PriorityBreakdown {
  score: number; // 0..100
  severityPts: number;
  volumePts: number;
  agePts: number;
  daysUnresolved: number;
  explanation: string;
}

export interface PatternAlert {
  id: string;
  type: PatternAlertType;
  label: string;
  areaLabel: string;
  category: ServiceCategory;
  issueType: string;
  summary: string;
  metricValue: string;
  centroid: { lat: number; lng: number };
  relatedZoneId?: string;
}

export interface DeadZoneCluster {
  id: string;
  category: ServiceCategory;
  areaLabel: string;
  centroid: { lat: number; lng: number };
  radiusMeters: number;
  reports: DeadZoneReport[];
  reportCount: number;
  reportedCount: number;
  inProgressCount: number;
  openCount: number;
  resolvedCount: number;
  uniqueReporters: number;
  totalConfirmations: number;
  activeDays: number;
  activeWeeksLast8: number;
  spanDays: number;
  avgGapHours: number | null;
  peakWindowLabel: string;
  peakHour: number;
  avgDurationMins: number;
  dominantIssueType: string;
  issueBreakdown: Array<{ label: string; count: number }>;
  level: ZoneLevel;
  trend: ZoneTrend;
  status: ReportStatus;
  priority: PriorityBreakdown;
  alerts: PatternAlertType[];
  compoundIssueTypes: string[];
  lastReportedAtMs: number;
  firstReportedAtMs: number;
  last30dCount: number;
  prev30dCount: number;
  similaritySummary: string;
  dailySeries: number[]; // 14 days (oldest -> newest)
  hourlySeries: number[]; // 24 hours (0 -> 23)
  maxSeverity: ReportSeverity;
  hasSeededReports: boolean;
}

export interface MultiFailureArea {
  id: string;
  areaLabel: string;
  centroid: { lat: number; lng: number };
  categories: ServiceCategory[];
  issueTypes: string[];
  zones: DeadZoneCluster[];
  totalReports: number;
  radiusMeters: number;
}

export interface SimilarOpenIncident {
  zoneId: string;
  primaryReportId: string;
  category: ServiceCategory;
  issueType: string;
  areaLabel: string;
  distanceMeters: number;
  reportCount: number;
  confirmedCount: number;
  severity: ReportSeverity;
  status: ReportStatus;
  priorityScore: number;
  exactIssueMatch: boolean;
}

export interface DraftMatchPreview {
  matchingZone: DeadZoneCluster | null;
  nearbySameCategoryCount: number;
  nearestDistanceMeters: number | null;
  crossServiceCategories: ServiceCategory[];
  similarOpenIncidents: SimilarOpenIncident[];
}
