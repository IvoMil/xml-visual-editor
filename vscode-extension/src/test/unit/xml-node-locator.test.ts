import * as assert from 'assert';
import { findXmlNodeIdAtOffset, findXmlNodeOffset } from '../../utils/xml-node-locator';

const SAMPLE_GRIDS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<grids xmlns="http://www.wldelft.nl/fews">
  <regular locationId="a">
    <rows>0</rows>
    <columns>0</columns>
  </regular>
  <regular locationId="AWRA">
    <!-- note -->
    <description>AWRA Grid</description>
    <rows>61</rows>
    <columns>61</columns>
  </regular>
</grids>`;

describe('findXmlNodeOffset', () => {
  it('locates an indexed element child accurately', () => {
    const span = findXmlNodeOffset(SAMPLE_GRIDS_XML, '/grids/regular[2]/description');
    assert.ok(span);
    assert.strictEqual(SAMPLE_GRIDS_XML.slice(span.startOffset, span.endOffset), 'description');
    assert.ok(span.startOffset > SAMPLE_GRIDS_XML.indexOf('AWRA'));
  });

  it('locates a specific attribute on an indexed row', () => {
    const span = findXmlNodeOffset(SAMPLE_GRIDS_XML, '/grids/regular[2]/@locationId');
    assert.ok(span);
    assert.strictEqual(SAMPLE_GRIDS_XML.slice(span.startOffset, span.endOffset), 'locationId');
    assert.ok(span.startOffset > SAMPLE_GRIDS_XML.indexOf('</regular>'));
  });

  it('locates an inline comment node by /#comment[N]', () => {
    const span = findXmlNodeOffset(SAMPLE_GRIDS_XML, '/grids/regular[2]/#comment[1]');
    assert.ok(span);
    assert.strictEqual(SAMPLE_GRIDS_XML.slice(span.startOffset, span.endOffset), '<!-- note -->');
  });

  it('handles #group suffix and fallback elementPath', () => {
    const grp = findXmlNodeOffset(SAMPLE_GRIDS_XML, '/grids/regular[1]#group');
    assert.ok(grp);
    assert.strictEqual(SAMPLE_GRIDS_XML.slice(grp.startOffset, grp.endOffset), 'regular');

    const fb = findXmlNodeOffset(SAMPLE_GRIDS_XML, undefined, ['grids', 'regular', 'columns']);
    assert.ok(fb);
    assert.strictEqual(SAMPLE_GRIDS_XML.slice(fb.startOffset, fb.endOffset), 'columns');
  });
});

describe('findXmlNodeIdAtOffset', () => {
  it('resolves element text, opening tag, attribute, and comment under Text Editor cursor', () => {
    const descIdx = SAMPLE_GRIDS_XML.indexOf('AWRA Grid');
    assert.strictEqual(
      findXmlNodeIdAtOffset(SAMPLE_GRIDS_XML, descIdx + 2),
      '/grids[1]/regular[2]/description[1]',
    );

    const attrIdx = SAMPLE_GRIDS_XML.indexOf('locationId="AWRA"');
    assert.strictEqual(
      findXmlNodeIdAtOffset(SAMPLE_GRIDS_XML, attrIdx + 4),
      '/grids[1]/regular[2]/@locationId',
    );

    const cmIdx = SAMPLE_GRIDS_XML.indexOf('<!-- note -->');
    assert.strictEqual(
      findXmlNodeIdAtOffset(SAMPLE_GRIDS_XML, cmIdx + 5),
      '/grids[1]/regular[2]/#comment[1]',
    );
  });
});
