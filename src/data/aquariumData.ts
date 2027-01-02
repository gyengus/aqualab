export type PrimaryParamKey =
  | 'NO2'
  | 'NO3'
  | 'PO4'
  | 'Fe'
  | 'K'
  | 'GH'
  | 'KH'
  | 'pH'
  | 'TDS';

export type DerivedParamKey = 'NO3_PO4' | 'CO2_EST' | 'GH_KH';

export type ParamKey = PrimaryParamKey | DerivedParamKey;

export interface ParsedCell {
  raw: string;
  value: number | null;
  qualifier?: '>' | '<' | '-';
}

export interface AquariumRecord {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: number;
  year: number;
  monthKey: string; // YYYY-MM
  era: 'pre-refactor' | 'post-refactor';
  NO2: number | null;
  NO3: number | null;
  PO4: number | null;
  Fe: number | null;
  K: number | null;
  GH: number | null;
  KH: number | null;
  pH: number | null;
  TDS: number | null;
  /** Derived metrics calculated accurately from measured values */
  NO3_PO4: number | null;
  CO2_EST: number | null;
  GH_KH: number | null;
  /** Raw string values preserving exact qualifiers like ">5", ">15", "-" */
  raw: Record<PrimaryParamKey, ParsedCell>;
  note: string;
}

export interface DosingItem {
  product: string;
  dosage: string;
}

export interface AquariumDataset {
  tabName: string;
  tankVolume: string;
  waterChange: string;
  dosing: DosingItem[];
  records: AquariumRecord[];
  sourceName: string;
  /** Date of detected refactor event (if any), used to split era comparisons */
  refactorCutoffDate: string | null;
  refactorLabel: string | null;
}

export interface ParameterMeta {
  key: ParamKey;
  label: string;
  shortLabel: string;
  unit: string;
  color: string;
  darkColor: string;
  category: 'nutrients' | 'hardness' | 'general' | 'derived';
  description: string;
  /** Typical planted aquarium target range for reference bands */
  targetMin?: number;
  targetMax?: number;
  decimals: number;
  isDerived?: boolean;
}

export const PARAMETER_META: Record<ParamKey, ParameterMeta> = {
  TDS: {
    key: 'TDS',
    label: 'Total Dissolved Solids',
    shortLabel: 'TDS',
    unit: 'ppm',
    color: '#0D9488',
    darkColor: '#2DD4BF',
    category: 'general',
    description: 'Total dissolved ions & minerals in tank water.',
    targetMin: 140,
    targetMax: 200,
    decimals: 0,
  },
  pH: {
    key: 'pH',
    label: 'Acidity / Alkalinity',
    shortLabel: 'pH',
    unit: 'pH',
    color: '#2563EB',
    darkColor: '#60A5FA',
    category: 'general',
    description: 'Hydrogen ion concentration governing CO₂ and nutrient uptake.',
    targetMin: 6.4,
    targetMax: 7.0,
    decimals: 2,
  },
  NO3: {
    key: 'NO3',
    label: 'Nitrate',
    shortLabel: 'NO₃',
    unit: 'mg/L',
    color: '#D97706',
    darkColor: '#FBBF24',
    category: 'nutrients',
    description: 'Primary nitrogen macronutrient for aquatic plant growth.',
    targetMin: 10,
    targetMax: 25,
    decimals: 1,
  },
  PO4: {
    key: 'PO4',
    label: 'Phosphate',
    shortLabel: 'PO₄',
    unit: 'mg/L',
    color: '#DC2626',
    darkColor: '#F87171',
    category: 'nutrients',
    description: 'Phosphorus macronutrient paired with NO₃ for Redfield balance.',
    targetMin: 0.5,
    targetMax: 1.5,
    decimals: 2,
  },
  Fe: {
    key: 'Fe',
    label: 'Iron',
    shortLabel: 'Fe',
    unit: 'mg/L',
    color: '#7C3AED',
    darkColor: '#A78BFA',
    category: 'nutrients',
    description: 'Essential micronutrient for chlorophyll and red plant coloration.',
    targetMin: 0.1,
    targetMax: 0.3,
    decimals: 2,
  },
  GH: {
    key: 'GH',
    label: 'General Hardness',
    shortLabel: 'GH',
    unit: '°dGH',
    color: '#059669',
    darkColor: '#34D399',
    category: 'hardness',
    description: 'Calcium and magnesium ion hardness.',
    targetMin: 4,
    targetMax: 7,
    decimals: 1,
  },
  KH: {
    key: 'KH',
    label: 'Carbonate Hardness',
    shortLabel: 'KH',
    unit: '°dKH',
    color: '#0284C7',
    darkColor: '#38BDF8',
    category: 'hardness',
    description: 'Carbonate/bicarbonate buffering capacity stabilizing pH.',
    targetMin: 2,
    targetMax: 4,
    decimals: 1,
  },
  NO2: {
    key: 'NO2',
    label: 'Nitrite',
    shortLabel: 'NO₂',
    unit: 'mg/L',
    color: '#475569',
    darkColor: '#94A3B8',
    category: 'nutrients',
    description: 'Toxic nitrogen cycle intermediate; should remain 0 mg/L.',
    targetMin: 0,
    targetMax: 0.05,
    decimals: 2,
  },
  K: {
    key: 'K',
    label: 'Potassium',
    shortLabel: 'K',
    unit: 'mg/L',
    color: '#EA580C',
    darkColor: '#FB923C',
    category: 'nutrients',
    description: 'Essential macronutrient for aquatic plant metabolism.',
    targetMin: 10,
    targetMax: 20,
    decimals: 1,
  },
  NO3_PO4: {
    key: 'NO3_PO4',
    label: 'NO₃ : PO₄ Ratio',
    shortLabel: 'N:P Ratio',
    unit: ':1',
    color: '#B45309',
    darkColor: '#F59E0B',
    category: 'derived',
    description: 'Mass ratio of Nitrate to Phosphate (target planted range ~10:1–16:1).',
    targetMin: 10,
    targetMax: 16,
    decimals: 1,
    isDerived: true,
  },
  CO2_EST: {
    key: 'CO2_EST',
    label: 'Estimated CO₂',
    shortLabel: 'Est. CO₂',
    unit: 'mg/L',
    color: '#0F766E',
    darkColor: '#14B8A6',
    category: 'derived',
    description: 'Calculated via 3 × KH × 10^(7 - pH); approximate if organic buffers are present.',
    targetMin: 15,
    targetMax: 30,
    decimals: 1,
    isDerived: true,
  },
  GH_KH: {
    key: 'GH_KH',
    label: 'GH : KH Ratio',
    shortLabel: 'GH:KH',
    unit: ':1',
    color: '#4F46E5',
    darkColor: '#818CF8',
    category: 'derived',
    description: 'Mineral hardness ratio between total Ca/Mg (GH) and carbonate buffer (KH).',
    targetMin: 1.5,
    targetMax: 2.5,
    decimals: 2,
    isDerived: true,
  },
};

export const MEASURED_SERIES_KEYS: PrimaryParamKey[] = [
  'TDS',
  'pH',
  'NO3',
  'PO4',
  'Fe',
  'GH',
  'KH',
  'NO2',
];

export const ALL_CHARTABLE_KEYS: ParamKey[] = [
  'TDS',
  'pH',
  'NO3',
  'PO4',
  'Fe',
  'GH',
  'KH',
  'NO2',
  'NO3_PO4',
  'CO2_EST',
  'GH_KH',
];

export const REFACTOR_CUTOFF_DATE = '2025-03-02';

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/** Normalize YYYY-MM-DD, YYYY.MM.DD., YYYY. MM. DD., YYYY/MM/DD into YYYY-MM-DD */
export function normalizeSheetDate(raw: string | undefined): string | null {
  const s = (raw ?? '').trim();
  if (!s) return null;

  // YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD (with optional spaces or trailing dot)
  const ymd = s.match(/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // MM/DD/YYYY (US Sheets fallback)
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const month = Number(mdy[1]);
    const day = Number(mdy[2]);
    const year = Number(mdy[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

export function parseCell(rawValue: string | undefined): ParsedCell {
  const trimmed = (rawValue ?? '').trim();
  if (!trimmed) {
    return { raw: '', value: null };
  }
  if (trimmed === '-' || trimmed === '—' || trimmed.toLowerCase() === 'n/a') {
    return { raw: trimmed, value: null, qualifier: '-' };
  }
  if (trimmed.startsWith('>') || trimmed.startsWith('<')) {
    const qualifier = trimmed[0] as '>' | '<';
    const numStr = trimmed.slice(1).trim().replace(',', '.');
    const num = numStr.length > 0 ? Number(numStr) : Number.NaN;
    return {
      raw: trimmed,
      value: Number.isFinite(num) ? num : null,
      qualifier,
    };
  }
  const num = Number(trimmed.replace(',', '.'));
  return {
    raw: trimmed,
    value: Number.isFinite(num) ? num : null,
  };
}

export function computeDerived(
  no3: number | null,
  po4: number | null,
  gh: number | null,
  kh: number | null,
  ph: number | null
): { NO3_PO4: number | null; CO2_EST: number | null; GH_KH: number | null } {
  const NO3_PO4 =
    no3 !== null && po4 !== null && po4 > 0
      ? Math.round((no3 / po4) * 100) / 100
      : null;

  const CO2_EST =
    kh !== null && ph !== null
      ? Math.round(3 * kh * Math.pow(10, 7 - ph) * 10) / 10
      : null;

  const GH_KH =
    gh !== null && kh !== null && kh > 0
      ? Math.round((gh / kh) * 100) / 100
      : null;

  return { NO3_PO4, CO2_EST, GH_KH };
}

function parseCsvMatrix(csvText: string): string[][] {
  const input = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') {
        i++;
      }
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) {
    rows.push(row);
  }
  return rows;
}

const CHEMISTRY_HEADER_TOKENS = new Set([
  'no2',
  'no3',
  'po4',
  'fe',
  'k',
  'gh',
  'kh',
  'ph',
  'tds',
]);

function normalizeHeader(cell: string | undefined): string {
  return (cell ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Inspects a 2D array of spreadsheet cells to locate the water-chemistry header row.
 * Returns null if the tab does not look like an aquarium measurement log.
 */
function findChemistryHeaderRow(rows: string[][]): {
  headerIdx: number;
  hasAquariumMeta: boolean;
} | null {
  let hasAquariumMeta = false;
  const maxScan = Math.min(rows.length, 8);

  for (let r = 0; r < maxScan; r++) {
    const row = rows[r] ?? [];
    const normRow = row.map(normalizeHeader);

    if (
      normRow.some(
        (c) => c.includes('akvarium') || c.includes('aquarium') || c.includes('vizcsere')
      )
    ) {
      hasAquariumMeta = true;
    }

    const hasDateCol = normRow.some(
      (c) => c === 'datum' || c === 'date' || c === 'idopont'
    );
    let chemHits = 0;
    for (const token of normRow) {
      if (CHEMISTRY_HEADER_TOKENS.has(token)) {
        chemHits++;
      }
    }

    if (hasDateCol && chemHits >= 2) {
      return { headerIdx: r, hasAquariumMeta };
    }
  }

  return null;
}

/**
 * Parses a 2D matrix of cell values (from Google Sheets API or CSV) into an AquariumDataset.
 * Returns null when `strictAquariumCheck` is true and the sheet tab does not match aquarium chemistry columns.
 */
export function parseAquariumRows(
  rows: string[][],
  options: {
    tabName: string;
    sourceName: string;
    strictAquariumCheck?: boolean;
  }
): AquariumDataset | null {
  const { tabName, sourceName, strictAquariumCheck = false } = options;

  if (!rows || rows.length === 0) {
    return strictAquariumCheck
      ? null
      : {
          tabName,
          tankVolume: '—',
          waterChange: '—',
          dosing: [],
          records: [],
          sourceName,
          refactorCutoffDate: null,
          refactorLabel: null,
        };
  }

  const detected = findChemistryHeaderRow(rows);
  if (strictAquariumCheck && !detected) {
    return null;
  }

  let tankVolume = '';
  let waterChange = '';
  const headerIdx = detected ? detected.headerIdx : rows.length > 1 ? 1 : 0;

  // Extract tank metadata from rows above the chemistry header
  for (let r = 0; r < headerIdx; r++) {
    const row = rows[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      const norm = normalizeHeader(row[c]);
      if (
        (norm.startsWith('akvarium') || norm.startsWith('aquarium')) &&
        row[c + 1]?.trim()
      ) {
        tankVolume = row[c + 1].trim();
      }
      if (
        (norm.startsWith('vizcsere') || norm.startsWith('water change')) &&
        row[c + 1]?.trim()
      ) {
        waterChange = row[c + 1].trim();
      }
    }
  }

  const headers = (rows[headerIdx] ?? []).map((h) => h.trim());
  const normHeaders = headers.map(normalizeHeader);

  const findCol = (names: string[], fallbackIdx: number) => {
    const idx = normHeaders.findIndex((h) => names.includes(h));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const colDate = findCol(['datum', 'date', 'idopont'], 0);
  const colNO2 = findCol(['no2'], -1);
  const colNO3 = findCol(['no3'], -1);
  const colPO4 = findCol(['po4'], -1);
  const colFe = findCol(['fe'], -1);
  const colK = findCol(['k'], -1);
  const colGH = findCol(['gh'], -1);
  const colKH = findCol(['kh'], -1);
  const colPH = findCol(['ph'], -1);
  const colTDS = findCol(['tds'], -1);
  const colNote = findCol(['megjegyzes', 'note', 'notes', 'komment'], -1);
  const colDosingName = normHeaders.findIndex(
    (h) => h.includes('novenytap') || h.includes('adagolas') || h.includes('dosing')
  );
  const colDosingAmount = colDosingName >= 0 ? colDosingName + 1 : -1;

  const dosing: DosingItem[] = [];
  const rawRecords: Omit<AquariumRecord, 'era'>[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const cols = rows[i] ?? [];

    if (colDosingName >= 0) {
      const dosingProduct = (cols[colDosingName] ?? '').trim();
      const dosingAmount =
        colDosingAmount >= 0 ? (cols[colDosingAmount] ?? '').trim() : '';
      if (dosingProduct) {
        dosing.push({ product: dosingProduct, dosage: dosingAmount || '—' });
      }
    }

    const isoDate = normalizeSheetDate(cols[colDate]);
    if (!isoDate) continue;

    const getCell = (colIdx: number) =>
      colIdx >= 0 ? parseCell(cols[colIdx]) : { raw: '', value: null };

    const parsedRaw: Record<PrimaryParamKey, ParsedCell> = {
      NO2: getCell(colNO2),
      NO3: getCell(colNO3),
      PO4: getCell(colPO4),
      Fe: getCell(colFe),
      K: getCell(colK),
      GH: getCell(colGH),
      KH: getCell(colKH),
      pH: getCell(colPH),
      TDS: getCell(colTDS),
    };

    const derived = computeDerived(
      parsedRaw.NO3.value,
      parsedRaw.PO4.value,
      parsedRaw.GH.value,
      parsedRaw.KH.value,
      parsedRaw.pH.value
    );

    const timestamp = Date.parse(`${isoDate}T12:00:00Z`);
    const year = Number(isoDate.slice(0, 4));
    const monthKey = isoDate.slice(0, 7);
    const note = colNote >= 0 ? (cols[colNote] ?? '').trim() : '';

    rawRecords.push({
      id: `${tabName}-${isoDate}-${i}`,
      date: isoDate,
      timestamp,
      year,
      monthKey,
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
      note,
    });
  }

  rawRecords.sort((a, b) => a.timestamp - b.timestamp);

  // In strict mode (filtering unknown Google Sheet tabs), require at least 1 valid dated measurement row
  if (strictAquariumCheck && rawRecords.length === 0) {
    return null;
  }

  // Detect a refactor / rescape split point from notes (e.g., "Refaktor után" or "Rescape")
  let refactorCutoffDate: string | null = null;
  let refactorLabel: string | null = null;

  const afterRefactorRec = rawRecords.find((r) => {
    const n = normalizeHeader(r.note);
    return (
      (n.includes('refaktor') && n.includes('utan')) ||
      n.includes('rescape') ||
      n.includes('ujraindit') ||
      n.includes('reboot')
    );
  });

  if (afterRefactorRec) {
    refactorCutoffDate = afterRefactorRec.date;
    refactorLabel = afterRefactorRec.note;
  } else {
    const anyRefactorRec = rawRecords.find((r) =>
      normalizeHeader(r.note).includes('refaktor')
    );
    if (anyRefactorRec) {
      refactorCutoffDate = anyRefactorRec.date;
      refactorLabel = anyRefactorRec.note;
    }
  }

  // If no explicit refactor note exists in this tank's tab, split at chronological midpoint for Era comparison
  const splitDate =
    refactorCutoffDate ??
    (rawRecords.length >= 4
      ? rawRecords[Math.floor(rawRecords.length / 2)].date
      : REFACTOR_CUTOFF_DATE);

  const records: AquariumRecord[] = rawRecords.map((r) => ({
    ...r,
    era: r.date < splitDate ? 'pre-refactor' : 'post-refactor',
  }));

  return {
    tabName,
    tankVolume: tankVolume || tabName,
    waterChange: waterChange || '—',
    dosing,
    records,
    sourceName,
    refactorCutoffDate,
    refactorLabel,
  };
}

export function parseAquariumCsv(
  csvText: string,
  sourceName = 'akvariumok.csv',
  tabName = 'Imported CSV'
): AquariumDataset {
  const rows = parseCsvMatrix(csvText);
  return (
    parseAquariumRows(rows, {
      tabName,
      sourceName,
      strictAquariumCheck: false,
    }) ?? {
      tabName,
      tankVolume: '—',
      waterChange: '—',
      dosing: [],
      records: [],
      sourceName,
      refactorCutoffDate: null,
      refactorLabel: null,
    }
  );
}

export function serializeDatasetToCsv(dataset: AquariumDataset): string {
  const escapeCsvCell = (s: string) => {
    const isSafeNumericOrDash = s === '-' || /^-?\d+([.,]\d+)?$/.test(s.trim());
    const needsFormulaGuard = !isSafeNumericOrDash && /^[\s]*[=+\-@\t\r]/.test(s);
    const guarded = needsFormulaGuard ? `'${s}` : s;
    return /[",\r\n]/.test(guarded)
      ? `"${guarded.replace(/"/g, '""')}"`
      : guarded;
  };
  const header1 = `Akvárium:,${escapeCsvCell(dataset.tankVolume)},Vízcsere:,${escapeCsvCell(dataset.waterChange)},,,,,,,,,`;
  const header2 =
    'Dátum,NO2,NO3,PO4,Fe,K,GH,KH,pH,TDS,Megjegyzés,Növénytáp adagolás,';
  const rows = dataset.records.map((r, idx) => {
    const dose = dataset.dosing[idx];
    return [
      escapeCsvCell(r.date),
      escapeCsvCell(r.raw.NO2.raw),
      escapeCsvCell(r.raw.NO3.raw),
      escapeCsvCell(r.raw.PO4.raw),
      escapeCsvCell(r.raw.Fe.raw),
      escapeCsvCell(r.raw.K.raw),
      escapeCsvCell(r.raw.GH.raw),
      escapeCsvCell(r.raw.KH.raw),
      escapeCsvCell(r.raw.pH.raw),
      escapeCsvCell(r.raw.TDS.raw),
      escapeCsvCell(r.note),
      dose ? escapeCsvCell(dose.product) : '',
      dose ? escapeCsvCell(dose.dosage) : '',
    ].join(',');
  });
  return [header1, header2, ...rows].join('\n');
}
