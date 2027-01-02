import { describe, expect, it, vi } from 'vitest';
import type {
  DriveSpreadsheetFile,
  LoadedSpreadsheetWorkbook,
} from '../googleSheetsService';
import {
  clearCachedWorkspace,
  getRememberPreference,
  loadCachedWorkspace,
  REMEMBER_SESSION_DAYS,
  saveCachedWorkspace,
  setRememberPreference,
} from '../sessionCache';

const SAMPLE_FILES: DriveSpreadsheetFile[] = [
  { id: 'sheet-1', name: 'Akvárium napló', modifiedTime: '2025-05-01T10:00:00Z' },
  { id: 'sheet-private', name: 'Private Tax Return', modifiedTime: '2025-05-02T10:00:00Z' },
];

const SAMPLE_WORKBOOK: LoadedSpreadsheetWorkbook = {
  spreadsheetId: 'sheet-1',
  spreadsheetName: 'Akvárium napló',
  aquariumTabs: [],
  ignoredTabNames: ['Notes'],
  loadedAt: '2025-05-01T10:00:00Z',
};

describe('sessionCache', () => {
  // Verifies remember preference defaults to false (opt-in) and clears cached workspace when turned off
  it('defaults remember preference to false and clears cache when disabled', () => {
    expect(getRememberPreference()).toBe(false);
    saveCachedWorkspace('uid-1', 'a@b.com', SAMPLE_FILES, SAMPLE_WORKBOOK);
    expect(loadCachedWorkspace('uid-1')).toBeNull();

    setRememberPreference(true);
    expect(getRememberPreference()).toBe(true);
    saveCachedWorkspace('uid-1', 'a@b.com', SAMPLE_FILES, SAMPLE_WORKBOOK);
    expect(loadCachedWorkspace('uid-1')).not.toBeNull();

    setRememberPreference(false);
    expect(getRememberPreference()).toBe(false);
    expect(loadCachedWorkspace('uid-1')).toBeNull();
  });

  // Verifies cached workspace never contains OAuth tokens or unrelated Drive files
  it('saves only active spreadsheet metadata by uid without storing access tokens', () => {
    setRememberPreference(true);
    saveCachedWorkspace('uid-123', 'user@example.com', SAMPLE_FILES, SAMPLE_WORKBOOK);
    const raw = localStorage.getItem('aqualab_cached_workspace_v1') ?? '';
    expect(raw).not.toContain('accessToken');
    expect(raw).not.toContain('Private Tax Return');

    const loaded = loadCachedWorkspace('uid-123');
    expect(loaded?.uid).toBe('uid-123');
    expect(loaded?.workbook.spreadsheetId).toBe('sheet-1');
    expect(loaded?.driveFiles).toEqual([SAMPLE_FILES[0]]);
  });

  // Verifies cross-account isolation: mismatched uid invalidates and removes cached data
  it('rejects and clears cached workspace when uid does not match', () => {
    setRememberPreference(true);
    saveCachedWorkspace('uid-owner', 'owner@example.com', SAMPLE_FILES, SAMPLE_WORKBOOK);
    expect(loadCachedWorkspace('uid-other')).toBeNull();
    expect(localStorage.getItem('aqualab_cached_workspace_v1')).toBeNull();
  });

  // Verifies cache expires strictly after REMEMBER_SESSION_DAYS
  it('expires cached workspace once Date.now() reaches expiresAt', () => {
    vi.useFakeTimers();
    const start = new Date('2025-05-01T00:00:00Z');
    vi.setSystemTime(start);

    setRememberPreference(true);
    saveCachedWorkspace('uid-1', null, SAMPLE_FILES, SAMPLE_WORKBOOK);
    vi.advanceTimersByTime(REMEMBER_SESSION_DAYS * 24 * 60 * 60 * 1000 - 1);
    expect(loadCachedWorkspace('uid-1')).not.toBeNull();

    vi.advanceTimersByTime(1);
    expect(loadCachedWorkspace('uid-1')).toBeNull();
    vi.useRealTimers();
  });

  // Verifies corrupt JSON and invalid schema are cleared safely
  it('clears corrupt or malformed cache payloads', () => {
    setRememberPreference(true);
    localStorage.setItem('aqualab_cached_workspace_v1', '{not-json');
    expect(loadCachedWorkspace('uid-1')).toBeNull();
    expect(localStorage.getItem('aqualab_cached_workspace_v1')).toBeNull();

    localStorage.setItem(
      'aqualab_cached_workspace_v1',
      JSON.stringify({ uid: 'uid-1', expiresAt: Date.now() + 99999, workbook: {} })
    );
    expect(loadCachedWorkspace('uid-1')).toBeNull();
  });

  // Verifies clearCachedWorkspace removes the cache key
  it('clears cached workspace explicitly', () => {
    setRememberPreference(true);
    saveCachedWorkspace('uid-1', null, SAMPLE_FILES, SAMPLE_WORKBOOK);
    clearCachedWorkspace();
    expect(localStorage.getItem('aqualab_cached_workspace_v1')).toBeNull();
  });

  // Verifies storage exceptions fail gracefully without crashing
  it('fails gracefully when localStorage throws', () => {
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(getRememberPreference()).toBe(false);
    expect(() => setRememberPreference(false)).not.toThrow();
    expect(() =>
      saveCachedWorkspace('uid-1', null, SAMPLE_FILES, SAMPLE_WORKBOOK)
    ).not.toThrow();
    expect(loadCachedWorkspace('uid-1')).toBeNull();
    getSpy.mockRestore();
    setSpy.mockRestore();
  });
});
