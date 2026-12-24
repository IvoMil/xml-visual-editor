import * as assert from 'assert';
import { resolveGridElementPath } from '../../grid-view/model/grid-cell-path';
import { ActiveElementTracker } from '../../services/active-element-tracker';

describe('Grid cell element path resolution & ActiveElementTracker', () => {
  it('resolves tree element row nodeId into clean element path', () => {
    const res = resolveGridElementPath(
      '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]/showTablePanel[1]',
    );
    assert.deepStrictEqual(res.elementPath, [
      'modifierDisplay',
      'timeSeriesModifiersDisplayConfig',
      'showTablePanel',
    ]);
    assert.strictEqual(res.label, 'showTablePanel');
  });

  it('resolves individual table cell column into nested child element path', () => {
    const res = resolveGridElementPath(
      '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]',
      '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]#col/defaultOperationType',
    );
    assert.deepStrictEqual(res.elementPath, [
      'modifierDisplay',
      'timeSeriesModifiersDisplayConfig',
      'defaultOperationType',
    ]);
    assert.strictEqual(res.label, 'defaultOperationType');
  });

  it('keeps row element path for (value) column and @attribute column', () => {
    const valCell = resolveGridElementPath(
      '/modifierDisplay[1]/createModifierButtons[1]/modifierId[3]',
      '/modifierDisplay[1]/createModifierButtons[1]#col/(value)',
    );
    assert.deepStrictEqual(valCell.elementPath, [
      'modifierDisplay',
      'createModifierButtons',
      'modifierId',
    ]);
    assert.strictEqual(valCell.label, 'modifierId');

    const attrCell = resolveGridElementPath('/library[1]/book[1]', '/library[1]#col/@id');
    assert.deepStrictEqual(attrCell.elementPath, ['library', 'book']);
    assert.strictEqual(attrCell.label, 'book (@id)');
  });

  it('tracks latest element path per URI independently in ActiveElementTracker', () => {
    const tracker = new ActiveElementTracker();
    tracker.setPath('file:///a.xml', ['modifierDisplay', 'createModifierButtons', 'modifierId']);
    tracker.setPath('file:///b.xml', ['library', 'book', 'title']);

    assert.deepStrictEqual(tracker.getPath('file:///a.xml'), [
      'modifierDisplay',
      'createModifierButtons',
      'modifierId',
    ]);
    assert.deepStrictEqual(tracker.getPath('file:///b.xml'), ['library', 'book', 'title']);
    tracker.clear('file:///a.xml');
    assert.deepStrictEqual(tracker.getPath('file:///a.xml'), []);
  });
});
