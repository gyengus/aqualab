import { AquariumDataset, parseAquariumRows } from '../data/aquariumData';

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime: string;
}

export interface LoadedSpreadsheetWorkbook {
  spreadsheetId: string;
  spreadsheetName: string;
  modifiedTime?: string;
  aquariumTabs: AquariumDataset[];
  ignoredTabNames: string[];
  loadedAt: string;
}

export class GoogleAuthExpiredError extends Error {
  constructor(message = 'Google session expired. Please sign in again.') {
    super(message);
    this.name = 'GoogleAuthExpiredError';
  }
}

async function workspaceFetch(url: string, accessToken: string): Promise<Response> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new GoogleAuthExpiredError();
  }

  if (!res.ok) {
    if (res.status === 403) {
      throw new Error(
        'Access denied by Google API. Please verify your Google Drive permissions.'
      );
    }
    if (res.status === 404) {
      throw new Error(
        'The requested Google Spreadsheet was not found or is no longer accessible.'
      );
    }
    if (res.status === 429) {
      throw new Error(
        'Google API rate limit exceeded. Please wait a moment and try again.'
      );
    }
    if (res.status >= 500) {
      throw new Error(
        `Google API is temporarily unavailable (${res.status} ${res.statusText}).`
      );
    }
    throw new Error(
      `Google API request failed (${res.status} ${res.statusText})`
    );
  }

  return res;
}

/**
 * Lists Google Sheets files visible in the user's Google Drive, sorted by most recently modified.
 */
export async function listDriveSpreadsheets(
  accessToken: string
): Promise<DriveSpreadsheetFile[]> {
  const query = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime%20desc&pageSize=50&fields=${fields}`;

  const res = await workspaceFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveSpreadsheetFile[] };
  return data.files ?? [];
}

/**
 * Picks the best default aquarium spreadsheet from a Drive file list:
 * 1. Previously selected spreadsheet ID (if still present)
 * 2. Most recently modified spreadsheet whose name mentions akvarium/aquarium
 * 3. Most recently modified spreadsheet overall
 */
export function pickDefaultSpreadsheet(
  files: DriveSpreadsheetFile[],
  preferredId: string | null
): DriveSpreadsheetFile | null {
  if (files.length === 0) return null;

  if (preferredId) {
    const exact = files.find((f) => f.id === preferredId);
    if (exact) return exact;
  }

  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const aquariumMatch = files.find((f) => {
    const n = normalize(f.name);
    return n.includes('akvarium') || n.includes('aquarium') || n.includes('halas');
  });

  return aquariumMatch ?? files[0];
}

function escapeSheetTitleForA1(title: string): string {
  const escaped = title.replace(/'/g, "''");
  return `'${escaped}'!A1:P2000`;
}

/**
 * Loads all visible tabs from a Google Spreadsheet in a single batchGet call,
 * automatically identifying aquarium chemistry tabs and ignoring unrelated tabs.
 */
export async function loadSpreadsheetAquariums(
  accessToken: string,
  spreadsheetId: string,
  modifiedTime?: string
): Promise<LoadedSpreadsheetWorkbook> {
  // 1. Fetch spreadsheet title and all tab metadata (never hardcode tab names)
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets(properties(sheetId,title,hidden))`;

  const metaRes = await workspaceFetch(metaUrl, accessToken);
  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: {
      properties?: { sheetId?: number; title?: string; hidden?: boolean };
    }[];
  };

  const spreadsheetName = metaJson.properties?.title || 'Google Spreadsheet';
  const allSheets = (metaJson.sheets ?? [])
    .map((s) => s.properties)
    .filter(
      (p): p is { sheetId?: number; title: string; hidden?: boolean } =>
        Boolean(p?.title)
    );

  const visibleSheets = allSheets.filter((s) => !s.hidden);
  const hiddenTabNames = allSheets.filter((s) => s.hidden).map((s) => s.title);

  if (visibleSheets.length === 0) {
    return {
      spreadsheetId,
      spreadsheetName,
      modifiedTime,
      aquariumTabs: [],
      ignoredTabNames: hiddenTabNames,
      loadedAt: new Date().toISOString(),
    };
  }

  // 2. Batch-fetch visible tab cell values in bounded chunks to stay within URL and memory limits
  const MAX_VISIBLE_TABS = 30;
  const BATCH_CHUNK_SIZE = 15;
  const sheetsToInspect = visibleSheets.slice(0, MAX_VISIBLE_TABS);
  const skippedOverflowTabs = visibleSheets
    .slice(MAX_VISIBLE_TABS)
    .map((s) => s.title);

  const aquariumTabs: AquariumDataset[] = [];
  const ignoredTabNames: string[] = [...hiddenTabNames, ...skippedOverflowTabs];

  for (let offset = 0; offset < sheetsToInspect.length; offset += BATCH_CHUNK_SIZE) {
    const chunk = sheetsToInspect.slice(offset, offset + BATCH_CHUNK_SIZE);
    const rangeParams = chunk
      .map((s) => `ranges=${encodeURIComponent(escapeSheetTitleForA1(s.title))}`)
      .join('&');

    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${rangeParams}&valueRenderOption=FORMATTED_VALUE`;

    const batchRes = await workspaceFetch(batchUrl, accessToken);
    const batchJson = (await batchRes.json()) as {
      valueRanges?: { range?: string; values?: string[][] }[];
    };

    const valueRanges = batchJson.valueRanges ?? [];
    chunk.forEach((sheet, idx) => {
      const rows = valueRanges[idx]?.values ?? [];
      const parsed = parseAquariumRows(rows, {
        tabName: sheet.title,
        sourceName: spreadsheetName,
        strictAquariumCheck: true,
      });

      if (parsed && parsed.records.length > 0) {
        aquariumTabs.push(parsed);
      } else {
        ignoredTabNames.push(sheet.title);
      }
    });
  }

  return {
    spreadsheetId,
    spreadsheetName,
    modifiedTime,
    aquariumTabs,
    ignoredTabNames,
    loadedAt: new Date().toISOString(),
  };
}
