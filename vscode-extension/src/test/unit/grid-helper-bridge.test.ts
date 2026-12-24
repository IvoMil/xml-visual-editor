import * as assert from 'assert';
import { buildGridCursorContext } from '../../extension/grid-cursor-context';

describe('Grid View -> Helper Panel Bridge', () => {
  const sampleText = '<modifierDisplay><createModifierButtons/></modifierDisplay>';
  const sampleUri = 'file:///c:/sample/ModifiersDisplay.xml';

  it('maps focused table element cell to CursorContext E with element path', () => {
    const ctx = buildGridCursorContext(
      {
        documentUri: sampleUri,
        documentText: sampleText,
        nodeId: '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]',
        columnId: '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]#col/defaultOperationType',
        elementPath: ['modifierDisplay', 'timeSeriesModifiersDisplayConfig', 'defaultOperationType'],
      },
      'modifierDisplay.xsd',
    );
    assert.strictEqual(ctx.elementName, 'defaultOperationType');
    assert.deepStrictEqual(ctx.elementPath, [
      'modifierDisplay',
      'timeSeriesModifiersDisplayConfig',
      'defaultOperationType',
    ]);
    assert.strictEqual(ctx.cursorContext, 'E');
    assert.strictEqual(ctx.currentAttribute, null);
    assert.strictEqual(ctx.schemaId, 'modifierDisplay.xsd');
  });

  it('maps focused attribute column cell to CursorContext D with currentAttribute', () => {
    const ctx = buildGridCursorContext(
      {
        documentUri: sampleUri,
        documentText: sampleText,
        nodeId: '/root[1]/items[1]/item[1]',
        columnId: '/root[1]/items[1]#col/@code',
        elementPath: ['root', 'items', 'item', '@code'],
      },
      'items.xsd',
    );
    assert.strictEqual(ctx.elementName, 'item');
    assert.deepStrictEqual(ctx.elementPath, ['root', 'items', 'item']);
    assert.strictEqual(ctx.cursorContext, 'D');
    assert.strictEqual(ctx.currentAttribute, 'code');
  });

  it('maps focused tree attribute row (/@attr) to CursorContext D on owner element', () => {
    const ctx = buildGridCursorContext(
      {
        documentUri: sampleUri,
        documentText: sampleText,
        nodeId: '/root[1]/items[1]/item[1]/@code',
        elementPath: ['root', 'items', 'item', '@code'],
      },
      'items.xsd',
    );
    assert.strictEqual(ctx.elementName, 'item');
    assert.deepStrictEqual(ctx.elementPath, ['root', 'items', 'item']);
    assert.strictEqual(ctx.cursorContext, 'D');
    assert.strictEqual(ctx.currentAttribute, 'code');
  });
});
