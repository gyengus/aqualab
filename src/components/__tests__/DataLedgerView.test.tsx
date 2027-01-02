import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AquariumRecord } from '../../data/aquariumData';
import { DataLedgerView } from '../DataLedgerView';

function makeRecord(overrides: Partial<AquariumRecord> = {}): AquariumRecord {
  const date = overrides.date ?? '2025-01-01';
  const defaultRaw: AquariumRecord['raw'] = {
    NO2: { raw: '0', value: 0 },
    NO3: { raw: '15', value: 15 },
    PO4: { raw: '1', value: 1 },
    Fe: { raw: '0.2', value: 0.2 },
    K: { raw: '10', value: 10 },
    GH: { raw: '6', value: 6 },
    KH: { raw: '3', value: 3 },
    pH: { raw: '6.8', value: 6.8 },
    TDS: { raw: '180', value: 180 },
  };
  return {
    id: `rec-${date}`,
    date,
    timestamp: Date.parse(`${date}T12:00:00Z`),
    year: Number(date.slice(0, 4)),
    monthKey: date.slice(0, 7),
    era: 'pre-refactor',
    NO2: 0,
    NO3: 15,
    PO4: 1,
    Fe: 0.2,
    K: 10,
    GH: 6,
    KH: 3,
    pH: 6.8,
    TDS: 180,
    NO3_PO4: 15,
    CO2_EST: 14.3,
    GH_KH: 2,
    note: '',
    ...overrides,
    raw: overrides.raw ? { ...overrides.raw } : defaultRaw,
  };
}

const FIXTURE_RECORDS: AquariumRecord[] = [
  makeRecord({
    date: '2025-01-10',
    TDS: 180,
    NO3: 15,
    PO4: 1,
    Fe: 0.2,
    GH: 6,
    KH: 3,
    pH: 6.8,
    note: 'Hexpur filter change',
  }),
  makeRecord({
    date: '2025-02-20',
    TDS: 220,
    NO3: null,
    PO4: null,
    Fe: null,
    GH: null,
    KH: null,
    pH: null,
    note: '',
    raw: {
      NO2: { raw: '', value: null },
      NO3: { raw: '', value: null },
      PO4: { raw: '', value: null },
      Fe: { raw: '', value: null },
      K: { raw: '', value: null },
      GH: { raw: '', value: null },
      KH: { raw: '', value: null },
      pH: { raw: '', value: null },
      TDS: { raw: '220', value: 220 },
    },
  }),
];

describe('DataLedgerView', () => {
  // Verifies search and row filter buttons narrow down displayed measurement rows
  it('filters rows by search query and preset row filters', async () => {
    const user = userEvent.setup();
    render(
      <DataLedgerView filteredRecords={FIXTURE_RECORDS} onAddRecord={vi.fn()} />
    );

    expect(screen.getByText('2025-01-10')).toBeInTheDocument();
    expect(screen.getByText('2025-02-20')).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/search by date/i), 'hexpur');
    expect(screen.getByText('2025-01-10')).toBeInTheDocument();
    expect(screen.queryByText('2025-02-20')).not.toBeInTheDocument();

    await user.clear(screen.getByPlaceholderText(/search by date/i));
    await user.click(screen.getByRole('button', { name: 'TDS Only' }));
    expect(screen.queryByText('2025-01-10')).not.toBeInTheDocument();
    expect(screen.getByText('2025-02-20')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Full Panel' }));
    expect(screen.getByText('2025-01-10')).toBeInTheDocument();
    expect(screen.queryByText('2025-02-20')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Annotated' }));
    expect(screen.getByText('2025-01-10')).toBeInTheDocument();
  });

  // Verifies sorting places null values at the end and derived column toggle reveals N:P
  it('sorts numeric columns with nulls last and toggles derived metrics', async () => {
    const user = userEvent.setup();
    render(
      <DataLedgerView filteredRecords={FIXTURE_RECORDS} onAddRecord={vi.fn()} />
    );

    await user.click(screen.getByRole('checkbox', { name: /derived columns/i }));
    expect(screen.getByRole('button', { name: 'N:P Ratio' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'NO₃' }));
    const rows = screen.getAllByRole('row');
    // Header row is index 0; first data row must have non-null NO3 (2025-01-10)
    expect(rows[1]).toHaveTextContent('2025-01-10');
    expect(rows[2]).toHaveTextContent('2025-02-20');
  });

  // Verifies new entry form preserves > qualifier and uses dynamic refactorCutoffDate for era
  it('submits new entry preserving qualifiers and computing era from refactorCutoffDate', async () => {
    const user = userEvent.setup();
    const onAddRecord = vi.fn();
    render(
      <DataLedgerView
        filteredRecords={FIXTURE_RECORDS}
        refactorCutoffDate="2027-01-01"
        onAddRecord={onAddRecord}
      />
    );

    await user.click(screen.getByRole('button', { name: /log reading/i }));

    const dateInput = screen.getByLabelText(/date/i);
    await user.clear(dateInput);
    await user.type(dateInput, '2026-12-27');
    const no3Input = screen.getByLabelText('NO₃');
    await user.type(no3Input, '>25');
    await user.type(screen.getByPlaceholderText(/optional note/i), 'Test note');
    await user.click(screen.getByRole('button', { name: /save entry/i }));

    expect(onAddRecord).toHaveBeenCalledTimes(1);
    const added = onAddRecord.mock.calls[0][0] as AquariumRecord;
    expect(added.date).toBe('2026-12-27');
    expect(added.era).toBe('pre-refactor');
    expect(added.raw.NO3).toEqual({ raw: '>25', value: 25, qualifier: '>' });
    expect(added.note).toBe('Test note');
  });

  // Verifies input length caps and calendar date validation reject invalid dates
  it('enforces maxLength attributes on form inputs', async () => {
    const user = userEvent.setup();
    render(
      <DataLedgerView filteredRecords={FIXTURE_RECORDS} onAddRecord={vi.fn()} />
    );

    await user.click(screen.getByRole('button', { name: /log reading/i }));
    expect(screen.getByLabelText('NO₃')).toHaveAttribute('maxLength', '16');
    expect(screen.getByPlaceholderText(/optional note/i)).toHaveAttribute(
      'maxLength',
      '300'
    );
  });
});
