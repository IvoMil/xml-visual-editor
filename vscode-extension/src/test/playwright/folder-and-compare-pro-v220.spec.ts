import { test, expect } from '@playwright/test';
import * as path from 'path';
import type { CompareSessionState } from '../../shared-protocol/compare-protocol';
import { DEFAULT_XML_COMPARE_SETTINGS } from '../../shared-protocol/compare-protocol';
import type { FolderCompareState } from '../../shared-protocol/folder-compare-protocol';
import { DEFAULT_FOLDER_COMPARE_OPTIONS } from '../../shared-protocol/folder-compare-protocol';

function getCompareUrl(): string {
  const htmlPath = path.resolve(__dirname, '..', '..', '..', 'test-harness', 'compare-view.html');
  return 'file:///' + htmlPath.replace(/\\/g, '/');
}

function getFolderCompareUrl(): string {
  const htmlPath = path.resolve(__dirname, '..', '..', '..', 'test-harness', 'folder-compare.html');
  return 'file:///' + htmlPath.replace(/\\/g, '/');
}

test.describe('Compare Pro (Inline Char Diff + Reports) & Folder Semantic Compare', () => {
  test('renders inline char-level <mark> highlights inside modified Grid Compare cells and exports HTML/CSV', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 740 });
    await page.goto(getCompareUrl());
    await page.waitForFunction(() =>
      Boolean((window as unknown as { __xveCompareHarness?: unknown }).__xveCompareHarness),
    );

    const state: CompareSessionState = {
      leftLabel: 'Left.xml',
      rightLabel: 'Right.xml',
      leftPath: 'C:\\demo\\Left.xml',
      rightPath: 'C:\\demo\\Right.xml',
      leftReadOnly: false,
      rightReadOnly: false,
      canUndo: false,
      settings: { ...DEFAULT_XML_COMPARE_SETTINGS, viewMode: 'grid' },
      showSettingsModal: false,
      isInitialSetup: false,
      loading: false,
      gridRows: [],
      leftGridTree: {
        nodeId: '/grids[1]',
        name: 'grids',
        type: 'element',
        value: '',
        line: 1,
        column: 1,
        childCount: 1,
        isTableCandidate: true,
        isHybridTableCandidate: true,
        siblingIndex: 1,
        siblingCount: 1,
        attributes: [],
        children: [
          {
            nodeId: '/grids[1]/datum[1]',
            name: 'datum',
            type: 'element',
            value: 'WGS 1984 UTM',
            line: 2,
            column: 3,
            childCount: 0,
            isTableCandidate: false,
            siblingIndex: 1,
            siblingCount: 1,
            attributes: [],
            children: [],
          },
        ],
      },
      rightGridTree: {
        nodeId: '/grids[1]',
        name: 'grids',
        type: 'element',
        value: '',
        line: 1,
        column: 1,
        childCount: 1,
        isTableCandidate: true,
        isHybridTableCandidate: true,
        siblingIndex: 1,
        siblingCount: 1,
        attributes: [],
        children: [
          {
            nodeId: '/grids[1]/datum[1]',
            name: 'datum',
            type: 'element',
            value: 'WGS 1984 Mercator',
            line: 2,
            column: 3,
            childCount: 0,
            isTableCandidate: false,
            siblingIndex: 1,
            siblingCount: 1,
            attributes: [],
            children: [],
          },
        ],
      },
      diffs: [
        {
          diffIndex: 0,
          kind: 'modified',
          nodeKind: 'element',
          path: '/grids/datum',
          leftNodeId: '/grids[1]/datum[1]',
          rightNodeId: '/grids[1]/datum[1]',
          leftParentId: '/grids[1]',
          rightParentId: '/grids[1]',
          attrName: '',
          leftInsertPos: 0,
          rightInsertPos: 0,
          leftValue: 'WGS 1984 UTM',
          rightValue: 'WGS 1984 Mercator',
          leftXml: '<datum>WGS 1984 UTM</datum>',
          rightXml: '<datum>WGS 1984 Mercator</datum>',
          leftLine: 2,
          rightLine: 2,
          gridRowIndex: 1,
        },
      ],
      leftText: '<grids><datum>WGS 1984 UTM</datum></grids>',
      rightText: '<grids><datum>WGS 1984 Mercator</datum></grids>',
      activeDiffIndex: 0,
    };

    await page.evaluate((s) => {
      (
        window as unknown as { __xveCompareHarness: { deliver: (m: unknown) => void } }
      ).__xveCompareHarness.deliver({ type: 'setState', state: s });
    }, state);

    await expect(page.locator('[data-testid="compare-grid-left"] mark.cmp-char-del').first()).toBeVisible();
    await expect(page.locator('[data-testid="compare-grid-right"] mark.cmp-char-ins').first()).toBeVisible();

    await page.locator('[data-testid="btn-export-html"]').click();
    await page.locator('[data-testid="btn-export-csv"]').click();
    const sent = await page.evaluate(() =>
      (
        window as unknown as {
          __xveCompareHarness: { getOutgoingMessages: () => Array<{ type: string; format?: string }> };
        }
      ).__xveCompareHarness.getOutgoingMessages(),
    );
    expect(sent.some((m) => m.type === 'exportReport' && m.format === 'html')).toBe(true);
    expect(sent.some((m) => m.type === 'exportReport' && m.format === 'csv')).toBe(true);
  });

  test('Folder Semantic Compare enforces compact <=22px rows, Compare Mode double-click, and View Left/Right context menu', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 740 });
    await page.goto(getFolderCompareUrl());

    const fcState: FolderCompareState = {
      leftDir: 'C:\\FEWS\\ConfigA',
      rightDir: 'C:\\FEWS\\ConfigB',
      options: DEFAULT_FOLDER_COMPARE_OPTIONS,
      scanning: false,
      totalScanned: 4,
      entries: [
        {
          relPath: 'archiveConfig/Sources.xml',
          dirPath: 'archiveConfig',
          fileName: 'Sources.xml',
          status: 'different',
          diffCount: 3,
          summary: '3 XML diffs',
          leftPath: 'C:\\FEWS\\ConfigA\\archiveConfig\\Sources.xml',
          leftSize: 6508,
          leftMtime: '26/10/22 10:20',
          rightPath: 'C:\\FEWS\\ConfigB\\archiveConfig\\Sources.xml',
          rightSize: 6172,
          rightMtime: '26/02/10 12:34',
        },
        {
          relPath: 'DisplayConfigFiles/Scada.xml',
          dirPath: 'DisplayConfigFiles',
          fileName: 'Scada.xml',
          status: 'unique-left',
          diffCount: 0,
          summary: 'Unique left',
          leftPath: 'C:\\FEWS\\ConfigA\\DisplayConfigFiles\\Scada.xml',
          leftSize: 294447,
          leftMtime: '26/10/22 10:20',
        },
        {
          relPath: 'DisplayConfigFiles/Notes.xml',
          dirPath: 'DisplayConfigFiles',
          fileName: 'Notes.xml',
          status: 'format-only',
          diffCount: 0,
          summary: 'Formatting/comments only (0 semantic diffs)',
          leftPath: 'C:\\FEWS\\ConfigA\\DisplayConfigFiles\\Notes.xml',
          leftSize: 2229,
          leftMtime: '26/01/23 09:22',
          rightPath: 'C:\\FEWS\\ConfigB\\DisplayConfigFiles\\Notes.xml',
          rightSize: 2190,
          rightMtime: '26/02/10 12:34',
        },
        {
          relPath: 'IdMapFiles/RightOnly.xml',
          dirPath: 'IdMapFiles',
          fileName: 'RightOnly.xml',
          status: 'unique-right',
          diffCount: 0,
          summary: 'Unique right',
          rightPath: 'C:\\FEWS\\ConfigB\\IdMapFiles\\RightOnly.xml',
          rightSize: 1120,
          rightMtime: '26/03/15 11:02',
        },
      ],
    };

    for (const theme of ['dark', 'light'] as const) {
      await page.evaluate(
        ({ s, t }) => {
          const h = (window as unknown as {
            __fcHarness: { setTheme: (x: string) => void; setState: (st: unknown) => void };
          }).__fcHarness;
          h.setTheme(t);
          h.setState(s);
        },
        { s: fcState, t: theme },
      );

      const firstRow = page.locator('[data-testid="fc-entry-row"]').first();
      await expect(firstRow).toBeVisible();
      const box = await firstRow.boundingBox();
      expect(box!.height, `Folder Compare rows in ${theme} theme must stay compact (<=22px)`).toBeLessThanOrEqual(22);
    }

    // Double-click opens in Grid Compare mode by default, then Text Compare when switched
    const diffRow = page.locator('[data-rel-path="archiveConfig/Sources.xml"]');
    await diffRow.dblclick();
    await page.locator('[data-testid="fc-compare-mode"]').selectOption('text');
    await diffRow.dblclick();

    // Right-click exposes full Total Commander menu: Mark L->R, Unmark, View/Edit/Rename/Reveal/Delete
    await diffRow.click({ button: 'right' });
    await expect(page.locator('[data-testid="fc-context-menu"]')).toBeVisible();
    await page.locator('[data-action="fc-mark-l2r"]').click();
    await expect(diffRow).toHaveAttribute('data-sync-mark', 'l2r');

    await diffRow.click({ button: 'right' });
    await page.locator('[data-action="fc-unmark"]').click();
    await expect(diffRow).toHaveAttribute('data-sync-mark', 'none');

    await diffRow.click({ button: 'right' });
    await page.locator('[data-action="fc-view-left"]').click();
    await diffRow.click({ button: 'right' });
    await page.locator('[data-action="fc-view-right"]').click();
    await diffRow.click({ button: 'right' });
    await page.locator('[data-action="fc-edit-left"]').click();
    await diffRow.click({ button: 'right' });
    await page.locator('[data-action="fc-reveal-left"]').click();

    // Scanning state swaps Compare button to Stop button and emits abortCompare
    await page.evaluate((s) => {
      (window as unknown as { __fcHarness: { setState: (st: unknown) => void } }).__fcHarness.setState({
        ...s,
        scanning: true,
        progressText: 'Comparing 10 / 200…',
      });
    }, fcState);
    await expect(page.locator('[data-testid="fc-abort-btn"]')).toBeVisible();
    await page.locator('[data-testid="fc-abort-btn"]').click();

    const msgs = await page.evaluate(() =>
      (window as unknown as { __fcHarness: { getMessages: () => Array<{ type: string; mode?: string; side?: string }> } }).__fcHarness.getMessages(),
    );
    expect(msgs.some((m) => m.type === 'openFileCompare' && m.mode === 'grid')).toBe(true);
    expect(msgs.some((m) => m.type === 'openFileCompare' && m.mode === 'text')).toBe(true);
    expect(msgs.some((m) => m.type === 'viewFile' && m.side === 'left')).toBe(true);
    expect(msgs.some((m) => m.type === 'viewFile' && m.side === 'right')).toBe(true);
    expect(msgs.some((m) => m.type === 'editFile' && m.side === 'left')).toBe(true);
    expect(msgs.some((m) => m.type === 'revealFile' && m.side === 'left')).toBe(true);
    expect(msgs.some((m) => m.type === 'abortCompare')).toBe(true);
  });
});
