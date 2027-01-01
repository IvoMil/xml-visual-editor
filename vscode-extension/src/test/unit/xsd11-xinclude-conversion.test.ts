import * as assert from 'assert';
import {
  evaluateXsd11Assertions,
  Xsd11Metadata,
} from '../../services/xsd11-assertion-service';
import {
  convertDataToXml,
  convertXmlToJson,
  convertXmlToObject,
  convertXmlToYaml,
  SchemaConversionHints,
} from '../../services/xml-data-converter';
import {
  buildSlimdomWithProvenance,
} from '../../xpath/xml-slimdom-builder';
import { insertBannerAfterXmlDecl } from '../../services/xinclude-preview-provider';
import { evaluateXPath31 } from '../../xpath/xpath3-evaluator';

const SINGLE_GRID_XML = `<?xml version="1.0" encoding="UTF-8"?>
<grids xmlns="http://www.wldelft.nl/fews" version="1.0">
  <regular locationId="AWRA">
    <description>AWRA Catchment Grid</description>
    <rows>61</rows>
    <columns>62</columns>
    <xCellSize>0.15</xCellSize>
    <enabled>true</enabled>
    <stationCode>0042</stationCode>
  </regular>
</grids>
`;

const GRIDS_HINTS: SchemaConversionHints = {
  repeatableElements: [{ parent: 'grids', child: 'regular' }],
  elementTypes: {
    rows: 'integer',
    columns: 'integer',
    xCellSize: 'double',
    enabled: 'boolean',
    stationCode: 'string',
  },
  attributeTypes: {
    locationId: 'string',
    version: 'decimal',
  },
};

describe('XSD 1.1 Assertions, Schema-Aware XML <-> JSON/YAML & Grids.xml End-to-End', () => {
  describe('evaluateXsd11Assertions', () => {
    it('evaluates complex <xs:assert> and simple <xs:assertion> ($value) accurately', () => {
      const meta: Xsd11Metadata = {
        is_xsd11: true,
        default_open_content_mode: '',
        element_alternatives: [],
        type_assertions: [
          {
            type_name: 'GridSpec',
            is_simple: false,
            target_elements: ['regular'],
            assertions: [
              {
                test: 'rows * columns le 5000',
                documentation: 'Grid cell count must not exceed 5000',
              },
              {
                test: "matches(@locationId, '^[A-Z0-9_]+$')",
                documentation: 'locationId must be uppercase',
              },
            ],
          },
          {
            type_name: 'EvenRows',
            is_simple: true,
            target_elements: ['rows'],
            assertions: [
              {
                test: '$value mod 2 eq 0',
                documentation: 'rows must be even',
              },
            ],
          },
        ],
      };

      const passXml = `<grids><regular locationId="AWRA_1"><rows>40</rows><columns>50</columns></regular></grids>`;
      assert.strictEqual(evaluateXsd11Assertions(passXml, meta).length, 0);

      const failXml = `<grids><regular locationId="bad_id"><rows>101</rows><columns>100</columns></regular></grids>`;
      const diags = evaluateXsd11Assertions(failXml, meta);
      assert.strictEqual(diags.length, 3);
      assert.ok(diags.some((d) => d.message.includes('5000')));
      assert.ok(diags.some((d) => d.message.includes('uppercase')));
      assert.ok(diags.some((d) => d.message.includes('even')));
      assert.ok(diags.every((d) => (d.element_path ?? '').startsWith('/grids[1]/regular[1]')));
    });

    it('evaluates assertions from the matching <xs:alternative> branch only', () => {
      const meta: Xsd11Metadata = {
        is_xsd11: true,
        default_open_content_mode: '',
        element_alternatives: [
          {
            element_name: 'grid',
            alternatives: [
              { test: "@kind = 'sparse'", type_name: 'SparseGrid' },
              { test: '', type_name: 'DenseGrid' },
            ],
          },
        ],
        type_assertions: [
          {
            type_name: 'SparseGrid',
            is_simple: false,
            target_elements: [],
            assertions: [
              {
                test: 'nnz gt 0',
                documentation: 'Sparse grid must declare positive nnz',
              },
            ],
          },
          {
            type_name: 'DenseGrid',
            is_simple: false,
            target_elements: [],
            assertions: [
              {
                test: 'rows * columns le 100',
                documentation: 'Dense grid cell count must not exceed 100',
              },
            ],
          },
        ],
      };

      const xml = `<grids><grid kind="sparse"><nnz>0</nnz><rows>20</rows><columns>20</columns></grid><grid kind="dense"><nnz>0</nnz><rows>5</rows><columns>5</columns></grid></grids>`;
      const diags = evaluateXsd11Assertions(xml, meta);
      assert.strictEqual(diags.length, 1);
      assert.ok(diags[0].message.includes('Sparse grid'));
      assert.strictEqual(diags[0].element_path, '/grids[1]/grid[1]');
    });
  });

  describe('Schema-aware XML <-> JSON / YAML conversion', () => {
    it('preserves single repeatable element as an array and types primitives with XSD hints', () => {
      const withoutHints = convertXmlToObject(SINGLE_GRID_XML);
      assert.strictEqual(withoutHints.ok, true);
      if (!withoutHints.ok) return;
      const gPlain = withoutHints.data.grids as Record<string, unknown>;
      assert.strictEqual(Array.isArray(gPlain.regular), false);

      const withHints = convertXmlToObject(SINGLE_GRID_XML, {}, GRIDS_HINTS);
      assert.strictEqual(withHints.ok, true);
      if (!withHints.ok) return;
      const gTyped = withHints.data.grids as Record<string, unknown>;
      assert.strictEqual(gTyped['@version'], 1);
      assert.ok(Array.isArray(gTyped.regular), 'single maxOccurs=unbounded element must stay an array');
      const reg = (gTyped.regular as Array<Record<string, unknown>>)[0];
      assert.strictEqual(reg['@locationId'], 'AWRA');
      assert.strictEqual(reg.rows, 61);
      assert.strictEqual(reg.xCellSize, 0.15);
      assert.strictEqual(reg.enabled, true);
      assert.strictEqual(reg.stationCode, '0042');
    });

    it('round-trips XML -> JSON -> XML and XML -> YAML -> XML cleanly', () => {
      const jsonRes = convertXmlToJson(SINGLE_GRID_XML, {}, GRIDS_HINTS);
      assert.strictEqual(jsonRes.ok, true);
      if (!jsonRes.ok) return;
      const backFromJson = convertDataToXml(jsonRes.output, 'json');
      assert.strictEqual(backFromJson.ok, true);
      if (!backFromJson.ok) return;
      assert.strictEqual(
        evaluateXPath31(backFromJson.output, '//regular/@locationId').matches[0]?.value,
        'AWRA',
      );
      assert.strictEqual(
        evaluateXPath31(backFromJson.output, '//regular/rows').matches[0]?.value,
        '61',
      );

      const yamlRes = convertXmlToYaml(SINGLE_GRID_XML, {}, GRIDS_HINTS);
      assert.strictEqual(yamlRes.ok, true);
      if (!yamlRes.ok) return;
      assert.match(yamlRes.output, /["']?@locationId["']?: AWRA/);
      assert.ok(yamlRes.output.includes('rows: 61'));

      const backFromYaml = convertDataToXml(yamlRes.output, 'yaml');
      assert.strictEqual(backFromYaml.ok, true);
      if (!backFromYaml.ok) return;
      const built = buildSlimdomWithProvenance(backFromYaml.output);
      assert.strictEqual(built.ok, true);
      assert.strictEqual(
        evaluateXPath31(backFromYaml.output, '//regular/stationCode').matches[0]?.value,
        '0042',
      );
    });

    it('handles invalid JSON/YAML safely and wraps top-level arrays in <root>', () => {
      const badJson = convertDataToXml('{broken', 'json');
      assert.strictEqual(badJson.ok, false);
      assert.ok(badJson.error.includes('Invalid JSON'));

      const badYaml = convertDataToXml('a: [1, 2', 'yaml');
      assert.strictEqual(badYaml.ok, false);
      assert.ok(badYaml.error.includes('Invalid YAML'));

      const arrXml = convertDataToXml('[1, 2, 3]', 'json');
      assert.strictEqual(arrXml.ok, true);
      if (!arrXml.ok) return;
      assert.ok(arrXml.output.includes('<root>1</root>'));
    });

    it('preserves attributes and #text on mixed leaf elements', () => {
      const xml = `<price currency="EUR">34.99</price>`;
      const jsonRes = convertXmlToJson(xml, {}, {
        repeatableElements: [],
        elementTypes: { price: 'decimal' },
        attributeTypes: { currency: 'string' },
      });
      assert.strictEqual(jsonRes.ok, true);
      if (!jsonRes.ok) return;
      const parsed = JSON.parse(jsonRes.output) as { price: Record<string, unknown> };
      assert.strictEqual(parsed.price['@currency'], 'EUR');
      assert.strictEqual(parsed.price['#text'], 34.99);

      const round = convertDataToXml(jsonRes.output, 'json');
      assert.strictEqual(round.ok, true);
      if (!round.ok) return;
      assert.ok(round.output.includes('<price currency="EUR">34.99</price>'));
    });
  });

  describe('insertBannerAfterXmlDecl', () => {
    it('places preview banner after <?xml ...?> declaration so line 1 stays valid XML 1.0', () => {
      const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<config><item/></config>\n';
      const banner = '<!-- XVE Resolved XInclude Preview: 1 file(s) included -->\n';
      const combined = insertBannerAfterXmlDecl(xml, banner);
      const lines = combined.split('\n');
      assert.strictEqual(lines[0], '<?xml version="1.0" encoding="UTF-8"?>');
      assert.strictEqual(lines[1], '<!-- XVE Resolved XInclude Preview: 1 file(s) included -->');
      assert.strictEqual(buildSlimdomWithProvenance(combined).ok, true);

      const noDecl = '<config><item/></config>\n';
      assert.strictEqual(insertBannerAfterXmlDecl(noDecl, banner), banner + noDecl);
    });
  });
});
