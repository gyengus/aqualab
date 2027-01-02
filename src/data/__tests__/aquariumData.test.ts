import { describe, expect, it } from 'vitest';
import {
  computeDerived,
  normalizeSheetDate,
  parseAquariumCsv,
  parseAquariumRows,
  parseCell,
  REFACTOR_CUTOFF_DATE,
  serializeDatasetToCsv,
} from '../aquariumData';

describe('normalizeSheetDate', () => {
  // Verifies standard ISO, Hungarian dot-separated, and US slash-separated date formats
  it('normalizes supported date formats to YYYY-MM-DD', () => {
    expect(normalizeSheetDate('2025-03-02')).toBe('2025-03-02');
    expect(normalizeSheetDate('2025.03.02.')).toBe('2025-03-02');
    expect(normalizeSheetDate('2025. 3. 2.')).toBe('2025-03-02');
    expect(normalizeSheetDate('2025/3/2')).toBe('2025-03-02');
    expect(normalizeSheetDate('03/02/2025')).toBe('2025-03-02');
    expect(normalizeSheetDate('2024-02-29')).toBe('2024-02-29');
  });

  // Verifies invalid calendar dates and out-of-range years are rejected instead of rolling over
  it('returns null for invalid calendar dates and out-of-range values', () => {
    expect(normalizeSheetDate('')).toBeNull();
    expect(normalizeSheetDate(undefined)).toBeNull();
    expect(normalizeSheetDate('not-a-date')).toBeNull();
    expect(normalizeSheetDate('2025-02-31')).toBeNull();
    expect(normalizeSheetDate('2025-04-31')).toBeNull();
    expect(normalizeSheetDate('2023-02-29')).toBeNull();
    expect(normalizeSheetDate('02/31/2025')).toBeNull();
    expect(normalizeSheetDate('1999-12-31')).toBeNull();
    expect(normalizeSheetDate('2101-01-01')).toBeNull();
  });
});

describe('parseCell', () => {
  // Verifies empty cells and missing markers are parsed with null values
  it('handles empty values and missing qualifiers', () => {
    expect(parseCell(undefined)).toEqual({ raw: '', value: null });
    expect(parseCell('   ')).toEqual({ raw: '', value: null });
    expect(parseCell('-')).toEqual({ raw: '-', value: null, qualifier: '-' });
    expect(parseCell('—')).toEqual({ raw: '—', value: null, qualifier: '-' });
    expect(parseCell('N/A')).toEqual({ raw: 'N/A', value: null, qualifier: '-' });
  });

  // Verifies > and < qualifiers remain preserved alongside numeric bounds (comma & dot decimals)
  it('preserves > and < qualifiers while parsing numeric bounds', () => {
    expect(parseCell('>5')).toEqual({ raw: '>5', value: 5, qualifier: '>' });
    expect(parseCell('> 15,5')).toEqual({
      raw: '> 15,5',
      value: 15.5,
      qualifier: '>',
    });
    expect(parseCell('<0,5')).toEqual({
      raw: '<0,5',
      value: 0.5,
      qualifier: '<',
    });
    expect(parseCell('>abc')).toEqual({
      raw: '>abc',
      value: null,
      qualifier: '>',
    });
    expect(parseCell('<xyz')).toEqual({
      raw: '<xyz',
      value: null,
      qualifier: '<',
    });
    expect(parseCell('>')).toEqual({
      raw: '>',
      value: null,
      qualifier: '>',
    });
    expect(parseCell('< ')).toEqual({
      raw: '<',
      value: null,
      qualifier: '<',
    });
  });

  // Verifies plain numbers with comma/dot decimals and invalid strings
  it('parses regular numbers and rejects non-numeric text', () => {
    expect(parseCell('6,85')).toEqual({ raw: '6,85', value: 6.85 });
    expect(parseCell('180')).toEqual({ raw: '180', value: 180 });
    expect(parseCell('invalid')).toEqual({ raw: 'invalid', value: null });
  });
});

describe('computeDerived', () => {
  // Verifies NO3:PO4, CO2 estimate, and GH:KH formulas
  it('computes derived aquarium chemistry metrics accurately', () => {
    const result = computeDerived(15, 1, 6, 3, 6.8);
    expect(result.NO3_PO4).toBe(15);
    expect(result.GH_KH).toBe(2);
    expect(result.CO2_EST).toBeCloseTo(14.3, 1);
  });

  // Verifies safe handling of nulls and zero denominators
  it('returns null when required inputs are missing or denominators are zero', () => {
    expect(computeDerived(null, 1, 6, 3, 6.8).NO3_PO4).toBeNull();
    expect(computeDerived(15, 0, 6, 3, 6.8).NO3_PO4).toBeNull();
    expect(computeDerived(15, 1, 6, 0, 6.8).GH_KH).toBeNull();
    expect(computeDerived(15, 1, null, 3, null)).toEqual({
      NO3_PO4: 15,
      CO2_EST: null,
      GH_KH: null,
    });
  });
});

describe('parseAquariumRows', () => {
  // Verifies Hungarian headers, metadata extraction, dosing list, sorting, and refactor detection
  it('parses Hungarian aquarium sheets with metadata, dosing, and refactor note', () => {
    const rows = [
      ['Akvárium:', '120L', 'Vízcsere:', '50% heti'],
      [
        'Dátum',
        'NO2',
        'NO3',
        'PO4',
        'Fe',
        'K',
        'GH',
        'KH',
        'pH',
        'TDS',
        'Megjegyzés',
        'Növénytáp adagolás',
        'Mennyiség',
      ],
      ['2025.03.10.', '0', '15', '1', '0,2', '12', '6', '3', '6,7', '175', 'Refaktor után', 'Macro', '5 ml'],
      ['2025.02.01.', '0', '>20', '<0,5', '-', '10', '7', '4', '7,0', '210', 'Előtte', 'Micro', '3 ml'],
      ['invalid-row', '0', '10', '1', '', '', '', '', '', '', ''],
    ];

    const dataset = parseAquariumRows(rows, {
      tabName: '120L Planted',
      sourceName: 'Test Workbook',
      strictAquariumCheck: true,
    });

    expect(dataset).not.toBeNull();
    expect(dataset?.tankVolume).toBe('120L');
    expect(dataset?.waterChange).toBe('50% heti');
    expect(dataset?.dosing).toEqual([
      { product: 'Macro', dosage: '5 ml' },
      { product: 'Micro', dosage: '3 ml' },
    ]);
    expect(dataset?.records).toHaveLength(2);
    // Records must be sorted chronologically
    expect(dataset?.records[0].date).toBe('2025-02-01');
    expect(dataset?.records[0].era).toBe('pre-refactor');
    expect(dataset?.records[0].raw.NO3).toEqual({
      raw: '>20',
      value: 20,
      qualifier: '>',
    });
    expect(dataset?.records[0].raw.PO4).toEqual({
      raw: '<0,5',
      value: 0.5,
      qualifier: '<',
    });
    expect(dataset?.records[1].date).toBe('2025-03-10');
    expect(dataset?.records[1].era).toBe('post-refactor');
    expect(dataset?.refactorCutoffDate).toBe('2025-03-10');
    expect(dataset?.refactorLabel).toBe('Refaktor után');
  });

  // Verifies English headers and generic refactor fallback note detection
  it('parses English headers and detects generic refactor label', () => {
    const rows = [
      ['Aquarium', '60L', 'Water Change', '30%'],
      ['Date', 'NO3', 'PO4', 'pH', 'Note'],
      ['2025-01-01', '10', '1', '6.8', 'Baseline'],
      ['2025-02-15', '12', '1.2', '6.7', 'Major refaktor'],
    ];

    const dataset = parseAquariumRows(rows, {
      tabName: '60L',
      sourceName: 'EN Sheet',
      strictAquariumCheck: true,
    });

    expect(dataset).not.toBeNull();
    expect(dataset?.refactorCutoffDate).toBe('2025-02-15');
    expect(dataset?.records[0].era).toBe('pre-refactor');
    expect(dataset?.records[1].era).toBe('post-refactor');
  });

  // Verifies midpoint fallback when >=4 records have no refactor note, and REFACTOR_CUTOFF_DATE when <4
  it('uses chronological midpoint or default cutoff when no refactor note exists', () => {
    const fourRows = [
      ['Date', 'NO3', 'pH'],
      ['2025-01-01', '10', '6.8'],
      ['2025-02-01', '11', '6.8'],
      ['2025-03-01', '12', '6.8'],
      ['2025-04-01', '13', '6.8'],
    ];
    const d4 = parseAquariumRows(fourRows, { tabName: 'T4', sourceName: 'S' });
    expect(d4?.refactorCutoffDate).toBeNull();
    expect(d4?.records.map((r) => r.era)).toEqual([
      'pre-refactor',
      'pre-refactor',
      'post-refactor',
      'post-refactor',
    ]);

    const twoRows = [
      ['Date', 'NO3', 'pH'],
      ['2025-01-01', '10', '6.8'],
      [REFACTOR_CUTOFF_DATE, '11', '6.8'],
    ];
    const d2 = parseAquariumRows(twoRows, { tabName: 'T2', sourceName: 'S' });
    expect(d2?.records.map((r) => r.era)).toEqual([
      'pre-refactor',
      'post-refactor',
    ]);
  });

  // Verifies strictAquariumCheck filters out non-aquarium or empty tabs
  it('returns null in strict mode for empty, non-chemistry, or undated sheets', () => {
    expect(
      parseAquariumRows([], { tabName: 'Empty', sourceName: 'S', strictAquariumCheck: true })
    ).toBeNull();
    expect(
      parseAquariumRows(
        [
          ['Item', 'Cost'],
          ['Filter', '100'],
        ],
        { tabName: 'Expenses', sourceName: 'S', strictAquariumCheck: true }
      )
    ).toBeNull();
    expect(
      parseAquariumRows(
        [
          ['Date', 'NO3', 'pH'],
          ['not-a-date', '10', '6.8'],
        ],
        { tabName: 'NoDates', sourceName: 'S', strictAquariumCheck: true }
      )
    ).toBeNull();
  });

  // Verifies non-strict mode returns an empty placeholder dataset on empty input
  it('returns empty dataset structure when strict mode is disabled and rows are empty', () => {
    const dataset = parseAquariumRows([], {
      tabName: 'CSV',
      sourceName: 'empty.csv',
      strictAquariumCheck: false,
    });
    expect(dataset?.records).toEqual([]);
    expect(dataset?.tankVolume).toBe('—');
  });
});

describe('parseAquariumCsv & serializeDatasetToCsv', () => {
  // Verifies BOM stripping, quoted fields, qualifier preservation, formula neutralization, and round-trip
  it('round-trips CSV preserving qualifiers while neutralizing formula prefixes in text cells', () => {
    const csv =
      '\uFEFFAkvárium:,120L,Vízcsere:,50%\n' +
      'Dátum,NO2,NO3,PO4,Fe,K,GH,KH,pH,TDS,Megjegyzés,Növénytáp adagolás,\n' +
      '2025-03-01,0,>20,<0.5,-,,6,3,6.8,180,"Note, with ""quotes""",=SUM(A1),5 ml\n';

    const parsed = parseAquariumCsv(csv, 'test.csv', 'Tank');
    expect(parsed.records).toHaveLength(1);
    expect(parsed.records[0].raw.NO3.raw).toBe('>20');
    expect(parsed.records[0].raw.PO4.raw).toBe('<0.5');
    expect(parsed.records[0].raw.Fe.raw).toBe('-');
    expect(parsed.records[0].note).toBe('Note, with "quotes"');

    const serialized = serializeDatasetToCsv(parsed);
    expect(serialized).toContain('>20');
    expect(serialized).toContain('<0.5');
    expect(serialized).toContain(',-,');
    expect(serialized).toContain("'=SUM(A1)");
    expect(serialized).toContain('"Note, with ""quotes"""');

    const withNewline = {
      ...parsed,
      records: [{ ...parsed.records[0], note: 'Line 1\nLine 2' }],
    };
    const serializedNewline = serializeDatasetToCsv(withNewline);
    expect(serializedNewline).toContain('"Line 1\nLine 2"');
    const reparsedNewline = parseAquariumCsv(serializedNewline, 'nl.csv', 'Tank');
    expect(reparsedNewline.records).toHaveLength(1);
    expect(reparsedNewline.records[0].note).toBe('Line 1\nLine 2');
  });

  // Verifies CSV formula injection is neutralized in raw chemistry cells and text fields alike
  it('neutralizes formula prefixes and quotes commas in raw measurement cells', () => {
    const parsed = parseAquariumRows(
      [
        ['Dátum', 'NO2', 'NO3', 'PO4', 'Fe', 'K', 'GH', 'KH', 'pH', 'TDS', 'Megjegyzés'],
        [
          '2025-03-01',
          '10,=cmd',
          '=HYPERLINK("http://evil")',
          '-2+3+cmd',
          '+1+1',
          '@SUM(1)',
          '-',
          '-0.5',
          '6.8',
          '180',
          '-2+cmd',
        ],
      ],
      { tabName: 'Tank', sourceName: 'attack.sheet' }
    )!;
    const serialized = serializeDatasetToCsv(parsed);

    expect(serialized).toContain('"10,=cmd"');
    expect(serialized).toContain('"\'=HYPERLINK(""http://evil"")"');
    expect(serialized).toContain("'-2+3+cmd");
    expect(serialized).toContain("'+1+1");
    expect(serialized).toContain("'@SUM(1)");
    expect(serialized).toContain(',-,');
    expect(serialized).toContain(',-0.5,');
    expect(serialized).toContain("'-2+cmd");
  });
});
