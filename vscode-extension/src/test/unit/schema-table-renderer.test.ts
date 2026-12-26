import { strict as assert } from 'assert';
import { getFirstInsertableElement, ContentModelNode } from '../../shared/schema-table-renderer';

function makeNode(overrides: Partial<ContentModelNode> & { name: string }): ContentModelNode {
  return {
    node_type: 'element',
    min_occurs: 1,
    max_occurs: 1,
    current_count: 0,
    is_satisfied: false,
    is_exhausted: false,
    can_insert: true,
    type_name: '',
    documentation: '',
    children: [],
    ...overrides,
  } as ContentModelNode;
}

describe('getFirstInsertableElement', () => {
  it('sequence with direct element children returns first element name', () => {
    const node = makeNode({
      name: '',
      node_type: 'sequence',
      children: [makeNode({ name: 'alpha' }), makeNode({ name: 'beta' })],
    });
    assert.strictEqual(getFirstInsertableElement(node), 'alpha');
  });

  it('choice with direct element children returns first element name', () => {
    const node = makeNode({
      name: '',
      node_type: 'choice',
      children: [makeNode({ name: 'optA' }), makeNode({ name: 'optB' })],
    });
    assert.strictEqual(getFirstInsertableElement(node), 'optA');
  });

  it('all compositor returns first element name', () => {
    const node = makeNode({
      name: '',
      node_type: 'all',
      children: [makeNode({ name: 'firstAll' }), makeNode({ name: 'secondAll' })],
    });
    assert.strictEqual(getFirstInsertableElement(node), 'firstAll');
  });

  it('compositor with only wildcard children returns undefined', () => {
    const node = makeNode({
      name: '',
      node_type: 'sequence',
      children: [
        makeNode({ name: '*', is_wildcard: true }),
        makeNode({ name: '*', is_wildcard: true }),
      ],
    });
    assert.strictEqual(getFirstInsertableElement(node), undefined);
  });

  it('nested compositor recurses and returns element name', () => {
    const node = makeNode({
      name: '',
      node_type: 'sequence',
      children: [
        makeNode({
          name: '',
          node_type: 'choice',
          children: [makeNode({ name: 'deepElement' })],
        }),
      ],
    });
    assert.strictEqual(getFirstInsertableElement(node), 'deepElement');
  });

  it('empty children array returns undefined', () => {
    const node = makeNode({
      name: '',
      node_type: 'sequence',
      children: [],
    });
    assert.strictEqual(getFirstInsertableElement(node), undefined);
  });

  it('skips wildcard and returns next element', () => {
    const node = makeNode({
      name: '',
      node_type: 'sequence',
      children: [makeNode({ name: '*', is_wildcard: true }), makeNode({ name: 'realElement' })],
    });
    assert.strictEqual(getFirstInsertableElement(node), 'realElement');
  });
});
