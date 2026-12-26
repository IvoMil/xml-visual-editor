import * as assert from 'assert';
import {
  buildContentModelRows,
  ContentModelNode,
  getElementsScript,
} from '../../shared/schema-table-renderer';
import { getAttributesPanelHtml } from '../../panels/attributes-panel-html';
import { createDefaultSampleXmlOptions } from '../../shared-protocol/sample-xml-protocol';

describe('Helper Panel UX (Double-Click Insert & 250ms Hover Tooltips) & Sample XML Defaults', () => {
  it('stamps data-insert-name and data-doc on insertable Elements rows and omits insert on wildcards', () => {
    const elemNode: ContentModelNode = {
      name: 'z',
      node_type: 'element',
      min_occurs: 0,
      max_occurs: 'unbounded',
      current_count: 0,
      is_satisfied: true,
      is_exhausted: false,
      can_insert: true,
      type_name: 'double',
      documentation: 'Elevation of each cell',
      children: [],
    };
    const html = buildContentModelRows(elemNode, 0, { rowIndex: 0 });
    assert.ok(html.includes('data-insert-name="z"'));
    assert.ok(html.includes('data-compositor-insert="false"'));
    assert.ok(html.includes('data-doc="Elevation of each cell"'));

    const wildNode: ContentModelNode = {
      ...elemNode,
      name: '*',
      is_wildcard: true,
      can_insert: false,
    };
    const wildHtml = buildContentModelRows(wildNode, 0, { rowIndex: 0 });
    assert.ok(!wildHtml.includes('data-insert-name='));
  });

  it('includes delegated dblclick insert and 250ms hover tooltip logic in Elements & Attributes scripts', () => {
    const elemScript = getElementsScript();
    assert.ok(elemScript.includes("addEventListener('dblclick'"));
    assert.ok(elemScript.includes('DOC_HOVER_DELAY_MS = 250'));
    assert.ok(elemScript.includes('hide-doc'));

    const attrHtml = getAttributesPanelHtml(
      { tagColor: '#4EC9B0', attrColor: '#9CDCFE', attrValueColor: '#CE9178' },
      '',
    );
    assert.ok(attrHtml.includes('id="docTooltip"'));
    assert.ok(attrHtml.includes('DOC_HOVER_DELAY_MS = 250'));
    assert.ok(attrHtml.includes('docColumnVisible'));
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
