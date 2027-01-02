import type {
  DriveSpreadsheetFile,
  LoadedSpreadsheetWorkbook,
} from './googleSheetsService';

export const REMEMBER_SESSION_DAYS = 7;
const REMEMBER_DURATION_MS = REMEMBER_SESSION_DAYS * 24 * 60 * 60 * 1000;

const STORAGE_KEY_REMEMBER_PREF = 'aqualab_remember_session_v1';
const STORAGE_KEY_WORKSPACE_CACHE = 'aqualab_cached_workspace_v1';

export interface CachedWorkspaceSnapshot {
  uid: string;
  email: string | null;
  driveFiles: DriveSpreadsheetFile[];
  workbook: LoadedSpreadsheetWorkbook;
  savedAt: number;
  expiresAt: number;
}

export function getRememberPreference(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REMEMBER_PREF);
    // Opt-in by default so Drive metadata and workbook snapshots are not persisted on shared devices
    return raw === 'true';
  } catch {
    return false;
  }
}

export function setRememberPreference(remember: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY_REMEMBER_PREF, remember ? 'true' : 'false');
    if (!remember) {
      localStorage.removeItem(STORAGE_KEY_WORKSPACE_CACHE);
    }
  } catch {
    // Ignore storage errors
  }
}

export function saveCachedWorkspace(
  uid: string,
  email: string | null,
  driveFiles: DriveSpreadsheetFile[],
  workbook: LoadedSpreadsheetWorkbook
): void {
  if (!uid || !getRememberPreference()) return;
  const activeDriveFiles = driveFiles.filter(
    (f) => f.id === workbook.spreadsheetId
  );
  const now = Date.now();
  const payload: CachedWorkspaceSnapshot = {
    uid,
    email,
    driveFiles: activeDriveFiles,
    workbook,
    savedAt: now,
    expiresAt: now + REMEMBER_DURATION_MS,
  };
  try {
    localStorage.setItem(STORAGE_KEY_WORKSPACE_CACHE, JSON.stringify(payload));
  } catch {
    // Ignore quota or storage errors
  }
}

export function loadCachedWorkspace(uid: string): CachedWorkspaceSnapshot | null {
  if (!uid || !getRememberPreference()) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_WORKSPACE_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWorkspaceSnapshot>;
    if (
      !parsed ||
      parsed.uid !== uid ||
      typeof parsed.expiresAt !== 'number' ||
      Date.now() >= parsed.expiresAt ||
      !parsed.workbook ||
      !Array.isArray(parsed.workbook.aquariumTabs) ||
      !Array.isArray(parsed.driveFiles)
    ) {
      localStorage.removeItem(STORAGE_KEY_WORKSPACE_CACHE);
      return null;
    }
    return parsed as CachedWorkspaceSnapshot;
  } catch {
    try {
      localStorage.removeItem(STORAGE_KEY_WORKSPACE_CACHE);
    } catch {
      // Ignore storage errors
    }
    return null;
  }
}

export function clearCachedWorkspace(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_WORKSPACE_CACHE);
  } catch {
    // Ignore storage errors
  }
}
