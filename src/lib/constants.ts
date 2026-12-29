import type {
  PatternAlertType,
  ReportSeverity,
  ReportStatus,
  ServiceCategory,
  ZoneLevel,
} from '../types';

export interface CategoryMeta {
  id: ServiceCategory;
  label: string;
  shortLabel: string;
  color: string;
  fillColor: string;
  textColor: string;
  issueTypes: string[];
  description: string;
}

export const CATEGORY_LIST: CategoryMeta[] = [
  {
    id: 'electricity',
    label: 'Electricity',
    shortLabel: 'Power',
    color: '#0E8587',
    fillColor: '#0E8587',
    textColor: 'text-teal-700',
    issueTypes: [
      'Repeated power outage',
      'Low voltage / fluctuation',
      'Transformer trip',
      'Street phase down',
      'Frequent breaker trips',
    ],
    description: 'Outages, voltage drops, transformer trips, and recurring power cuts.',
  },
  {
    id: 'water',
    label: 'Water',
    shortLabel: 'Water',
    color: '#1A759F',
    fillColor: '#1A759F',
    textColor: 'text-sky-700',
    issueTypes: [
      'No water supply',
      'Low water pressure',
      'Discolored / murky water',
      'Pipeline leak',
      'Missed supply schedule',
    ],
    description: 'Dry taps, missed supply hours, leaks, pressure drops, and water quality issues.',
  },
  {
    id: 'internet',
    label: 'Internet',
    shortLabel: 'Internet',
    color: '#2B6CB0',
    fillColor: '#2B6CB0',
    textColor: 'text-blue-700',
    issueTypes: [
      'Mobile signal dead spot',
      'Broadband / fiber outage',
      'Frequent packet drops',
      'Extreme peak-hour slowdown',
      'Call drop corridor',
    ],
    description: 'Fiber outages, mobile dead spots, evening slowdowns, and call drops.',
  },
  {
    id: 'public_services',
    label: 'Public Services',
    shortLabel: 'Civic',
    color: '#3D5A6C',
    fillColor: '#3D5A6C',
    textColor: 'text-slate-700',
    issueTypes: [
      'Streetlights out',
      'Drainage overflow / waterlogging',
      'Uncollected waste',
      'Severe road damage',
      'Unsafe crossing / signage',
    ],
    description: 'Streetlights, storm drains, garbage collection, roads, and crossings.',
  },
];

export const CATEGORY_MAP: Record<ServiceCategory, CategoryMeta> = {
  electricity: CATEGORY_LIST[0],
  water: CATEGORY_LIST[1],
  internet: CATEGORY_LIST[2],
  public_services: CATEGORY_LIST[3],
};

// Red / Orange / Yellow / Green reserved strictly for severity and status (always with text label)
export const SEVERITY_LIST: Array<{
  id: ReportSeverity;
  label: string;
  shortLabel: string;
  textColor: string;
  badgeClass: string;
  dotColor: string;
  points: number;
}> = [
  {
    id: 'low',
    label: 'Low',
    shortLabel: 'Low',
    textColor: 'text-green-700',
    badgeClass: 'bg-green-50 text-green-800 border-green-200',
    dotColor: '#16A34A',
    points: 8,
  },
  {
    id: 'medium',
    label: 'Medium',
    shortLabel: 'Medium',
    textColor: 'text-yellow-800',
    badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-300',
    dotColor: '#CA8A04',
    points: 16,
  },
  {
    id: 'high',
    label: 'High',
    shortLabel: 'High',
    textColor: 'text-orange-700',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    dotColor: '#EA580C',
    points: 28,
  },
  {
    id: 'critical',
    label: 'Critical',
    shortLabel: 'Critical',
    textColor: 'text-red-700',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    dotColor: '#DC2626',
    points: 40,
  },
];

export const SEVERITY_META: Record<
  ReportSeverity,
  {
    label: string;
    shortLabel: string;
    textColor: string;
    badgeClass: string;
    dotColor: string;
    points: number;
  }
> = {
  low: SEVERITY_LIST[0],
  medium: SEVERITY_LIST[1],
  high: SEVERITY_LIST[2],
  critical: SEVERITY_LIST[3],
};

export const STATUS_LIST: Array<{
  id: ReportStatus;
  label: string;
  textColor: string;
  badgeClass: string;
  dotColor: string;
}> = [
  {
    id: 'reported',
    label: 'Reported',
    textColor: 'text-yellow-800',
    badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-300',
    dotColor: '#CA8A04',
  },
  {
    id: 'in_progress',
    label: 'In progress',
    textColor: 'text-orange-800',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    dotColor: '#EA580C',
  },
  {
    id: 'resolved',
    label: 'Resolved',
    textColor: 'text-green-800',
    badgeClass: 'bg-green-50 text-green-800 border-green-200',
    dotColor: '#16A34A',
  },
];

export const STATUS_META: Record<
  ReportStatus,
  { label: string; textColor: string; badgeClass: string; dotColor: string }
> = {
  reported: STATUS_LIST[0],
  in_progress: STATUS_LIST[1],
  resolved: STATUS_LIST[2],
};

export const PATTERN_ALERT_META: Record<
  PatternAlertType,
  { label: string; shortCode: string; textColor: string; badgeClass: string }
> = {
  recurring: {
    label: 'Recurring',
    shortCode: 'R',
    textColor: 'text-slate-700',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  compound: {
    label: 'Compound',
    shortCode: 'C',
    textColor: 'text-teal-800',
    badgeClass: 'bg-[#E6F4F4] text-[#0B6D6F] border-[#B4DCDA]',
  },
  worsening: {
    label: 'Worsening',
    shortCode: '↑',
    textColor: 'text-red-700',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
  },
  improving: {
    label: 'Improving',
    shortCode: '↓',
    textColor: 'text-green-700',
    badgeClass: 'bg-green-50 text-green-800 border-green-200',
  },
};

export const ZONE_LEVEL_META: Record<
  ZoneLevel,
  { label: string; shortLabel: string; textColor: string; ringColor: string }
> = {
  critical: {
    label: 'Critical incident',
    shortLabel: 'Critical',
    textColor: 'text-red-700',
    ringColor: '#DC2626',
  },
  recurring: {
    label: 'Recurring incident',
    shortLabel: 'Recurring',
    textColor: 'text-orange-700',
    ringColor: '#EA580C',
  },
  emerging: {
    label: 'Clustered incident',
    shortLabel: 'Clustered',
    textColor: 'text-teal-700',
    ringColor: '#0E8587',
  },
  isolated: {
    label: 'Single report',
    shortLabel: 'Single',
    textColor: 'text-slate-600',
    ringColor: '#64748B',
  },
};

export const RADIUS_PRESETS = [
  { value: 200, label: '200m' },
  { value: 400, label: '400m' },
  { value: 650, label: '650m' },
  { value: 1000, label: '1km' },
] as const;

export const WINDOW_PRESETS = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 60, label: '60 days' },
  { value: 90, label: '90 days' },
] as const;

export const DEFAULT_RADIUS_METERS = 200;
export const DEFAULT_WINDOW_DAYS = 7;
export const DEFAULT_MAP_CENTER = { lat: 12.9616, lng: 77.6285 };
export const DEFAULT_MAP_ZOOM = 12;
