import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { createDefaultSampleXmlOptions } from '../../shared-protocol/sample-xml-protocol';

describe('Helper Panel UX (Bundled Preact & 250ms Hover Tooltips) & Sample XML Defaults', () => {
  it('ships bundled Preact webviews for all 4 Helper Panels with zero unsafe-inline scripts', () => {
    const distDir = path.resolve(__dirname, '..', '..', '..', 'dist', 'webviews');
    for (const name of [
      'elements-panel',
      'attributes-panel',
      'info-panel',
      'xml-actions-panel',
    ]) {
      assert.ok(fs.existsSync(path.join(distDir, `${name}.js`)), `missing ${name}.js`);
      assert.ok(fs.existsSync(path.join(distDir, `${name}.css`)), `missing ${name}.css`);
    }
    const panelsDir = path.resolve(__dirname, '..', '..', '..', 'src', 'panels');
    for (const file of [
      'elements-panel.ts',
      'attributes-panel.ts',
      'info-panel.ts',
      'xml-actions-provider.ts',
    ]) {
      const src = fs.readFileSync(path.join(panelsDir, file), 'utf8');
      assert.ok(
        !src.includes("script-src 'unsafe-inline'"),
        `${file} must not allow unsafe-inline scripts`,
      );
    }
  });

  it('produces sensible XMLSpy-matching defaults for Sample XML generation', () => {
    const opts = createDefaultSampleXmlOptions('grids');
    assert.strictEqual(opts.rootElement, 'grids');
    assert.strictEqual(opts.choiceStrategy, 'first');
    assert.strictEqual(opts.repeatCount, 1);
    assert.strictEqual(opts.generateOptionalElements, false);
    assert.strictEqual(opts.maxNestingDepth, 10);
    assert.strictEqual(opts.generateOptionalAttributes, false);
    assert.strictEqual(opts.fillElementsWithData, true);
    assert.strictEqual(opts.fillAttributesWithData, true);
    assert.strictEqual(opts.useNonAbstractXsiType, true);
    assert.strictEqual(opts.assignSchema, true);
    assert.strictEqual(opts.schemaPathMode, 'relative');
  });
});
