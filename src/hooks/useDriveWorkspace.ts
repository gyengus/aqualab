import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../services/googleAuth';
import {
  DriveSpreadsheetFile,
  GoogleAuthExpiredError,
  LoadedSpreadsheetWorkbook,
  listDriveSpreadsheets,
  loadSpreadsheetAquariums,
  pickDefaultSpreadsheet,
} from '../services/googleSheetsService';
import {
  clearCachedWorkspace,
  getRememberPreference,
  loadCachedWorkspace,
  saveCachedWorkspace,
  setRememberPreference,
} from '../services/sessionCache';

const STORAGE_KEY_SPREADSHEET_ID = 'aqualab_drive_spreadsheet_id_v1';
const STORAGE_KEY_TAB_NAME = 'aqualab_drive_tab_name_v1';

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function formatSignInError(err: unknown): string {
  const code = (err as { code?: string })?.code;
  if (code === 'auth/popup-blocked') {
    return 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Sign-in was cancelled. Click Sign in to try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error during sign-in. Please check your connection and try again.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Sign-in failed. Please try again.';
}

function clearUserSelectionStorage(): void {
  clearCachedWorkspace();
  try {
    localStorage.removeItem(STORAGE_KEY_SPREADSHEET_ID);
    localStorage.removeItem(STORAGE_KEY_TAB_NAME);
  } catch {
    // Ignore storage errors
  }
}

function persistSelectionIfRemembered(
  remember: boolean,
  spreadsheetId?: string | null,
  tabName?: string | null
): void {
  if (!remember) return;
  try {
    if (spreadsheetId) {
      localStorage.setItem(STORAGE_KEY_SPREADSHEET_ID, spreadsheetId);
    }
    if (tabName) {
      localStorage.setItem(STORAGE_KEY_TAB_NAME, tabName);
    }
  } catch {
    // Ignore storage errors
  }
}

function readStoredSelection(remember: boolean): {
  spreadsheetId: string | null;
  tabName: string | null;
} {
  if (!remember) return { spreadsheetId: null, tabName: null };
  try {
    return {
      spreadsheetId: localStorage.getItem(STORAGE_KEY_SPREADSHEET_ID),
      tabName: localStorage.getItem(STORAGE_KEY_TAB_NAME),
    };
  } catch {
    return { spreadsheetId: null, tabName: null };
  }
}

export interface UseDriveWorkspaceResult {
  isCheckingAuth: boolean;
  needsAuth: boolean;
  token: string | null;
  user: User | null;
  rememberMe: boolean;
  isLoggingIn: boolean;
  authNotice: string | null;
  driveFiles: DriveSpreadsheetFile[];
  selectedSpreadsheetId: string | null;
  workbook: LoadedSpreadsheetWorkbook | null;
  activeTabName: string | null;
  isLoadingDrive: boolean;
  driveError: string | null;
  setWorkbook: React.Dispatch<
    React.SetStateAction<LoadedSpreadsheetWorkbook | null>
  >;
  handleToggleRememberMe: (next: boolean) => void;
  handleLogin: (options?: {
    loginHint?: string | null;
    promptAccountSelect?: boolean;
  }) => Promise<void>;
  handleSignOut: () => Promise<void>;
  handleSelectSpreadsheet: (
    newId: string
  ) => Promise<LoadedSpreadsheetWorkbook | null>;
  handleSelectAquariumTab: (tabName: string) => void;
  handleRefreshFromDrive: () => Promise<LoadedSpreadsheetWorkbook | null>;
}

export function useDriveWorkspace(
  onStatusNotice: (message: string) => void
): UseDriveWorkspaceResult {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [rememberMe, setRememberMe] = useState<boolean>(() =>
    getRememberPreference()
  );
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState<
    string | null
  >(() => readStoredSelection(getRememberPreference()).spreadsheetId);
  const [workbook, setWorkbook] = useState<LoadedSpreadsheetWorkbook | null>(
    null
  );
  const [activeTabName, setActiveTabName] = useState<string | null>(
    () => readStoredSelection(getRememberPreference()).tabName
  );
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const userRef = useRef<User | null>(null);
  const rememberMeRef = useRef<boolean>(rememberMe);
  const driveFilesRef = useRef<DriveSpreadsheetFile[]>(driveFiles);
  const workbookRef = useRef<LoadedSpreadsheetWorkbook | null>(workbook);
  const bootstrappedTokenRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    rememberMeRef.current = rememberMe;
  }, [rememberMe]);
  useEffect(() => {
    driveFilesRef.current = driveFiles;
  }, [driveFiles]);
  useEffect(() => {
    workbookRef.current = workbook;
  }, [workbook]);

  const startNewRequest = useCallback((): {
    seq: number;
    signal: AbortSignal;
  } => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    requestSeqRef.current += 1;
    return { seq: requestSeqRef.current, signal: controller.signal };
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleSessionExpired = useCallback(
    (message?: string) => {
      clearAccessToken();
      bootstrappedTokenRef.current = null;
      setToken(null);
      if (workbookRef.current) {
        onStatusNotice(
          'Google Drive access token expired. Click Refresh to sync live updates.'
        );
      } else {
        setNeedsAuth(true);
        setAuthNotice(
          message ??
            'Your Google session expired. Please sign in again to load the latest data from Google Drive.'
        );
      }
    },
    [onStatusNotice]
  );

  const applyLoadedWorkbook = useCallback(
    (
      loaded: LoadedSpreadsheetWorkbook,
      preferredTab: string | null | undefined,
      filesForCache: DriveSpreadsheetFile[],
      activeUser?: User | null
    ) => {
      setWorkbook(loaded);
      setSelectedSpreadsheetId(loaded.spreadsheetId);

      let matchedTab: string | null = null;
      if (loaded.aquariumTabs.length > 0) {
        matchedTab =
          preferredTab &&
          loaded.aquariumTabs.some((t) => t.tabName === preferredTab)
            ? preferredTab
            : loaded.aquariumTabs[0].tabName;
      }
      setActiveTabName(matchedTab);
      persistSelectionIfRemembered(
        rememberMeRef.current,
        loaded.spreadsheetId,
        matchedTab
      );

      const targetUser = activeUser ?? userRef.current;
      if (targetUser && rememberMeRef.current) {
        saveCachedWorkspace(
          targetUser.uid,
          targetUser.email,
          filesForCache,
          loaded
        );
      }
    },
    []
  );

  const fetchSpreadsheet = useCallback(
    async (
      accessToken: string,
      spreadsheetId: string,
      modifiedTime?: string,
      preferredTab?: string | null,
      filesForCache?: DriveSpreadsheetFile[]
    ): Promise<LoadedSpreadsheetWorkbook | null> => {
      const { seq, signal } = startNewRequest();
      setIsLoadingDrive(true);
      setDriveError(null);
      try {
        const loaded = await loadSpreadsheetAquariums(
          accessToken,
          spreadsheetId,
          modifiedTime,
          signal
        );
        if (seq !== requestSeqRef.current) return null;
        applyLoadedWorkbook(
          loaded,
          preferredTab,
          filesForCache ?? driveFilesRef.current
        );
        return loaded;
      } catch (err) {
        if (isAbortError(err) || seq !== requestSeqRef.current) return null;
        if (err instanceof GoogleAuthExpiredError) {
          handleSessionExpired(err.message);
          return null;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to load spreadsheet from Google Sheets.';
        setDriveError(msg);
        return null;
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoadingDrive(false);
        }
      }
    },
    [applyLoadedWorkbook, handleSessionExpired, startNewRequest]
  );

  const bootstrapFromDrive = useCallback(
    async (
      accessToken: string,
      activeUser?: User | null
    ): Promise<LoadedSpreadsheetWorkbook | null> => {
      bootstrappedTokenRef.current = accessToken;
      const { seq, signal } = startNewRequest();
      setIsLoadingDrive(true);
      setDriveError(null);
      try {
        const files = await listDriveSpreadsheets(accessToken, signal);
        if (seq !== requestSeqRef.current) return null;
        setDriveFiles(files);

        if (files.length === 0) {
          setWorkbook(null);
          setSelectedSpreadsheetId(null);
          setActiveTabName(null);
          return null;
        }

        const stored = readStoredSelection(rememberMeRef.current);
        const primaryFile = pickDefaultSpreadsheet(files, stored.spreadsheetId);
        if (!primaryFile) return null;

        let loaded = await loadSpreadsheetAquariums(
          accessToken,
          primaryFile.id,
          primaryFile.modifiedTime,
          signal
        );
        if (seq !== requestSeqRef.current) return null;

        // If no stored preference and the default file had no aquarium tabs,
        // inspect up to 2 additional recently modified spreadsheets before finishing load.
        if (loaded.aquariumTabs.length === 0 && !stored.spreadsheetId) {
          const candidates = files
            .filter((f) => f.id !== primaryFile.id)
            .slice(0, 2);
          for (const candidate of candidates) {
            const alt = await loadSpreadsheetAquariums(
              accessToken,
              candidate.id,
              candidate.modifiedTime,
              signal
            );
            if (seq !== requestSeqRef.current) return null;
            if (alt.aquariumTabs.length > 0) {
              loaded = alt;
              break;
            }
          }
        }

        applyLoadedWorkbook(loaded, stored.tabName, files, activeUser);
        return loaded;
      } catch (err) {
        if (isAbortError(err) || seq !== requestSeqRef.current) return null;
        if (err instanceof GoogleAuthExpiredError) {
          handleSessionExpired(err.message);
          return null;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not list spreadsheets from Google Drive.';
        setDriveError(msg);
        return null;
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoadingDrive(false);
        }
      }
    },
    [applyLoadedWorkbook, handleSessionExpired, startNewRequest]
  );

  useEffect(() => {
    try {
      const unsubscribe = initAuth((authUser, authToken) => {
        if (!authUser) {
          clearUserSelectionStorage();
          userRef.current = null;
          setUser(null);
          setToken(null);
          setWorkbook(null);
          setDriveFiles([]);
          setSelectedSpreadsheetId(null);
          setActiveTabName(null);
          setNeedsAuth(true);
          setIsCheckingAuth(false);
          return;
        }

        userRef.current = authUser;
        setUser(authUser);

        if (authToken) {
          setToken(authToken);
          setNeedsAuth(false);
          setIsCheckingAuth(false);
          return;
        }

        const cached = rememberMeRef.current
          ? loadCachedWorkspace(authUser.uid)
          : null;
        if (cached) {
          setDriveFiles(cached.driveFiles);
          setWorkbook(cached.workbook);
          setSelectedSpreadsheetId(cached.workbook.spreadsheetId);
          const { tabName: storedTab } = readStoredSelection(
            rememberMeRef.current
          );
          const tabs = cached.workbook.aquariumTabs;
          const matchedTab =
            storedTab && tabs.some((t) => t.tabName === storedTab)
              ? storedTab
              : tabs[0]?.tabName ?? null;
          setActiveTabName(matchedTab);
          setToken(null);
          setNeedsAuth(false);
          setIsCheckingAuth(false);
        } else {
          setToken(null);
          setNeedsAuth(true);
          setIsCheckingAuth(false);
        }
      });
      return unsubscribe;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Authentication could not be initialized.';
      queueMicrotask(() => {
        setAuthNotice(msg);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      });
      return undefined;
    }
  }, []);

  useEffect(() => {
    if (
      !needsAuth &&
      token &&
      bootstrappedTokenRef.current !== token &&
      !workbook &&
      !isLoadingDrive &&
      !driveError
    ) {
      void bootstrapFromDrive(token, userRef.current);
    }
  }, [
    needsAuth,
    token,
    workbook,
    isLoadingDrive,
    driveError,
    bootstrapFromDrive,
  ]);

  const handleToggleRememberMe = (next: boolean) => {
    setRememberMe(next);
    rememberMeRef.current = next;
    setRememberPreference(next);
    if (!next) {
      clearUserSelectionStorage();
    }
  };

  const handleLogin = async (options?: {
    loginHint?: string | null;
    promptAccountSelect?: boolean;
  }) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn({
        loginHint: options?.loginHint,
        promptAccountSelect: options?.promptAccountSelect,
        rememberMe: rememberMeRef.current,
      });
      userRef.current = result.user;
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      setWorkbook(null);
      setDriveError(null);
      await bootstrapFromDrive(result.accessToken, result.user);
    } catch (err) {
      setAuthNotice(formatSignInError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const ensureDriveAccessToken = async (): Promise<{
    accessToken: string;
    switchedAccount: boolean;
  } | null> => {
    if (token) return { accessToken: token, switchedAccount: false };
    const prevUid = userRef.current?.uid ?? null;
    try {
      const result = await googleSignIn({
        loginHint: userRef.current?.email,
        rememberMe: rememberMeRef.current,
      });
      const switchedAccount = prevUid !== null && prevUid !== result.user.uid;
      if (switchedAccount) {
        clearUserSelectionStorage();
      }
      userRef.current = result.user;
      setUser(result.user);
      setToken(result.accessToken);
      return { accessToken: result.accessToken, switchedAccount };
    } catch (err) {
      if (workbookRef.current) {
        onStatusNotice(
          'Google Drive sync was cancelled. Showing your cached data.'
        );
      } else {
        setNeedsAuth(true);
        setAuthNotice(formatSignInError(err));
      }
      return null;
    }
  };

  const handleSignOut = async () => {
    abortControllerRef.current?.abort();
    clearUserSelectionStorage();
    bootstrappedTokenRef.current = null;
    await logout();
    userRef.current = null;
    setUser(null);
    setToken(null);
    setWorkbook(null);
    setDriveFiles([]);
    setSelectedSpreadsheetId(null);
    setActiveTabName(null);
    setNeedsAuth(true);
  };

  const handleSelectSpreadsheet = async (
    newId: string
  ): Promise<LoadedSpreadsheetWorkbook | null> => {
    if (!newId) return null;
    const authResult = await ensureDriveAccessToken();
    if (!authResult) return null;
    if (authResult.switchedAccount) {
      return bootstrapFromDrive(authResult.accessToken, userRef.current);
    }
    const file = driveFilesRef.current.find((f) => f.id === newId);
    return fetchSpreadsheet(
      authResult.accessToken,
      newId,
      file?.modifiedTime,
      null
    );
  };

  const handleSelectAquariumTab = (tabName: string) => {
    setActiveTabName(tabName);
    persistSelectionIfRemembered(rememberMeRef.current, null, tabName);
  };

  const handleRefreshFromDrive =
    async (): Promise<LoadedSpreadsheetWorkbook | null> => {
      const authResult = await ensureDriveAccessToken();
      if (!authResult) return null;
      if (authResult.switchedAccount || !selectedSpreadsheetId) {
        return bootstrapFromDrive(authResult.accessToken, userRef.current);
      }

      // Always re-fetch the Drive file list so sessions restored from cache
      // recover all spreadsheets in the dropdown (not just the single cached sheet).
      const { seq, signal } = startNewRequest();
      setIsLoadingDrive(true);
      setDriveError(null);
      try {
        const files = await listDriveSpreadsheets(authResult.accessToken, signal);
        if (seq !== requestSeqRef.current) return null;
        setDriveFiles(files);

        const targetFile =
          files.find((f) => f.id === selectedSpreadsheetId) ??
          pickDefaultSpreadsheet(files, null);
        if (!targetFile) {
          setWorkbook(null);
          setSelectedSpreadsheetId(null);
          setActiveTabName(null);
          return null;
        }

        const loaded = await loadSpreadsheetAquariums(
          authResult.accessToken,
          targetFile.id,
          targetFile.modifiedTime,
          signal
        );
        if (seq !== requestSeqRef.current) return null;
        applyLoadedWorkbook(loaded, activeTabName, files);
        return loaded;
      } catch (err) {
        if (isAbortError(err) || seq !== requestSeqRef.current) return null;
        if (err instanceof GoogleAuthExpiredError) {
          handleSessionExpired(err.message);
          return null;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to refresh spreadsheet from Google Drive.';
        setDriveError(msg);
        return null;
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoadingDrive(false);
        }
      }
    };

  return {
    isCheckingAuth,
    needsAuth,
    token,
    user,
    rememberMe,
    isLoggingIn,
    authNotice,
    driveFiles,
    selectedSpreadsheetId,
    workbook,
    activeTabName,
    isLoadingDrive,
    driveError,
    setWorkbook,
    handleToggleRememberMe,
    handleLogin,
    handleSignOut,
    handleSelectSpreadsheet,
    handleSelectAquariumTab,
    handleRefreshFromDrive,
  };
}
