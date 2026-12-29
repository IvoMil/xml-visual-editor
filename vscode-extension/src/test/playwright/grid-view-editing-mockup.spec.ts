import { test, expect } from '@playwright/test';
import * as path from 'path';
import { getHarnessUrl, INTERACTION_TREE, LIBRARY_TREE, MODIFIERS_DISPLAY_TREE } from './fixtures';

test.describe('Grid View — 2D Cell Block Selection, Dual Copy (XML/TSV), Direct Typing & Enum Popup', () => {
  test('2D cell range, column/row Ctrl+Shift+Arrow selection, direct typing, header rename, and dual copy', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), INTERACTION_TREE);

    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    // Click cell (row 1, @code)
    const r1c1 = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/@code"]',
    );
    const r2c2 = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[2]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/label"]',
    );
    await r1c1.click();
    await expect(r1c1).toHaveClass(/cell-focused/);

    // Shift+Click (row 2, label) -> 2x2 rectangular block selected!
    await r2c2.click({ modifiers: ['Shift'] });
    await expect(page.locator('.cell-in-range')).toHaveCount(4);
    await expect(r2c2).toHaveClass(/cell-focused/);

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'grid_phase8_cell_block.png'),
      });
    }

    // Ctrl+C -> emits copyToClipboard(mode='xml') with XML tags
    await page.keyboard.press('Control+c');
    // Ctrl+Shift+C -> emits copyToClipboard(mode='values') with Excel TSV matrix
    await page.keyboard.press('Control+Shift+C');

    // Ctrl+A while cell is focused -> selects all 3x2 = 6 cells in this table
    await page.keyboard.press('Control+a');
    await expect(page.locator('.cell-in-range')).toHaveCount(6);

    // Ctrl+ArrowUp -> jumps active cell to row 1
    await page.keyboard.press('Control+ArrowUp');
    await expect(page.locator('.cell-in-range')).toHaveCount(1);

    // Click column header -> selects entire column; Ctrl+Shift+ArrowRight extends to all columns!
    const codeHeader = page.locator('.g-col-header[data-column-id="/root[1]/items[1]#col/@code"]');
    await codeHeader.click();
    await expect(codeHeader).toHaveClass(/column-selected/);
    await page.keyboard.press('Control+Shift+ArrowRight');
    await expect(page.locator('.g-col-header.column-selected')).toHaveCount(2);

    // Click row number 1 -> selects entire row; Ctrl+Shift+ArrowDown extends through row 3!
    const row1Num = page.locator('.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-rowid');
    await row1Num.click();
    await page.keyboard.press('Control+Shift+ArrowDown');
    await expect(page.locator('.g-row.r-trow.selected')).toHaveCount(3);

    // Direct typing on focused cell starts inline editor immediately with typed char
    await r1c1.click();
    await page.keyboard.type('K9');
    await page.keyboard.press('Enter');
    await expect(r1c1).toHaveText('K9');

    // Double-click column header -> inline rename input appears and emits renameNode
    const labelHeader = page.locator('.g-col-header[data-column-id="/root[1]/items[1]#col/label"]');
    await labelHeader.dblclick();
    const renameInput = page.locator('.g-inline-input');
    await expect(renameInput).toBeVisible();
    await renameInput.fill('title');
    await page.keyboard.press('Enter');
    await expect(
      page.locator('.g-col-header[data-column-id="/root[1]/items[1]#col/title"]'),
    ).toBeVisible();

    const msgs = await page.evaluate(() => window.__harness.getMessages());
    const xmlCopy = msgs.find(
      (m: unknown) =>
        (m as { type?: string; mode?: string }).type === 'copyToClipboard' &&
        (m as { mode?: string }).mode === 'xml',
    ) as { text?: string } | undefined;
    const tsvCopy = msgs.find(
      (m: unknown) =>
        (m as { type?: string; mode?: string }).type === 'copyToClipboard' &&
        (m as { mode?: string }).mode === 'values',
    ) as { text?: string } | undefined;
    const renameMsg = msgs.find(
      (m: unknown) => (m as { type?: string }).type === 'renameNode',
    ) as { oldName?: string; newName?: string } | undefined;

    expect(xmlCopy?.text).toContain('<label>Alpha</label>');
    expect(xmlCopy?.text).toContain('<label>Beta</label>');
    expect(tsvCopy?.text).toBe('A1,Alpha\nB2,Beta');
    expect(renameMsg?.oldName).toBe('label');
    expect(renameMsg?.newName).toBe('title');
  });

  test('inline floating schema enum pop-up and upgraded right-click menu', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), MODIFIERS_DISPLAY_TREE);

    // Expand modifierDisplay -> timeSeriesModifiersDisplayConfig -> toggle Table Mode ON
    await page.locator('.g-row.r-tree .expand-toggle').first().click();
    const tsRow = page.locator('.g-row.r-tree', {
      has: page.locator('.node-name', { hasText: /^timeSeriesModifiersDisplayConfig$/ }),
    });
    const tsId = (await tsRow.getAttribute('data-node-id'))!;
    await tsRow.locator('.expand-toggle').click();
    await page.locator(`.g-icon.g-tm-off[data-parent-node-id="${tsId}"]`).click();

    const opColId = `${tsId}#col/defaultOperationType`;
    await page.evaluate(
      ({ rId, cId }) => {
        (
          window as unknown as {
            __harness: {
              setCellSchemaHints: (r: string, c: string, enums: string[]) => void;
            };
          }
        ).__harness.setCellSchemaHints(rId, cId, [
          'Add',
          'Substract',
          'Multiply',
          'Divide',
          'Replace',
          'Timeseries',
        ]);
      },
      { rId: tsId, cId: opColId },
    );

    const opCell = page.locator(
      `.g-row[data-node-id="${tsId}"] .t-cell[data-cell-column-id="${opColId}"]`,
    );
    await opCell.click();

    // Right-click menu shows Copy XML, Copy Values (CSV), Edit Cell, Open in Schema Viewer
    await opCell.click({ button: 'right' });
    const menu = page.locator('.g-context-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Copy XML');
    await expect(menu).toContainText('Copy Values (CSV)');

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'grid_phase8_context_menu.png'),
      });
    }

    // Close context menu with Escape, then double-click cell -> focused input + floating enum pop-up!
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await opCell.dblclick();
    await expect(page.locator('.g-inline-input')).toBeVisible();
    const popup = page.locator('.g-enum-popup');
    await expect(popup).toBeVisible();
    await expect(popup.locator('.g-enum-option')).toHaveCount(6);

    if (process.env.XVE_SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.XVE_SCREENSHOT_DIR, 'grid_phase8_enum_dropdown.png'),
      });
    }

    // Click "Multiply" in the pop-up -> commits value and updates cell text immediately
    await popup.locator('.g-enum-option[data-enum-value="Multiply"]').click();
    await expect(opCell).toHaveText('Multiply');
    const msgs = await page.evaluate(() => window.__harness.getMessages());
    expect(
      msgs.some(
        (m: unknown) =>
          (m as { type?: string; value?: string }).type === 'commitCellEdit' &&
          (m as { value?: string }).value === 'Multiply',
      ),
    ).toBe(true);
  });

  test('toolbar Find/Filter, Sort, Insert/Delete, column resize & Optimal Widths, validation badges, and Ctrl+Drag copy-fill', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), INTERACTION_TREE);

    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    // 1. Ctrl+F focuses Find input and highlights matching cells
    await page.keyboard.press('Control+f');
    const searchInput = page.locator('.g-tb-search-input');
    await expect(searchInput).toBeFocused();
    await searchInput.fill('Beta');
    await expect(page.locator('.g-search-match')).toHaveCount(1);
    await expect(page.locator('.g-tb-match-count')).toHaveText('1/1');
    await page.locator('.g-tb-clear').click();
    await expect(page.locator('.g-search-match')).toHaveCount(0);

    // 2. Column resize drag widens column, and Optimal Widths resets it
    const codeHeader = page.locator('.g-col-header[data-column-id="/root[1]/items[1]#col/@code"]');
    const beforeW = (await codeHeader.boundingBox())!.width;
    const resizer = codeHeader.locator('.g-col-resizer');
    const rBox = (await resizer.boundingBox())!;
    await page.mouse.move(rBox.x + rBox.width / 2, rBox.y + rBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(rBox.x + 120, rBox.y + rBox.height / 2);
    await page.mouse.up();
    const afterW = (await codeHeader.boundingBox())!.width;
    expect(afterW).toBeGreaterThan(beforeW + 60);

    await page.locator('[data-tb-action="optimal-widths"]').click();
    const resetW = (await codeHeader.boundingBox())!.width;
    expect(Math.abs(resetW - beforeW)).toBeLessThan(8);

    // 3. Inline validation diagnostics flag matching cell + toolbar badge
    await page.evaluate(() => {
      (
        window as unknown as {
          __harness: {
            setDiagnostics: (d: Array<{ line: number; column: number; message: string; severity: string }>) => void;
          };
        }
      ).__harness.setDiagnostics([
        { line: 5, column: 1, message: 'Invalid label value', severity: 'error' },
      ]);
    });
    await expect(page.locator('[data-tb-action="validate"]')).toContainText('1');
    await expect(page.locator('.g-invalid-error')).toHaveCount(1);

    // 4. Ctrl+Drag copy-fill copies row 1 label ("Alpha") down through row 3
    const r1Label = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/label"]',
    );
    const r3Label = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[3]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/label"]',
    );
    const b1 = (await r1Label.boundingBox())!;
    const b3 = (await r3Label.boundingBox())!;
    await page.keyboard.down('Control');
    await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
    await page.mouse.down();
    await page.mouse.move(b3.x + b3.width / 2, b3.y + b3.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Control');
    await expect(r3Label).toHaveText('Alpha');

    // 5. Toolbar Append Row After + XMLSpy keyboard shortcuts (Ctrl+Enter, Ctrl+Alt+A, Alt+Up/Left)
    //    and no Sort buttons in toolbar
    await expect(page.locator('[data-tb-action="sort-asc"]')).toHaveCount(0);
    await r1Label.click();
    await page.locator('[data-tb-action="append-row-after"]').click();
    await page.keyboard.press('Control+Alt+a');
    await page.keyboard.press('Alt+ArrowLeft');

    const msgs = await page.evaluate(() => window.__harness.getMessages());
    expect(msgs.some((m: unknown) => (m as { type?: string; position?: string }).type === 'insertRow' && (m as { position?: string }).position === 'append')).toBe(true);
    expect(msgs.some((m: unknown) => (m as { type?: string }).type === 'moveColumns')).toBe(true);
  });

  test('double-click text selection + arrow caret, internal Ctrl+C cell/col/group paste, and row/col/block drag-drop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), INTERACTION_TREE);

    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    // 1. Double-click selects all existing text; ArrowRight moves caret to end; ArrowLeft to start
    const r1Label = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/label"]',
    );
    await r1Label.dblclick();
    const inp = page.locator('.g-inline-input');
    await expect(inp).toBeVisible();
    await page.waitForTimeout(30);
    const selAfterDbl = await inp.evaluate((el: HTMLInputElement) => ({
      s: el.selectionStart,
      e: el.selectionEnd,
      len: el.value.length,
    }));
    expect(selAfterDbl.s).toBe(0);
    expect(selAfterDbl.e).toBe(selAfterDbl.len);

    await page.keyboard.press('ArrowRight');
    const caretEnd = await inp.evaluate((el: HTMLInputElement) => ({
      s: el.selectionStart,
      e: el.selectionEnd,
      len: el.value.length,
    }));
    expect(caretEnd.s).toBe(caretEnd.len);
    expect(caretEnd.e).toBe(caretEnd.len);
    await page.keyboard.press('Escape');

    await r1Label.dblclick();
    await page.waitForTimeout(30);
    await page.keyboard.press('ArrowLeft');
    const caretStart = await inp.evaluate((el: HTMLInputElement) => ({
      s: el.selectionStart,
      e: el.selectionEnd,
    }));
    expect(caretStart.s).toBe(0);
    expect(caretStart.e).toBe(0);
    await page.keyboard.press('Escape');

    // 2. Selecting 2 cells + Ctrl+C, then Ctrl+V on another column emits pasteRequest with internalCellTsv
    const r2Label = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[2]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/label"]',
    );
    const r1Code = page.locator(
      '.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-cell[data-cell-column-id="/root[1]/items[1]#col/@code"]',
    );
    await r1Label.click();
    await r2Label.click({ modifiers: ['Shift'] });
    await page.keyboard.press('Control+c');
    await r1Code.click();
    await page.evaluate(() => {
      const msgs = window.__harness.getMessages() as Array<{ type: string; text?: string }>;
      const copied = [...msgs].reverse().find((m) => m.type === 'copyToClipboard')?.text ?? '';
      const dt = new DataTransfer();
      dt.setData('text/plain', copied);
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    // After pasting 2 cells into @code starting at row 1, BOTH pasted cells must be selected!
    await expect(page.locator('.cell-in-range')).toHaveCount(2);

    // F12 toggles Table Mode OFF -> tree-ladder, and F12 again toggles back ON!
    await page.keyboard.press('F12');
    await expect(page.locator('.g-tree-ladder')).toBeVisible();
    await page.keyboard.press('F12');
    await expect(page.locator('.g-table-box')).toBeVisible();

    // 3. Copying a #group section header copies ALL 3 sibling <item> elements (not just 1!)
    const groupRow = page.locator('.g-row.r-tregion-label[data-node-id="/root[1]/items[1]/item[1]#group"] .c-name');
    await groupRow.click();
    await page.evaluate(() => window.__harness.clearMessages());
    await page.keyboard.press('Control+c');
    const groupCopyMsgs = await page.evaluate(() => window.__harness.getMessages());
    const groupXml = (groupCopyMsgs.find((m: unknown) => (m as { type?: string }).type === 'copyToClipboard') as { text?: string })?.text ?? '';
    expect(groupXml).toContain('Alpha');
    expect(groupXml).toContain('Beta');
    expect(groupXml).toContain('Gamma');

    // 4. Right-click menu offers Paste Before and Paste After
    await r1Label.click({ button: 'right' });
    await expect(page.locator('.g-context-menu [data-action="paste-before"]')).toBeVisible();
    await expect(page.locator('.g-context-menu [data-action="paste-after"]')).toBeVisible();
    await page.keyboard.press('Escape');

    // 5. Row drag-and-drop (row 3 onto row 1) emits moveNodes
    await page.evaluate(() => window.__harness.clearMessages());
    const row3Handle = page.locator('.g-row[data-node-id="/root[1]/items[1]/item[3]"] .t-rowid');
    const row1Handle = page.locator('.g-row[data-node-id="/root[1]/items[1]/item[1]"] .t-rowid');
    const r3Box = (await row3Handle.boundingBox())!;
    const r1Box = (await row1Handle.boundingBox())!;
    await page.mouse.move(r3Box.x + r3Box.width / 2, r3Box.y + r3Box.height / 2);
    await page.mouse.down();
    await page.mouse.move(r1Box.x + r1Box.width / 2, r1Box.y + 3, { steps: 6 });
    await page.mouse.up();

    // 6. Column drag-and-drop (drag label header onto @code header) emits moveColumns
    const codeHdr = page.locator('.g-col-header[data-column-id="/root[1]/items[1]#col/@code"]');
    const labelHdr = page.locator('.g-col-header[data-column-id="/root[1]/items[1]#col/label"]');
    const lBox = (await labelHdr.boundingBox())!;
    const cBox = (await codeHdr.boundingBox())!;
    await page.mouse.move(lBox.x + lBox.width / 2, lBox.y + lBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(cBox.x + 8, cBox.y + cBox.height / 2, { steps: 6 });
    await page.mouse.up();

    const dragMsgs = await page.evaluate(() => window.__harness.getMessages());
    expect(dragMsgs.some((m: unknown) => (m as { type?: string }).type === 'moveNodes')).toBe(true);
    expect(dragMsgs.some((m: unknown) => (m as { type?: string }).type === 'moveColumns')).toBe(true);
  });

  test('pressing + and - on a focused complex table cell expands and collapses its drill-box', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), LIBRARY_TREE);

    await page.locator('.expand-toggle[data-node-id="/library[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/library[1]/book[1]#group"]').click();

    const priceCell = page.locator(
      '.g-row[data-node-id="/library[1]/book[1]"] .t-cell[data-cell-column-id="/library[1]#col/price"]',
    );
    await priceCell.click();
    await expect(priceCell).toHaveClass(/cell-focused/);
    await expect(page.locator('.g-drill-box')).toHaveCount(0);

    // '+' expands the focused complex table cell inline
    await page.keyboard.press('+');
    await expect(page.locator('.g-drill-box')).toHaveCount(1);

    // ArrowDown enters the expanded drill-box, ArrowUp returns cleanly to the host hybrid cell
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.g-drill-box .g-row.selected')).toHaveCount(1);
    await page.keyboard.press('ArrowUp');
    await expect(priceCell).toHaveClass(/cell-focused/);

    // '-' collapses it back
    await page.keyboard.press('-');
    await expect(page.locator('.g-drill-box')).toHaveCount(0);

    // Clicking Validate gives immediate visual confirmation
    const validateBtn = page.locator('[data-tb-action="validate"]');
    await validateBtn.click();
    await expect(validateBtn).toContainText('Validated');
  });

  test('double-clicking a header shows schema autocomplete suggestions while still allowing free-typing', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), INTERACTION_TREE);

    await page.locator('.expand-toggle[data-node-id="/root[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/root[1]/items[1]"]').click();
    await page
      .locator('.expand-toggle[data-node-id="/root[1]/items[1]/item[1]#group"]')
      .click();

    const colId = '/root[1]/items[1]#col/label';
    await page.evaluate(
      ({ cId }) => {
        (
          window as unknown as {
            __harness: {
              setRenameSchemaHints: (r: string, c: string, s: string[]) => void;
            };
          }
        ).__harness.setRenameSchemaHints('/root[1]/items[1]', cId, [
          'label',
          'description',
          'title',
        ]);
      },
      { cId: colId },
    );

    const hdr = page.locator(`.g-col-header[data-column-id="${colId}"]`);
    await hdr.dblclick();
    await expect(page.locator('.g-enum-popup')).toBeVisible();
    await expect(page.locator('.g-enum-option')).toHaveCount(3);

    // Free-typing a custom element name NOT in schema commits cleanly on Enter
    await page.locator('.g-inline-input').fill('customTag');
    await page.keyboard.press('Enter');
    await expect(
      page.locator('.g-col-header[data-column-id="/root[1]/items[1]#col/customTag"]'),
    ).toBeVisible();
  });

  test('context menu never overflows bottom of short viewport and double-clicking drill-box leaf .c-name opens rename', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 420 });
    await page.goto(getHarnessUrl());
    await page.evaluate((t) => window.__harness.loadTree(t), LIBRARY_TREE);

    await page.locator('.expand-toggle[data-node-id="/library[1]"]').click();
    await page.locator('.expand-toggle[data-node-id="/library[1]/book[1]#group"]').click();

    // Expand <price> drill-box and double-click anywhere on the .c-name cell of @currency
    const priceToggle = page.locator(
      '.g-row[data-node-id="/library[1]/book[1]"] .t-cell[data-cell-column-id="/library[1]#col/price"] .expand-toggle',
    );
    await priceToggle.click();
    const attrNameCell = page.locator('.g-drill-box .g-row.r-attr > .c-name').first();
    await attrNameCell.dblclick({ position: { x: 8, y: 8 } });
    await expect(page.locator('.g-inline-input')).toBeVisible();
    await page.keyboard.press('Escape');

    // Right-click near the bottom of the short 420px viewport -> menu stays strictly inside viewport
    const lastBookRow = page.locator('.g-row[data-node-id="/library[1]/book[2]"] .t-cell').first();
    await lastBookRow.click({ button: 'right' });
    const menu = page.locator('.g-context-menu');
    await expect(menu).toBeVisible();
    const mBox = (await menu.boundingBox())!;
    expect(mBox.y).toBeGreaterThanOrEqual(4);
    expect(mBox.y + mBox.height).toBeLessThanOrEqual(420);
  });
});
