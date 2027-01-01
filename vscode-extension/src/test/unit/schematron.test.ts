import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { parseSchematronXml } from '../../schematron/schematron-parser';
import { evaluateSchematron } from '../../schematron/schematron-evaluator';
import {
  extractXmlModelSchematronRefs,
  resolveSchematronRefs,
} from '../../schematron/schematron-resolver';

const FEWS_SCH = `<?xml version="1.0" encoding="UTF-8"?>
<sch:schema xmlns:sch="http://purl.oclc.org/dsdl/schematron" queryBinding="xpath2" defaultPhase="all">
  <sch:title>FEWS Grid Rules</sch:title>
  <sch:ns prefix="fews" uri="http://www.wldelft.nl/fews"/>
  <sch:let name="maxRecommendedRows" value="200"/>

  <sch:phase id="naming-only">
    <sch:active pattern="naming"/>
  </sch:phase>

  <sch:pattern id="naming">
    <sch:rule context="fews:regular">
      <sch:assert id="id-upper" role="error" test="matches(@locationId, '^[A-Z][A-Z0-9_]*$')">
        Grid locationId '<sch:value-of select="@locationId"/>' on <sch:name/> must start with an uppercase letter and use only A-Z, 0-9, or '_'.
      </sch:assert>
    </sch:rule>
  </sch:pattern>

  <sch:pattern id="dimensions">
    <sch:rule context="fews:regular[number(fews:rows) &lt;= 0]">
      <sch:assert id="rows-positive" role="fatal" test="false()">
        Grid '<sch:value-of select="@locationId"/>' must have positive rows (got <sch:value-of select="fews:rows"/>).
      </sch:assert>
    </sch:rule>
    <sch:rule context="fews:regular">
      <sch:report id="rows-large" role="warn" test="number(fews:rows) &gt; $maxRecommendedRows">
        Grid '<sch:value-of select="@locationId"/>' is large (<sch:value-of select="fews:rows"/> rows).
      </sch:report>
    </sch:rule>
  </sch:pattern>
</sch:schema>
`;

const FEWS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-model href="fews_rules.sch" schematypens="http://purl.oclc.org/dsdl/schematron"?>
<grids xmlns="http://www.wldelft.nl/fews">
  <regular locationId="AWRA_01">
    <rows>60</rows>
    <columns>60</columns>
  </regular>
  <regular locationId="bad_id">
    <rows>0</rows>
    <columns>10</columns>
  </regular>
  <regular locationId="BIG_GRID">
    <rows>250</rows>
    <columns>250</columns>
  </regular>
</grids>
`;

describe('ISO Schematron (.sch) Parser, Resolver & Evaluator', () => {
  it('extracts <?xml-model?> PIs and resolves schematron.mappings globs', () => {
    const docPath = path.join('C:', 'work', 'RegionConfigFiles', 'Grids.xml');
    const pis = extractXmlModelSchematronRefs(FEWS_XML, docPath);
    assert.strictEqual(pis.length, 1);
    assert.ok(pis[0].filePath.endsWith('fews_rules.sch'));

    const all = resolveSchematronRefs({
      xmlContent: FEWS_XML,
      documentFsPath: docPath,
      mappings: {
        '**/RegionConfigFiles/*.xml': '${workspaceFolder}/rules/extra.sch',
      },
      workspaceRoot: path.join('C:', 'work'),
    });
    assert.strictEqual(all.length, 2);
    assert.ok(all[1].filePath.endsWith(path.join('rules', 'extra.sch')));
  });

  it('evaluates assertions, reports, <sch:let>, <sch:name/>, <sch:value-of/>, and first-rule-wins', () => {
    const parsed = parseSchematronXml(FEWS_SCH, 'fews_rules.sch');
    assert.strictEqual(parsed.ok, true);
    if (!parsed.ok) return;

    const diags = evaluateSchematron(FEWS_XML, parsed.schema);
    assert.strictEqual(diags.length, 3);

    const idErr = diags.find((d) => d.ruleId === 'id-upper');
    assert.ok(idErr);
    assert.strictEqual(idErr.severity, 'error');
    assert.ok(idErr.message.includes("bad_id"));
    assert.ok(idErr.message.includes('on regular'));
    assert.strictEqual(idErr.element_path, '/grids[1]/regular[2]');

    const rowsErr = diags.find((d) => d.ruleId === 'rows-positive');
    assert.ok(rowsErr);
    assert.strictEqual(rowsErr.severity, 'error');
    assert.ok(rowsErr.message.includes('got 0'));

    const largeWarn = diags.find((d) => d.ruleId === 'rows-large');
    assert.ok(largeWarn);
    assert.strictEqual(largeWarn.severity, 'warning');
    assert.ok(largeWarn.message.includes('250 rows'));
  });

  it('respects active phase filtering', () => {
    const parsed = parseSchematronXml(FEWS_SCH, 'fews_rules.sch');
    assert.strictEqual(parsed.ok, true);
    if (!parsed.ok) return;

    const diags = evaluateSchematron(FEWS_XML, parsed.schema, 'naming-only');
    assert.strictEqual(diags.length, 1);
    assert.strictEqual(diags[0].ruleId, 'id-upper');
  });

  it('guards against recursive <sch:include> cycles', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xve-sch-'));
    try {
      const aPath = path.join(tmp, 'a.sch');
      const bPath = path.join(tmp, 'b.sch');
      fs.writeFileSync(
        aPath,
        `<sch:schema xmlns:sch="http://purl.oclc.org/dsdl/schematron"><sch:include href="b.sch"/></sch:schema>`,
      );
      fs.writeFileSync(
        bPath,
        `<sch:schema xmlns:sch="http://purl.oclc.org/dsdl/schematron"><sch:include href="a.sch"/><sch:pattern id="p"><sch:rule context="root"><sch:assert test="true()">ok</sch:assert></sch:rule></sch:pattern></sch:schema>`,
      );
      const parsed = parseSchematronXml(fs.readFileSync(aPath, 'utf-8'), aPath);
      assert.strictEqual(parsed.ok, true);
      if (!parsed.ok) return;
      assert.strictEqual(parsed.schema.patterns.length, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
