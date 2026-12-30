import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AquariumRecord,
  PARAMETER_META,
  ParamKey,
} from '../data/aquariumData';
import {
  computeHistogram,
  computeMonthlyBuckets,
  computeParamStats,
  formatNumber,
} from '../utils/statistics';

interface DistributionsViewProps {
  allRecords: AquariumRecord[];
  filteredRecords: AquariumRecord[];
  refactorCutoffDate?: string | null;
  refactorLabel?: string | null;
  isDark: boolean;
}

const COMPARE_KEYS: ParamKey[] = ['TDS', 'pH', 'GH', 'KH', 'NO3', 'PO4', 'Fe'];
const HEATMAP_KEYS: ParamKey[] = ['TDS', 'pH', 'NO3', 'PO4', 'Fe', 'GH', 'KH'];

export const DistributionsView: React.FC<DistributionsViewProps> = ({
  allRecords,
  filteredRecords,
  refactorCutoffDate = null,
  refactorLabel = null,
  isDark,
}) => {
  const [histParam, setHistParam] = useState<ParamKey>('TDS');

  const hasRefactor = Boolean(refactorCutoffDate);
  const earlyLabel = hasRefactor ? 'Pre-Refactor' : 'Earlier Half';
  const lateLabel = hasRefactor ? 'Post-Refactor' : 'Recent Half';

  // Era split from active tank's full dataset
  const preRecords = useMemo(
    () => allRecords.filter((r) => r.era === 'pre-refactor'),
    [allRecords]
  );
  const postRecords = useMemo(
    () => allRecords.filter((r) => r.era === 'post-refactor'),
    [allRecords]
  );

  // Era comparison table & normalized radar data
  const eraComparison = useMemo(() => {
    return COMPARE_KEYS.map((key) => {
      const pre = computeParamStats(preRecords, key);
      const post = computeParamStats(postRecords, key);
      const overall = computeParamStats(allRecords, key);
      const pctChange =
        pre.mean !== null && post.mean !== null && pre.mean !== 0
          ? ((post.mean - pre.mean) / pre.mean) * 100
          : null;

      // Normalize 0..100 against overall min..max for Radar comparison
      const norm = (val: number | null) => {
        if (val === null || overall.min === null || overall.max === null) return 0;
        if (overall.max === overall.min) return 50;
        return Math.round(((val - overall.min) / (overall.max - overall.min)) * 100);
      };

      return {
        key,
        meta: PARAMETER_META[key],
        pre,
        post,
        pctChange,
        preNorm: norm(pre.mean),
        postNorm: norm(post.mean),
      };
    });
  }, [allRecords, preRecords, postRecords]);

  // Histogram + box plot stats for selected parameter
  const histStats = useMemo(
    () => computeParamStats(filteredRecords, histParam),
    [filteredRecords, histParam]
  );
  const histBins = useMemo(
    () => computeHistogram(filteredRecords, histParam, 8),
    [filteredRecords, histParam]
  );

  // Monthly heatmap buckets
  const monthlyBuckets = useMemo(
    () => computeMonthlyBuckets(filteredRecords, HEATMAP_KEYS),
    [filteredRecords]
  );

  // Global min/max per parameter for heatmap normalization
  const heatmapBounds = useMemo(() => {
    const bounds: Record<string, { min: number; max: number }> = {};
    for (const key of HEATMAP_KEYS) {
      const vals = monthlyBuckets
        .map((b) => b.averages[key])
        .filter((v): v is number => v !== null);
      bounds[key] =
        vals.length > 0
          ? { min: Math.min(...vals), max: Math.max(...vals) }
          : { min: 0, max: 1 };
    }
    return bounds;
  }, [monthlyBuckets]);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const histMeta = PARAMETER_META[histParam];

  const getMonthlyCellStyle = (key: ParamKey, val: number | null) => {
    if (val === null) {
      return {
        backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
        color: isDark ? '#475569' : '#CBD5E1',
      };
    }
    const { min, max } = heatmapBounds[key];
    const ratio = max === min ? 0.5 : (val - min) / (max - min);
    // Scientific Teal-to-Amber ramp
    if (ratio <= 0.5) {
      const t = ratio / 0.5;
      const alpha = 0.14 + t * 0.42;
      return {
        backgroundColor: isDark
          ? `rgba(20, 184, 166, ${alpha.toFixed(2)})`
          : `rgba(13, 148, 136, ${alpha.toFixed(2)})`,
        color: isDark ? '#E2E8F0' : '#0F172A',
      };
    }
    const t = (ratio - 0.5) / 0.5;
    const alpha = 0.25 + t * 0.55;
    return {
      backgroundColor: isDark
        ? `rgba(245, 158, 11, ${alpha.toFixed(2)})`
        : `rgba(217, 119, 6, ${alpha.toFixed(2)})`,
      color: t > 0.45 ? '#FFFFFF' : isDark ? '#FEF3C7' : '#0F172A',
    };
  };

  // Box-plot percentage helper
  const boxPos = (val: number | null) => {
    if (
      val === null ||
      histStats.min === null ||
      histStats.max === null ||
      histStats.max === histStats.min
    ) {
      return 50;
    }
    return ((val - histStats.min) / (histStats.max - histStats.min)) * 100;
  };

  return (
    <div className="space-y-6">
      {/* Row 1: Era Comparison */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Radar Profile */}
        <div className="xl:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {hasRefactor ? 'Before vs. After Refactor Profile' : 'Earlier vs. Recent Chemistry Profile'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Mean chemistry fingerprint normalized to each parameter&apos;s full observed min–max scale (0–100%)
            </p>
          </div>

          <div className="h-[310px] w-full mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={eraComparison} outerRadius="74%">
                <PolarGrid stroke={gridStroke} />
                <PolarAngleAxis
                  dataKey="meta.shortLabel"
                  tick={{
                    fontSize: 11,
                    fill: tickColor,
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 100]}
                  tick={false}
                  axisLine={false}
                />
                <Radar
                  name={`${earlyLabel} (n=${preRecords.length})`}
                  dataKey="preNorm"
                  stroke={isDark ? '#F59E0B' : '#D97706'}
                  fill={isDark ? '#F59E0B' : '#D97706'}
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
                <Radar
                  name={`${lateLabel} (n=${postRecords.length})`}
                  dataKey="postNorm"
                  stroke={isDark ? '#2DD4BF' : '#0D9488'}
                  fill={isDark ? '#2DD4BF' : '#0D9488'}
                  fillOpacity={0.24}
                  strokeWidth={2}
                />
                <Legend
                  wrapperStyle={{
                    fontSize: '12px',
                    paddingTop: '8px',
                  }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as (typeof eraComparison)[number];
                    if (!row) return null;
                    return (
                      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md shadow-md p-2.5 text-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.meta.shortLabel} ({row.meta.label})
                        </div>
                        <div className="mt-1 space-y-0.5 font-mono tabular-nums">
                          <div className="text-amber-700 dark:text-amber-400">
                            {earlyLabel}: {formatNumber(row.pre.mean, row.meta.decimals)}{' '}
                            {row.meta.unit}
                          </div>
                          <div className="text-teal-700 dark:text-teal-400">
                            {lateLabel}: {formatNumber(row.post.mean, row.meta.decimals)}{' '}
                            {row.meta.unit}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Era Statistical Delta Table */}
        <div className="xl:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {hasRefactor ? 'Refactor Impact Breakdown' : 'Period Shift Breakdown'}
            </h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {hasRefactor
                ? `Split at ${refactorCutoffDate}${refactorLabel ? ` (${refactorLabel})` : ''}`
                : `Chronological midpoint split (${preRecords.length} vs ${postRecords.length} logs)`}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Parameter</th>
                  <th className="py-2 px-3 font-medium text-right">{earlyLabel} Mean</th>
                  <th className="py-2 px-3 font-medium text-right">{lateLabel} Mean</th>
                  <th className="py-2 px-3 font-medium text-right">{lateLabel} Med</th>
                  <th className="py-2 px-3 font-medium text-right">Shift</th>
                  <th className="py-2 pl-3 font-medium text-right">Target %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {eraComparison.map((row) => (
                  <tr
                    key={row.key}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-2.5 pr-3">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {row.meta.shortLabel}
                      </span>
                      <span className="ml-1.5 text-slate-400 dark:text-slate-500">
                        ({row.meta.unit})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-400">
                      {formatNumber(row.pre.mean, row.meta.decimals)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right font-medium text-slate-900 dark:text-slate-100">
                      {formatNumber(row.post.mean, row.meta.decimals)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-400">
                      {formatNumber(row.post.median, row.meta.decimals)}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono tabular-nums text-right font-medium ${
                        row.pctChange === null
                          ? 'text-slate-400'
                          : row.pctChange < 0
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {row.pctChange !== null
                        ? `${row.pctChange > 0 ? '+' : ''}${row.pctChange.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 pl-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {row.post.inTargetPct !== null
                        ? `${row.post.inTargetPct.toFixed(0)}%`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Row 2: Distribution Histogram & Quartile Box Plot */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Value Distribution & Quartile Spread
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Frequency distribution stacked by refactor era with Q1–Median–Q3 interquartile range
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {COMPARE_KEYS.map((key) => {
              const active = histParam === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setHistParam(key)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {PARAMETER_META[key].shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={histBins}
                margin={{ top: 10, right: 16, left: -12, bottom: 6 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={gridStroke}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: tickColor, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: tickColor, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const bin = payload[0]?.payload;
                    if (!bin) return null;
                    return (
                      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md shadow-md p-2.5 text-xs">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {histMeta.shortLabel}: {bin.label} {histMeta.unit}
                        </div>
                        <div className="mt-1 space-y-0.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          <div>Total readings: {bin.count}</div>
                          <div className="text-amber-700 dark:text-amber-400">
                            Pre-Refactor: {bin.preRefactorCount}
                          </div>
                          <div className="text-teal-700 dark:text-teal-400">
                            Post-Refactor: {bin.postRefactorCount}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="postRefactorCount"
                  stackId="a"
                  name="Post-Refactor"
                  fill={isDark ? '#2DD4BF' : '#0D9488'}
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="preRefactorCount"
                  stackId="a"
                  name="Pre-Refactor"
                  fill={isDark ? '#F59E0B' : '#D97706'}
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Box-and-Whisker Summary Card */}
          <div className="lg:col-span-4 space-y-4">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {histMeta.label} ({histMeta.unit})
              </div>
              <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                {histStats.count} recorded observations
              </div>
            </div>

            {/* SVG Box Plot */}
            {histStats.min !== null && histStats.max !== null && (
              <div className="py-4">
                <div className="relative h-10 w-full">
                  {/* Whisker line */}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 h-0.5 bg-slate-300 dark:bg-slate-600"
                    style={{ left: '0%', right: '0%' }}
                  />
                  {/* Min & Max caps */}
                  <div className="absolute left-0 top-2 bottom-2 w-0.5 bg-slate-400 dark:bg-slate-500" />
                  <div className="absolute right-0 top-2 bottom-2 w-0.5 bg-slate-400 dark:bg-slate-500" />

                  {/* IQR Box (Q1 to Q3) */}
                  <div
                    className="absolute top-1.5 bottom-1.5 bg-teal-600/20 dark:bg-teal-400/25 border border-teal-600 dark:border-teal-400 rounded-xs"
                    style={{
                      left: `${boxPos(histStats.q1)}%`,
                      width: `${Math.max(2, boxPos(histStats.q3) - boxPos(histStats.q1))}%`,
                    }}
                  />

                  {/* Median vertical line */}
                  <div
                    className="absolute top-1 bottom-1 w-0.5 bg-slate-900 dark:bg-white"
                    style={{ left: `${boxPos(histStats.median)}%` }}
                    title={`Median: ${formatNumber(histStats.median, histMeta.decimals)}`}
                  />

                  {/* Mean diamond marker */}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-amber-600 dark:bg-amber-400 border border-white dark:border-slate-900"
                    style={{ left: `${boxPos(histStats.mean)}%` }}
                    title={`Mean: ${formatNumber(histStats.mean, histMeta.decimals)}`}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                  <span>Min {formatNumber(histStats.min, histMeta.decimals)}</span>
                  <span>Med {formatNumber(histStats.median, histMeta.decimals)}</span>
                  <span>Max {formatNumber(histStats.max, histMeta.decimals)}</span>
                </div>
              </div>
            )}

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-mono tabular-nums border-t border-slate-100 dark:border-slate-800 pt-3">
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Q1 (25%)</dt>
                <dd className="text-slate-900 dark:text-slate-100">
                  {formatNumber(histStats.q1, histMeta.decimals)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Q3 (75%)</dt>
                <dd className="text-slate-900 dark:text-slate-100">
                  {formatNumber(histStats.q3, histMeta.decimals)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Mean</dt>
                <dd className="text-slate-900 dark:text-slate-100">
                  {formatNumber(histStats.mean, histMeta.decimals)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">StdDev</dt>
                <dd className="text-slate-900 dark:text-slate-100">
                  {formatNumber(histStats.stdDev, histMeta.decimals)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Row 3: Monthly Parameter Heatmap Matrix */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Monthly Mean Chemistry Heatmap
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Color intensity scaled independently per row from lowest (teal) to highest (amber) monthly average
            </p>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
            <span>Row Min</span>
            <div
              className="w-24 h-2.5 rounded-xs border border-slate-200 dark:border-slate-700"
              style={{
                background:
                  'linear-gradient(90deg, rgba(13,148,136,0.22) 0%, rgba(13,148,136,0.58) 50%, rgba(217,119,6,0.82) 100%)',
              }}
            />
            <span>Row Max</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <table className="w-full border-separate border-spacing-1 text-[11px]">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-white dark:bg-[#111827] p-1.5 text-left font-medium text-slate-500 dark:text-slate-400 min-w-[74px]">
                  Param
                </th>
                {monthlyBuckets.map((b) => (
                  <th
                    key={b.monthKey}
                    className="p-1 text-center font-mono font-normal text-slate-500 dark:text-slate-400 whitespace-nowrap"
                    title={`${b.monthKey}: ${b.count} log entries`}
                  >
                    <div>{b.label}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-600">
                      n={b.count}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {HEATMAP_KEYS.map((key) => {
                const meta = PARAMETER_META[key];
                return (
                  <tr key={key}>
                    <th className="sticky left-0 z-10 bg-white dark:bg-[#111827] p-1.5 text-left font-mono font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {meta.shortLabel}
                    </th>
                    {monthlyBuckets.map((bucket) => {
                      const val = bucket.averages[key];
                      const style = getMonthlyCellStyle(key, val);
                      return (
                        <td
                          key={bucket.monthKey}
                          style={style}
                          title={`${bucket.label} · ${meta.shortLabel}: ${
                            val !== null
                              ? `${formatNumber(val, meta.decimals)} ${meta.unit}`
                              : 'Not measured'
                          }`}
                          className="p-1.5 text-center font-mono tabular-nums rounded-xs min-w-[46px]"
                        >
                          {val !== null ? formatNumber(val, meta.decimals) : '·'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
