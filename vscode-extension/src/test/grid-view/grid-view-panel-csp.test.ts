import { strict as assert } from 'assert';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Regression guard: Grid View HTML delegates to `buildBundledWebviewHtml` with
 * `allowInlineStyles: true` (so CSS Grid `--depth` and `grid-template-columns`
 * inline styles are permitted) while keeping `script-src 'nonce-...'` strict.
 */
suite('GridViewPanel — CSP regression guard', () => {
  test('GridViewPanel requests allowInlineStyles: true and shared webview-html enforces nonce script CSP', () => {
    const panelPath = path.resolve(
      __dirname,
      '..',
      '..',
      '..',
      'src',
      'grid-view',
      'grid-view-panel.ts',
    );
    const helperPath = path.resolve(
      __dirname,
      '..',
      '..',
      '..',
      'src',
      'shared',
      'webview-html.ts',
    );
    const panelSource = fs.readFileSync(panelPath, 'utf8');
    const helperSource = fs.readFileSync(helperPath, 'utf8');

    assert.ok(
      panelSource.includes('buildBundledWebviewHtml') &&
        panelSource.includes('allowInlineStyles: true'),
      'GridViewPanel must build HTML via buildBundledWebviewHtml with allowInlineStyles: true',
    );
    assert.ok(
      helperSource.includes("style-src ${styleSrc}; script-src 'nonce-${nonce}';"),
      'Shared webview HTML helper must enforce nonce-based script-src with zero unsafe-inline scripts',
    );
  });
});
