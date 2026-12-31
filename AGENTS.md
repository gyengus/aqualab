# AGENTS.md

Guidelines for coding agents working in the **AquaLab — Aquarium Water Chemistry Dashboard** repository.

## Project Overview

AquaLab is a client-side React + TypeScript Single Page Application (SPA) for analyzing planted aquarium water chemistry logs stored in Google Sheets. Users authenticate with Google via Firebase Auth, connect read-only to Google Drive and Google Sheets, switch across spreadsheets and auto-detected aquarium tabs, and inspect parameters across five analytical views.

## Tech Stack & Commands

- **Framework:** React 19, TypeScript, Vite 8
- **Styling:** Tailwind CSS v4 (`@import "tailwindcss";` in `src/index.css`, class-based dark mode via `.dark`)
- **Charts & Icons:** Recharts, `lucide-react`
- **Auth & APIs:** Firebase Auth (`firebase/auth`), Google Drive API v3 (`drive.metadata.readonly`), Google Sheets API v4 (`spreadsheets.readonly`)
- **Package Manager:** `npm` / `bun` (`bun.lock` present)

Common scripts (`package.json`):
- `npm run dev` — Starts Vite dev server on port `3000` (`0.0.0.0:3000`).
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).
- `npm run build` — Builds production bundle to `dist/`.
- `npm run preview` — Previews the production build locally.

Always run `npm run lint` and `npm run build` after modifying source files.

## Architecture & Directory Map

- `src/App.tsx` — Main application shell, auth gating, Drive bootstrap/sync orchestration, spreadsheet & aquarium tab switching, timeframe filtering, CSV export, and view routing.
- `src/services/googleAuth.ts` — Firebase initialization from `import.meta.env.VITE_FIREBASE_*`, `GoogleAuthProvider` scope configuration, `initAuth` listener, `googleSignIn` (with `login_hint` / `promptAccountSelect` and Firebase persistence), and in-memory access token storage.
- `src/services/googleSheetsService.ts` — Google Drive spreadsheet listing (`listDriveSpreadsheets`), default spreadsheet selection (`pickDefaultSpreadsheet`), and batched Google Sheets fetching (`loadSpreadsheetAquariums`).
- `src/services/sessionCache.ts` — 7-day `localStorage` cache (`aqualab_cached_workspace_v1`) storing the authenticated user's last synced Drive file list and parsed workbook keyed by Firebase `uid`, plus the `aqualab_remember_session_v1` preference.
- `src/data/aquariumData.ts` — Core types (`AquariumDataset`, `AquariumRecord`, `ParamKey`), parameter metadata (`PARAMETER_META`), multilingual/flexible sheet parser (`parseAquariumRows`), derived metrics (`NO3_PO4`, `CO2_EST`, `GH_KH`), and CSV serializer.
- `src/utils/statistics.ts` — Descriptive stats, linear regression/correlations, and era calculations.
- `src/components/`:
  - `SignedOutLanding.tsx` — Auth-gated sign-in view with remembered-account continuation (`Continue as ...`), account switcher, and 7-day remember toggle.
  - `TrendsView.tsx` — Multi-parameter time-series charts and KPI cards.
  - `SmallMultiplesView.tsx` — Synchronized parameter grid.
  - `CorrelationsView.tsx` — Scatter plots and correlation matrix.
  - `DistributionsView.tsx` — Parameter distributions and pre/post-refactor comparisons.
  - `DataLedgerView.tsx` — Searchable raw measurement ledger and session-local entry form.

## Authentication, Security & Environment Rules

1. **No Secrets in Tracked Files:**
   - Never commit `.env`, `firebase-applet-config.json`, API keys, or OAuth client IDs.
   - Keep placeholder keys only in `.env.example`. Required client env vars must use the `VITE_` prefix (`VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, optionally `VITE_FIREBASE_MEASUREMENT_ID`, `VITE_GOOGLE_OAUTH_CLIENT_ID`).
2. **In-Memory OAuth Access Tokens Only:**
   - Keep the Google Workspace OAuth `accessToken` strictly in JS memory (`src/services/googleAuth.ts`).
   - **Never** persist OAuth access tokens to `localStorage`, `sessionStorage`, or IndexedDB.
   - Clear `cachedAccessToken` and `sessionCache` on sign-out and when `onAuthStateChanged` emits `null`.
3. **Client-Side OAuth Only:**
   - Keep Google Workspace OAuth strictly client-side via Firebase Auth `signInWithPopup` (do not add server-side OAuth redirect flows, as preview/Cloud Run URLs change dynamically).
4. **Workspace Cache Boundaries:**
   - `sessionCache.ts` may cache only non-token parsed spreadsheet data and file metadata, strictly validated against the active Firebase `user.uid` and `expiresAt` timestamp.
5. **No Mock Workspace Data:**
   - Never populate the dashboard with fake, mocked, or hardcoded aquarium records when signed out or when Drive/Sheets returns empty results. Always gate behind auth and render real loading, retry, or empty states.

## Google Sheets Parsing & Data Conventions

- **Read-Only Scopes:** Only request `drive.metadata.readonly` and `spreadsheets.readonly`. Do not mutate user spreadsheets.
- **Dynamic Tab Detection:** Never hardcode spreadsheet IDs or tab names. `loadSpreadsheetAquariums` inspects all visible tabs via `values:batchGet` and filters them using `parseAquariumRows(..., { strictAquariumCheck: true })` so non-aquarium tabs (e.g., notes, expenses, summary tabs) are automatically skipped.
- **Header & Locale Resilience:** Preserve support for both English and Hungarian sheet headers (e.g., `Date`/`Dátum`, `Note`/`Megjegyzés`), comma/dot decimals, and qualifier prefixes (`>`, `<`, `-`) stored in `record.raw`.

## Coding & UI Conventions

- Write strict TypeScript with top-level imports; avoid `any`.
- Keep all styling in Tailwind CSS utility classes (`src/index.css` for base theme rules only; no inline `style` attributes for layout/theming unless required by Recharts props).
- Use `.tabular-nums` / monospace fonts for numerical readings and dates.
- Avoid `window.alert`, `window.confirm`, and `window.open` (use React UI states/modals; auth popups go through Firebase Auth).
- Preserve the existing brand identity (`AquaLab`), clean UI (no telemetry/debug panels), and user-facing language conventions.
