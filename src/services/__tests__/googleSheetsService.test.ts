import { describe, expect, it, vi } from 'vitest';
import {
  DriveSpreadsheetFile,
  GoogleAuthExpiredError,
  listDriveSpreadsheets,
  loadSpreadsheetAquariums,
  pickDefaultSpreadsheet,
} from '../googleSheetsService';

function mockJsonResponse(body: unknown, status = 200, statusText = 'OK'): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('listDriveSpreadsheets', () => {
  // Verifies Bearer token authorization header and Drive file list parsing
  it('fetches spreadsheet files with Bearer auth header', async () => {
    const files: DriveSpreadsheetFile[] = [
      { id: '1', name: 'My Aquarium', modifiedTime: '2025-05-01T00:00:00Z' },
    ];
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockJsonResponse({ files }));

    const result = await listDriveSpreadsheets('test-token');
    expect(result).toEqual(files);
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('https://www.googleapis.com/drive/v3/files'),
      expect.objectContaining({
        headers: { Authorization: 'Bearer test-token' },
      })
    );
  });

  // Verifies missing files field returns an empty array
  it('returns empty array when Drive omits files', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockJsonResponse({}));
    expect(await listDriveSpreadsheets('tok')).toEqual([]);
  });

  // Verifies pagination follows nextPageToken and forwards AbortSignal
  it('follows nextPageToken pagination and forwards AbortSignal', async () => {
    const controller = new AbortController();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        mockJsonResponse({
          files: [{ id: '1', name: 'Tank 1', modifiedTime: '2025-05-02T00:00:00Z' }],
          nextPageToken: 'page-2-token',
        })
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          files: [{ id: '2', name: 'Tank 2', modifiedTime: '2025-05-01T00:00:00Z' }],
        })
      );

    const result = await listDriveSpreadsheets('tok', controller.signal);
    expect(result.map((f) => f.id)).toEqual(['1', '2']);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[1][0])).toContain('pageToken=page-2-token');
    expect(fetchSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({ signal: controller.signal })
    );
  });

  // Verifies 401 maps to GoogleAuthExpiredError and other HTTP errors return sanitized messages
  it('throws GoogleAuthExpiredError on 401 and sanitized errors on other failures', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({ error: { message: 'Invalid Credentials' } }, 401, 'Unauthorized')
    );
    await expect(listDriveSpreadsheets('expired')).rejects.toBeInstanceOf(
      GoogleAuthExpiredError
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({ error: { message: 'Internal quota detail' } }, 429, 'Too Many Requests')
    );
    await expect(listDriveSpreadsheets('tok')).rejects.toThrow(
      'Google API rate limit exceeded. Please wait a moment and try again.'
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('forbidden', { status: 403, statusText: 'Forbidden' })
    );
    await expect(listDriveSpreadsheets('tok')).rejects.toThrow(
      'Access denied by Google API. Please verify your Google Drive permissions.'
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('not found', { status: 404, statusText: 'Not Found' })
    );
    await expect(listDriveSpreadsheets('tok')).rejects.toThrow(
      'The requested Google Spreadsheet was not found or is no longer accessible.'
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('bad gateway', { status: 502, statusText: 'Bad Gateway' })
    );
    await expect(listDriveSpreadsheets('tok')).rejects.toThrow(
      'Google API is temporarily unavailable (502 Bad Gateway).'
    );
  });
});

describe('pickDefaultSpreadsheet', () => {
  const files: DriveSpreadsheetFile[] = [
    { id: 'f1', name: 'Expenses', modifiedTime: '2025-05-03T00:00:00Z' },
    { id: 'f2', name: 'Akvárium 2025', modifiedTime: '2025-05-02T00:00:00Z' },
    { id: 'f3', name: 'Halas log', modifiedTime: '2025-05-01T00:00:00Z' },
  ];

  // Verifies preferredId > accent-insensitive aquarium keyword > most recent fallback
  it('selects preferred file, then aquarium keyword match, then most recent', () => {
    expect(pickDefaultSpreadsheet([], null)).toBeNull();
    expect(pickDefaultSpreadsheet(files, 'f3')?.id).toBe('f3');
    expect(pickDefaultSpreadsheet(files, 'missing')?.id).toBe('f2');
    expect(
      pickDefaultSpreadsheet(
        [{ id: 'x', name: 'Random', modifiedTime: '2025-01-01T00:00:00Z' }],
        null
      )?.id
    ).toBe('x');
  });
});

describe('loadSpreadsheetAquariums', () => {
  // Verifies single batchGet, A1 escaping for apostrophes, and filtering hidden/unrelated tabs
  it('loads visible aquarium tabs in one batchGet and ignores hidden or unrelated tabs', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        mockJsonResponse({
          properties: { title: 'My Tanks' },
          sheets: [
            { properties: { title: "Bob's Tank", hidden: false } },
            { properties: { title: 'Notes', hidden: false } },
            { properties: { title: 'Archive', hidden: true } },
          ],
        })
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          valueRanges: [
            {
              values: [
                ['Date', 'NO3', 'PO4', 'pH'],
                ['2025-03-01', '15', '1', '6.8'],
              ],
            },
            {
              values: [['Random note'], ['Not water chemistry']],
            },
          ],
        })
      );

    const wb = await loadSpreadsheetAquariums('tok', 'sheet-abc', '2025-05-01');
    expect(wb.spreadsheetName).toBe('My Tanks');
    expect(wb.aquariumTabs).toHaveLength(1);
    expect(wb.aquariumTabs[0].tabName).toBe("Bob's Tank");
    expect(wb.ignoredTabNames).toEqual(['Archive', 'Notes']);

    const batchUrl = String(fetchSpy.mock.calls[1][0]);
    expect(batchUrl).toContain(encodeURIComponent("'Bob''s Tank'!A1:Z5000"));
  });

  // Verifies workbook with only hidden sheets skips batchGet safely
  it('returns empty aquariumTabs without calling batchGet when all sheets are hidden', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        properties: { title: 'Hidden Only' },
        sheets: [{ properties: { title: 'Old', hidden: true } }],
      })
    );

    const wb = await loadSpreadsheetAquariums('tok', 'sheet-hidden');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(wb.aquariumTabs).toEqual([]);
    expect(wb.ignoredTabNames).toEqual(['Old']);
  });

  // Verifies large spreadsheets chunk batchGet requests and cap inspected tabs
  it('chunks batchGet requests and skips overflow tabs beyond the safety cap', async () => {
    const sheets = Array.from({ length: 32 }, (_, i) => ({
      properties: { title: `Tab ${i + 1}`, hidden: false },
    }));
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockJsonResponse({ properties: { title: 'Huge' }, sheets }))
      .mockResolvedValueOnce(mockJsonResponse({ valueRanges: [] }))
      .mockResolvedValueOnce(mockJsonResponse({ valueRanges: [] }));

    const wb = await loadSpreadsheetAquariums('tok', 'sheet-huge');
    // 1 metadata call + 2 chunked batchGet calls (15 + 15 = 30 tabs); 2 overflow tabs ignored
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(wb.ignoredTabNames).toContain('Tab 31');
    expect(wb.ignoredTabNames).toContain('Tab 32');
  });
});
