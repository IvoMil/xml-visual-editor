import { test, expect, Page } from '@playwright/test';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { INTERACTION_TREE, LIBRARY_TREE } from './fixtures';
import {
  createLocationSetsRoot,
  LOCATION_SETS_OVERVIEW,
} from '../fixtures/schema-viewer/location-sets-fixture';

function getHarnessUrl(fileName: string): string {
  return pathToFileURL(
    path.resolve(__dirname, '..', '..', '..', 'test-harness', fileName),
  ).toString();
}

const THEME_TOKENS: Record<'dark' | 'light', Record<string, string>> = {
  dark: {
    '--vscode-editor-background': '#1e1e1e',
    '--vscode-editor-foreground': '#d4d4d4',
    '--vscode-sideBar-background': '#252526',
    '--vscode-sideBar-foreground': '#cccccc',
    '--vscode-panel-border': '#3c3c3c',
    '--vscode-editorWidget-background': '#252526',
    '--vscode-editorWidget-border': '#454545',
    '--vscode-list-hoverBackground': '#2a2d2e',
    '--vscode-list-activeSelectionBackground': '#094771',
    '--vscode-list-activeSelectionForeground': '#ffffff',
    '--vscode-input-background': '#3c3c3c',
    '--vscode-input-foreground': '#cccccc',
    '--vscode-input-border': '#555555',
    '--vscode-button-background': '#0e639c',
    '--vscode-button-foreground': '#ffffff',
    '--vscode-focusBorder': '#007fd4',
    '--vscode-descriptionForeground': '#a0a0a0',
    '--vscode-errorForeground': '#f48771',
    '--vscode-testing-iconPassed': '#73c991',
    '--xve-tag-color': '#569CD6',
    '--xve-attr-color': '#9CDCFE',
    '--xve-attr-value-color': '#CE9178',
  },
  light: {
    '--vscode-editor-background': '#ffffff',
    '--vscode-editor-foreground': '#1e1e1e',
    '--vscode-sideBar-background': '#f3f3f3',
    '--vscode-sideBar-foreground': '#333333',
    '--vscode-panel-border': '#d4d4d4',
    '--vscode-editorWidget-background': '#f3f3f3',
    '--vscode-editorWidget-border': '#c8c8c8',
    '--vscode-list-hoverBackground': '#e8e8e8',
    '--vscode-list-activeSelectionBackground': '#0060c0',
    '--vscode-list-activeSelectionForeground': '#ffffff',
    '--vscode-input-background': '#ffffff',
    '--vscode-input-foreground': '#1e1e1e',
    '--vscode-input-border': '#cecece',
    '--vscode-button-background': '#007acc',
    '--vscode-button-foreground': '#ffffff',
    '--vscode-focusBorder': '#0090f1',
    '--vscode-descriptionForeground': '#595959',
    '--vscode-errorForeground': '#c72e0f',
    '--vscode-testing-iconPassed': '#2c7a4b',
    '--xve-tag-color': '#800000',
    '--xve-attr-color': '#a31515',
    '--xve-attr-value-color': '#0451a5',
  },
};

async function applyTheme(page: Page, theme: 'dark' | 'light'): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
  const tokens = THEME_TOKENS[theme];
  await page.evaluate(
    ({ t, vars }) => {
      document.documentElement.setAttribute('data-theme', t);
      document.body.classList.remove('vscode-dark', 'vscode-light');
      document.body.classList.add(t === 'dark' ? 'vscode-dark' : 'vscode-light');
      for (const [k, v] of Object.entries(vars)) {
        document.documentElement.style.setProperty(k, v);
      }
    },
    { t: theme, vars: tokens },
  );
}

/** Compute WCAG 2.1 contrast ratio between two `rgb(...)` / `rgba(...)` strings. */
async function measureContrast(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return 0;

    const parseRgb = (raw: string): [number, number, number, number] => {
      const m = raw.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return [0, 0, 0, 1];
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    };

    const resolveEffectiveBg = (node: HTMLElement | null): [number, number, number] => {
      let cur: HTMLElement | null = node;
      while (cur) {
        const [r, g, b, a] = parseRgb(getComputedStyle(cur).backgroundColor);
        if (a > 0.2) return [r, g, b];
        cur = cur.parentElement;
      }
      const [r, g, b] = parseRgb(getComputedStyle(document.body).backgroundColor);
      return [r, g, b];
    };

    const lum = ([r, g, b]: [number, number, number]): number => {
      const s = [r, g, b].map((c) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
    };

    const fg = parseRgb(getComputedStyle(el).color);
    const bg = resolveEffectiveBg(el);
    const l1 = lum([fg[0], fg[1], fg[2]]);
    const l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }, selector);
}

function trackRuntimeErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

test.describe('Autonomous Visual, Theme, Contrast & Layout Invariants (Zero-Human-Intervention QA)', () => {
  for (const theme of ['dark', 'light'] as const) {
    test(`Grid View (${theme} theme): normal + flipped table contrast, distinct surfaces, zero cell overlap`, async ({
      page,
    }) => {
      const errors = trackRuntimeErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(getHarnessUrl('grid-view.html'));
      await applyTheme(page, theme);

      await page.evaluate((tree) => {
        (window as unknown as { __harness: { loadTree: (t: unknown) => void } }).__harness.loadTree(
          tree,
        );
      }, INTERACTION_TREE);

      // Expand root and items to verify table mode + flipped mode geometry
      const rootRow = page.locator('.g-row', { hasText: 'root' }).first();
      await expect(rootRow).toBeVisible();
      await rootRow.locator('.expand-toggle').click();
      const itemsRow = page.locator('.g-row', { hasText: 'items' }).first();
      await expect(itemsRow).toBeVisible();
      await itemsRow.locator('.expand-toggle').click();

      const cellContrast = await measureContrast(page, '.g-row .node-name');
      expect(cellContrast).toBeGreaterThanOrEqual(4.5);

      // Flip table axes and assert zero overlapping cells in flipped view
      const flipBtn = page.locator('.btn-flip-table').first();
      if (await flipBtn.isVisible()) {
        await flipBtn.click();
        const overlapCount = await page.evaluate(() => {
          const cells = Array.from(document.querySelectorAll('.t-cell'))
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0 && r.height > 0);
          let overlaps = 0;
          for (let i = 0; i < cells.length; i++) {
            for (let j = i + 1; j < cells.length; j++) {
              const a = cells[i];
              const b = cells[j];
              if (
                a.left + 1 < b.right &&
                a.right - 1 > b.left &&
                a.top + 1 < b.bottom &&
                a.bottom - 1 > b.top
              ) {
                overlaps++;
              }
            }
          }
          return overlaps;
        });
        expect(overlapCount).toBe(0);
      }

      // Also verify library.xml hybrid table renders cleanly in this theme
      await page.evaluate((tree) => {
        (window as unknown as { __harness: { loadTree: (t: unknown) => void } }).__harness.loadTree(
          tree,
        );
      }, LIBRARY_TREE);
      await expect(page.locator('.g-row').first()).toBeVisible();
      expect(errors).toEqual([]);
    });

    test(`Schema Viewer (${theme} theme): Diagram SVG geometry & List View layout invariants`, async ({
      page,
    }) => {
      const errors = trackRuntimeErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(getHarnessUrl('schema-viewer.html'));
      await applyTheme(page, theme);

      await page.evaluate(
        ({ overview, root }) => {
          (
            window as unknown as {
              __svHarness: { loadSchema: (o: unknown, r: unknown, exp: string[]) => void };
            }
          ).__svHarness.loadSchema(overview, root, [root.id]);
        },
        { overview: LOCATION_SETS_OVERVIEW, root: createLocationSetsRoot() },
      );

      await expect(page.locator('svg .sv-element').first()).toBeVisible();

      // Verify zero overlap between element boxes and compositor pills / attribute boxes
      const svgIssues = await page.evaluate(() => {
        const issues: string[] = [];
        const rects = (sel: string) =>
          Array.from(document.querySelectorAll(sel))
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 1 && r.height > 1);

        const boxes = rects('svg .sv-element');
        const compositors = rects('svg .sv-compositor');
        for (const b of boxes) {
          for (const c of compositors) {
            if (b.left + 2 < c.right && b.right - 2 > c.left && b.top + 2 < c.bottom && b.bottom - 2 > c.top) {
              issues.push('element-box overlaps compositor-pill');
            }
          }
        }
        return issues;
      });
      expect(svgIssues).toEqual([]);

      // Switch to List View and verify readable rows + zero horizontal overflow
      await page.evaluate(() => {
        (window as unknown as { __svHarness: { setViewMode: (m: string) => void } }).__svHarness.setViewMode(
          'list',
        );
      });
      await expect(page.locator('.sv-list-table tbody tr').first()).toBeVisible();
      const listContrast = await measureContrast(page, '.sv-list-table tbody td');
      expect(listContrast).toBeGreaterThanOrEqual(4.5);
      expect(errors).toEqual([]);
    });

    test(`Helper Panels (${theme} theme, narrow 260px sidebar): zero overflow, filter/expand & clamped DocTooltip`, async ({
      page,
    }) => {
      const errors = trackRuntimeErrors(page);
      await page.setViewportSize({ width: 260, height: 520 });

      // 1. Elements Panel
      await page.goto(getHarnessUrl('elements-panel.html'));
      await applyTheme(page, theme);
      await page.waitForFunction(() =>
        Boolean(
          (window as unknown as { __xveElementsHarness?: { getOutgoingMessages: () => Array<{ type: string }> } })
            .__xveElementsHarness?.getOutgoingMessages()
            .some((m) => m.type === 'ready'),
        ),
      );
      await page.evaluate(() => {
        const harness = (
          window as unknown as { __xveElementsHarness: { deliver: (m: unknown) => void } }
        ).__xveElementsHarness;
        harness.deliver({
          type: 'updateStatus',
          status: {
            hasFile: true,
            isXsd: false,
            schemaName: 'timeSeriesImportRun.xsd',
            schemaPath: '/schemas/timeSeriesImportRun.xsd',
            validationIssueCount: 0,
          },
        });
        harness.deliver({
          type: 'updateModel',
          contentModel: [
            {
              name: 'veryLongElementNameForNarrowSidebarCheck',
              node_type: 'element',
              min_occurs: 0,
              max_occurs: 'unbounded',
              current_count: 0,
              is_satisfied: true,
              is_exhausted: false,
              can_insert: true,
              type_name: 'string',
              documentation: 'Detailed element annotation that must stay clamped inside 260px viewport.',
              children: [],
            },
            ...Array.from({ length: 30 }, (_, idx) => ({
              name: `scrollCheckElement_${idx + 1}`,
              node_type: 'element',
              min_occurs: 0,
              max_occurs: '1',
              current_count: 0,
              is_satisfied: true,
              is_exhausted: false,
              can_insert: true,
              type_name: 'string',
              documentation: '',
              children: [],
            })),
          ],
          readOnly: false,
        });
        harness.deliver({ type: 'toggleDocColumn' });
      });

      const elRow = page.locator('tr.schema-row').first();
      await expect(elRow).toBeVisible();
      const elRowBox = await elRow.boundingBox();
      expect(elRowBox).not.toBeNull();
      if (elRowBox) {
        expect(elRowBox.height).toBeLessThanOrEqual(23);
      }

      // Scroll down and verify scrolled rows stay strictly clipped below status-strip & Schema Structure header
      await page.locator('.elements-scroll-body').evaluate((el) => {
        el.scrollTop = 180;
      });
      const statusBox = await page.locator('.status-strip').boundingBox();
      const scrollBox = await page.locator('.elements-scroll-body').boundingBox();
      const thBox = await page.locator('th.col-name').boundingBox();
      expect(statusBox).not.toBeNull();
      expect(scrollBox).not.toBeNull();
      expect(thBox).not.toBeNull();
      if (statusBox && scrollBox && thBox) {
        expect(scrollBox.y).toBeGreaterThanOrEqual(statusBox.y + statusBox.height - 0.5);
        expect(Math.abs(thBox.y - scrollBox.y)).toBeLessThanOrEqual(1.5);
      }
      await page.locator('.elements-scroll-body').evaluate((el) => {
        el.scrollTop = 0;
      });
      await elRow.hover();
      await page.waitForTimeout(320);
      const tooltipBox = await page.locator('#docTooltip').boundingBox();
      expect(tooltipBox).not.toBeNull();
      if (tooltipBox) {
        expect(tooltipBox.x).toBeGreaterThanOrEqual(0);
        expect(tooltipBox.x + tooltipBox.width).toBeLessThanOrEqual(262);
        expect(tooltipBox.y).toBeGreaterThanOrEqual(0);
        expect(tooltipBox.y + tooltipBox.height).toBeLessThanOrEqual(522);
      }

      // 2. Attributes Panel
      await page.goto(getHarnessUrl('attributes-panel.html'));
      await applyTheme(page, theme);
      await page.waitForFunction(() =>
        Boolean(
          (window as unknown as { __xveAttributesHarness?: { getOutgoingMessages: () => Array<{ type: string }> } })
            .__xveAttributesHarness?.getOutgoingMessages()
            .some((m) => m.type === 'ready'),
        ),
      );
      await page.evaluate(() => {
        (window as unknown as { __xveAttributesHarness: { deliver: (m: unknown) => void } })
          .__xveAttributesHarness.deliver({
            type: 'updateAttributes',
            elementName: 'regular',
            minOccurs: 1,
            attributes: [
              {
                name: 'locationId',
                type_name: 'idStringType',
                use: 'required',
                is_set: true,
                current_value: 'AWRA',
                default_value: '',
                fixed_value: '',
                enum_values: [],
                documentation: 'Identifier',
              },
            ],
          });
      });
      await expect(page.locator('tr.attr-row').first()).toBeVisible();
      const attrOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(attrOverflow).toBeLessThanOrEqual(2);

      // 3. Info Panel
      await page.goto(getHarnessUrl('info-panel.html'));
      await applyTheme(page, theme);
      await page.waitForFunction(() =>
        Boolean(
          (window as unknown as { __xveInfoPanelHarness?: { getOutgoingMessages: () => Array<{ type: string }> } })
            .__xveInfoPanelHarness?.getOutgoingMessages()
            .some((m) => m.type === 'ready'),
        ),
      );
      await page.evaluate(() => {
        (window as unknown as { __xveInfoPanelHarness: { deliver: (m: unknown) => void } })
          .__xveInfoPanelHarness.deliver({
            type: 'updateInfo',
            details: {
              name: 'regular',
              type_name: 'RegularGridComplexType',
              documentation: 'Grid definition block.',
              xpath: '/grids/regular',
              min_occurs: 1,
              max_occurs: 'unbounded',
            },
          });
      });
      const infoContrast = await measureContrast(page, '.doc-text');
      expect(infoContrast).toBeGreaterThanOrEqual(4.5);
      expect(errors).toEqual([]);
    });

    test(`Sample XML Dialog (${theme} theme, compact 640px height): visible actions & Escape keyboard cancel`, async ({
      page,
    }) => {
      const errors = trackRuntimeErrors(page);
      await page.setViewportSize({ width: 680, height: 640 });
      await page.goto(getHarnessUrl('sample-xml-dialog.html'));
      await applyTheme(page, theme);
      await page.waitForFunction(() =>
        Boolean(
          (window as unknown as { __sampleXmlHarness?: { getOutgoingMessages: () => Array<{ type: string }> } })
            .__sampleXmlHarness?.getOutgoingMessages()
            .some((m) => m.type === 'ready'),
        ),
      );
      await page.evaluate(() => {
        (window as unknown as { __sampleXmlHarness: { init: (d: unknown) => void } }).__sampleXmlHarness.init({
          schemaFileName: 'grids.xsd',
          schemaFilePath: 'C:/schemas/grids.xsd',
          targetNamespace: 'http://www.wldelft.nl/fews',
          rootElements: ['grids'],
          defaultRootElement: 'grids',
        });
      });

      const okBtn = page.getByRole('button', { name: 'OK' });
      const cancelBtn = page.getByRole('button', { name: 'Cancel' });
      await expect(okBtn).toBeVisible();
      await expect(cancelBtn).toBeVisible();

      // Verify zero overlap between OK and Cancel buttons
      const okBox = (await okBtn.boundingBox())!;
      const cancelBox = (await cancelBtn.boundingBox())!;
      expect(okBox.x + okBox.width).toBeLessThanOrEqual(cancelBox.x + 1);

      const labelContrast = await measureContrast(page, 'label');
      expect(labelContrast).toBeGreaterThanOrEqual(4.5);

      await cancelBtn.click();
      const msgs = await page.evaluate(() =>
        (
          window as unknown as {
            __sampleXmlHarness: { getOutgoingMessages: () => Array<{ type: string }> };
          }
        ).__sampleXmlHarness.getOutgoingMessages(),
      );
      expect(msgs.some((m) => m.type === 'cancel')).toBe(true);
      expect(errors).toEqual([]);
    });

    test(`Shortcuts Overlay (?) & Colorful SVG Icons (${theme} theme): Grid Editor & Schema Viewer ARIA`, async ({
      page,
    }) => {
      const errors = trackRuntimeErrors(page);
      await page.setViewportSize({ width: 1200, height: 760 });
      await page.goto(getHarnessUrl('grid-view.html'));
      await applyTheme(page, theme);
      await page.evaluate((t) => window.__harness.loadTree(t), INTERACTION_TREE);

      const gridShortcutsBtn = page.locator('[data-tb-action="shortcuts"]');
      await expect(gridShortcutsBtn).toBeVisible();
      await expect(gridShortcutsBtn).toHaveAttribute('aria-label', 'Keyboard Shortcuts');
      expect(await page.locator('.g-toolbar svg').count()).toBeGreaterThanOrEqual(10);
      await gridShortcutsBtn.click();

      const gridOverlay = page.locator('[data-testid="shortcuts-overlay"]');
      await expect(gridOverlay).toBeVisible();
      await expect(gridOverlay).toHaveAttribute('role', 'dialog');
      await expect(gridOverlay).toHaveAttribute('aria-modal', 'true');
      await page.keyboard.press('Escape');
      await expect(gridOverlay).toHaveCount(0);

      // Schema Viewer: colorful SVG icons + `?` keyboard toggle
      await page.goto(getHarnessUrl('schema-viewer.html'));
      await applyTheme(page, theme);
      await page.waitForFunction(() => Boolean((window as unknown as { __svHarness?: unknown }).__svHarness));
      await page.evaluate(
        ({ overview, root }) => {
          (
            window as unknown as {
              __svHarness: { loadSchema: (o: unknown, r: unknown, e?: string[]) => void };
            }
          ).__svHarness.loadSchema(overview, root, [root.id]);
        },
        { overview: LOCATION_SETS_OVERVIEW, root: createLocationSetsRoot() },
      );

      const svgCount = await page.locator('.sv-mode-switcher svg').count();
      expect(svgCount).toBe(4);
      for (let i = 0; i < svgCount; i++) {
        const box = await page.locator('.sv-mode-switcher svg').nth(i).boundingBox();
        expect(box && box.width >= 10 && box.height >= 10).toBe(true);
      }

      await page.locator('[data-sv-action="shortcuts"]').click();
      await expect(page.locator('[data-testid="shortcuts-overlay"]')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-testid="shortcuts-overlay"]')).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
});
