import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  AquariumRecord,
  PARAMETER_META,
  ParamKey,
} from '../data/aquariumData';
import {
  computeCorrelation,
  formatNumber,
  formatShortDate,
  getParamDisplay,
  getParamNumeric,
} from '../utils/statistics';

interface CorrelationsViewProps {
  filteredRecords: AquariumRecord[];
  refactorCutoffDate?: string | null;
  isDark: boolean;
}

const CORR_KEYS: ParamKey[] = [
  'TDS',
  'GH',
  'KH',
  'pH',
  'NO3',
  'PO4',
  'Fe',
  'CO2_EST',
  'NO3_PO4',
];

type GroupColorMode = 'era' | 'year';

const PRESETS: { label: string; x: ParamKey; y: ParamKey; z: ParamKey | 'none' }[] = [
  { label: 'GH vs TDS', x: 'GH', y: 'TDS', z: 'KH' },
  { label: 'KH vs pH', x: 'KH', y: 'pH', z: 'TDS' },
  { label: 'NO₃ vs PO₄', x: 'NO3', y: 'PO4', z: 'Fe' },
  { label: 'PO₄ vs TDS', x: 'PO4', y: 'TDS', z: 'NO3' },
  { label: 'NO₃ vs Fe', x: 'NO3', y: 'Fe', z: 'none' },
];

export const CorrelationsView: React.FC<CorrelationsViewProps> = ({
  filteredRecords,
  refactorCutoffDate = null,
  isDark,
}) => {
  const [xKey, setXKey] = useState<ParamKey>('GH');
  const [yKey, setYKey] = useState<ParamKey>('TDS');
  const [zKey, setZKey] = useState<ParamKey | 'none'>('KH');
  const [colorMode, setColorMode] = useState<GroupColorMode>('era');

  const xMeta = PARAMETER_META[xKey];
  const yMeta = PARAMETER_META[yKey];
  const zMeta = zKey === 'none' ? null : PARAMETER_META[zKey];

  const regression = useMemo(
    () => computeCorrelation(filteredRecords, xKey, yKey),
    [filteredRecords, xKey, yKey]
  );

  // Build grouped scatter points
  const scatterGroups = useMemo(() => {
    const valid = filteredRecords
      .map((r) => {
        const x = getParamNumeric(r, xKey);
        const y = getParamNumeric(r, yKey);
        const z = zKey === 'none' ? 1 : getParamNumeric(r, zKey);
        if (x === null || y === null) return null;
        return {
          x,
          y,
          z: z ?? 1,
          date: r.date,
          year: r.year,
          era: r.era,
          note: r.note,
          record: r,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    if (colorMode === 'era') {
      const preLabel = refactorCutoffDate
        ? `Pre-Refactor (< ${refactorCutoffDate})`
        : 'Earlier Half';
      const postLabel = refactorCutoffDate
        ? `Post-Refactor (≥ ${refactorCutoffDate})`
        : 'Recent Half';
      return [
        {
          id: 'pre-refactor',
          label: preLabel,
          color: isDark ? '#F59E0B' : '#D97706',
          data: valid.filter((p) => p.era === 'pre-refactor'),
        },
        {
          id: 'post-refactor',
          label: postLabel,
          color: isDark ? '#2DD4BF' : '#0D9488',
          data: valid.filter((p) => p.era === 'post-refactor'),
        },
      ];
    }

    const years = Array.from(new Set(valid.map((p) => p.year))).sort();
    const palette = isDark
      ? ['#F59E0B', '#60A5FA', '#2DD4BF', '#A78BFA']
      : ['#D97706', '#2563EB', '#0D9488', '#7C3AED'];

    return years.map((yr, i) => ({
      id: String(yr),
      label: String(yr),
      color: palette[i % palette.length],
      data: valid.filter((p) => p.year === yr),
    }));
  }, [filteredRecords, xKey, yKey, zKey, colorMode, isDark, refactorCutoffDate]);

  // Regression line two endpoints
  const regressionLine = useMemo(() => {
    if (
      regression.slope === null ||
      regression.intercept === null ||
      regression.n < 2
    ) {
      return [];
    }
    return [
      {
        x: regression.minX,
        trendY: regression.slope * regression.minX + regression.intercept,
      },
      {
        x: regression.maxX,
        trendY: regression.slope * regression.maxX + regression.intercept,
      },
    ];
  }, [regression]);

  // Compute full pairwise correlation matrix using symmetry (upper triangle only)
  const matrix = useMemo(() => {
    const pairCache = new Map<string, { r: number | null; n: number }>();
    return CORR_KEYS.map((rowKey, rIdx) =>
      CORR_KEYS.map((colKey, cIdx) => {
        if (rIdx === cIdx) {
          return { rowKey, colKey, r: 1, n: filteredRecords.length };
        }
        const cacheKey = rIdx < cIdx ? `${rowKey}:${colKey}` : `${colKey}:${rowKey}`;
        let cached = pairCache.get(cacheKey);
        if (!cached) {
          const res = computeCorrelation(filteredRecords, rowKey, colKey);
          cached = { r: res.r, n: res.n };
          pairCache.set(cacheKey, cached);
        }
        return { rowKey, colKey, r: cached.r, n: cached.n };
      })
    );
  }, [filteredRecords]);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  const getHeatmapCellStyle = (r: number | null, isDiagonal: boolean) => {
    if (isDiagonal) {
      return {
        backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
        color: isDark ? '#94A3B8' : '#64748B',
      };
    }
    if (r === null) {
      return {
        backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
        color: isDark ? '#475569' : '#94A3B8',
      };
    }
    const intensity = Math.min(1, Math.abs(r));
    if (r >= 0) {
      // Teal positive scale
      const alpha = 0.08 + intensity * 0.72;
      return {
        backgroundColor: isDark
          ? `rgba(20, 184, 166, ${alpha.toFixed(2)})`
          : `rgba(13, 148, 136, ${alpha.toFixed(2)})`,
        color: intensity > 0.52 ? '#FFFFFF' : isDark ? '#E2E8F0' : '#0F172A',
      };
    }
    // Coral/crimson negative scale
    const alpha = 0.08 + intensity * 0.72;
    return {
      backgroundColor: isDark
        ? `rgba(248, 113, 113, ${alpha.toFixed(2)})`
        : `rgba(220, 38, 38, ${alpha.toFixed(2)})`,
      color: intensity > 0.52 ? '#FFFFFF' : isDark ? '#E2E8F0' : '#0F172A',
    };
  };

  const strengthLabel = (r: number | null) => {
    if (r === null) return 'Insufficient paired data';
    const abs = Math.abs(r);
    const dir = r >= 0 ? 'Positive' : 'Negative';
    if (abs >= 0.7) return `Strong ${dir.toLowerCase()} linear relationship`;
    if (abs >= 0.4) return `Moderate ${dir.toLowerCase()} linear relationship`;
    if (abs >= 0.2) return `Weak ${dir.toLowerCase()} correlation`;
    return 'Negligible linear correlation';
  };

  return (
    <div className="space-y-6">
      {/* Scatter & Regression Explorer */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Bivariate Scatter & Linear Regression Explorer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Explore chemical relationships across pairs · Click any cell in the correlation matrix below to load it here
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((p) => {
              const isCurrent = xKey === p.x && yKey === p.y;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setXKey(p.x);
                    setYKey(p.y);
                    setZKey(p.z);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isCurrent
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Axis & Grouping Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              X-Axis Variable
            </span>
            <select
              value={xKey}
              onChange={(e) => setXKey(e.target.value as ParamKey)}
              className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
            >
              {CORR_KEYS.map((k) => (
                <option key={k} value={k}>
                  {PARAMETER_META[k].shortLabel} — {PARAMETER_META[k].label} ({PARAMETER_META[k].unit})
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Y-Axis Variable
            </span>
            <select
              value={yKey}
              onChange={(e) => setYKey(e.target.value as ParamKey)}
              className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
            >
              {CORR_KEYS.map((k) => (
                <option key={k} value={k}>
                  {PARAMETER_META[k].shortLabel} — {PARAMETER_META[k].label} ({PARAMETER_META[k].unit})
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Bubble Size (3rd Dimension)
            </span>
            <select
              value={zKey}
              onChange={(e) => setZKey(e.target.value as ParamKey | 'none')}
              className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
            >
              <option value="none">Uniform dot size</option>
              {CORR_KEYS.map((k) => (
                <option key={k} value={k}>
                  Size by {PARAMETER_META[k].shortLabel} ({PARAMETER_META[k].unit})
                </option>
              ))}
            </select>
          </label>

          <div>
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Color Points By
            </span>
            <div className="inline-flex w-full h-9 p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md">
              <button
                type="button"
                onClick={() => setColorMode('era')}
                className={`flex-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  colorMode === 'era'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Refactor Era
              </button>
              <button
                type="button"
                onClick={() => setColorMode('year')}
                className={`flex-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  colorMode === 'year'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Calendar Year
              </button>
            </div>
          </div>
        </div>

        {/* Scatter Plot + Regression Stats */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div className="xl:col-span-9 h-[370px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart margin={{ top: 14, right: 20, left: 6, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis
                  type="number"
                  dataKey="x"
                  domain={['auto', 'auto']}
                  name={xMeta.shortLabel}
                  tick={{ fontSize: 11, fill: tickColor, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                  label={{
                    value: `${xMeta.shortLabel} (${xMeta.unit})`,
                    position: 'insideBottom',
                    offset: -12,
                    style: {
                      fontSize: 11,
                      fill: tickColor,
                      fontFamily: 'IBM Plex Mono',
                    },
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  domain={['auto', 'auto']}
                  name={yMeta.shortLabel}
                  tick={{ fontSize: 11, fill: tickColor, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  label={{
                    value: `${yMeta.shortLabel} (${yMeta.unit})`,
                    angle: -90,
                    position: 'insideLeft',
                    offset: 10,
                    style: {
                      fontSize: 11,
                      fill: tickColor,
                      fontFamily: 'IBM Plex Mono',
                      textAnchor: 'middle',
                    },
                  }}
                />
                <ZAxis
                  type="number"
                  dataKey="z"
                  range={zKey === 'none' ? [48, 48] : [36, 220]}
                />

                <Tooltip
                  cursor={{ strokeDasharray: '3 3', stroke: tickColor }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const pt = payload.find((p) => p.payload?.record)?.payload;
                    if (!pt || !pt.record) return null;
                    const rec = pt.record as AquariumRecord;
                    return (
                      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md shadow-md p-3 text-xs">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {formatShortDate(rec.date)}
                        </div>
                        <div className="mt-1.5 space-y-1 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          <div>
                            {xMeta.shortLabel}:{' '}
                            <strong>{getParamDisplay(rec, xKey)}</strong> {xMeta.unit}
                          </div>
                          <div>
                            {yMeta.shortLabel}:{' '}
                            <strong>{getParamDisplay(rec, yKey)}</strong> {yMeta.unit}
                          </div>
                          {zMeta && zKey !== 'none' && (
                            <div>
                              {zMeta.shortLabel}:{' '}
                              <strong>{getParamDisplay(rec, zKey)}</strong> {zMeta.unit}
                            </div>
                          )}
                        </div>
                        {rec.note && (
                          <div className="mt-1.5 pt-1 border-t border-slate-100 dark:border-slate-800 text-amber-700 dark:text-amber-400">
                            {rec.note}
                          </div>
                        )}
                      </div>
                    );
                  }}
                />

                {scatterGroups.map((grp) => (
                  <Scatter
                    key={grp.id}
                    name={grp.label}
                    data={grp.data}
                    fill={grp.color}
                    fillOpacity={0.78}
                    stroke={isDark ? '#0B0F17' : '#FFFFFF'}
                    strokeWidth={1}
                  />
                ))}

                {regressionLine.length === 2 && (
                  <Line
                    data={regressionLine}
                    type="linear"
                    dataKey="trendY"
                    stroke={isDark ? '#E2E8F0' : '#0F172A'}
                    strokeWidth={1.75}
                    strokeDasharray="6 4"
                    dot={false}
                    activeDot={false}
                    legendType="none"
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Regression Readout Panel */}
          <div className="xl:col-span-3 border-t xl:border-t-0 xl:border-l border-slate-100 dark:border-slate-800 pt-4 xl:pt-0 xl:pl-5 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Pearson Correlation (r)
                </div>
                <div className="mt-1 text-3xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {regression.r !== null ? regression.r.toFixed(3) : '—'}
                </div>
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {strengthLabel(regression.r)}
                </div>
              </div>

              <dl className="space-y-2.5 text-xs border-t border-slate-100 dark:border-slate-800 pt-3">
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">R² Variance Explained</dt>
                  <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {regression.rSquared !== null
                      ? `${(regression.rSquared * 100).toFixed(1)}%`
                      : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Paired Samples (n)</dt>
                  <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {regression.n}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Linear Fit</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100 text-right">
                    {regression.slope !== null && regression.intercept !== null
                      ? `y = ${formatNumber(regression.slope, 2)}x ${
                          regression.intercept >= 0 ? '+' : '−'
                        } ${formatNumber(Math.abs(regression.intercept), 2)}`
                      : '—'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Active color legend */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Legend
              </div>
              {scatterGroups.map((grp) => (
                <div
                  key={grp.id}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: grp.color }}
                    />
                    <span>{grp.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {grp.data.length}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Pairwise Correlation Heatmap Matrix */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pairwise Pearson Correlation Matrix
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any off-diagonal cell to inspect that parameter pair in the scatter explorer above
            </p>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            <span>−1.0</span>
            <div
              className="w-28 h-2.5 rounded-xs border border-slate-200 dark:border-slate-700"
              style={{
                background:
                  'linear-gradient(90deg, rgba(220,38,38,0.8) 0%, rgba(148,163,184,0.12) 50%, rgba(13,148,136,0.8) 100%)',
              }}
            />
            <span>+1.0</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-xs">
            <thead>
              <tr>
                <th className="p-2 text-left font-medium text-slate-400 dark:text-slate-500 w-24">
                  Param
                </th>
                {CORR_KEYS.map((colKey) => (
                  <th
                    key={colKey}
                    className="p-2 text-center font-mono font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    {PARAMETER_META[colKey].shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((row, rIdx) => {
                const rowKey = CORR_KEYS[rIdx];
                return (
                  <tr key={rowKey}>
                    <th className="p-2 text-left font-mono font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {PARAMETER_META[rowKey].shortLabel}
                    </th>
                    {row.map((cell) => {
                      const isDiag = cell.rowKey === cell.colKey;
                      const isSelectedPair =
                        (xKey === cell.rowKey && yKey === cell.colKey) ||
                        (xKey === cell.colKey && yKey === cell.rowKey);
                      const style = getHeatmapCellStyle(cell.r, isDiag);

                      return (
                        <td key={cell.colKey} className="p-0">
                          <button
                            type="button"
                            disabled={isDiag}
                            onClick={() => {
                              setXKey(cell.colKey);
                              setYKey(cell.rowKey);
                            }}
                            title={
                              isDiag
                                ? PARAMETER_META[cell.rowKey].label
                                : `${PARAMETER_META[cell.colKey].shortLabel} vs ${
                                    PARAMETER_META[cell.rowKey].shortLabel
                                  }: r = ${
                                    cell.r !== null ? cell.r.toFixed(3) : 'N/A'
                                  } (n=${cell.n})`
                            }
                            style={style}
                            className={`w-full h-10 rounded-xs font-mono tabular-nums text-xs transition-transform ${
                              isDiag
                                ? 'cursor-default'
                                : 'cursor-pointer hover:scale-[1.03]'
                            } ${
                              isSelectedPair && !isDiag
                                ? 'ring-2 ring-slate-900 dark:ring-white font-semibold'
                                : ''
                            }`}
                          >
                            {isDiag
                              ? '1.00'
                              : cell.r !== null
                              ? cell.r.toFixed(2)
                              : '—'}
                          </button>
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
