import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  Brush,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AquariumDataset,
  AquariumRecord,
  ALL_CHARTABLE_KEYS,
  PARAMETER_META,
  ParamKey,
} from '../data/aquariumData';
import {
  computeParamStats,
  computeRollingAverage,
  formatAxisDate,
  formatNumber,
  formatShortDate,
  getParamDisplay,
  getParamNumeric,
} from '../utils/statistics';

interface TrendsViewProps {
  dataset: AquariumDataset;
  filteredRecords: AquariumRecord[];
  isDark: boolean;
  selectedParams: ParamKey[];
  onToggleParam: (key: ParamKey) => void;
  onSelectOnlyParam: (key: ParamKey) => void;
}

type ChartType = 'line' | 'area' | 'bar' | 'step';
type ScaleMode = 'actual' | 'normalized';

const KPI_KEYS: ParamKey[] = ['TDS', 'pH', 'NO3', 'PO4', 'GH', 'Fe'];

export const TrendsView: React.FC<TrendsViewProps> = ({
  dataset,
  filteredRecords,
  isDark,
  selectedParams,
  onToggleParam,
  onSelectOnlyParam,
}) => {
  const [chartType, setChartType] = useState<ChartType>('line');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('actual');
  const [showEvents, setShowEvents] = useState(true);
  const [showTargetBand, setShowTargetBand] = useState(true);
  const [showMovingAvg, setShowMovingAvg] = useState(false);
  const [connectNulls, setConnectNulls] = useState(true);

  const kpiStats = useMemo(
    () => KPI_KEYS.map((key) => computeParamStats(filteredRecords, key)),
    [filteredRecords]
  );

  // Determine left/right Y-axis assignment when in 'actual' scale mode
  const activeParams = selectedParams.length > 0 ? selectedParams : (['TDS'] as ParamKey[]);
  const primaryParam = activeParams[0];
  const secondaryParam = activeParams.length === 2 ? activeParams[1] : null;
  const useDualAxis = scaleMode === 'actual' && activeParams.length === 2;
  const effectiveScaleMode: ScaleMode =
    activeParams.length > 2 ? 'normalized' : scaleMode;

  // Compute min/max bounds for normalization (0..100%)
  const boundsMap = useMemo(() => {
    const map: Record<string, { min: number; max: number }> = {};
    for (const key of activeParams) {
      const vals = filteredRecords
        .map((r) => getParamNumeric(r, key))
        .filter((v): v is number => v !== null);
      if (vals.length > 0) {
        map[key] = { min: Math.min(...vals), max: Math.max(...vals) };
      } else {
        map[key] = { min: 0, max: 1 };
      }
    }
    return map;
  }, [filteredRecords, activeParams]);

  // Moving average for primary param
  const primaryRolling = useMemo(
    () =>
      showMovingAvg
        ? computeRollingAverage(filteredRecords, primaryParam, 4)
        : [],
    [filteredRecords, primaryParam, showMovingAvg]
  );

  // Build chart data points
  const chartData = useMemo(() => {
    return filteredRecords.map((record, idx) => {
      const row: Record<string, unknown> = {
        date: record.date,
        note: record.note,
        era: record.era,
        _record: record,
      };

      for (const key of activeParams) {
        const val = getParamNumeric(record, key);
        if (effectiveScaleMode === 'normalized') {
          if (val === null) {
            row[key] = null;
          } else {
            const { min, max } = boundsMap[key];
            row[key] =
              max === min
                ? 50
                : Math.round(((val - min) / (max - min)) * 1000) / 10;
          }
        } else {
          row[key] = val;
        }
      }

      if (showMovingAvg && effectiveScaleMode === 'actual') {
        row._ma = primaryRolling[idx] ?? null;
      }

      return row;
    });
  }, [
    filteredRecords,
    activeParams,
    effectiveScaleMode,
    boundsMap,
    showMovingAvg,
    primaryRolling,
  ]);

  const annotatedRecords = useMemo(
    () => filteredRecords.filter((r) => r.note.trim().length > 0),
    [filteredRecords]
  );

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisTickColor = isDark ? '#94A3B8' : '#64748B';
  const primaryMeta = PARAMETER_META[primaryParam];
  const secondaryMeta = secondaryParam ? PARAMETER_META[secondaryParam] : null;

  const getColor = (key: ParamKey) =>
    isDark ? PARAMETER_META[key].darkColor : PARAMETER_META[key].color;

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section aria-label="Latest parameter readings">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {kpiStats.map((stat) => {
            const meta = PARAMETER_META[stat.key];
            const isSelected = activeParams.includes(stat.key);
            const inRange =
              stat.latest !== null &&
              meta.targetMin !== undefined &&
              meta.targetMax !== undefined
                ? stat.latest >= meta.targetMin && stat.latest <= meta.targetMax
                : null;

            return (
              <button
                key={stat.key}
                type="button"
                onClick={() => onSelectOnlyParam(stat.key)}
                className={`text-left p-4 rounded-lg border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                  isSelected
                    ? 'bg-white dark:bg-[#111827] border-teal-600 dark:border-teal-400'
                    : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                    {meta.shortLabel}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                    {stat.latestDate ? stat.latestDate.slice(5) : '—'}
                  </span>
                </div>

                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
                    {stat.latestRaw ?? '—'}
                  </span>
                  <span className="text-xs font-mono text-slate-400 dark:text-slate-500">
                    {meta.unit}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>
                    {stat.min !== null && stat.max !== null
                      ? `${formatNumber(stat.min, meta.decimals)}–${formatNumber(
                          stat.max,
                          meta.decimals
                        )}`
                      : 'No range'}
                  </span>
                  {stat.delta !== null && (
                    <span
                      className={
                        stat.delta === 0
                          ? 'text-slate-400 dark:text-slate-500'
                          : stat.delta > 0
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-teal-700 dark:text-teal-400'
                      }
                    >
                      {stat.delta > 0 ? '+' : ''}
                      {formatNumber(stat.delta, meta.decimals)}
                    </span>
                  )}
                </div>

                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {inRange === true && (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Within target
                    </span>
                  )}
                  {inRange === false && (
                    <span className="text-amber-700 dark:text-amber-400">
                      Outside target
                    </span>
                  )}
                  {inRange === null && <span>{stat.count} readings</span>}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Interactive Time-Series Chart Workbench */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
        {/* Toolbar row 1: Title + Chart Type & Scale */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Multi-Parameter Time Series
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {filteredRecords.length} log entries · Select up to 5 parameters to compare
              {activeParams.length > 2
                ? ' · Auto-normalized (0–100%) for 3+ parameters'
                : useDualAxis
                ? ` · Dual axis (${primaryMeta.shortLabel} left, ${secondaryMeta?.shortLabel} right)`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Chart type segmented control */}
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md"
              role="group"
              aria-label="Chart type"
            >
              {(
                [
                  ['line', 'Line'],
                  ['area', 'Area'],
                  ['bar', 'Bar'],
                  ['step', 'Step'],
                ] as [ChartType, string][]
              ).map(([type, label]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setChartType(type)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    chartType === type
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Scale mode toggle */}
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md"
              role="group"
              aria-label="Axis scale"
            >
              <button
                type="button"
                disabled={activeParams.length > 2}
                onClick={() => setScaleMode('actual')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeParams.length > 2
                    ? 'opacity-45 cursor-not-allowed text-slate-500'
                    : effectiveScaleMode === 'actual'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs cursor-pointer'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer'
                }`}
              >
                Actual Units
              </button>
              <button
                type="button"
                onClick={() => setScaleMode('normalized')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  effectiveScaleMode === 'normalized'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Normalized %
              </button>
            </div>
          </div>
        </div>

        {/* Toolbar row 2: Parameter toggles + Overlays */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {ALL_CHARTABLE_KEYS.map((key) => {
              const meta = PARAMETER_META[key];
              const active = activeParams.includes(key);
              const color = getColor(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onToggleParam(key)}
                  title={`${meta.label} (${meta.unit}) — ${meta.description}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={showEvents}
                onChange={(e) => setShowEvents(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>Event markers</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 select-none whitespace-nowrap ${
                activeParams.length === 1 && effectiveScaleMode === 'actual'
                  ? 'cursor-pointer'
                  : 'opacity-45 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                disabled={!(activeParams.length === 1 && effectiveScaleMode === 'actual')}
                checked={showTargetBand}
                onChange={(e) => setShowTargetBand(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>Target band</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 select-none whitespace-nowrap ${
                effectiveScaleMode === 'actual'
                  ? 'cursor-pointer'
                  : 'opacity-45 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                disabled={effectiveScaleMode !== 'actual'}
                checked={showMovingAvg}
                onChange={(e) => setShowMovingAvg(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>4-pt trendline</span>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={connectNulls}
                onChange={(e) => setConnectNulls(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>Bridge gaps</span>
            </label>
          </div>
        </div>

        {/* Main Chart Viewport */}
        {filteredRecords.length === 0 ? (
          <div className="h-[380px] flex items-center justify-center border border-dashed border-slate-200 dark:border-slate-800 rounded-md text-sm text-slate-500 dark:text-slate-400">
            No records match the active filter range.
          </div>
        ) : (
          <div className="h-[420px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 18, right: useDualAxis ? 18 : 16, left: 4, bottom: 8 }}
              >
                <defs>
                  {activeParams.map((key) => (
                    <linearGradient
                      key={key}
                      id={`grad-${key}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="5%" stopColor={getColor(key)} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={getColor(key)} stopOpacity={0.02} />
                    </linearGradient>
                  ))}
                </defs>

                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={gridStroke}
                  vertical={false}
                />

                <XAxis
                  dataKey="date"
                  tickFormatter={formatAxisDate}
                  tick={{ fontSize: 11, fill: axisTickColor, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                  minTickGap={32}
                />

                <YAxis
                  yAxisId="left"
                  domain={
                    effectiveScaleMode === 'normalized'
                      ? [0, 100]
                      : ['auto', 'auto']
                  }
                  tickFormatter={(v) =>
                    effectiveScaleMode === 'normalized' ? `${v}%` : String(v)
                  }
                  tick={{ fontSize: 11, fill: axisTickColor, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  label={{
                    value:
                      effectiveScaleMode === 'normalized'
                        ? 'Normalized (%)'
                        : `${primaryMeta.shortLabel} (${primaryMeta.unit})`,
                    angle: -90,
                    position: 'insideLeft',
                    style: {
                      fontSize: 11,
                      fill: axisTickColor,
                      fontFamily: 'IBM Plex Mono',
                      textAnchor: 'middle',
                    },
                    offset: 10,
                  }}
                />

                {useDualAxis && secondaryMeta && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={['auto', 'auto']}
                    tick={{ fontSize: 11, fill: axisTickColor, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    label={{
                      value: `${secondaryMeta.shortLabel} (${secondaryMeta.unit})`,
                      angle: 90,
                      position: 'insideRight',
                      style: {
                        fontSize: 11,
                        fill: axisTickColor,
                        fontFamily: 'IBM Plex Mono',
                        textAnchor: 'middle',
                      },
                      offset: 10,
                    }}
                  />
                )}

                {/* Optimal target band when viewing a single parameter in actual units */}
                {showTargetBand &&
                  activeParams.length === 1 &&
                  effectiveScaleMode === 'actual' &&
                  primaryMeta.targetMin !== undefined &&
                  primaryMeta.targetMax !== undefined && (
                    <ReferenceArea
                      yAxisId="left"
                      y1={primaryMeta.targetMin}
                      y2={primaryMeta.targetMax}
                      fill={isDark ? '#14B8A6' : '#0D9488'}
                      fillOpacity={isDark ? 0.09 : 0.07}
                      strokeOpacity={0}
                    />
                  )}

                {/* Event vertical reference lines */}
                {showEvents &&
                  annotatedRecords.map((rec) => (
                    <ReferenceLine
                      key={rec.id}
                      x={rec.date}
                      yAxisId="left"
                      stroke={isDark ? '#F59E0B' : '#B45309'}
                      strokeDasharray="4 4"
                      strokeWidth={1.25}
                      label={{
                        value: rec.note,
                        position: 'insideTopRight',
                        fill: isDark ? '#FBBF24' : '#92400E',
                        fontSize: 10,
                        fontFamily: 'IBM Plex Mono',
                      }}
                    />
                  ))}

                <Tooltip
                  cursor={{
                    stroke: isDark ? '#475569' : '#94A3B8',
                    strokeWidth: 1,
                    strokeDasharray: '3 3',
                  }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const rec = payload[0]?.payload?._record as AquariumRecord | undefined;
                    if (!rec) return null;

                    return (
                      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md shadow-md p-3 text-xs min-w-[210px]">
                        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-1.5 mb-2">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {formatShortDate(rec.date)}
                          </span>
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">
                            {rec.era === 'pre-refactor' ? 'Pre-refactor' : 'Post-refactor'}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          {activeParams.map((key) => {
                            const meta = PARAMETER_META[key];
                            const rawDisplay = getParamDisplay(rec, key);
                            return (
                              <div
                                key={key}
                                className="flex items-center justify-between gap-4"
                              >
                                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                  <span
                                    className="w-2 h-2 rounded-xs shrink-0"
                                    style={{ backgroundColor: getColor(key) }}
                                  />
                                  <span>{meta.shortLabel}</span>
                                </span>
                                <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                                  {rawDisplay}{' '}
                                  {rawDisplay !== '—' && rawDisplay !== '-' && (
                                    <span className="text-slate-400 dark:text-slate-500">
                                      {meta.unit}
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })}

                          {showMovingAvg &&
                            effectiveScaleMode === 'actual' &&
                            payload.find((p) => p.dataKey === '_ma')?.value !==
                              undefined && (
                              <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                                <span>4-pt avg ({primaryMeta.shortLabel})</span>
                                <span className="font-mono tabular-nums">
                                  {formatNumber(
                                    Number(
                                      payload.find((p) => p.dataKey === '_ma')
                                        ?.value
                                    ),
                                    primaryMeta.decimals
                                  )}{' '}
                                  {primaryMeta.unit}
                                </span>
                              </div>
                            )}
                        </div>

                        {rec.note && (
                          <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-amber-800 dark:text-amber-300 font-medium">
                            Note: {rec.note}
                          </div>
                        )}
                      </div>
                    );
                  }}
                />

                {activeParams.map((key, idx) => {
                  const yAxisId =
                    useDualAxis && idx === 1 ? 'right' : 'left';
                  const color = getColor(key);
                  const lineType =
                    chartType === 'step' ? 'stepAfter' : 'monotone';

                  if (chartType === 'bar') {
                    return (
                      <Bar
                        key={key}
                        yAxisId={yAxisId}
                        dataKey={key}
                        name={PARAMETER_META[key].shortLabel}
                        fill={color}
                        fillOpacity={0.82}
                        radius={[2, 2, 0, 0]}
                        maxBarSize={18}
                      />
                    );
                  }

                  if (chartType === 'area') {
                    return (
                      <Area
                        key={key}
                        yAxisId={yAxisId}
                        type={lineType}
                        dataKey={key}
                        name={PARAMETER_META[key].shortLabel}
                        stroke={color}
                        strokeWidth={2}
                        fill={`url(#grad-${key})`}
                        connectNulls={connectNulls}
                        dot={{ r: 2.5, fill: color, strokeWidth: 0 }}
                        activeDot={{ r: 5, strokeWidth: 2, stroke: isDark ? '#0B0F17' : '#FFFFFF' }}
                      />
                    );
                  }

                  return (
                    <Line
                      key={key}
                      yAxisId={yAxisId}
                      type={lineType}
                      dataKey={key}
                      name={PARAMETER_META[key].shortLabel}
                      stroke={color}
                      strokeWidth={2}
                      connectNulls={connectNulls}
                      dot={{ r: 2.5, fill: color, strokeWidth: 0 }}
                      activeDot={{ r: 5, strokeWidth: 2, stroke: isDark ? '#0B0F17' : '#FFFFFF' }}
                    />
                  );
                })}

                {showMovingAvg && effectiveScaleMode === 'actual' && (
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="_ma"
                    name={`${primaryMeta.shortLabel} (4-pt avg)`}
                    stroke={isDark ? '#E2E8F0' : '#0F172A'}
                    strokeWidth={1.75}
                    strokeDasharray="5 4"
                    dot={false}
                    connectNulls
                  />
                )}

                <Brush
                  dataKey="date"
                  height={26}
                  stroke={isDark ? '#334155' : '#CBD5E1'}
                  fill={isDark ? '#0F172A' : '#F8FAFC'}
                  tickFormatter={formatAxisDate}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Active series inline legend & statistical summary */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeParams.map((key) => {
            const meta = PARAMETER_META[key];
            const stat = computeParamStats(filteredRecords, key);
            return (
              <div
                key={key}
                className="flex items-start justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-0.5 shrink-0"
                      style={{ backgroundColor: getColor(key) }}
                    />
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {meta.shortLabel}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 truncate">
                      {meta.label}
                    </span>
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Mean {formatNumber(stat.mean, meta.decimals)} · Med{' '}
                    {formatNumber(stat.median, meta.decimals)} · σ{' '}
                    {formatNumber(stat.stdDev, meta.decimals)} {meta.unit}
                  </div>
                </div>
                {meta.targetMin !== undefined && meta.targetMax !== undefined && (
                  <div className="text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    <div>
                      Target {meta.targetMin}–{meta.targetMax}
                    </div>
                    {stat.inTargetPct !== null && (
                      <div className="text-teal-700 dark:text-teal-400">
                        {stat.inTargetPct.toFixed(0)}% in range
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Tank Specifications & Dosing Schedule Reference Strip */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tank Profile & Logged Milestones
          </h3>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <dt className="text-slate-500 dark:text-slate-400">Sheet Tab</dt>
              <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">
                {dataset.tabName}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <dt className="text-slate-500 dark:text-slate-400">Aquarium Volume</dt>
              <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {dataset.tankVolume}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <dt className="text-slate-500 dark:text-slate-400">Water Change Cadence</dt>
              <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {dataset.waterChange}
              </dd>
            </div>
            {(() => {
              const kReadings = dataset.records.filter((r) => r.raw.K.raw.length > 0);
              const latestK = kReadings[kReadings.length - 1];
              if (!latestK) return null;
              return (
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <dt className="text-slate-500 dark:text-slate-400">Latest Potassium (K)</dt>
                  <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {latestK.raw.K.raw} mg/L ({latestK.date})
                  </dd>
                </div>
              );
            })()}
          </dl>

          {annotatedRecords.length > 0 && (
            <div className="mt-3 pt-1 space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Annotated Log Events
              </div>
              {annotatedRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-baseline justify-between gap-2 text-xs"
                >
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {rec.date}
                  </span>
                  <span className="text-slate-800 dark:text-slate-200 font-medium text-right">
                    {rec.note}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Plant Nutrient & Remineralization Dosing Regimen
            </h3>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              From Növénytáp adagolás log
            </span>
          </div>

          {dataset.dosing.length === 0 ? (
            <div className="mt-4 py-8 text-center text-xs text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-md">
              No dosing schedule entries were listed on the &ldquo;{dataset.tabName}&rdquo; tab.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-4 font-medium">Supplement / Product</th>
                    <th className="py-2 px-4 font-medium">Role</th>
                    <th className="py-2 pl-4 font-medium text-right">Configured Dose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {dataset.dosing.map((item, idx) => {
                    const role = item.product.toLowerCase().includes('macro')
                      ? 'NPK Macronutrients'
                      : item.product.toLowerCase().includes('planter') ||
                        item.product.toLowerCase().includes('micro')
                      ? 'Micro / Trace & Iron'
                      : item.product.toLowerCase().includes('carbo')
                      ? 'Liquid Carbon'
                      : item.product.toLowerCase().includes('fosfo')
                      ? 'Phosphate Supplement'
                      : item.product.toLowerCase().includes('gh/kh') ||
                        item.product.toLowerCase().includes('salty')
                      ? 'RO Water Remineralizer'
                      : 'Aquarium Supplement';

                    return (
                      <tr
                        key={`${item.product}-${idx}`}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">
                          {item.product}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">
                          {role}
                        </td>
                        <td className="py-2.5 pl-4 font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">
                          {item.dosage}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
