import React from 'react';
import type { User } from 'firebase/auth';
import { Moon, Sun } from 'lucide-react';
import { REMEMBER_SESSION_DAYS } from '../services/sessionCache';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onSwitchAccount?: () => void;
  rememberedUser?: User | null;
  rememberMe: boolean;
  onToggleRememberMe: (remember: boolean) => void;
  isSigningIn: boolean;
  notice: string | null;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onSignIn,
  onSwitchAccount,
  rememberedUser,
  rememberMe,
  onToggleRememberMe,
  isSigningIn,
  notice,
  isDark,
  onToggleTheme,
}) => {
  const rememberedLabel = rememberedUser?.email || rememberedUser?.displayName;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="h-14 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          AquaLab
        </span>

        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      {/* Main Connect Stage */}
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-8 sm:p-10 space-y-6">
          <div className="space-y-3">
            <div className="text-xs font-mono text-teal-700 dark:text-teal-400">
              Google Drive · Google Sheets
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Aquarium Water Chemistry Workbench
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Connect your Google account to automatically load the latest aquarium spreadsheet from Google Drive, detect all aquarium chemistry tabs while skipping unrelated sheets, and explore every tank across time-series, small multiples, correlations, and distributions.
            </p>
          </div>

          <div className="border-y border-slate-100 dark:border-slate-800 py-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Auto-Sync on Load
              </div>
              <p className="text-slate-500 dark:text-slate-400 mt-1">
                Finds your latest aquarium spreadsheet in Google Drive automatically.
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Multi-Tank Switcher
              </div>
              <p className="text-slate-500 dark:text-slate-400 mt-1">
                Identifies every aquarium data tab and ignores non-aquarium tabs.
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Read-Only Access
              </div>
              <p className="text-slate-500 dark:text-slate-400 mt-1">
                Reads spreadsheet metadata and values without modifying your files.
              </p>
            </div>
          </div>

          {notice && (
            <div
              role="alert"
              className="p-3 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200"
            >
              {notice}
            </div>
          )}

          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {/* Official-style Sign in with Google button */}
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="inline-flex items-center justify-center gap-3 h-11 px-5 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 text-sm font-medium shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 active:bg-slate-100 transition-colors disabled:opacity-60 disabled:cursor-wait cursor-pointer whitespace-nowrap shrink-0"
              >
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="w-5 h-5 shrink-0 block"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
                <span>
                  {isSigningIn
                    ? 'Signing in...'
                    : rememberedLabel
                    ? `Continue as ${rememberedLabel}`
                    : 'Sign in with Google'}
                </span>
              </button>

              {rememberedLabel && onSwitchAccount ? (
                <button
                  type="button"
                  onClick={onSwitchAccount}
                  disabled={isSigningIn}
                  className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 cursor-pointer self-start sm:self-center"
                >
                  Use another account
                </button>
              ) : (
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  Access token stays in memory only
                </span>
              )}
            </div>

            <label className="inline-flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => onToggleRememberMe(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-600 text-teal-600 focus:ring-teal-600 cursor-pointer"
              />
              <span>
                Keep me signed in on this device for {REMEMBER_SESSION_DAYS} days
                <span className="block text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  Remembers your account and last synced sheet locally; Google Drive tokens stay in memory only.
                </span>
              </span>
            </label>
          </div>
        </div>
      </main>
    </div>
  );
};
