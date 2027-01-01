import { test, expect } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';

function getXPathHarnessUrl(): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', 'xpath-panel.html'),
  ).toString();
}

test.describe('XVE XPath v2.3.0 — Engine 3.1, Folder Scope & Saved Query Library', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`supports engine/scope controls, folder results jump, saved library CRUD, and Copy JSON (${theme})`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));

      await page.setViewportSize({ width: 1080, height: 360 });
      await page.goto(getXPathHarnessUrl());
      await page.evaluate((t) => {
        if (t === 'light') {
          document.documentElement.setAttribute('data-theme', 'light');
          document.documentElement.style.setProperty('--vscode-panel-background', '#ffffff');
          document.documentElement.style.setProperty('--vscode-foreground', '#24292f');
          document.documentElement.style.setProperty('--vscode-editorWidget-background', '#f3f3f3');
          document.documentElement.style.setProperty('--vscode-input-background', '#ffffff');
          document.documentElement.style.setProperty('--vscode-dropdown-background', '#ffffff');
          document.documentElement.style.setProperty('--vscode-dropdown-foreground', '#24292f');
          document.documentElement.style.setProperty('--vscode-sideBar-background', '#f6f8fa');
        }
      }, theme);

      await page.waitForFunction(() => {
        const h = (
          window as unknown as {
            __xveXPathHarness?: { getOutgoingMessages: () => Array<{ type: string }> };
          }
        ).__xveXPathHarness;
        return Boolean(h && h.getOutgoingMessages().some((m) => m.type === 'ready'));
      });

      await page.evaluate(() => {
        const h = (window as unknown as { __xveXPathHarness: { deliver: (m: unknown) => void } })
          .__xveXPathHarness;
        h.deliver({
          type: 'config',
          engine: 'auto',
          scope: 'file',
          folderPath: 'C:\\FEWS\\Config',
          folderGlob: '**/*.xml',
        });
        h.deliver({
          type: 'savedQueries',
          queriesFilePath: 'C:\\FEWS\\.vscode\\xve-queries.json',
          queries: [
            {
              id: 'upper-ids',
              name: 'Uppercase IDs',
              expression: "//regular[matches(@locationId, '^[A-Z]+')]",
              engine: '3.1',
              scope: 'folder',
              glob: '**/*.xml',
              source: 'workspace',
            },
          ],
        });
      });

      // Switch engine to 3.1 and scope to folder
      await page.locator('[data-xpath-action="engine"]').selectOption('3.1');
      await page.locator('[data-xpath-action="scope"]').selectOption('folder');
      await expect(page.getByTestId('xpath-folder-bar')).toBeVisible();

      // Open Saved Queries drawer, filter, and save a new query
      await page.locator('[data-xpath-action="library-toggle"]').click();
      await expect(page.getByTestId('xpath-library-drawer')).toBeVisible();
      await expect(page.locator('.xpath-q-card')).toHaveCount(1);

      await page.locator('#xpathInput').fill('distinct-values(//geoDatum)');
      await page.getByTestId('xpath-lib-name').fill('GeoDatums');
      await page.locator('[data-xpath-action="save-query"]').click();

      const savedSent = await page.evaluate(() => {
        const h = (
          window as unknown as {
            __xveXPathHarness: { getOutgoingMessages: () => Array<{ type: string; query?: { name: string } }> };
          }
        ).__xveXPathHarness;
        return h.getOutgoingMessages().some((m) => m.type === 'saveQuery' && m.query?.name === 'GeoDatums');
      });
      expect(savedSent).toBe(true);

      // Deliver multi-file XPath 3.1 result
      await page.evaluate(() => {
        const h = (window as unknown as { __xveXPathHarness: { deliver: (m: unknown) => void } })
          .__xveXPathHarness;
        h.deliver({
          type: 'evalResult',
          expression: 'distinct-values(//geoDatum)',
          result: {
            success: true,
            resultType: 'nodeset',
            scalarValue: '',
            totalMatches: 2,
            truncated: false,
            error: '',
            engineUsed: '3.1',
            scopeUsed: 'folder',
            filesScanned: 5,
            filesMatched: 2,
            skippedFiles: 0,
            matches: [
              {
                kind: 'attribute',
                nodeId: '/grids[1]/regular[1]',
                xpath: '/grids[1]/regular[1]/@locationId',
                name: 'locationId',
                value: 'AWRA',
                xmlSnippet: 'locationId="AWRA"',
                line: 4,
                column: 3,
                filePath: 'C:\\FEWS\\Config\\Grids.xml',
                relativePath: 'Grids.xml',
              },
              {
                kind: 'attribute',
                nodeId: '/grids[1]/regular[2]',
                xpath: '/grids[1]/regular[2]/@locationId',
                name: 'locationId',
                value: 'STEPS',
                xmlSnippet: 'locationId="STEPS"',
                line: 12,
                column: 3,
                filePath: 'C:\\FEWS\\Config\\Grids2.xml',
                relativePath: 'Grids2.xml',
              },
            ],
          },
        });
      });

      await expect(page.locator('.xpath-engine-badge')).toHaveText('XPath 3.1');
      await expect(page.locator('.xpath-scope-summary')).toContainText('2 files matched');
      await page.locator('.xpath-row[data-match-idx="1"]').click();

      const jumpOk = await page.evaluate(() => {
        const h = (
          window as unknown as {
            __xveXPathHarness: { getOutgoingMessages: () => Array<{ type: string; filePath?: string }> };
          }
        ).__xveXPathHarness;
        return h.getOutgoingMessages().some(
          (m) => m.type === 'jumpToMatch' && m.filePath === 'C:\\FEWS\\Config\\Grids2.xml',
        );
      });
      expect(jumpOk).toBe(true);

      await page.locator('[data-xpath-action="copy-json"]').click();
      const jsonCopied = await page.evaluate(() => {
        const h = (
          window as unknown as {
            __xveXPathHarness: { getOutgoingMessages: () => Array<{ type: string; mode?: string; text?: string }> };
          }
        ).__xveXPathHarness;
        return h.getOutgoingMessages().some(
          (m) => m.type === 'copyResults' && m.mode === 'json' && (m.text ?? '').includes('Grids2.xml'),
        );
      });
      expect(jsonCopied).toBe(true);

      expect(errors).toEqual([]);
    });
  }
});
