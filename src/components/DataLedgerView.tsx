import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  AquariumRecord,
  PARAMETER_META,
  ParamKey,
  PrimaryParamKey,
  computeDerived,
  normalizeSheetDate,
  parseCell,
  REFACTOR_CUTOFF_DATE,
} from '../data/aquariumData';
import { formatNumber } from '../utils/statistics';

interface DataLedgerViewProps {
  filteredRecords: AquariumRecord[];
  refactorCutoffDate?: string | null;
  onAddRecord: (record: AquariumRecord) => void;
}

type SortField = 'date' | ParamKey;
type RowFilter = 'all' | 'annotated' | 'complete' | 'tds-only';

const PRIMARY_COLS: PrimaryParamKey[] = [
  'NO2',
  'NO3',
  'PO4',
  'Fe',
  'K',
  'GH',
  'KH',
  'pH',
  'TDS',
];

const DERIVED_COLS: ParamKey[] = ['NO3_PO4', 'CO2_EST', 'GH_KH'];

export const DataLedgerView: React.FC<DataLedgerViewProps> = ({
  filteredRecords,
  refactorCutoffDate,
  onAddRecord,
}) => {
  const [search, setSearch] = useState('');
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');
  const [showDerived, setShowDerived] = useState(false);
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add entry form state
  const [newDate, setNewDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [formVals, setFormVals] = useState<Record<PrimaryParamKey, string>>({
    NO2: '0',
    NO3: '',
    PO4: '',
    Fe: '',
    K: '',
    GH: '',
    KH: '',
    pH: '',
    TDS: '',
  });
  const [newNote, setNewNote] = useState('');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const processedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = filteredRecords.filter((r) => {
      if (q) {
        const hitDate = r.date.toLowerCase().includes(q);
        const hitNote = r.note.toLowerCase().includes(q);
        if (!hitDate && !hitNote) return false;
      }

      if (rowFilter === 'annotated') {
        return r.note.trim().length > 0;
      }
      if (rowFilter === 'complete') {
        return (
          r.NO3 !== null &&
          r.PO4 !== null &&
          r.Fe !== null &&
          r.GH !== null &&
          r.KH !== null &&
          r.pH !== null &&
          r.TDS !== null
        );
      }
      if (rowFilter === 'tds-only') {
        return (
          r.TDS !== null &&
          r.NO3 === null &&
          r.PO4 === null &&
          r.pH === null
        );
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortField === 'date') {
        return sortDir === 'asc'
          ? a.timestamp - b.timestamp
          : b.timestamp - a.timestamp;
      }
      const va = a[sortField];
      const vb = b[sortField];
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      return sortDir === 'asc' ? va - vb : vb - va;
    });

    return list;
  }, [filteredRecords, search, rowFilter, sortField, sortDir]);

  const handleSubmitNew = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedDate = normalizeSheetDate(newDate);
    if (!normalizedDate) return;

    const parsedRaw = {
      NO2: parseCell(formVals.NO2),
      NO3: parseCell(formVals.NO3),
      PO4: parseCell(formVals.PO4),
      Fe: parseCell(formVals.Fe),
      K: parseCell(formVals.K),
      GH: parseCell(formVals.GH),
      KH: parseCell(formVals.KH),
      pH: parseCell(formVals.pH),
      TDS: parseCell(formVals.TDS),
    };

    const derived = computeDerived(
      parsedRaw.NO3.value,
      parsedRaw.PO4.value,
      parsedRaw.GH.value,
      parsedRaw.KH.value,
      parsedRaw.pH.value
    );

    const cutoff = refactorCutoffDate ?? REFACTOR_CUTOFF_DATE;
    const rec: AquariumRecord = {
      id: `${normalizedDate}-${Date.now()}`,
      date: normalizedDate,
      timestamp: Date.parse(`${normalizedDate}T12:00:00Z`),
      year: Number(normalizedDate.slice(0, 4)),
      monthKey: normalizedDate.slice(0, 7),
      era: normalizedDate < cutoff ? 'pre-refactor' : 'post-refactor',
      NO2: parsedRaw.NO2.value,
      NO3: parsedRaw.NO3.value,
      PO4: parsedRaw.PO4.value,
      Fe: parsedRaw.Fe.value,
      K: parsedRaw.K.value,
      GH: parsedRaw.GH.value,
      KH: parsedRaw.KH.value,
      pH: parsedRaw.pH.value,
      TDS: parsedRaw.TDS.value,
      NO3_PO4: derived.NO3_PO4,
      CO2_EST: derived.CO2_EST,
      GH_KH: derived.GH_KH,
      raw: parsedRaw,
      note: newNote.trim(),
    };

    onAddRecord(rec);
    setShowAddForm(false);
    setNewNote('');
    setFormVals({
      NO2: '0',
      NO3: '',
      PO4: '',
      Fe: '',
      K: '',
      GH: '',
      KH: '',
      pH: '',
      TDS: '',
    });
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" />
    );
  };

  const cellHighlight = (key: PrimaryParamKey, val: number | null) => {
    if (val === null) return 'text-slate-300 dark:text-slate-600';
    const meta = PARAMETER_META[key];
    if (meta.targetMin !== undefined && meta.targetMax !== undefined) {
      if (val > meta.targetMax) {
        return 'text-amber-700 dark:text-amber-400 font-medium';
      }
      if (val < meta.targetMin) {
        return 'text-sky-700 dark:text-sky-400 font-medium';
      }
    }
    return 'text-slate-800 dark:text-slate-200';
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by date (2025-03) or note (Hexpur)..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md">
              {(
                [
                  ['all', 'All Rows'],
                  ['complete', 'Full Panel'],
                  ['tds-only', 'TDS Only'],
                  ['annotated', 'Annotated'],
                ] as [RowFilter, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRowFilter(val)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    rowFilter === val
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 px-2 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={showDerived}
                onChange={(e) => setShowDerived(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>Derived columns</span>
            </label>

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showAddForm ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  <span>Close Form</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Reading</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Inline Add Reading Form */}
        {showAddForm && (
          <form
            onSubmit={handleSubmitNew}
            className="pt-4 mt-3 border-t border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Append New Water Chemistry Log (in-session preview only — Google Sheet remains unchanged)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-11 gap-2">
              <label className="col-span-2 sm:col-span-2 lg:col-span-2">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Date (YYYY-MM-DD)
                </span>
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full h-8 px-2 text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                />
              </label>

              {PRIMARY_COLS.map((col) => (
                <label key={col}>
                  <span className="block text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                    {PARAMETER_META[col].shortLabel}
                  </span>
                  <input
                    type="text"
                    maxLength={16}
                    value={formVals[col]}
                    onChange={(e) =>
                      setFormVals((prev) => ({
                        ...prev,
                        [col]: e.target.value,
                      }))
                    }
                    placeholder="—"
                    className="w-full h-8 px-2 text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                maxLength={300}
                aria-label="Optional note"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Optional note (e.g., Filter maintenance, dosing change)..."
                className="flex-1 h-8 px-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="px-4 h-8 text-xs font-medium rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                Save Entry
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Data Grid */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing <strong className="font-mono text-slate-900 dark:text-slate-100">{processedRows.length}</strong> of {filteredRecords.length} entries in range
          </span>
          <span className="hidden sm:inline">
            Amber = above target · Blue = below target · Raw qualifiers (&gt;5, &gt;15, -) preserved verbatim
          </span>
        </div>

        <div className="overflow-x-auto max-h-[600px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800">
              <tr className="text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pl-4 pr-3 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('date')}
                    className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Date{renderSortIcon('date')}
                  </button>
                </th>
                {PRIMARY_COLS.map((col) => (
                  <th
                    key={col}
                    className="py-2.5 px-2.5 font-mono font-medium text-right whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col)}
                      className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                      title={`${PARAMETER_META[col].label} (${PARAMETER_META[col].unit})`}
                    >
                      {PARAMETER_META[col].shortLabel}
                      {renderSortIcon(col)}
                    </button>
                  </th>
                ))}
                {showDerived &&
                  DERIVED_COLS.map((col) => (
                    <th
                      key={col}
                      className="py-2.5 px-2.5 font-mono font-medium text-right whitespace-nowrap text-teal-700 dark:text-teal-400"
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col)}
                        className="hover:opacity-80 cursor-pointer"
                        title={PARAMETER_META[col].description}
                      >
                        {PARAMETER_META[col].shortLabel}
                        {renderSortIcon(col)}
                      </button>
                    </th>
                  ))}
                <th className="py-2.5 pl-3 pr-4 font-medium whitespace-nowrap">
                  Note (Megjegyzés)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {processedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={PRIMARY_COLS.length + (showDerived ? DERIVED_COLS.length : 0) + 2}
                    className="py-10 text-center text-slate-400 dark:text-slate-500"
                  >
                    No measurements match your search or row filter.
                  </td>
                </tr>
              ) : (
                processedRows.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 pl-4 pr-3 font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {row.date}
                    </td>

                    {PRIMARY_COLS.map((col) => {
                      const rawStr = row.raw[col].raw;
                      const numVal = row[col];
                      return (
                        <td
                          key={col}
                          className={`py-2 px-2.5 font-mono tabular-nums text-right whitespace-nowrap ${cellHighlight(
                            col,
                            numVal
                          )}`}
                        >
                          {rawStr || '·'}
                        </td>
                      );
                    })}

                    {showDerived &&
                      DERIVED_COLS.map((col) => (
                        <td
                          key={col}
                          className="py-2 px-2.5 font-mono tabular-nums text-right whitespace-nowrap text-slate-600 dark:text-slate-300"
                        >
                          {row[col] !== null
                            ? formatNumber(row[col], PARAMETER_META[col].decimals)
                            : '·'}
                        </td>
                      ))}

                    <td className="py-2 pl-3 pr-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {row.note ? (
                        <span className="font-medium text-amber-800 dark:text-amber-300">
                          {row.note}
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-700">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
