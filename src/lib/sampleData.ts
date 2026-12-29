import type { ReportSeverity, ReportStatus, ServiceCategory } from '../types';

export interface SampleReportSeed {
  lat: number;
  lng: number;
  category: ServiceCategory;
  issueType: string;
  description: string;
  areaLabel: string;
  severity: ReportSeverity;
  status: ReportStatus;
  hour: number;
  durationMins: number;
  confirmedCount: number;
  daysAgo: number;
}

const DAY_OFFSET_JITTER = (seed: number, range: number) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  const frac = x - Math.floor(x);
  return (frac - 0.5) * range;
};

function jitterCoord(base: number, seed: number, meters: number): number {
  const deg = meters / 111320;
  return Number((base + DAY_OFFSET_JITTER(seed, deg * 2)).toFixed(6));
}

/**
 * Generates exactly 100 realistic civic failure reports across Bengaluru over
 * the last 90 days with clear, deterministic examples of:
 * - Recurring (3+ separate weeks in last 8)
 * - Compound (2+ distinct open issue types within 500m)
 * - Worsening (last 30d >> previous 30d)
 * - Improving (previous 30d >> last 30d)
 * - Active 7-day incident clusters ready on first view
 */
export function buildBengaluruSampleReports(): SampleReportSeed[] {
  const rows: SampleReportSeed[] = [];
  let seq = 1;

  const push = (
    baseLat: number,
    baseLng: number,
    spreadM: number,
    category: ServiceCategory,
    issueType: string,
    areaLabel: string,
    severity: ReportSeverity,
    status: ReportStatus,
    hour: number,
    durationMins: number,
    confirmedCount: number,
    daysAgo: number,
    description: string
  ) => {
    seq += 1;
    rows.push({
      lat: jitterCoord(baseLat, seq * 3, spreadM),
      lng: jitterCoord(baseLng, seq * 7 + 1, spreadM),
      category,
      issueType,
      description,
      areaLabel,
      severity,
      status,
      hour,
      durationMins,
      confirmedCount,
      daysAgo,
    });
  };

  // 1. Indiranagar 100ft Rd (12.9718, 77.6412)
  // RECURRING (6 separate weeks in last 8) + COMPOUND (power + transformer + pipeline leak within 250m)
  const indiranagarDays = [0, 2, 4, 9, 16, 23, 30, 38, 45, 52, 64, 78];
  indiranagarDays.forEach((d, idx) => {
    push(
      12.9718,
      77.6412,
      110,
      'electricity',
      'Repeated power outage',
      'Indiranagar 100ft Rd',
      d <= 4 ? 'critical' : idx % 2 === 0 ? 'high' : 'medium',
      d <= 4 ? 'reported' : d <= 16 ? 'in_progress' : 'resolved',
      19 + (idx % 3),
      110 + (idx % 4) * 25,
      d <= 4 ? 5 - Math.min(3, idx) : 1,
      d,
      'Evening feeder blackout near 12th Main junction disrupting shops and homes.'
    );
  });

  // Compound partner 1 in Indiranagar: Transformer trip (120m away, open)
  [1, 3, 18, 41].forEach((d, idx) => {
    push(
      12.9726,
      77.6421,
      85,
      'electricity',
      'Transformer trip',
      'Indiranagar 100ft Rd',
      d <= 3 ? 'high' : 'medium',
      d <= 3 ? 'in_progress' : 'resolved',
      20,
      90 + idx * 15,
      d <= 3 ? 2 : 0,
      d,
      'Distribution box tripped twice with visible sparking before automatic shutdown.'
    );
  });

  // Compound partner 2 in Indiranagar: Pipeline leak (170m away, open)
  [2, 5, 21].forEach((d) => {
    push(
      12.9708,
      77.6406,
      70,
      'water',
      'Pipeline leak',
      'Indiranagar 100ft Rd',
      d <= 2 ? 'high' : 'medium',
      d <= 5 ? 'reported' : 'resolved',
      8,
      360,
      d <= 2 ? 3 : 1,
      d,
      'Pressurized leak pooling near the curb and lowering supply pressure along the lane.'
    );
  });

  // 2. Koramangala 4th Block (12.9352, 77.6245)
  // COMPOUND (3 open issue types within 280m) + ACTIVE 7d critical incidents
  [0, 1, 3, 5, 13, 27].forEach((d, idx) => {
    push(
      12.9352,
      77.6245,
      115,
      'public_services',
      'Drainage overflow / waterlogging',
      'Koramangala 4th Block',
      d <= 3 ? 'critical' : 'high',
      d <= 5 ? 'reported' : 'resolved',
      18,
      210 + idx * 20,
      d <= 3 ? 4 : 1,
      d,
      'Blocked storm drain pushing ankle-deep sewage water across the intersection.'
    );
  });
  [1, 4, 15, 36].forEach((d) => {
    push(
      12.9364,
      77.6256,
      90,
      'electricity',
      'Repeated power outage',
      'Koramangala 4th Block',
      d <= 4 ? 'high' : 'medium',
      d <= 4 ? 'in_progress' : 'resolved',
      21,
      105,
      d <= 4 ? 2 : 0,
      d,
      'Sudden unscheduled cut affecting apartment blocks east of BDA complex.'
    );
  });
  [2, 6, 22].forEach((d) => {
    push(
      12.9344,
      77.6238,
      95,
      'public_services',
      'Streetlights out',
      'Koramangala 4th Block',
      'medium',
      d <= 6 ? 'reported' : 'resolved',
      20,
      600,
      d <= 2 ? 2 : 0,
      d,
      'Entire 300m stretch dark after sunset creating poor pedestrian visibility.'
    );
  });

  // 3. Bellandur Lake Rd (12.9261, 77.6762)
  // RECURRING (6 separate weeks in last 8) + COMPOUND (water + waste within 260m)
  [1, 3, 10, 17, 24, 33, 42, 49, 68, 82].forEach((d, idx) => {
    push(
      12.9261,
      77.6762,
      105,
      'water',
      'No water supply',
      'Bellandur Lake Rd',
      d <= 3 ? 'high' : 'medium',
      d <= 3 ? 'reported' : d <= 17 ? 'in_progress' : 'resolved',
      7,
      260 + (idx % 3) * 40,
      d <= 3 ? 3 : 1,
      d,
      'Scheduled morning water cycle skipped leaving ground sumps dry.'
    );
  });
  [2, 5, 19].forEach((d) => {
    push(
      12.9271,
      77.6754,
      80,
      'public_services',
      'Uncollected waste',
      'Bellandur Lake Rd',
      'medium',
      d <= 5 ? 'reported' : 'resolved',
      9,
      1440,
      d <= 2 ? 2 : 0,
      d,
      'Segregated waste piles uncollected past pickup window near service road.'
    );
  });

  // 4. HSR Layout Sector 2 (12.9116, 77.6473)
  // RECURRING (5 separate weeks in last 8) + COMPOUND (internet + water pressure)
  [0, 4, 11, 19, 28, 37, 46, 72].forEach((d, idx) => {
    push(
      12.9116,
      77.6473,
      100,
      'internet',
      'Broadband / fiber outage',
      'HSR Layout Sector 2',
      d <= 4 ? 'high' : 'medium',
      d <= 4 ? 'in_progress' : 'resolved',
      21 + (idx % 2),
      95 + (idx % 3) * 30,
      d <= 4 ? 3 : 1,
      d,
      'Overhead fiber line cut causing nightly disconnects across 27th Main lanes.'
    );
  });
  [1, 3, 25].forEach((d) => {
    push(
      12.9125,
      77.6481,
      85,
      'water',
      'Low water pressure',
      'HSR Layout Sector 2',
      'low',
      d <= 3 ? 'reported' : 'resolved',
      6,
      180,
      d <= 3 ? 1 : 0,
      d,
      'Trickle flow during morning supply window unable to fill overhead tanks.'
    );
  });

  // 5. Marathahalli Bridge (12.9569, 77.7011)
  // WORSENING (7 reports in last 30d vs 1 report in previous 30d!)
  [0, 1, 2, 5, 11, 18, 24, 46].forEach((d, idx) => {
    push(
      12.9569,
      77.7011,
      110,
      'public_services',
      'Drainage overflow / waterlogging',
      'Marathahalli Bridge',
      d <= 2 ? 'critical' : 'high',
      d <= 5 ? 'reported' : 'resolved',
      17 + (idx % 3),
      190,
      d <= 2 ? 4 : 1,
      d,
      'Service lane floods rapidly after short rain showers, stalling traffic.'
    );
  });

  // 6. Hebbal Flyover (13.0358, 77.5970)
  // WORSENING (6 reports in last 30d vs 2 in previous 30d!)
  [1, 3, 6, 12, 19, 27, 41, 52].forEach((d) => {
    push(
      13.0358,
      77.597,
      110,
      'electricity',
      'Low voltage / fluctuation',
      'Hebbal Flyover',
      d <= 3 ? 'high' : 'medium',
      d <= 6 ? 'reported' : 'resolved',
      19,
      85,
      d <= 3 ? 2 : 0,
      d,
      'Repeated evening voltage swings tripping home inverters and lifts.'
    );
  });

  // 7. Electronic City Phase 1 (12.8452, 77.6602)
  // WORSENING (5 reports in last 30d vs 1 in previous 30d!)
  [0, 2, 8, 16, 25, 49].forEach((d) => {
    push(
      12.8452,
      77.6602,
      115,
      'internet',
      'Mobile signal dead spot',
      'Electronic City Phase 1',
      'medium',
      d <= 2 ? 'reported' : 'resolved',
      14,
      120,
      d <= 2 ? 3 : 0,
      d,
      'Data drops completely inside ground-level corridor near toll gate.'
    );
  });

  // 8. Jayanagar 4th Block (12.9299, 77.5824)
  // IMPROVING (1 report in last 30d vs 6 in previous 30d!)
  [14, 32, 36, 40, 44, 51, 57].forEach((d) => {
    push(
      12.9299,
      77.5824,
      110,
      'public_services',
      'Streetlights out',
      'Jayanagar 4th Block',
      d <= 20 ? 'low' : 'medium',
      d <= 20 ? 'in_progress' : 'resolved',
      20,
      540,
      0,
      d,
      'Pole LED fixtures went dark after dusk; crew replaced most bulbs last month.'
    );
  });

  // 9. Rajajinagar 2nd Block (12.9982, 77.5530)
  // IMPROVING (1 report in last 30d vs 5 in previous 30d!)
  [12, 33, 39, 45, 50, 56].forEach((d) => {
    push(
      12.9982,
      77.553,
      100,
      'water',
      'Low water pressure',
      'Rajajinagar 2nd Block',
      'low',
      d <= 15 ? 'reported' : 'resolved',
      7,
      150,
      0,
      d,
      'Morning pressure improved after valve repair; occasional drop on upper floors.'
    );
  });

  // 10. Malleshwaram 8th Cross (13.0031, 77.5643)
  // IMPROVING (1 report in last 30d vs 5 in previous 30d!)
  [9, 34, 38, 43, 48, 55].forEach((d) => {
    push(
      13.0031,
      77.5643,
      105,
      'public_services',
      'Uncollected waste',
      'Malleshwaram 8th Cross',
      'low',
      d <= 10 ? 'in_progress' : 'resolved',
      8,
      720,
      0,
      d,
      'Market-side collection point cleared more reliably since route adjustment.'
    );
  });

  // 11. Whitefield ITPL Main Rd (12.9850, 77.7364)
  // RECURRING (4 separate weeks in last 8) + critical pothole cluster
  [1, 3, 12, 26, 39, 62].forEach((d) => {
    push(
      12.985,
      77.7364,
      100,
      'public_services',
      'Severe road damage',
      'Whitefield ITPL Main Rd',
      d <= 3 ? 'critical' : 'high',
      d <= 3 ? 'reported' : 'resolved',
      9,
      480,
      d <= 3 ? 3 : 1,
      d,
      'Deep crater near bus bay forcing sudden lane merges during peak commute.'
    );
  });

  // 12. BTM Layout 2nd Stage (12.9166, 77.6101)
  // Fresh recent incidents for balanced coverage to hit 100 exact reports
  [0, 2, 5, 29, 66].forEach((d, idx) => {
    push(
      12.9166,
      77.6101,
      100,
      idx < 3 ? 'water' : 'internet',
      idx < 3 ? 'Discolored / murky water' : 'Extreme peak-hour slowdown',
      'BTM Layout 2nd Stage',
      idx === 0 ? 'critical' : idx < 3 ? 'high' : 'medium',
      d <= 2 ? 'reported' : d <= 5 ? 'in_progress' : 'resolved',
      idx < 3 ? 7 : 22,
      idx < 3 ? 180 : 120,
      idx === 0 ? 4 : 1,
      d,
      idx < 3
        ? 'Brownish sediment appearing during the first 30 minutes of morning supply.'
        : 'Severe throughput drop between 9 PM and 11 PM nightly.'
    );
  });

  // Pad cleanly to exactly 100 if count differs
  const extras: Array<{
    lat: number;
    lng: number;
    cat: ServiceCategory;
    issue: string;
    area: string;
    sev: ReportSeverity;
    d: number;
    desc: string;
  }> = [
    {
      lat: 12.9784,
      lng: 77.6408,
      cat: 'public_services',
      issue: 'Unsafe crossing / signage',
      area: 'Indiranagar Metro',
      sev: 'high',
      d: 2,
      desc: 'Missing zebra markings and broken pedestrian signal near station exit.',
    },
    {
      lat: 12.9698,
      lng: 77.7499,
      cat: 'electricity',
      issue: 'Street phase down',
      area: 'Whitefield Hope Farm',
      sev: 'critical',
      d: 1,
      desc: 'One phase completely out leaving half the block without lift power.',
    },
    {
      lat: 12.9255,
      lng: 77.5938,
      cat: 'internet',
      issue: 'Call drop corridor',
      area: 'Jayanagar South End',
      sev: 'low',
      d: 4,
      desc: 'Voice calls disconnect near the flyover approach every commute.',
    },
    {
      lat: 12.9716,
      lng: 77.5946,
      cat: 'internet',
      issue: 'Frequent packet drops',
      area: 'MG Road Central',
      sev: 'medium',
      d: 3,
      desc: 'Intermittent 20–30 second drops during afternoon office hours.',
    },
    {
      lat: 12.9592,
      lng: 77.6974,
      cat: 'water',
      issue: 'Missed supply schedule',
      area: 'Marathahalli East',
      sev: 'high',
      d: 2,
      desc: 'No evening supply release for the second consecutive day.',
    },
    {
      lat: 12.9412,
      lng: 77.6218,
      cat: 'electricity',
      issue: 'Frequent breaker trips',
      area: 'Koramangala Inner Ring',
      sev: 'medium',
      d: 1,
      desc: 'Street feeder breaker trips whenever peak AC load hits after 8 PM.',
    },
    {
      lat: 12.9319,
      lng: 77.6295,
      cat: 'water',
      issue: 'Pipeline leak',
      area: 'Koramangala 4th Block',
      sev: 'medium',
      d: 4,
      desc: 'Continuous seepage from joint valve wasting water along sidewalk.',
    },
    {
      lat: 13.0285,
      lng: 77.5896,
      cat: 'public_services',
      issue: 'Severe road damage',
      area: 'Hebbal Outer Ring',
      sev: 'high',
      d: 7,
      desc: 'Cracked asphalt patch spreading wider across two-wheeler lane.',
    },
    {
      lat: 12.9102,
      lng: 77.6448,
      cat: 'electricity',
      issue: 'Repeated power outage',
      area: 'HSR Layout Sector 2',
      sev: 'high',
      d: 3,
      desc: 'Unplanned late-evening cut lasting nearly two hours.',
    },
    {
      lat: 12.9762,
      lng: 77.6033,
      cat: 'public_services',
      issue: 'Streetlights out',
      area: 'Shivajinagar Cross',
      sev: 'medium',
      d: 6,
      desc: 'Four consecutive poles unlit beside bus stop walkway.',
    },
  ];

  let ei = 0;
  while (rows.length < 100 && ei < extras.length) {
    const e = extras[ei++];
    push(e.lat, e.lng, 60, e.cat, e.issue, e.area, e.sev, 'reported', 19, 120, 1, e.d, e.desc);
  }

  return rows.slice(0, 100);
}
