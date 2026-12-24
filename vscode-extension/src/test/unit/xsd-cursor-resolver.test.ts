import * as assert from 'assert';
import { resolveXsdCursorTarget } from '../../schema-viewer/model/xsd-cursor-resolver';

const SAMPLE_XSD = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://www.w3.org/2001/XMLSchema" targetNamespace="http://www.wldelft.nl/fews">
  <element name="grids" type="fews:GridsComplexType"/>
  <complexType name="RegularGridComplexType">
    <sequence>
      <element name="rows" type="positiveInteger"/>
      <element name="columns" type="positiveInteger">
        <annotation>
          <documentation>Number of columns</documentation>
        </annotation>
      </element>
    </sequence>
    <attribute name="locationId" type="string" use="required"/>
  </complexType>
</schema>`;

describe('resolveXsdCursorTarget — XSD Text View cursor to visual schema target', () => {
  it('resolves complexType + elementName when cursor is inside a child element declaration', () => {
    const idx = SAMPLE_XSD.indexOf('name="columns"');
    const target = resolveXsdCursorTarget(SAMPLE_XSD, idx);
    assert.strictEqual(target.typeName, 'RegularGridComplexType');
    assert.strictEqual(target.elementName, 'columns');
  });

  it('resolves complexType + elementName when cursor is inside documentation of that element', () => {
    const idx = SAMPLE_XSD.indexOf('Number of columns');
    const target = resolveXsdCursorTarget(SAMPLE_XSD, idx);
    assert.strictEqual(target.typeName, 'RegularGridComplexType');
    assert.strictEqual(target.elementName, 'columns');
  });

  it('resolves complexType only when cursor is on the complexType opening tag', () => {
    const idx = SAMPLE_XSD.indexOf('RegularGridComplexType');
    const target = resolveXsdCursorTarget(SAMPLE_XSD, idx);
    assert.strictEqual(target.typeName, 'RegularGridComplexType');
    assert.strictEqual(target.elementName, undefined);
  });

  it('resolves top-level element when cursor is on root element declaration', () => {
    const idx = SAMPLE_XSD.indexOf('name="grids"');
    const target = resolveXsdCursorTarget(SAMPLE_XSD, idx);
    assert.strictEqual(target.elementName, 'grids');
    assert.strictEqual(target.typeName, undefined);
  });
});
