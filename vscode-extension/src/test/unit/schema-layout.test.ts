import * as assert from 'assert';
import {
  computeSchemaLayout,
  formatCardinality,
  wrapDocumentation,
} from '../../schema-viewer/model/schema-layout';
import { createModifierDisplayRoot } from '../fixtures/schema-viewer/modifier-display-fixture';

describe('SchemaLayoutEngine — deterministic SVG geometry', () => {
  it('formats cardinality omitting 1..1 and 0..1 (XMLSpy convention) and rendering infinity for unbounded', () => {
    assert.strictEqual(formatCardinality(1, 1), '');
    assert.strictEqual(formatCardinality(0, 1), '');
    assert.strictEqual(formatCardinality(1, null), '1..\u221e');
    assert.strictEqual(formatCardinality(0, null), '0..\u221e');
    assert.strictEqual(formatCardinality(2, 5), '2..5');
  });

  it('wraps long documentation annotations cleanly', () => {
    const lines = wrapDocumentation(
      'This element is used to indicate if the table should be shown by default after a timeseriesmodifier is selected in the modifiersPanel',
      28,
    );
    assert.ok(lines.length >= 3);
    assert.ok(lines.length <= 6);
    for (const line of lines) {
      assert.ok(line.length <= 31, `wrapped line too long: "${line}"`);
    }
  });

  it('produces zero overlapping element bounding boxes when fully expanded', () => {
    const root = createModifierDisplayRoot();
    const expanded = new Set<string>([
      'el:modifierDisplay',
      'comp:modifierDisplay:seq',
      'el:dropDownMenuDisplayOrder',
      'comp:dropDownMenuDisplayOrder:seq',
      'el:modifier',
      'comp:modifier:seq',
      'el:createModifierButtons',
      'comp:createModifierButtons:seq',
      'el:timeSeriesModifiersDisplayConfig',
      'comp:tsConfig:seq',
    ]);

    const layout = computeSchemaLayout(root, {
      expandedIds: expanded,
      showInlineDocs: true,
      showAttributes: true,
    });

    // All 21 elements in modifierDisplay.xsd must be laid out
    assert.strictEqual(layout.elements.length, 21);
    // 5 named ComplexType enclosures (ModifierDisplay + 4 nested types)
    assert.strictEqual(layout.enclosures.length, 5);
    // DropDownMenuModifierItemComplexType has 1 required @id attribute
    assert.strictEqual(layout.attributeBoxes.length, 1);

    // Pairwise non-overlap check on every element box + its inline docs
    for (let i = 0; i < layout.elements.length; i++) {
      const a = layout.elements[i];
      const aBottom = a.docLines.length > 0 ? a.docY + a.docHeight : a.y + a.height;
      for (let j = i + 1; j < layout.elements.length; j++) {
        const b = layout.elements[j];
        const bBottom = b.docLines.length > 0 ? b.docY + b.docHeight : b.y + b.height;
        const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapY = a.y < bBottom && aBottom > b.y;
        assert.ok(
          !(overlapX && overlapY),
          `Element "${a.node.name}" overlaps "${b.node.name}"`,
        );
      }
    }
  });

  it('collapses subtree cleanly when an element is removed from expandedIds', () => {
    const root = createModifierDisplayRoot();
    const layout = computeSchemaLayout(root, {
      expandedIds: new Set(['el:modifierDisplay', 'comp:modifierDisplay:seq']),
      showInlineDocs: true,
      showAttributes: true,
    });

    // Only root + its 10 direct children visible (nested types collapsed)
    assert.strictEqual(layout.elements.length, 11);
    assert.strictEqual(layout.enclosures.length, 1);
    assert.strictEqual(layout.enclosures[0].label, 'fews:ModifierDisplayComplexType');
  });
});
