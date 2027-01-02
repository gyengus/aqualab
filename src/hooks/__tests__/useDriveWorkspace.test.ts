import { act, renderHook, waitFor } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DriveSpreadsheetFile,
  LoadedSpreadsheetWorkbook,
} from '../../services/googleSheetsService';
import {
  saveCachedWorkspace,
  setRememberPreference,
} from '../../services/sessionCache';
import { useDriveWorkspace } from '../useDriveWorkspace';

const mockInitAuth = vi.fn();
const mockGoogleSignIn = vi.fn();
const mockLogout = vi.fn().mockResolvedValue(undefined);
const mockClearAccessToken = vi.fn();

const mockListDriveSpreadsheets = vi.fn();
const mockLoadSpreadsheetAquariums = vi.fn();

vi.mock('../../services/googleAuth', () => ({
  initAuth: (...args: unknown[]) => mockInitAuth(...args),
  googleSignIn: (...args: unknown[]) => mockGoogleSignIn(...args),
  logout: (...args: unknown[]) => mockLogout(...args),
  clearAccessToken: (...args: unknown[]) => mockClearAccessToken(...args),
}));

vi.mock('../../services/googleSheetsService', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../services/googleSheetsService')
  >();
  return {
    ...actual,
    listDriveSpreadsheets: (...args: unknown[]) =>
      mockListDriveSpreadsheets(...args),
    loadSpreadsheetAquariums: (...args: unknown[]) =>
      mockLoadSpreadsheetAquariums(...args),
  };
});

const SAMPLE_WORKBOOK: LoadedSpreadsheetWorkbook = {
  spreadsheetId: 'sheet-1',
  spreadsheetName: 'Akvárium 2025',
  aquariumTabs: [],
  ignoredTabNames: [],
  loadedAt: '2025-05-01T10:00:00Z',
};

const ALL_FILES: DriveSpreadsheetFile[] = [
  { id: 'sheet-1', name: 'Akvárium 2025', modifiedTime: '2025-05-01T10:00:00Z' },
  { id: 'sheet-2', name: 'Nano Tank', modifiedTime: '2025-04-20T10:00:00Z' },
];

describe('useDriveWorkspace', () => {
  beforeEach(() => {
    localStorage.clear();
    mockInitAuth.mockReset();
    mockGoogleSignIn.mockReset();
    mockListDriveSpreadsheets.mockReset();
    mockLoadSpreadsheetAquariums.mockReset();
  });

  it('handles Firebase initialization errors gracefully without throwing', async () => {
    mockInitAuth.mockImplementationOnce(() => {
      throw new Error('Missing Firebase env');
    });

    const { result } = renderHook(() => useDriveWorkspace(vi.fn()));
    await waitFor(() => {
      expect(result.current.isCheckingAuth).toBe(false);
    });
    expect(result.current.needsAuth).toBe(true);
    expect(result.current.authNotice).toBe('Missing Firebase env');
  });

  it('does not persist spreadsheet or tab selection to localStorage when rememberMe is false', async () => {
    mockInitAuth.mockImplementationOnce(
      (cb: (u: User | null, t: string | null) => void) => {
        cb(null, null);
        return vi.fn();
      }
    );
    mockGoogleSignIn.mockResolvedValueOnce({
      user: { uid: 'u1', email: 'a@b.com' } as User,
      accessToken: 'tok-1',
    });
    mockListDriveSpreadsheets.mockResolvedValueOnce(ALL_FILES);
    mockLoadSpreadsheetAquariums.mockResolvedValueOnce(SAMPLE_WORKBOOK);

    const { result } = renderHook(() => useDriveWorkspace(vi.fn()));
    await act(async () => {
      await result.current.handleLogin();
    });

    expect(localStorage.getItem('aqualab_drive_spreadsheet_id_v1')).toBeNull();
    expect(localStorage.getItem('aqualab_drive_tab_name_v1')).toBeNull();
  });

  it('recovers full Drive file list on refresh after hydrating from single-file cache', async () => {
    setRememberPreference(true);
    saveCachedWorkspace('u1', 'a@b.com', ALL_FILES, SAMPLE_WORKBOOK);

    mockInitAuth.mockImplementationOnce(
      (cb: (u: User | null, t: string | null) => void) => {
        cb({ uid: 'u1', email: 'a@b.com' } as User, null);
        return vi.fn();
      }
    );
    mockGoogleSignIn.mockResolvedValueOnce({
      user: { uid: 'u1', email: 'a@b.com' } as User,
      accessToken: 'fresh-tok',
    });
    mockListDriveSpreadsheets.mockResolvedValueOnce(ALL_FILES);
    mockLoadSpreadsheetAquariums.mockResolvedValueOnce(SAMPLE_WORKBOOK);

    const { result } = renderHook(() => useDriveWorkspace(vi.fn()));
    // Cached state only has the active spreadsheet
    expect(result.current.driveFiles).toHaveLength(1);

    await act(async () => {
      await result.current.handleRefreshFromDrive();
    });

    // After refresh, all Drive spreadsheets are available again in the selector
    expect(mockListDriveSpreadsheets).toHaveBeenCalledTimes(1);
    expect(result.current.driveFiles).toHaveLength(2);
  });
});
