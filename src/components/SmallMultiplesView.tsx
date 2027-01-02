import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AquariumRecord,
  MEASURED_SERIES_KEYS,
  PARAMETER_META,
  ParamKey,
} from '../data/aquariumData';
import {
  computeParamStats,
  formatAxisDate,
  formatNumber,
  formatShortDate,
  getParamDisplay,
} from '../utils/statistics';

interface SmallMultiplesViewProps {
  filteredRecords: AquariumRecord[];
  refactorCutoffDate?: string | null;
  isDark: boolean;
  onInspectInTrends: (key: ParamKey) => void;
}

const DERIVED_KEYS: ParamKey[] = ['NO3_PO4', 'CO2_EST', 'GH_KH'];

export const SmallMultiplesView: React.FC<SmallMultiplesViewProps> = ({
  filteredRecords,
  refactorCutoffDate = null,
  isDark,
  onInspectInTrends,
}) => {
  const [includeDerived, setIncludeDerived] = useState(true);
  const [showTargetRanges, setShowTargetRanges] = useState(true);

  const displayKeys: ParamKey[] = useMemo(
    () =>
      includeDerived
        ? [...MEASURED_SERIES_KEYS, ...DERIVED_KEYS]
        : [...MEASURED_SERIES_KEYS],
    [includeDerived]
  );

  const displayItems = useMemo(
    () =>
      displayKeys.map((key) => ({
        key,
        meta: PARAMETER_META[key],
        stat: computeParamStats(filteredRecords, key),
      })),
    [displayKeys, filteredRecords]
  );

  const refactorDate = useMemo(
    () =>
      refactorCutoffDate
        ? filteredRecords.find((r) => r.date === refactorCutoffDate)?.date ?? null
        : null,
    [filteredRecords, refactorCutoffDate]
  );

  const gridStroke = isDark ? '#1E293B' : '#F1F5F9';
  const tickColor = isDark ? '#64748B' : '#94A3B8';

  const kRecords = useMemo(
    () => filteredRecords.filter((r) => r.raw.K.raw.length > 0),
    [filteredRecords]
  );
  const kRecord = kRecords[kRecords.length - 1] ?? null;

  return (
    <div className="space-y-5">
      {/* Header controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Synchronized Parameter Small Multiples
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Hover across any panel to synchronize timestamps across all charts · Click a parameter title to open it in full time-series view
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 shrink-0">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={includeDerived}
              onChange={(e) => setIncludeDerived(e.target.checked)}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <span>Include derived chemistry</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={showTargetRanges}
              onChange={(e) => setShowTargetRanges(e.target.checked)}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <span>Target bands</span>
          </label>
        </div>
      </div>

      {/* Synchronized Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {displayItems.map(({ key, meta, stat }) => {
          const color = isDark ? meta.darkColor : meta.color;

          return (
            <div
              key={key}
              className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onInspectInTrends(key)}
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-400 transition-colors cursor-pointer text-left"
                  >
                    {meta.shortLabel}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      — {meta.label}
                    </span>
                  </button>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
                    {stat.count}/{stat.totalRows} logged ({stat.completeness.toFixed(0)}%)
                    {stat.inTargetPct !== null
                      ? ` · ${stat.inTargetPct.toFixed(0)}% in target`
                      : ''}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono font-semibold tabular-nums text-base text-slate-900 dark:text-slate-100">
                    {stat.latestRaw ?? '—'}
                    <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500 ml-1">
                      {meta.unit}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    avg {formatNumber(stat.mean, meta.decimals)}
                  </div>
                </div>
              </div>

              <div className="h-[155px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={filteredRecords}
                    syncId="aquarium-multiples"
                    margin={{ top: 6, right: 6, left: -18, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id={`sm-${key}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={color} stopOpacity={0.24} />
                        <stop offset="95%" stopColor={color} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="2 2"
                      stroke={gridStroke}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="date"
                      tickFormatter={formatAxisDate}
                      tick={{ fontSize: 10, fill: tickColor, fontFamily: 'IBM Plex Mono' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={45}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 10, fill: tickColor, fontFamily: 'IBM Plex Mono' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    {showTargetRanges &&
                      meta.targetMin !== undefined &&
                      meta.targetMax !== undefined && (
                        <ReferenceArea
                          y1={meta.targetMin}
                          y2={meta.targetMax}
                          fill={isDark ? '#14B8A6' : '#0D9488'}
                          fillOpacity={isDark ? 0.08 : 0.06}
                        />
                      )}
                    {refactorDate && (
                      <ReferenceLine
                        x={refactorDate}
                        stroke={isDark ? '#F59E0B' : '#D97706'}
                        strokeDasharray="3 3"
                        strokeOpacity={0.6}
                      />
                    )}
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const rec = payload[0]?.payload as AquariumRecord | undefined;
                        if (!rec) return null;
                        return (
                          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5 text-[11px] shadow-sm">
                            <div className="font-mono text-slate-500 dark:text-slate-400">
                              {formatShortDate(rec.date)}
                            </div>
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                              {meta.shortLabel}: {getParamDisplay(rec, key)} {meta.unit}
                            </div>
                            {rec.note && (
                              <div className="text-amber-700 dark:text-amber-400 mt-0.5">
                                {rec.note}
                              </div>
                            )}
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey={key}
                      stroke={color}
                      strokeWidth={1.75}
                      fill={`url(#sm-${key})`}
                      connectNulls
                      dot={false}
                      activeDot={{ r: 3.5, fill: color }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-4 gap-1 text-[11px] font-mono tabular-nums">
                <div>
                  <span className="block text-slate-400 dark:text-slate-500">Min</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {formatNumber(stat.min, meta.decimals)}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400 dark:text-slate-500">Med</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {formatNumber(stat.median, meta.decimals)}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400 dark:text-slate-500">Max</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {formatNumber(stat.max, meta.decimals)}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400 dark:text-slate-500">StdDev</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {formatNumber(stat.stdDev, meta.decimals)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        {/* Potassium spot check summary card */}
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              K <span className="font-normal text-slate-500 dark:text-slate-400">— Potassium</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
              {kRecords.length > 0
                ? `${kRecords.length} measurement${kRecords.length === 1 ? '' : 's'} recorded`
                : 'No measurement in filtered range'}
            </div>
          </div>

          <div className="my-6 py-4 border-y border-slate-100 dark:border-slate-800 flex items-baseline justify-between">
            <div>
              <span className="text-3xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {kRecord ? kRecord.raw.K.raw : '—'}
              </span>
              <span className="text-xs font-mono text-slate-400 dark:text-slate-500 ml-1.5">
                mg/L
              </span>
            </div>
            <div className="text-right text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {kRecord ? formatShortDate(kRecord.date) : 'No reading'}
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {kRecord
              ? 'Latest recorded potassium spot reading (typical planted aquarium target: 10–20 mg/L).'
              : 'Potassium measurements will appear here when logged in this aquarium tab.'}
          </p>
        </div>
      </div>
    </div>
  );
};
