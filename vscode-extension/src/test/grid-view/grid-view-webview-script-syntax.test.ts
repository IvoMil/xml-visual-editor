import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';

/**
 * Smoke test: verifies the esbuild-compiled Grid View webview bundle
 * (`dist/webviews/grid-view.js` + `.css`) exists, is non-empty, and parses
 * cleanly as valid browser JavaScript.
 */
suite('grid-view compiled webview bundle', () => {
  const distDir = path.resolve(__dirname, '..', '..', '..', 'dist', 'webviews');
  const jsBundlePath = path.join(distDir, 'grid-view.js');
  const cssBundlePath = path.join(distDir, 'grid-view.css');

  test('dist/webviews/grid-view.js exists and parses cleanly', () => {
    assert.ok(fs.existsSync(jsBundlePath), `Missing webview bundle at ${jsBundlePath}`);
    const code = fs.readFileSync(jsBundlePath, 'utf8');
    assert.ok(code.length > 0, 'Webview JS bundle must not be empty');
    assert.doesNotThrow(() => {
      new vm.Script(code, { filename: 'grid-view.js' });
    }, 'Compiled webview bundle must be valid JavaScript');
  });

  test('dist/webviews/grid-view.css exists and includes theme & grid-root rules', () => {
    assert.ok(fs.existsSync(cssBundlePath), `Missing webview stylesheet at ${cssBundlePath}`);
    const css = fs.readFileSync(cssBundlePath, 'utf8');
    assert.ok(css.includes('--grid-bg'), 'CSS bundle must contain theme custom properties');
    assert.ok(css.includes('.grid-root'), 'CSS bundle must contain grid-root layout rules');
  });
});
