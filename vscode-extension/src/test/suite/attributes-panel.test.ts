import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

suite('AttributesPanelProvider', () => {
  test('CSS contains focused-attr contrast fix for .attr-type and .attr-doc', () => {
    const cssPath = path.resolve(
      __dirname,
      '..',
      '..',
      '..',
      'dist',
      'webviews',
      'attributes-panel.css',
    );
    const css = fs.readFileSync(cssPath, 'utf8');
    assert.ok(
      css.includes('tr.focused-attr .attr-type'),
      'CSS should contain tr.focused-attr .attr-type rule',
    );
    assert.ok(
      css.includes('tr.focused-attr .attr-doc'),
      'CSS should contain tr.focused-attr .attr-doc rule',
    );
    const ruleMatch = css.match(
      /tr\.focused-attr\s+\.attr-type[\s\S]*?tr\.focused-attr\s+\.attr-doc\s*\{[^}]*color:/,
    );
    assert.ok(ruleMatch, 'focused-attr .attr-type/.attr-doc rule should set a color override');
  });
});
