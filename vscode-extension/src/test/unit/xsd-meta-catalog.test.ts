import * as assert from 'assert';
import {
  buildXsdHelperSnapshot,
  extractAttributesFromOpeningTag,
  lookupXsdConstructMeta,
  stripNamespacePrefix,
} from '../../schema-viewer/model/xsd-meta-catalog';
import {
  buildXsdAttributesPayload,
  buildXsdInfoDetails,
  renderXsdElementsMetaHtml,
} from '../../panels/xsd-helper-renderer';
import { SchemaViewerStore } from '../../schema-viewer/model/schema-store';
import {
  HostToSchemaViewerMessage,
  SchemaViewerToHostMessage,
} from '../../shared-protocol/schema-viewer-protocol';
import {
  createLocationSetsRoot,
  LOCATION_SETS_OVERVIEW,
} from '../../schema-viewer/mock/location-sets-fixture';
import { GridWebviewStore } from '../../grid-view/model/grid-store';
import { GridToHostMessage } from '../../shared-protocol/grid-protocol';
import {
  resolveXsdDefaultViewType,
  SCHEMA_DIAGRAM_VIEW_TYPE,
  SCHEMA_LIST_VIEW_TYPE,
  XSD_GRID_VIEW_TYPE,
} from '../../schema-viewer/schema-viewer-providers';
import {
  resolveXsdCursorTarget,
  resolveXsdLineOffset,
} from '../../schema-viewer/model/xsd-cursor-resolver';
import { findXmlNodeIdAtOffset } from '../../utils/xml-node-locator';
import { ActiveElementTracker } from '../../services/active-element-tracker';

describe('XSD 1.0 Construct Metadata Catalog & Contextual Helper Renderers', () => {
  it('resolves XSD constructs with or without namespace prefixes', () => {
    assert.strictEqual(stripNamespacePrefix('xs:choice'), 'choice');
    assert.strictEqual(stripNamespacePrefix('xsd:complexType'), 'complexType');
    assert.strictEqual(stripNamespacePrefix('sequence'), 'sequence');

    const choice = lookupXsdConstructMeta('xs:choice');
    assert.ok(choice);
    assert.deepStrictEqual(choice.allowedChildren, [
      'annotation',
      'element',
      'group',
      'choice',
      'sequence',
      'any',
    ]);
    assert.ok(choice.attributes.some((a) => a.name === 'minOccurs'));
    assert.ok(choice.attributes.some((a) => a.name === 'maxOccurs'));

    assert.strictEqual(lookupXsdConstructMeta('unknownTag'), undefined);
  });

  it('extracts attributes and detects named declarations vs structural tags', () => {
    const xsd = [
      '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:fews="http://www.wldelft.nl/fews" version="1.0">',
      '  <xs:element name="locationSets" type="fews:LocationSetsComplexType"/>',
      '  <xs:choice minOccurs="0" maxOccurs="unbounded">',
      '  </xs:choice>',
      '</xs:schema>',
    ].join('\n');

    const elOffset = xsd.indexOf('locationSets');
    const elAttrs = extractAttributesFromOpeningTag(xsd, elOffset, 'element');
    assert.strictEqual(elAttrs.name, 'locationSets');
    assert.strictEqual(elAttrs.type, 'fews:LocationSetsComplexType');

    const elSnap = buildXsdHelperSnapshot(xsd, elOffset, 'xs:element');
    assert.ok(elSnap);
    assert.strictEqual(elSnap.declaredName, 'locationSets');
    assert.strictEqual(elSnap.declaredKind, 'element');

    const choiceOffset = xsd.indexOf('minOccurs');
    const choiceSnap = buildXsdHelperSnapshot(xsd, choiceOffset, 'xs:choice');
    assert.ok(choiceSnap);
    assert.strictEqual(choiceSnap.declaredName, undefined);
    assert.strictEqual(choiceSnap.currentAttributes.minOccurs, '0');
    assert.strictEqual(choiceSnap.currentAttributes.maxOccurs, 'unbounded');

    const schemaSnap = buildXsdHelperSnapshot(xsd, 15, 'xs:schema');
    assert.ok(schemaSnap);
    const attrPayload = buildXsdAttributesPayload(schemaSnap);
    assert.strictEqual(attrPayload.elementName, 'xs:schema');
    assert.ok(attrPayload.attributes.some((a) => a.name === 'xmlns:fews' && a.is_set));
    assert.ok(attrPayload.attributes.some((a) => a.name === 'version' && a.current_value === '1.0'));

    const elementsHtml = renderXsdElementsMetaHtml(elSnap, '<div>mock children</div>');
    assert.ok(elementsHtml.includes('Declared element'));
    assert.ok(elementsHtml.includes('Allowed XSD 1.0 Children'));
    assert.ok(elementsHtml.includes('&lt;xs:complexType&gt;'));

    const info = buildXsdInfoDetails(elSnap, 'Root documentation', ['A', 'B']);
    assert.strictEqual(info.name, 'xs:element');
    assert.ok(String(info.documentation).includes('Root documentation'));
    assert.deepStrictEqual(info.enum_values, ['A', 'B']);
  });
});

describe('SchemaViewerStore List View & Mode Switching', () => {
  it('supports initialViewMode=list, list selection sync, diagram jump, and include navigation', () => {
    const sent: SchemaViewerToHostMessage[] = [];
    const store = new SchemaViewerStore({
      postMessage: (m) => sent.push(m),
      onMessage: () => () => {},
    });

    const loadMsg: HostToSchemaViewerMessage = {
      type: 'loadSchema',
      overview: LOCATION_SETS_OVERVIEW,
      rootNode: createLocationSetsRoot(),
      initialViewMode: 'list',
    };
    store.handleHostMessage(loadMsg);
    assert.strictEqual(store.getSnapshot().viewMode, 'list');

    sent.length = 0;
    const entries = LOCATION_SETS_OVERVIEW.listEntries ?? [];
    const ctEntry = entries.find((e) => e.kind === 'complexType')!;
    const commentEntry = entries.find((e) => e.kind === 'comment')!;
    const incEntry = entries.find((e) => e.kind === 'include')!;

    store.selectListEntry(commentEntry);
    assert.strictEqual(sent.length, 0, 'comments do not emit elementSelected');

    store.selectListEntry(ctEntry);
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0].type, 'elementSelected');

    sent.length = 0;
    store.openListEntryInDiagram(ctEntry);
    assert.strictEqual(store.getSnapshot().viewMode, 'diagram');
    assert.strictEqual(sent.length, 1);
    assert.deepStrictEqual(sent[0], {
      type: 'selectRootSymbol',
      symbolId: ctEntry.id,
      kind: 'complexType',
    });

    sent.length = 0;
    store.openIncludeFile(incEntry.location!);
    assert.deepStrictEqual(sent[0], { type: 'openIncludeFile', location: incEntry.location });
  });
});

describe('GridWebviewStore Read-Only XSD Guard', () => {
  it('blocks all mutations while allowing XML and CSV copy when readOnly is true', () => {
    const sent: GridToHostMessage[] = [];
    const store = new GridWebviewStore((m) => sent.push(m));
    store.setTreeData(
      {
        nodeId: '/schema[1]',
        name: 'schema',
        type: 'element',
        value: '',
        line: 1,
        column: 1,
        childCount: 1,
        isTableCandidate: false,
        siblingIndex: 0,
        siblingCount: 1,
        attributes: [{ name: 'version', value: '1.0' }],
        children: [
          {
            nodeId: '/schema[1]/element[1]',
            name: 'element',
            type: 'element',
            value: '',
            line: 2,
            column: 3,
            childCount: 0,
            isTableCandidate: false,
            siblingIndex: 0,
            siblingCount: 1,
            attributes: [{ name: 'name', value: 'locationSets' }],
            children: [],
          },
        ],
      },
      'file:///locationSets.xsd',
      true,
    );

    assert.strictEqual(store.isReadOnly(), true);
    store.selectSingle('/schema[1]/element[1]');
    sent.length = 0;

    store.commitCellEdit('/schema[1]/element[1]', undefined, 'mutated');
    store.renameNode('/schema[1]/element[1]', undefined, 'element', 'other');
    store.deleteSelection();
    store.insertElement('/schema[1]', 'group', 'child');
    store.insertRow('/schema[1]/element[1]', 'after');
    store.insertComment('/schema[1]/element[1]', undefined, 'note');
    store.pasteText('pasted');
    store.moveNodes(['/schema[1]/element[1]'], '/schema[1]', 'before', false);

    assert.strictEqual(sent.length, 0, 'zero mutation messages emitted in read-only mode');

    const xml = store.copySelection('xml');
    assert.ok(xml.includes('element'));
    assert.strictEqual(sent.some((m) => m.type === 'copyToClipboard' && m.mode === 'xml'), true);
  });
});

describe('XSD Default View Setting Resolver', () => {
  it('defaults to Text Editor and maps diagram, list, grid, and text settings accurately', () => {
    assert.strictEqual(resolveXsdDefaultViewType(undefined), 'default');
    assert.strictEqual(resolveXsdDefaultViewType('text'), 'default');
    assert.strictEqual(resolveXsdDefaultViewType('diagram'), SCHEMA_DIAGRAM_VIEW_TYPE);
    assert.strictEqual(resolveXsdDefaultViewType('list'), SCHEMA_LIST_VIEW_TYPE);
    assert.strictEqual(resolveXsdDefaultViewType('grid'), XSD_GRID_VIEW_TYPE);
  });
});

describe('XSD 4-Way Focus Persistence (Cursor Resolver + Line Offset + ActiveElementTracker)', () => {
  const sampleXsd = [
    '<?xml version="1.0"?>',
    '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">',
    '  <xs:element name="grids" type="GridsComplexType"/>',
    '  <xs:complexType name="RegularGridComplexType">',
    '    <xs:sequence>',
    '      <xs:element name="rows" type="xs:int"/>',
    '    </xs:sequence>',
    '  </xs:complexType>',
    '  <xs:group name="GeoDatumChoice">',
    '    <xs:choice>',
    '      <xs:element name="geoDatum" type="xs:string"/>',
    '    </xs:choice>',
    '  </xs:group>',
    '</xs:schema>',
  ].join('\n');

  it('resolves declarations even when cursor sits at column 0 leading indentation', () => {
    const line4Start = sampleXsd.indexOf('  <xs:complexType');
    assert.deepStrictEqual(resolveXsdCursorTarget(sampleXsd, line4Start), {
      typeName: 'RegularGridComplexType',
      elementName: undefined,
      symbolKind: 'complexType',
    });

    const line6Start = sampleXsd.indexOf('      <xs:element name="rows"');
    assert.deepStrictEqual(resolveXsdCursorTarget(sampleXsd, line6Start), {
      typeName: 'RegularGridComplexType',
      elementName: 'rows',
      symbolKind: 'complexType',
    });

    const line9Start = sampleXsd.indexOf('  <xs:group');
    assert.deepStrictEqual(resolveXsdCursorTarget(sampleXsd, line9Start), {
      typeName: 'GeoDatumChoice',
      elementName: undefined,
      symbolKind: 'group',
    });

    const withGroupRef = [
      '<schema xmlns="http://www.w3.org/2001/XMLSchema">',
      '  <complexType name="RegularGridComplexType">',
      '    <sequence>',
      '      <group ref="fews:GridProjection"/>',
      '    </sequence>',
      '  </complexType>',
      '</schema>',
    ].join('\n');
    const grpRefOff = resolveXsdLineOffset(withGroupRef, 4);
    assert.deepStrictEqual(resolveXsdCursorTarget(withGroupRef, grpRefOff), {
      typeName: 'RegularGridComplexType',
      elementName: 'group:GridProjection',
      symbolKind: 'complexType',
    });
  });

  it('ActiveElementTracker preserves included-symbol anchor until cursor leaves the local reference', () => {
    const tracker = new ActiveElementTracker();
    const uri = 'file:///grids.xsd';
    tracker.setPath(uri, ['grids', 'regular', 'polarStereographic']);
    tracker.setIncludedAnchor(uri, {
      elementPath: ['grids', 'regular', 'polarStereographic'],
      localLine: 25,
      localGridNodeId: '/schema[1]/complexType[2]/sequence[1]/group[1]',
      sourceFile: 'sharedTypes.xsd',
      sourceLine: 6089,
    });
    assert.strictEqual(
      tracker.matchesIncludedAnchor(uri, 25, '/schema/complexType[2]/sequence/group'),
      true,
    );
    assert.strictEqual(
      tracker.matchesIncludedAnchor(uri, 15, '/schema/complexType[2]/sequence/element[2]'),
      false,
    );
  });

  it('round-trips 1-based XSD source line to Grid nodeId and back to XsdCursorTarget', () => {
    const off = resolveXsdLineOffset(sampleXsd, 6);
    const nodeId = findXmlNodeIdAtOffset(sampleXsd, off);
    assert.strictEqual(nodeId, '/xs:schema[1]/xs:complexType[1]/xs:sequence[1]/xs:element[1]');
    assert.deepStrictEqual(resolveXsdCursorTarget(sampleXsd, off), {
      typeName: 'RegularGridComplexType',
      elementName: 'rows',
      symbolKind: 'complexType',
    });

    const tracker = new ActiveElementTracker();
    tracker.setXsdTarget('file:///grids.xsd', {
      typeName: 'RegularGridComplexType',
      elementName: 'rows',
    });
    tracker.setGridNodeId('file:///grids.xsd', nodeId);
    tracker.setXsdLine('file:///grids.xsd', 6);
    assert.strictEqual(tracker.getXsdTarget('file:///grids.xsd')?.elementName, 'rows');
    assert.strictEqual(tracker.getGridNodeId('file:///grids.xsd'), nodeId);
    assert.strictEqual(tracker.getXsdLine('file:///grids.xsd'), 6);
  });

  it('focusNodeById expands 0-based siblingIndex repeated #group nested inside a table row (zTopMapLayerName)', () => {
    const store = new GridWebviewStore();
    store.setTreeData(
      {
        nodeId: '/schema[1]',
        name: 'schema',
        type: 'element',
        value: '',
        line: 1,
        column: 1,
        childCount: 1,
        isTableCandidate: false,
        siblingIndex: 0,
        siblingCount: 1,
        attributes: [],
        children: [
          {
            nodeId: '/schema[1]/sequence[1]',
            name: 'sequence',
            type: 'element',
            value: '',
            line: 2,
            column: 3,
            childCount: 3,
            isTableCandidate: true,
            siblingIndex: 0,
            siblingCount: 1,
            attributes: [],
            children: [
              {
                nodeId: '/schema[1]/sequence[1]/element[1]',
                name: 'element',
                type: 'element',
                value: '',
                line: 3,
                column: 5,
                childCount: 0,
                isTableCandidate: true,
                siblingIndex: 0,
                siblingCount: 3,
                attributes: [{ name: 'name', value: 'zMapLayerName' }],
                children: [],
              },
              {
                nodeId: '/schema[1]/sequence[1]/element[2]',
                name: 'element',
                type: 'element',
                value: '',
                line: 4,
                column: 5,
                childCount: 0,
                isTableCandidate: true,
                siblingIndex: 1,
                siblingCount: 3,
                attributes: [{ name: 'name', value: 'zBottomMapLayerName' }],
                children: [],
              },
              {
                nodeId: '/schema[1]/sequence[1]/element[3]',
                name: 'element',
                type: 'element',
                value: '',
                line: 5,
                column: 5,
                childCount: 0,
                isTableCandidate: true,
                siblingIndex: 2,
                siblingCount: 3,
                attributes: [{ name: 'name', value: 'zTopMapLayerName' }],
                children: [],
              },
            ],
          },
        ],
      },
      'file:///grids.xsd',
      true,
    );

    const ok = store.focusNodeById('/schema[1]/sequence[1]/element[3]');
    assert.strictEqual(ok, true);
    const firstRep = store.model.findNode('/schema[1]/sequence[1]/element[1]');
    assert.strictEqual(firstRep?.isExpanded, true, 'first run member (siblingIndex 0) must expand #group');
    assert.strictEqual(store.getFocusedCell()?.rowNodeId, '/schema[1]/sequence[1]/element[3]');
  });
});
