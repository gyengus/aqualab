# AquaLab — Interactive Aquarium Water Chemistry Dashboard

*Google AI Professional Certificate, 7. rész (AI for App Building) — vibe coding Google AI Studio használatával, 2026. december 30.*

AquaLab is a multi-view analytical dashboard built for planted aquarium keepers who log water parameters in Google Sheets. Instead of scrolling through raw spreadsheet rows to spot trends, AquaLab connects directly to Google Drive, automatically discovers your aquarium spreadsheet and its relevant tank tabs, and transforms multi-year water chemistry logs into interactive charts, statistical breakdowns, and correlation tools.

## Live Google Drive & Multi-Tank Sheets Sync

AquaLab is designed to stay effortlessly up to date with your existing logging workflow:

- **Automatic Startup Loading:** After signing in with Google, AquaLab searches your Google Drive for your aquarium spreadsheet (prioritizing your last selected file or matching spreadsheets by name, sorted by most recently modified) and loads the latest records immediately. You can switch to any other spreadsheet in your Drive from the sidebar or click Refresh at any time to pull newly logged entries.
- **Smart Aquarium Tab Detection:** Multi-purpose spreadsheets often mix aquarium logs with unrelated sheets (such as budgets, equipment lists, or notes). AquaLab inspects all visible tabs in a single batch request, automatically detects tabs containing a date column (Dátum / Date) alongside water chemistry headers (NO2, NO3, PO4, Fe, K, GH, KH, pH, TDS), and cleanly skips unrelated tabs while letting you know how many were ignored.
- **Instant Multi-Tank Switching:** Switch between every detected aquarium tab with a single click—either from the sidebar list (showing each tab's name, tank volume, water-change cadence, and entry count) or from the quick switcher bar above the workspace. Date filters, refactor comparisons, and dosing profiles adapt automatically to the selected tank.
- **Read-Only Privacy:** AquaLab requests only read-only metadata and spreadsheet access (drive.metadata.readonly and spreadsheets.readonly) and never modifies your Drive files. Your access token is kept strictly in memory for the active session and cleared on sign-out or expiry.

## High-Fidelity Chemistry Parsing & Derived Metrics

Real-world aquarium test kits rarely produce neat, uniform numbers. AquaLab's parser preserves the nuance of manual testing while keeping calculations accurate:

- **Verbatim Qualifiers & Missing Values:** Threshold readings such as >5 (°dGH) or >15 (mg/L K) are preserved verbatim in tooltips and tables while remaining usable in analysis. Explicitly skipped tests (-) and blank cells are treated as missing rather than zero so averages and trendlines are never skewed.
- **Flexible Regional Formats:** Supports ISO (YYYY-MM-DD), Hungarian dot notation (YYYY.MM.DD.), and slash date formats, as well as both decimal points and decimal commas.
- **Metadata & Event Recognition:** Automatically extracts tank volume (Akvárium), weekly water-change cadence (Vízcsere), plant fertilizer/remineralizer dosing schedules (Növénytáp adagolás), and inline notes (Megjegyzés) such as tank rescapes/refactors or treatments.
- **Automatic Derived Chemistry:** Computes three key planted-tank indicators on the fly whenever source measurements are present:
  - NO₃ : PO₄ Ratio — Macronutrient mass ratio for monitoring Redfield balance.
  - Estimated Dissolved CO₂ (mg/L) — Calculated from carbonate hardness and pH via 3 × KH × 10^(7 − pH) (with a clear caveat for tanks using organic or active-soil buffers).
  - GH : KH Ratio — Balance between calcium/magnesium hardness and carbonate buffering capacity.

## Five Interactive Visualization Views

Every view responds live to the global Date Scope selector in the sidebar (All Time, Pre-Refactor / Post-Refactor when a refactor event is detected, individual calendar years, and Last 6 Mo).

### 1. Time Series (Overview & Multi-Parameter Workbench)

- **KPI Summary Strip:** Displays the latest reading, measurement date, change vs. the previous reading, observed min–max range, and target-range status for TDS, pH, NO₃, PO₄, GH, and Fe. Clicking any card focuses the main chart on that parameter.
- **Multi-Series Chart Engine:** Overlay up to five measured or derived parameters simultaneously and switch between Line, Area, Bar, and Step visualizations.
- **Dual-Axis & Auto-Normalization:** Compare two parameters in their native units using left and right Y-axes, or switch to Normalized % (0–100%) mode (enabled automatically for 3+ parameters) to inspect co-movement across completely different scales.
- **Analytical Overlays:** Toggle Event Markers (vertical callouts for logged notes), Target Bands (shaded planted-tank optimal zones), 4-Point Moving Average Trendlines, Gap Bridging for sparse test intervals, and an interactive bottom Date Brush to zoom into any window.
- **Tank Profile & Dosing Schedule:** Summarizes the active tab's tank specifications, latest potassium spot check, annotated milestones, and configured plant nutrient dosing regimen.

### 2. Small Multiples (Synchronized Parameter Grid)

Renders all measured parameters (TDS, pH, NO₃, PO₄, Fe, GH, KH, NO₂) and optional derived metrics side by side as hover-synchronized area sparklines—scrubbing a date on one chart highlights the exact same timestamp across every other panel.

Each panel reports data completeness (logged / total), target-range compliance percentage, latest value, mean, median, min, max, and standard deviation, alongside a dedicated Potassium (K) spot-check card. Clicking any parameter title opens it directly in the full Time Series view.

### 3. Correlations (Scatter, Bubble & Regression Explorer)

- **Bivariate Scatter & Bubble Plot:** Plot any parameter against any other on the X and Y axes, optionally map a third variable to bubble size, and color points by Refactor Era or Calendar Year. Quick presets (GH vs TDS, KH vs pH, NO₃ vs PO₄, PO₄ vs TDS, NO₃ vs Fe) surface common water-chemistry relationships in one click.
- **Live Linear Regression:** Computes and plots the best-fit trendline alongside Pearson r, R² variance explained, paired sample size (n), and the linear equation (y = mx + b).
- **Clickable Correlation Matrix:** A full pairwise Pearson correlation heatmap across nine measured and derived parameters using a diverging negative-to-positive color scale. Clicking any cell loads that exact pair into the scatter explorer above.

### 4. Distributions & Eras (Profile Shifts & Heatmaps)

- **Era Comparison Radar & Breakdown:** Automatically splits your history at a detected refactor/rescape event (or chronological midpoint if none is logged), displaying a normalized radar fingerprint alongside a statistical shift table (pre/post means, medians, percentage shifts, and target-range compliance).
- **Value Distribution Histogram & Quartile Box Plot:** Inspect how frequently each parameter falls into discrete or continuous bins—stacked by era—paired with a visual box-and-whisker diagram marking Min, Q1 (25%), Median, Mean, Q3 (75%), and Max.
- **Monthly Mean Chemistry Heatmap:** Aggregates measurements month by month across all core parameters using per-row color scaling, making seasonal drift, nutrient spikes, and shifts in testing cadence immediately visible.

### 5. Data Ledger (Scientific Table & CSV Export)

- **Complete Raw Inspection:** Displays every dated row with exact original cell values, subtle color coding for readings above or below target ranges, column sorting (ascending/descending), and optional derived chemistry columns.
- **Fast Filtering:** Filter rows by date or note text, or toggle between All Rows, Full Panel, TDS Only, and Annotated entries.
- **Export & Local Preview:** Export the currently active aquarium tab and filtered date range to CSV at any time, or append a temporary reading in-session to preview how a new test result affects your charts without writing back to Google Sheets.

## Interface & Design

AquaLab adopts a clean, laboratory-inspired interface built for legibility and long analytical sessions:

- **Light & Dark Modes:** Switch effortlessly between a crisp light slate workbench and a high-contrast dark theme, persisted across visits.
- **Precision Typography:** Pairs geometric display headings with tabular monospace numerals (IBM Plex Mono) across all metrics, axes, tooltips, and table columns so decimal points stay aligned with zero layout jitter.
- **Responsive Layout:** Scales smoothly from full-width desktop monitors to tablets and mobile screens via a collapsible navigation drawer.
