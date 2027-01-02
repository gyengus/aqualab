import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Download,
  GitCompareArrows,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Sun,
  Table2,
  X,
} from 'lucide-react';
import {
  AquariumDataset,
  AquariumRecord,
  ParamKey,
  serializeDatasetToCsv,
} from './data/aquariumData';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  DriveSpreadsheetFile,
  GoogleAuthExpiredError,
  LoadedSpreadsheetWorkbook,
  listDriveSpreadsheets,
  loadSpreadsheetAquariums,
  pickDefaultSpreadsheet,
} from './services/googleSheetsService';
import {
  clearCachedWorkspace,
  getRememberPreference,
  loadCachedWorkspace,
  saveCachedWorkspace,
  setRememberPreference,
} from './services/sessionCache';
import { SignedOutLanding } from './components/SignedOutLanding';
import { TrendsView } from './components/TrendsView';
import { SmallMultiplesView } from './components/SmallMultiplesView';
import { CorrelationsView } from './components/CorrelationsView';
import { DistributionsView } from './components/DistributionsView';
import { DataLedgerView } from './components/DataLedgerView';

type ViewId =
  | 'trends'
  | 'multiples'
  | 'correlations'
  | 'distributions'
  | 'ledger';

const STORAGE_KEY_THEME = 'aqualab_theme_v1';
const STORAGE_KEY_SPREADSHEET_ID = 'aqualab_drive_spreadsheet_id_v1';
const STORAGE_KEY_TAB_NAME = 'aqualab_drive_tab_name_v1';

function clearUserSelectionStorage(): void {
  clearCachedWorkspace();
  try {
    localStorage.removeItem(STORAGE_KEY_SPREADSHEET_ID);
    localStorage.removeItem(STORAGE_KEY_TAB_NAME);
  } catch {
    // Ignore storage errors
  }
}

const NAV_ITEMS: {
  id: ViewId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'trends', label: 'Time Series', icon: Activity },
  { id: 'multiples', label: 'Small Multiples', icon: LayoutGrid },
  { id: 'correlations', label: 'Correlations', icon: GitCompareArrows },
  { id: 'distributions', label: 'Distributions & Eras', icon: BarChart3 },
  { id: 'ledger', label: 'Data Ledger', icon: Table2 },
];

export default function App() {
  // Auth state (gated strictly behind real Google Workspace sign-in)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [rememberMe, setRememberMe] = useState<boolean>(() =>
    getRememberPreference()
  );
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const userRef = useRef<User | null>(null);
  const rememberMeRef = useRef<boolean>(rememberMe);
  const bootstrappedTokenRef = useRef<string | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    rememberMeRef.current = rememberMe;
  }, [rememberMe]);

  // Live Google Drive & Sheets workbook state
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState<string | null>(
    () => {
      try {
        return localStorage.getItem(STORAGE_KEY_SPREADSHEET_ID);
      } catch {
        return null;
      }
    }
  );
  const [workbook, setWorkbook] = useState<LoadedSpreadsheetWorkbook | null>(null);
  const [activeTabName, setActiveTabName] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_TAB_NAME);
    } catch {
      return null;
    }
  });
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  // Dashboard interactive view state
  const [activeView, setActiveView] = useState<ViewId>('trends');
  const [timeRange, setTimeRange] = useState<string>('all');
  const [selectedParams, setSelectedParams] = useState<ParamKey[]>(['TDS', 'pH']);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_THEME) === 'dark';
    } catch {
      return false;
    }
  });

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEY_THEME, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  // Auto-clear brief status toast
  useEffect(() => {
    if (!statusNotice) return;
    const t = setTimeout(() => setStatusNotice(null), 3500);
    return () => clearTimeout(t);
  }, [statusNotice]);

  // Handle 401 session expiry cleanly
  const handleSessionExpired = useCallback(
    (message?: string) => {
      clearAccessToken();
      bootstrappedTokenRef.current = null;
      setToken(null);
      if (workbook) {
        setStatusNotice(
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
    [workbook]
  );

  // Load a specific spreadsheet's tabs from Google Sheets
  const fetchSpreadsheet = useCallback(
    async (
      accessToken: string,
      spreadsheetId: string,
      modifiedTime?: string,
      preferredTab?: string | null,
      filesForCache?: DriveSpreadsheetFile[]
    ) => {
      setIsLoadingDrive(true);
      setDriveError(null);
      try {
        const loaded = await loadSpreadsheetAquariums(
          accessToken,
          spreadsheetId,
          modifiedTime
        );
        setWorkbook(loaded);
        setSelectedSpreadsheetId(spreadsheetId);
        try {
          localStorage.setItem(STORAGE_KEY_SPREADSHEET_ID, spreadsheetId);
        } catch {
          // Ignore storage errors
        }

        if (loaded.aquariumTabs.length > 0) {
          const matchedTab =
            preferredTab &&
            loaded.aquariumTabs.some((t) => t.tabName === preferredTab)
              ? preferredTab
              : loaded.aquariumTabs[0].tabName;
          setActiveTabName(matchedTab);
          try {
            localStorage.setItem(STORAGE_KEY_TAB_NAME, matchedTab);
          } catch {
            // Ignore storage errors
          }
        } else {
          setActiveTabName(null);
        }

        const currentUser = userRef.current;
        if (currentUser && rememberMeRef.current) {
          saveCachedWorkspace(
            currentUser.uid,
            currentUser.email,
            filesForCache ?? driveFiles,
            loaded
          );
        }
        return loaded;
      } catch (err) {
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
        setIsLoadingDrive(false);
      }
    },
    [driveFiles, handleSessionExpired]
  );

  // Startup Drive bootstrap: list spreadsheets, pick the latest/preferred aquarium sheet, and load its aquarium tabs
  const bootstrapFromDrive = useCallback(
    async (accessToken: string, activeUser?: User | null) => {
      bootstrappedTokenRef.current = accessToken;
      setIsLoadingDrive(true);
      setDriveError(null);
      try {
        const files = await listDriveSpreadsheets(accessToken);
        setDriveFiles(files);

        if (files.length === 0) {
          setWorkbook(null);
          setActiveTabName(null);
          setIsLoadingDrive(false);
          return;
        }

        let storedSheetId: string | null = null;
        let storedTab: string | null = null;
        try {
          storedSheetId = localStorage.getItem(STORAGE_KEY_SPREADSHEET_ID);
          storedTab = localStorage.getItem(STORAGE_KEY_TAB_NAME);
        } catch {
          // Ignore storage errors
        }

        const primaryFile = pickDefaultSpreadsheet(files, storedSheetId);
        if (!primaryFile) {
          setIsLoadingDrive(false);
          return;
        }

        const loaded = await fetchSpreadsheet(
          accessToken,
          primaryFile.id,
          primaryFile.modifiedTime,
          storedTab,
          files
        );

        // If no stored preference and the default file had no aquarium tabs,
        // inspect up to 2 additional recently modified spreadsheets automatically.
        if (loaded && loaded.aquariumTabs.length === 0 && !storedSheetId) {
          const candidates = files
            .filter((f) => f.id !== primaryFile.id)
            .slice(0, 2);
          for (const candidate of candidates) {
            const alt = await loadSpreadsheetAquariums(
              accessToken,
              candidate.id,
              candidate.modifiedTime
            );
            if (alt.aquariumTabs.length > 0) {
              setWorkbook(alt);
              setSelectedSpreadsheetId(candidate.id);
              setActiveTabName(alt.aquariumTabs[0].tabName);
              try {
                localStorage.setItem(STORAGE_KEY_SPREADSHEET_ID, candidate.id);
                localStorage.setItem(
                  STORAGE_KEY_TAB_NAME,
                  alt.aquariumTabs[0].tabName
                );
              } catch {
                // Ignore storage errors
              }
              const targetUser = activeUser ?? userRef.current;
              if (targetUser && rememberMeRef.current) {
                saveCachedWorkspace(
                  targetUser.uid,
                  targetUser.email,
                  files,
                  alt
                );
              }
              break;
            }
          }
        }
      } catch (err) {
        if (err instanceof GoogleAuthExpiredError) {
          handleSessionExpired(err.message);
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not list spreadsheets from Google Drive.';
        setDriveError(msg);
      } finally {
        setIsLoadingDrive(false);
      }
    },
    [fetchSpreadsheet, handleSessionExpired]
  );

  // Initialize Firebase Auth listener on mount
  useEffect(() => {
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

      // Firebase remembers the user across reloads; restore cached Drive snapshot if available
      const cached = rememberMeRef.current
        ? loadCachedWorkspace(authUser.uid)
        : null;
      if (cached) {
        setDriveFiles(cached.driveFiles);
        setWorkbook(cached.workbook);
        setSelectedSpreadsheetId(cached.workbook.spreadsheetId);
        let storedTab: string | null = null;
        try {
          storedTab = localStorage.getItem(STORAGE_KEY_TAB_NAME);
        } catch {
          // Ignore storage errors
        }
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
  }, []);

  // Automatically load the latest data from Drive whenever we have a valid access token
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
  }, [needsAuth, token, workbook, isLoadingDrive, driveError, bootstrapFromDrive]);

  const handleToggleRememberMe = (next: boolean) => {
    setRememberMe(next);
    rememberMeRef.current = next;
    setRememberPreference(next);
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
    } catch {
      setAuthNotice(
        'Sign-in was cancelled or blocked. Please allow pop-ups and try again.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Obtain a fresh in-memory Drive token in place when the user triggers a live Drive action
  const ensureDriveAccessToken = async (): Promise<string | null> => {
    if (token) return token;
    try {
      const result = await googleSignIn({
        loginHint: userRef.current?.email,
        rememberMe: rememberMeRef.current,
      });
      userRef.current = result.user;
      setUser(result.user);
      setToken(result.accessToken);
      return result.accessToken;
    } catch {
      if (workbook) {
        setStatusNotice(
          'Google Drive sync was cancelled. Showing your cached data.'
        );
      } else {
        setNeedsAuth(true);
        setAuthNotice(
          'Sign-in was cancelled or blocked. Please allow pop-ups and try again.'
        );
      }
      return null;
    }
  };

  const handleSignOut = async () => {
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

  const handleSelectSpreadsheet = async (newId: string) => {
    if (!newId) return;
    const activeToken = await ensureDriveAccessToken();
    if (!activeToken) return;
    const file = driveFiles.find((f) => f.id === newId);
    setTimeRange('all');
    const loaded = await fetchSpreadsheet(
      activeToken,
      newId,
      file?.modifiedTime,
      null
    );
    if (loaded) {
      setStatusNotice(
        `Loaded "${loaded.spreadsheetName}" (${loaded.aquariumTabs.length} aquarium tab${
          loaded.aquariumTabs.length === 1 ? '' : 's'
        }).`
      );
    }
  };

  const handleSelectAquariumTab = (tabName: string) => {
    setActiveTabName(tabName);
    setTimeRange('all');
    try {
      localStorage.setItem(STORAGE_KEY_TAB_NAME, tabName);
    } catch {
      // Ignore storage errors
    }
  };

  const handleRefreshFromDrive = async () => {
    const activeToken = await ensureDriveAccessToken();
    if (!activeToken) return;
    if (selectedSpreadsheetId && driveFiles.length > 0) {
      const file = driveFiles.find((f) => f.id === selectedSpreadsheetId);
      const loaded = await fetchSpreadsheet(
        activeToken,
        selectedSpreadsheetId,
        file?.modifiedTime,
        activeTabName
      );
      if (loaded) {
        setStatusNotice(`Refreshed "${loaded.spreadsheetName}" from Google Drive.`);
      }
    } else {
      await bootstrapFromDrive(activeToken, userRef.current);
      setStatusNotice('Refreshed aquarium data from Google Drive.');
    }
  };

  // Active aquarium dataset
  const activeDataset: AquariumDataset | null = useMemo(() => {
    if (!workbook || workbook.aquariumTabs.length === 0) return null;
    return (
      workbook.aquariumTabs.find((t) => t.tabName === activeTabName) ??
      workbook.aquariumTabs[0]
    );
  }, [workbook, activeTabName]);

  // Dynamic timeframe scope buttons tailored to the active aquarium tab
  const rangeOptions = useMemo(() => {
    const opts: { id: string; label: string }[] = [{ id: 'all', label: 'All Time' }];
    if (!activeDataset) return opts;

    if (activeDataset.refactorCutoffDate) {
      opts.push({ id: 'post-refactor', label: 'Post-Refactor' });
      opts.push({ id: 'pre-refactor', label: 'Pre-Refactor' });
    }

    const years = Array.from(
      new Set(activeDataset.records.map((r) => r.year))
    ).sort();
    for (const yr of years.slice(-3)) {
      opts.push({ id: `year-${yr}`, label: String(yr) });
    }

    opts.push({ id: 'last-6m', label: 'Last 6 Mo' });
    return opts;
  }, [activeDataset]);

  // Filtered records for the active aquarium tab
  const filteredRecords = useMemo(() => {
    const recs = activeDataset?.records ?? [];
    if (recs.length === 0) return [];
    if (timeRange === 'pre-refactor') {
      return recs.filter((r) => r.era === 'pre-refactor');
    }
    if (timeRange === 'post-refactor') {
      return recs.filter((r) => r.era === 'post-refactor');
    }
    if (timeRange.startsWith('year-')) {
      const targetYear = Number(timeRange.replace('year-', ''));
      return recs.filter((r) => r.year === targetYear);
    }
    if (timeRange === 'last-6m') {
      const latestTs = recs[recs.length - 1].timestamp;
      const sixMonthsMs = 183 * 24 * 60 * 60 * 1000;
      return recs.filter((r) => r.timestamp >= latestTs - sixMonthsMs);
    }
    return recs;
  }, [activeDataset, timeRange]);

  const dateSpanText = useMemo(() => {
    if (filteredRecords.length === 0) return 'No entries';
    const first = filteredRecords[0].date;
    const last = filteredRecords[filteredRecords.length - 1].date;
    return `${first} to ${last}`;
  }, [filteredRecords]);

  const handleToggleParam = (key: ParamKey) => {
    setSelectedParams((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), key];
      }
      return [...prev, key];
    });
  };

  const handleSelectOnlyParam = (key: ParamKey) => {
    setSelectedParams([key]);
  };

  const handleInspectInTrends = (key: ParamKey) => {
    setSelectedParams([key]);
    setActiveView('trends');
  };

  const handleExportCsv = () => {
    if (!activeDataset) return;
    const exportDataset: AquariumDataset = {
      ...activeDataset,
      records: filteredRecords,
    };
    const csv = serializeDatasetToCsv(exportDataset);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTab = activeDataset.tabName.replace(/[^a-zA-Z0-9_-]+/g, '_');
    a.href = url;
    a.download = `aqualab-${safeTab}-${timeRange}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatusNotice(`Exported ${filteredRecords.length} rows from "${activeDataset.tabName}".`);
  };

  // Local in-session preview append (read-only Drive scopes; does not modify Google Sheet)
  const handleAddRecord = (record: AquariumRecord) => {
    if (!workbook || !activeDataset) return;
    setWorkbook({
      ...workbook,
      aquariumTabs: workbook.aquariumTabs.map((tab) =>
        tab.tabName === activeDataset.tabName
          ? {
              ...tab,
              records: [...tab.records, record].sort(
                (a, b) => a.timestamp - b.timestamp
              ),
            }
          : tab
      ),
    });
    setStatusNotice(
      `Added ${record.date} locally in this session (Google Sheet remains unchanged).`
    );
  };

  // 1. Checking Firebase Auth initial state
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <RefreshCw className="w-4 h-4 animate-spin text-teal-600 dark:text-teal-400" />
          <span>Checking Google session...</span>
        </div>
      </div>
    );
  }

  // 2. Signed-out connect screen (no fake or seeded data)
  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={() => void handleLogin({ loginHint: user?.email })}
        onSwitchAccount={() => void handleLogin({ promptAccountSelect: true })}
        rememberedUser={user}
        rememberMe={rememberMe}
        onToggleRememberMe={handleToggleRememberMe}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />
    );
  }

  const activeNavTitle =
    NAV_ITEMS.find((item) => item.id === activeView)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[264px] bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 lg:static lg:shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Single-line Brand Wordmark */}
          <div className="flex items-center justify-between">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              AquaLab
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Google Drive Spreadsheet Selector */}
          <div className="space-y-1.5">
            <label
              htmlFor="drive-sheet-select"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 px-0.5"
            >
              Google Drive Spreadsheet
            </label>
            <select
              id="drive-sheet-select"
              value={selectedSpreadsheetId ?? ''}
              disabled={isLoadingDrive || driveFiles.length === 0}
              onChange={(e) => void handleSelectSpreadsheet(e.target.value)}
              className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 disabled:opacity-50"
            >
              {driveFiles.length === 0 ? (
                <option value="">No spreadsheets found</option>
              ) : (
                driveFiles.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Aquarium Tabs Switcher */}
          {workbook && workbook.aquariumTabs.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between px-0.5">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Aquariums ({workbook.aquariumTabs.length})
                </span>
                {workbook.ignoredTabNames.length > 0 && (
                  <span
                    className="text-[11px] text-slate-400 dark:text-slate-500"
                    title={`Ignored non-aquarium tabs: ${workbook.ignoredTabNames.join(', ')}`}
                  >
                    {workbook.ignoredTabNames.length} other skipped
                  </span>
                )}
              </div>

              <div className="space-y-1" role="tablist" aria-label="Aquarium tabs">
                {workbook.aquariumTabs.map((tab) => {
                  const selected = activeDataset?.tabName === tab.tabName;
                  return (
                    <button
                      key={tab.tabName}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        handleSelectAquariumTab(tab.tabName);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-md border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                          : 'bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold truncate">
                          {tab.tabName}
                        </span>
                        <span
                          className={`text-[11px] font-mono tabular-nums shrink-0 ${
                            selected
                              ? 'text-slate-300 dark:text-slate-600'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {tab.records.length} logs
                        </span>
                      </div>
                      <div
                        className={`text-[11px] font-mono tabular-nums mt-0.5 truncate ${
                          selected
                            ? 'text-slate-300 dark:text-slate-600'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {tab.tankVolume}
                        {tab.waterChange && tab.waterChange !== '—'
                          ? ` · ${tab.waterChange}`
                          : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Primary View Navigation */}
          <nav
            className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-1"
            aria-label="Dashboard views"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Global Timeframe Scope */}
          {activeDataset && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 px-0.5">
                Date Scope
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {rangeOptions.map((opt) => {
                  const active = timeRange === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTimeRange(opt.id)}
                      title={
                        opt.id === 'last-6m'
                          ? '6 months ending at the latest logged measurement'
                          : undefined
                      }
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                          : 'bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {timeRange === 'last-6m' && (
                <p className="text-[11px] text-slate-400 dark:text-slate-500 px-0.5 leading-snug">
                  Relative to latest log ({dateSpanText})
                </p>
              )}
            </div>
          )}
        </div>

        {/* Bottom Account & Sync Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-2">
          {user?.email && (
            <div className="truncate font-medium text-slate-700 dark:text-slate-300">
              {user.email}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate">
              {workbook
                ? token
                  ? `Synced ${new Date(workbook.loadedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : `Cached ${new Date(workbook.loadedAt).toLocaleDateString()}`
                : 'Google Drive'}
            </span>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                {activeDataset ? `${activeDataset.tabName} · ${activeNavTitle}` : activeNavTitle}
              </h1>
              {activeDataset && (
                <span className="hidden md:inline text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 truncate">
                  {dateSpanText} · {filteredRecords.length} entries
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleRefreshFromDrive()}
              disabled={isLoadingDrive}
              title={
                token
                  ? 'Refresh latest data from Google Drive'
                  : 'Sync live updates from Google Drive'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">
                {token ? 'Refresh' : 'Sync Drive'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!activeDataset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Ephemeral Status Notice */}
        {statusNotice && (
          <div className="bg-teal-50 dark:bg-teal-950/60 border-b border-teal-200 dark:border-teal-900 px-6 py-2 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between">
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active Visualization Workspace */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {/* Quick Inline Aquarium Tab Switcher Bar (when multiple aquarium tabs are detected) */}
          {workbook && workbook.aquariumTabs.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-2.5">
              <div className="flex items-center gap-2 overflow-x-auto">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 mr-1">
                  Aquarium Tab:
                </span>
                <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md">
                  {workbook.aquariumTabs.map((tab) => {
                    const active = activeDataset?.tabName === tab.tabName;
                    return (
                      <button
                        key={tab.tabName}
                        type="button"
                        onClick={() => handleSelectAquariumTab(tab.tabName)}
                        className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.tabName}
                        {tab.tankVolume && tab.tankVolume !== tab.tabName
                          ? ` (${tab.tankVolume})`
                          : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <span className="text-xs font-mono text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                {workbook.spreadsheetName}
                {workbook.ignoredTabNames.length > 0
                  ? ` · ${workbook.ignoredTabNames.length} unrelated tab${
                      workbook.ignoredTabNames.length === 1 ? '' : 's'
                    } hidden`
                  : ''}
              </span>
            </div>
          )}

          {/* Loading Skeleton */}
          {isLoadingDrive && !activeDataset && (
            <div className="space-y-4" aria-label="Loading Google Drive data">
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-28 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 animate-pulse"
                  >
                    <div className="h-3 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-7 w-24 bg-slate-200 dark:bg-slate-800 rounded mt-4" />
                    <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800/60 rounded mt-3" />
                  </div>
                ))}
              </div>
              <div className="h-[420px] rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6 animate-pulse flex flex-col justify-between">
                <div className="h-4 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="flex-1 my-6 bg-slate-100 dark:bg-slate-800/40 rounded" />
                <div className="h-3 w-72 bg-slate-200 dark:bg-slate-800 rounded" />
              </div>
            </div>
          )}

          {/* Error State */}
          {!isLoadingDrive && driveError && (
            <div className="bg-white dark:bg-[#111827] border border-rose-200 dark:border-rose-900 rounded-lg p-6 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Could Not Load Google Sheet
              </h2>
              <p className="text-xs text-rose-700 dark:text-rose-400">
                {driveError}
              </p>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleRefreshFromDrive()}
                  className="px-3.5 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white transition-colors cursor-pointer"
                >
                  Retry Loading
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogin({ loginHint: user?.email })}
                  className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Reconnect Google Account
                </button>
              </div>
            </div>
          )}

          {/* Empty State: Connected, no Drive spreadsheets or selected spreadsheet has no aquarium tabs */}
          {!isLoadingDrive && !driveError && !activeDataset && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center max-w-xl mx-auto space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {driveFiles.length === 0
                  ? 'No Google Sheets Found in Drive'
                  : `No Aquarium Data Tabs Found in "${workbook?.spreadsheetName ?? 'Selected Sheet'}"`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {driveFiles.length === 0
                  ? 'We did not find any Google Sheets files in your Google Drive account. Create or share your aquarium tracking spreadsheet and refresh.'
                  : 'Tabs are recognized automatically when they contain a Date/Dátum column alongside water chemistry columns (NO2, NO3, PO4, Fe, GH, KH, pH, TDS). Choose another spreadsheet from your Drive below.'}
              </p>
              {driveFiles.length > 0 && (
                <div className="max-w-sm mx-auto pt-2">
                  <select
                    value={selectedSpreadsheetId ?? ''}
                    onChange={(e) => void handleSelectSpreadsheet(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    {driveFiles.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void handleRefreshFromDrive()}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white transition-colors cursor-pointer"
                >
                  Refresh Drive List
                </button>
              </div>
            </div>
          )}

          {/* Populated Live Views */}
          {activeDataset && (
            <>
              {activeView === 'trends' && (
                <TrendsView
                  dataset={activeDataset}
                  filteredRecords={filteredRecords}
                  isDark={isDark}
                  selectedParams={selectedParams}
                  onToggleParam={handleToggleParam}
                  onSelectOnlyParam={handleSelectOnlyParam}
                />
              )}

              {activeView === 'multiples' && (
                <SmallMultiplesView
                  filteredRecords={filteredRecords}
                  refactorCutoffDate={activeDataset.refactorCutoffDate}
                  isDark={isDark}
                  onInspectInTrends={handleInspectInTrends}
                />
              )}

              {activeView === 'correlations' && (
                <CorrelationsView
                  filteredRecords={filteredRecords}
                  isDark={isDark}
                />
              )}

              {activeView === 'distributions' && (
                <DistributionsView
                  allRecords={activeDataset.records}
                  filteredRecords={filteredRecords}
                  refactorCutoffDate={activeDataset.refactorCutoffDate}
                  refactorLabel={activeDataset.refactorLabel}
                  isDark={isDark}
                />
              )}

              {activeView === 'ledger' && (
                <DataLedgerView
                  filteredRecords={filteredRecords}
                  refactorCutoffDate={activeDataset.refactorCutoffDate}
                  onAddRecord={handleAddRecord}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
