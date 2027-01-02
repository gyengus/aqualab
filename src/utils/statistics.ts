import {
  AquariumRecord,
  PARAMETER_META,
  ParamKey,
  PrimaryParamKey,
} from '../data/aquariumData';

export interface ParamStats {
  key: ParamKey;
  count: number;
  totalRows: number;
  completeness: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
  q1: number | null;
  q3: number | null;
  stdDev: number | null;
  latest: number | null;
  latestRaw: string | null;
  latestDate: string | null;
  previous: number | null;
  delta: number | null;
  inTargetCount: number;
  inTargetPct: number | null;
}

export interface RegressionResult {
  n: number;
  r: number | null;
  rSquared: number | null;
  slope: number | null;
  intercept: number | null;
  minX: number;
  maxX: number;
}

export interface HistogramBin {
  label: string;
  start: number;
  end: number;
  count: number;
  preRefactorCount: number;
  postRefactorCount: number;
}

export function getParamNumeric(
  record: AquariumRecord,
  key: ParamKey
): number | null {
  return record[key];
}

export function getParamDisplay(
  record: AquariumRecord,
  key: ParamKey
): string {
  if (key in record.raw) {
    const cell = record.raw[key as PrimaryParamKey];
    if (cell.raw) return cell.raw;
    return '—';
  }
  const val = record[key];
  if (val === null) return '—';
  const meta = PARAMETER_META[key];
  return val.toFixed(meta.decimals);
}

export function formatNumber(val: number | null, decimals = 2): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (decimals === 0) return Math.round(val).toString();
  // Trim trailing zeros only if integer-like? Keep uniform decimals for tabular alignment
  return val.toFixed(decimals);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function computeParamStats(
  records: AquariumRecord[],
  key: ParamKey
): ParamStats {
  const validEntries: { val: number; date: string; raw: string }[] = [];
  for (const r of records) {
    const val = getParamNumeric(r, key);
    if (val !== null && Number.isFinite(val)) {
      validEntries.push({
        val,
        date: r.date,
        raw: getParamDisplay(r, key),
      });
    }
  }

  const count = validEntries.length;
  const totalRows = records.length;
  const completeness = totalRows > 0 ? (count / totalRows) * 100 : 0;

  if (count === 0) {
    return {
      key,
      count: 0,
      totalRows,
      completeness: 0,
      min: null,
      max: null,
      mean: null,
      median: null,
      q1: null,
      q3: null,
      stdDev: null,
      latest: null,
      latestRaw: null,
      latestDate: null,
      previous: null,
      delta: null,
      inTargetCount: 0,
      inTargetPct: null,
    };
  }

  const values = validEntries.map((e) => e.val);
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((acc, v) => acc + v, 0);
  const mean = sum / count;
  let stdDev: number | null = null;
  if (count >= 2) {
    const variance =
      values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (count - 1);
    stdDev = Math.sqrt(variance);
  }

  const latestEntry = validEntries[validEntries.length - 1];
  const prevEntry =
    validEntries.length >= 2 ? validEntries[validEntries.length - 2] : null;

  const meta = PARAMETER_META[key];
  let inTargetCount = 0;
  let inTargetPct: number | null = null;
  if (meta.targetMin !== undefined && meta.targetMax !== undefined) {
    inTargetCount = values.filter(
      (v) => v >= meta.targetMin! && v <= meta.targetMax!
    ).length;
    inTargetPct = (inTargetCount / count) * 100;
  }

  return {
    key,
    count,
    totalRows,
    completeness,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean,
    median: percentile(sorted, 0.5),
    q1: percentile(sorted, 0.25),
    q3: percentile(sorted, 0.75),
    stdDev,
    latest: latestEntry.val,
    latestRaw: latestEntry.raw,
    latestDate: latestEntry.date,
    previous: prevEntry ? prevEntry.val : null,
    delta: prevEntry ? latestEntry.val - prevEntry.val : null,
    inTargetCount,
    inTargetPct,
  };
}

export function computeCorrelation(
  records: AquariumRecord[],
  keyX: ParamKey,
  keyY: ParamKey
): RegressionResult {
  const pairs: { x: number; y: number }[] = [];
  for (const r of records) {
    const x = getParamNumeric(r, keyX);
    const y = getParamNumeric(r, keyY);
    if (x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y)) {
      pairs.push({ x, y });
    }
  }

  const n = pairs.length;
  if (n < 2) {
    return {
      n,
      r: null,
      rSquared: null,
      slope: null,
      intercept: null,
      minX: pairs[0]?.x ?? 0,
      maxX: pairs[0]?.x ?? 0,
    };
  }

  let sumX = 0;
  let sumY = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const p of pairs) {
    sumX += p.x;
    sumY += p.y;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }

  const meanX = sumX / n;
  const meanY = sumY / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (const p of pairs) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }

  if (varX === 0 || varY === 0) {
    return {
      n,
      r: null,
      rSquared: null,
      slope: null,
      intercept: null,
      minX,
      maxX,
    };
  }

  const r = cov / Math.sqrt(varX * varY);
  const slope = cov / varX;
  const intercept = meanY - slope * meanX;

  return {
    n,
    r,
    rSquared: r * r,
    slope,
    intercept,
    minX,
    maxX,
  };
}

export function computeHistogram(
  records: AquariumRecord[],
  key: ParamKey,
  binCount = 8
): HistogramBin[] {
  const entries = records
    .map((r) => ({ val: getParamNumeric(r, key), era: r.era }))
    .filter((e): e is { val: number; era: AquariumRecord['era'] } => e.val !== null);

  if (entries.length === 0) return [];

  const uniqueVals = Array.from(new Set(entries.map((e) => e.val))).sort(
    (a, b) => a - b
  );
  const meta = PARAMETER_META[key];

  // If discrete with <= 10 unique values (like KH, GH, Fe, NO3, PO4), bin by exact discrete value!
  if (uniqueVals.length <= 10) {
    const counts = new Map<
      number,
      { count: number; pre: number; post: number }
    >();
    for (const u of uniqueVals) {
      counts.set(u, { count: 0, pre: 0, post: 0 });
    }
    for (const e of entries) {
      const bucket = counts.get(e.val)!;
      bucket.count++;
      if (e.era === 'pre-refactor') {
        bucket.pre++;
      } else {
        bucket.post++;
      }
    }
    return uniqueVals.map((u) => {
      const bucket = counts.get(u)!;
      return {
        label: u.toFixed(meta.decimals).replace(/\.0+$/, ''),
        start: u,
        end: u,
        count: bucket.count,
        preRefactorCount: bucket.pre,
        postRefactorCount: bucket.post,
      };
    });
  }

  const min = uniqueVals[0];
  const max = uniqueVals[uniqueVals.length - 1];
  const span = max - min || 1;
  const step = span / binCount;

  const bins: HistogramBin[] = Array.from({ length: binCount }, (_, i) => {
    const start = min + i * step;
    const end = i === binCount - 1 ? max : min + (i + 1) * step;
    return {
      label: `${start.toFixed(meta.decimals)}–${end.toFixed(meta.decimals)}`,
      start,
      end,
      count: 0,
      preRefactorCount: 0,
      postRefactorCount: 0,
    };
  });

  for (const e of entries) {
    const rawIdx = Math.floor((e.val - min) / step);
    const idx = Math.min(binCount - 1, Math.max(0, rawIdx));
    const bin = bins[idx];
    bin.count++;
    if (e.era === 'pre-refactor') {
      bin.preRefactorCount++;
    } else {
      bin.postRefactorCount++;
    }
  }

  return bins;
}

export interface MonthlyBucket {
  monthKey: string; // YYYY-MM
  label: string; // e.g., Nov '24
  count: number;
  averages: Record<ParamKey, number | null>;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${MONTH_NAMES[m - 1]} ${d}, ${y}`;
}

export function formatAxisDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${MONTH_NAMES[m - 1]} ${String(y).slice(2)}`;
}

export function computeMonthlyBuckets(
  records: AquariumRecord[],
  keys: ParamKey[]
): MonthlyBucket[] {
  const map = new Map<string, AquariumRecord[]>();
  for (const r of records) {
    const arr = map.get(r.monthKey) ?? [];
    arr.push(r);
    map.set(r.monthKey, arr);
  }

  const sortedMonths = Array.from(map.keys()).sort();
  return sortedMonths.map((monthKey) => {
    const items = map.get(monthKey)!;
    const [y, m] = monthKey.split('-').map(Number);
    const label = `${MONTH_NAMES[(m ?? 1) - 1]} '${String(y).slice(2)}`;
    const averages = {} as Record<ParamKey, number | null>;
    for (const k of keys) {
      const vals = items
        .map((r) => getParamNumeric(r, k))
        .filter((v): v is number => v !== null && Number.isFinite(v));
      averages[k] =
        vals.length > 0
          ? vals.reduce((a, b) => a + b, 0) / vals.length
          : null;
    }
    return {
      monthKey,
      label,
      count: items.length,
      averages,
    };
  });
}

export function computeRollingAverage(
  records: AquariumRecord[],
  key: ParamKey,
  windowSize = 4
): (number | null)[] {
  const validWindow: number[] = [];
  return records.map((r) => {
    const val = getParamNumeric(r, key);
    if (val === null) return null;
    validWindow.push(val);
    if (validWindow.length > windowSize) {
      validWindow.shift();
    }
    const avg =
      validWindow.reduce((sum, v) => sum + v, 0) / validWindow.length;
    return Math.round(avg * 1000) / 1000;
  });
}
