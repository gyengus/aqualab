import { describe, expect, it } from 'vitest';
import type { AquariumRecord } from '../../data/aquariumData';
import {
  computeCorrelation,
  computeHistogram,
  computeMonthlyBuckets,
  computeParamStats,
  computeRollingAverage,
  formatAxisDate,
  formatNumber,
  formatShortDate,
  getParamDisplay,
} from '../statistics';

function makeRecord(overrides: Partial<AquariumRecord> = {}): AquariumRecord {
  const date = overrides.date ?? '2025-01-01';
  const emptyCell = { raw: '', value: null };
  return {
    id: `id-${date}`,
    date,
    timestamp: Date.parse(`${date}T12:00:00Z`),
    year: Number(date.slice(0, 4)),
    monthKey: date.slice(0, 7),
    era: 'pre-refactor',
    NO2: null,
    NO3: null,
    PO4: null,
    Fe: null,
    K: null,
    GH: null,
    KH: null,
    pH: null,
    TDS: null,
    NO3_PO4: null,
    CO2_EST: null,
    GH_KH: null,
    raw: {
      NO2: emptyCell,
      NO3: emptyCell,
      PO4: emptyCell,
      Fe: emptyCell,
      K: emptyCell,
      GH: emptyCell,
      KH: emptyCell,
      pH: emptyCell,
      TDS: emptyCell,
    },
    note: '',
    ...overrides,
  };
}

describe('computeParamStats', () => {
  // Verifies empty input returns null metrics and 0 completeness
  it('handles empty records safely', () => {
    const stats = computeParamStats([], 'NO3');
    expect(stats.count).toBe(0);
    expect(stats.totalRows).toBe(0);
    expect(stats.completeness).toBe(0);
    expect(stats.stdDev).toBeNull();
    expect(stats.mean).toBeNull();
    expect(stats.inTargetPct).toBeNull();
  });

  // Verifies single measurement returns stdDev: null under sample stdDev rule
  it('returns null stdDev when fewer than 2 valid measurements exist', () => {
    const records = [
      makeRecord({ date: '2025-01-01', NO3: 15 }),
      makeRecord({ date: '2025-01-08', NO3: null }),
    ];
    const stats = computeParamStats(records, 'NO3');
    expect(stats.count).toBe(1);
    expect(stats.completeness).toBe(50);
    expect(stats.mean).toBe(15);
    expect(stats.median).toBe(15);
    expect(stats.stdDev).toBeNull();
    expect(stats.previous).toBeNull();
    expect(stats.delta).toBeNull();
  });

  // Verifies sample standard deviation (N - 1), quartiles, target %, delta, and raw qualifier preservation
  it('computes sample stdDev (N-1), quartiles, target percentage, and delta', () => {
    const emptyCell = { raw: '', value: null };
    const records = [
      makeRecord({
        date: '2025-01-01',
        NO3: 10,
        raw: {
          NO2: emptyCell,
          NO3: { raw: '10', value: 10 },
          PO4: emptyCell,
          Fe: emptyCell,
          K: emptyCell,
          GH: emptyCell,
          KH: emptyCell,
          pH: emptyCell,
          TDS: emptyCell,
        },
      }),
      makeRecord({ date: '2025-01-08', NO3: 20 }),
      makeRecord({ date: '2025-01-15', NO3: 30 }),
      makeRecord({
        date: '2025-01-22',
        NO3: 20,
        raw: {
          NO2: emptyCell,
          NO3: { raw: '>20', value: 20, qualifier: '>' },
          PO4: emptyCell,
          Fe: emptyCell,
          K: emptyCell,
          GH: emptyCell,
          KH: emptyCell,
          pH: emptyCell,
          TDS: emptyCell,
        },
      }),
    ];

    const stats = computeParamStats(records, 'NO3');
    // Sample variance of [10, 20, 30, 20]: sum((x-20)^2)=200, /(4-1)=66.6667, sqrt=8.165
    expect(stats.mean).toBe(20);
    expect(stats.median).toBe(20);
    expect(stats.q1).toBe(17.5);
    expect(stats.q3).toBe(22.5);
    expect(stats.stdDev).toBeCloseTo(Math.sqrt(200 / 3), 5);
    expect(stats.min).toBe(10);
    expect(stats.max).toBe(30);
    expect(stats.latest).toBe(20);
    expect(stats.latestRaw).toBe('>20');
    expect(stats.previous).toBe(30);
    expect(stats.delta).toBe(-10);
    // NO3 target range is 10..25 -> 10, 20, 20 are in target (3/4 = 75%)
    expect(stats.inTargetCount).toBe(3);
    expect(stats.inTargetPct).toBe(75);
  });
});

describe('computeCorrelation', () => {
  // Verifies fewer than 2 valid pairs or zero variance yield null correlation
  it('returns null regression stats when insufficient pairs or zero variance', () => {
    expect(computeCorrelation([makeRecord({ NO3: 10, PO4: 1 })], 'NO3', 'PO4').r).toBeNull();
    const flat = [
      makeRecord({ date: '2025-01-01', NO3: 10, PO4: 1 }),
      makeRecord({ date: '2025-01-02', NO3: 10, PO4: 2 }),
    ];
    expect(computeCorrelation(flat, 'NO3', 'PO4').r).toBeNull();
  });

  // Verifies perfect positive and negative linear regression
  it('computes exact r, rSquared, slope, and intercept for linear data', () => {
    const pos = [
      makeRecord({ date: '2025-01-01', NO3: 10, PO4: 1 }),
      makeRecord({ date: '2025-01-02', NO3: 20, PO4: 2 }),
      makeRecord({ date: '2025-01-03', NO3: 30, PO4: 3 }),
    ];
    const res = computeCorrelation(pos, 'NO3', 'PO4');
    expect(res.n).toBe(3);
    expect(res.r).toBeCloseTo(1, 6);
    expect(res.rSquared).toBeCloseTo(1, 6);
    expect(res.slope).toBeCloseTo(0.1, 6);
    expect(res.intercept).toBeCloseTo(0, 6);
    expect(res.minX).toBe(10);
    expect(res.maxX).toBe(30);
  });
});

describe('computeHistogram', () => {
  // Verifies discrete binning when <= 10 unique values exist
  it('bins exact discrete values and tracks pre/post-refactor counts', () => {
    const records = [
      makeRecord({ KH: 3, era: 'pre-refactor' }),
      makeRecord({ KH: 3, era: 'post-refactor' }),
      makeRecord({ KH: 4, era: 'post-refactor' }),
    ];
    const bins = computeHistogram(records, 'KH');
    expect(bins).toHaveLength(2);
    expect(bins[0]).toMatchObject({
      label: '3',
      count: 2,
      preRefactorCount: 1,
      postRefactorCount: 1,
    });
    expect(bins[1]).toMatchObject({
      label: '4',
      count: 1,
      preRefactorCount: 0,
      postRefactorCount: 1,
    });
  });

  // Verifies continuous histogram binning when > 10 unique values exist
  it('creates continuous bins when more than 10 unique values exist', () => {
    const records = Array.from({ length: 12 }, (_, i) =>
      makeRecord({ date: `2025-01-${String(i + 1).padStart(2, '0')}`, TDS: 100 + i * 10 })
    );
    const bins = computeHistogram(records, 'TDS', 4);
    expect(bins).toHaveLength(4);
    expect(bins.reduce((sum, b) => sum + b.count, 0)).toBe(12);
    expect(computeHistogram([], 'TDS')).toEqual([]);
  });
});

describe('buckets, rolling average, and formatters', () => {
  // Verifies monthly aggregation averages and chronological sorting
  it('computes sorted monthly averages ignoring nulls', () => {
    const records = [
      makeRecord({ date: '2025-03-01', pH: 6.8 }),
      makeRecord({ date: '2025-02-01', pH: 6.4 }),
      makeRecord({ date: '2025-02-15', pH: 6.8 }),
      makeRecord({ date: '2025-02-20', pH: null }),
    ];
    const buckets = computeMonthlyBuckets(records, ['pH', 'TDS']);
    expect(buckets.map((b) => b.monthKey)).toEqual(['2025-02', '2025-03']);
    expect(buckets[0].label).toBe("Feb '25");
    expect(buckets[0].averages.pH).toBeCloseTo(6.6, 5);
    expect(buckets[0].averages.TDS).toBeNull();
  });

  // Verifies rolling average skips nulls without corrupting the window
  it('computes rolling averages accurately over valid entries', () => {
    const records = [
      makeRecord({ TDS: 100 }),
      makeRecord({ TDS: null }),
      makeRecord({ TDS: 200 }),
      makeRecord({ TDS: 300 }),
    ];
    expect(computeRollingAverage(records, 'TDS', 2)).toEqual([
      100,
      null,
      150,
      250,
    ]);
  });

  // Verifies display helpers and edge cases
  it('formats numbers, dates, and derived values consistently', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(Number.NaN)).toBe('—');
    expect(formatNumber(180.6, 0)).toBe('181');
    expect(formatNumber(6.8, 2)).toBe('6.80');
    expect(formatShortDate('2025-03-02')).toBe('Mar 2, 2025');
    expect(formatShortDate('bad')).toBe('bad');
    expect(formatAxisDate('2025-03-02')).toBe('Mar 25');
    expect(formatAxisDate('bad')).toBe('bad');

    const rec = makeRecord({ CO2_EST: 22.34 });
    expect(getParamDisplay(rec, 'CO2_EST')).toBe('22.3');
    expect(getParamDisplay(rec, 'NO3_PO4')).toBe('—');
    expect(getParamDisplay(rec, 'NO3')).toBe('—');
  });
});
