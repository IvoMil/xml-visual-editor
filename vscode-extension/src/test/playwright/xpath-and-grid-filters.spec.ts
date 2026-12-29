import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { getHarnessUrl, INTERACTION_TREE } from './fixtures';

function getNamedHarnessUrl(fileName: string): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', fileName),
  ).toString();
}

test.describe('XPath Evaluator & Grid Per-Column Filters / Find-Replace', () => {
  test('XPath Evaluator bundle evaluates queries, shows nodeset/scalar/errors, jumps, and copies XML/CSV', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 960, height: 340 });
    await page.goto(getNamedHarnessUrl('xpath-panel.html'));
    await page.waitForFunction(() => {
      const h = (
        window as unknown as {
          __xveXPathHarness?: { getOutgoingMessages: () => Array<{ type: string }> };
        }
      ).__xveXPathHarness;
      return Boolean(h && h.getOutgoingMessages().some((m) => m.type === 'ready'));
    });

    // Deliver active document + history
    await page.evaluate(() => {
      const h = (window as unknown as { __xveXPathHarness: { deliver: (m: unknown) => void } })
        .__xveXPathHarness;
      h.deliver({
        type: 'activeDocument',
        fileName: 'Grids.xml',
        uri: 'file:///Grids.xml',
        isGrid: false,
        hasDocument: true,
      });
      h.deliver({
        type: 'history',
        items: ['//regular/@locationId', 'count(//regular)'],
      });
    });

    await expect(page.locator('.xpath-target-pill')).toHaveText('Grids.xml');

    // Verify combobox history dropdown + ArrowDown/ArrowUp cycling updates input value
    await expect(page.locator('[data-xpath-action="history"]')).toHaveCount(0);
    await page.locator('[data-xpath-action="history-toggle"]').click();
    await expect(page.locator('.xpath-history-menu .xpath-history-item')).toHaveCount(2);
    const input = page.locator('#xpathInput');
    await input.press('ArrowDown');
    await expect(input).toHaveValue('//regular/@locationId');
    await input.press('ArrowDown');
    await expect(input).toHaveValue('count(//regular)');
    await input.press('Escape');
    await expect(page.locator('.xpath-history-menu')).toHaveCount(0);

    // Type XPath and press Enter -> emits evaluate
    await input.fill('//regular[@locationId]/geoDatum');
    await input.press('Enter');

    const evalSent = await page.evaluate(() => {
      const h = (
        window as unknown as {
          __xveXPathHarness: { getOutgoingMessages: () => Array<{ type: string; expression?: string }> };
        }
      ).__xveXPathHarness;
      return h.getOutgoingMessages().some(
        (m) => m.type === 'evaluate' && m.expression === '//regular[@locationId]/geoDatum',
      );
    });
    expect(evalSent).toBe(true);

    // Deliver nodeset result
    await page.evaluate(() => {
      const h = (window as unknown as { __xveXPathHarness: { deliver: (m: unknown) => void } })
        .__xveXPathHarness;
      h.deliver({
        type: 'evalResult',
        expression: '//regular[@locationId]/geoDatum',
        result: {
          success: true,
          resultType: 'nodeset',
          scalarValue: '',
          totalMatches: 2,
          truncated: false,
          error: '',
          matches: [
            {
              kind: 'element',
              nodeId: '/grids/regular[1]/geoDatum',
              xpath: '/grids/regular[1]/geoDatum',
              name: 'geoDatum',
              value: 'WGS 1984',
              xmlSnippet: '<geoDatum>WGS 1984</geoDatum>',
              line: 7,
              column: 9,
            },
            {
              kind: 'element',
              nodeId: '/grids/regular[2]/geoDatum',
              xpath: '/grids/regular[2]/geoDatum',
              name: 'geoDatum',
              value: 'EPSG:4326',
              xmlSnippet: '<geoDatum>EPSG:4326</geoDatum>',
              line: 14,
              column: 9,
            },
          ],
        },
      });
    });

    await expect(page.locator('.xpath-row')).toHaveCount(2);
    await expect(page.locator('.xpath-summary')).toContainText('2 matches');

    // Click second row -> selects row 2 and emits jumpToMatch (must stay selected even if evalResult repeats)
    await page.locator('.xpath-row[data-match-idx="1"]').click();
    await expect(page.locator('.xpath-row[data-match-idx="1"]')).toHaveClass(/selected/);
    await page.evaluate(() => {
      const h = (window as unknown as { __xveXPathHarness: { deliver: (m: unknown) => void } })
        .__xveXPathHarness;
      h.deliver({
        type: 'evalResult',
        expression: '//regular[@locationId]/geoDatum',
        result: {
          success: true,
          resultType: 'nodeset',
          scalarValue: '',
          totalMatches: 2,
          truncated: false,
          error: '',
          matches: [
            {
              kind: 'element',
              nodeId: '/grids/regular[1]/geoDatum',
              xpath: '/grids/regular[1]/geoDatum',
              name: 'geoDatum',
              value: 'WGS 1984',
              xmlSnippet: '<geoDatum>WGS 1984</geoDatum>',
              line: 7,
              column: 9,
            },
            {
              kind: 'element',
              nodeId: '/grids/regular[2]/geoDatum',
              xpath: '/grids/regular[2]/geoDatum',
              name: 'geoDatum',
              value: 'EPSG:4326',
              xmlSnippet: '<geoDatum>EPSG:4326</geoDatum>',
              line: 14,
              column: 9,
            },
          ],
        },
      });
    });
    await expect(page.locator('.xpath-row[data-match-idx="1"]')).toHaveClass(/selected/);
    // Click Copy CSV and Copy XML
    await page.locator('[data-xpath-action="copy-csv"]').click();
    await page.locator('[data-xpath-action="copy-xml"]').click();

    const msgs = await page.evaluate(() => {
      const h = (
        window as unknown as {
          __xveXPathHarness: {
            getOutgoingMessages: () => Array<{
              type: string;
              line?: number;
              nodeId?: string;
              mode?: string;
              text?: string;
            }>;
          };
        }
      ).__xveXPathHarness;
      return h.getOutgoingMessages();
    });
    expect(
      msgs.some((m) => m.type === 'jumpToMatch' && m.line === 14 && m.nodeId === '/grids/regular[2]/geoDatum'),
    ).toBe(true);
    expect(
      msgs.some((m) => m.type === 'copyResults' && m.mode === 'csv' && m.text?.includes('WGS 1984')),
    ).toBe(true);
    expect(
      msgs.some(
        (m) => m.type === 'copyResults' && m.mode === 'xml' && m.text?.includes('<geoDatum>EPSG:4326</geoDatum>'),
      ),
    ).toBe(true);

    // Deliver scalar result (number)
    await page.evaluate(() => {
      const h = (window as unknown as { __xveXPathHarness: { deliver: (m: unknown) => void } })
        .__xveXPathHarness;
      h.deliver({
        type: 'evalResult',
        expression: 'count(//regular)',
        result: {
          success: true,
          resultType: 'number',
          scalarValue: '2',
          totalMatches: 0,
          truncated: false,
          error: '',
          matches: [],
        },
      });
    });
    await expect(page.locator('.xpath-scalar-value')).toHaveText('2');
    expect(errors).toEqual([]);
  });

  test('Grid View per-column filter popover filters rows non-destructively, Ctrl+H replaces values, and XPath highlights rows', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), INTERACTION_TREE);
    await expect(page.locator('.grid-root')).toBeVisible();

    // Expand root -> items -> #group so 3 table rows render
    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]').click();
    await expect(page.locator('.g-row.r-trow[data-node-id]')).toHaveCount(3);

    // 1. Open per-column filter popover on `label` column (distinctive funnel SVG icon)
    const filterBtn = page.locator('[data-filter-column-id="/root[1]/items[1]#col/label"]');
    await expect(filterBtn).toBeVisible();
    await expect(filterBtn.locator('svg.g-funnel-svg path')).toHaveAttribute('fill', 'none');
    await filterBtn.click();

    const popover = page.locator('.g-filter-popover');
    await expect(popover).toBeVisible();
    await expect(popover.locator('.g-fp-item')).toHaveCount(3);

    // Filter by contains text "Bet" -> narrows to 1 visible row & fills funnel icon
    await popover.locator('.g-fp-search').fill('Bet');
    await expect(filterBtn.locator('svg.g-funnel-svg path')).toHaveAttribute('fill', 'currentColor');
    await expect(page.locator('.g-row.r-trow[data-node-id]')).toHaveCount(1);
    await expect(page.locator('.g-filter-banner')).toContainText('Filtered: 1 / 3 rows');
    await expect(page.locator('[data-tb-action="clear-all-filters"]')).toBeVisible();

    // Clear filter -> restores all 3 rows
    await page.locator('[data-action="clear-table-filters"]').click();
    await expect(page.locator('.g-row.r-trow[data-node-id]')).toHaveCount(3);

    // 2. Open Replace bar via Ctrl+H and trigger Replace All
    await page.locator('.g-tb-search-input').fill('Alpha');
    await page.keyboard.press('Control+h');
    await expect(page.locator('.g-replace-bar')).toBeVisible();
    await page.locator('.g-rp-input').fill('Omega');
    await page.locator('[data-rp-action="case-sensitive"]').click();
    await page.evaluate(() => window.__harness.clearMessages());
    await page.locator('[data-rp-action="replace-all"]').click();

    const replaceMsgs = await page.evaluate(() => window.__harness.getMessages());
    const rep = replaceMsgs.find((m) => m.type === 'replaceValues');
    expect(rep).toBeTruthy();
    expect(rep?.findText).toBe('Alpha');
    expect(rep?.replaceText).toBe('Omega');
    expect(rep?.caseSensitive).toBe(true);

    // 3. Live XPath highlights from Extension Host mark matched rows
    await page.evaluate(() => {
      (window as unknown as { __harness: { setXPathHighlights: (ids: string[]) => void } })
        .__harness.setXPathHighlights(['/root[1]/items[1]/item[2]']);
    });
    await expect(
      page.locator('.g-row[data-node-id="/root[1]/items[1]/item[2]"].g-xpath-match'),
    ).toBeVisible();

    expect(errors).toEqual([]);
  });
});
