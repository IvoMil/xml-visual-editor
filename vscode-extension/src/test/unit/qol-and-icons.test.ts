import { strict as assert } from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { buildSchemaQuickMenuItems } from '../../commands/qol-commands';
import {
  formatDiagnosticsMarkdown,
  sanitizeDiagnosticText,
} from '../../services/diagnostics-report-service';

describe('QoL Polish (Schema Quick-Menu, Diagnostics Report) & Colorful SVG Icon System', () => {
  it('validates every custom SVG icon referenced in package.json exists and has valid viewBox', () => {
    const extRoot = path.resolve(__dirname, '../../..');
    const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8')) as {
      contributes: {
        commands: Array<{ command: string; icon?: string | { light: string; dark: string } }>;
        submenus?: Array<{ id: string; icon?: string | { light: string; dark: string } }>;
      };
    };

    const iconPaths = new Set<string>();
    for (const item of [...pkg.contributes.commands, ...(pkg.contributes.submenus ?? [])]) {
      if (!item.icon) continue;
      if (typeof item.icon === 'string' && item.icon.endsWith('.svg')) {
        iconPaths.add(item.icon);
      } else if (typeof item.icon === 'object') {
        if (item.icon.light.endsWith('.svg')) iconPaths.add(item.icon.light);
        if (item.icon.dark.endsWith('.svg')) iconPaths.add(item.icon.dark);
      }
    }

    assert.ok(iconPaths.size >= 60, `Expected at least 60 SVG icon assets, found ${iconPaths.size}`);
    for (const rel of iconPaths) {
      const full = path.join(extRoot, rel);
      assert.ok(fs.existsSync(full), `Missing icon file: ${rel}`);
      const content = fs.readFileSync(full, 'utf8');
      assert.ok(content.includes('<svg'), `${rel} must contain <svg>`);
      assert.ok(content.includes('viewBox='), `${rel} must specify viewBox`);
      assert.ok(content.length < 4096, `${rel} should stay lightweight (< 4 KB)`);
    }
  });

  it('builds Status Bar Schema Quick-Menu items for local and virtual schemas', () => {
    const fullItems = buildSchemaQuickMenuItems(true);
    assert.strictEqual(fullItems.length, 7);
    assert.deepStrictEqual(
      fullItems.map((i) => i.actionId),
      ['diagram', 'list', 'grid', 'text', 'htmlDocs', 'sampleXml', 'loadSchema'],
    );

    const minimal = buildSchemaQuickMenuItems(false);
    assert.deepStrictEqual(
      minimal.map((i) => i.actionId),
      ['diagram', 'loadSchema'],
    );
  });

  it('formats privacy-safe diagnostics Markdown and redacts user home directory', () => {
    const sanitized = sanitizeDiagnosticText(
      'Failed loading C:\\Users\\alice\\project\\xve-engine.exe',
      'C:\\Users\\alice',
    );
    assert.strictEqual(sanitized, 'Failed loading ~\\project\\xve-engine.exe');

    const md = formatDiagnosticsMarkdown({
      extensionVersion: '2.1.0',
      vscodeVersion: '1.96.0',
      platform: 'win32',
      arch: 'x64',
      nodeVersion: 'v20.18.0',
      activeSchemaName: 'grids.xsd',
      homeDir: 'C:\\Users\\alice',
      engine: {
        ready: true,
        enginePath: 'C:\\Users\\alice\\.vscode\\extensions\\xve\\bin\\xve-engine.exe',
        engineExists: true,
        totalRestarts: 1,
        recentCrashes: 0,
        lastRpcMethod: 'validation.validateSchema',
        recentStderr: ['Engine server ready', 'Loaded C:\\Users\\alice\\schemas\\grids.xsd'],
      },
    });
    assert.ok(md.includes('### XML Visual Editor Diagnostics'));
    assert.ok(md.includes('2.1.0'));
    assert.ok(md.includes('~\\.vscode\\extensions\\xve\\bin\\xve-engine.exe'));
    assert.ok(md.includes('Loaded ~\\schemas\\grids.xsd'));
    assert.ok(!md.includes('C:\\Users\\alice'), 'Home directory must be redacted');
  });

  it('enforces consistent editor/title navigation icon order and logical 6-group Settings organization', () => {
    const extRoot = path.resolve(__dirname, '../../..');
    const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8')) as {
      contributes: {
        menus: {
          'editor/title': Array<{ command?: string; submenu?: string; group?: string; when?: string }>;
        };
        configuration: Array<{ title: string; order: number; properties: Record<string, unknown> }>;
      };
    };

    const xmlNavOrder = new Map<string, number>();
    const xsdNavOrder = new Map<string, number>();
    for (const item of pkg.contributes.menus['editor/title']) {
      if (!item.group?.startsWith('navigation@')) continue;
      const id = item.command ?? item.submenu ?? '';
      const when = item.when ?? '';
      const slot = Number(item.group.slice('navigation@'.length));
      if (id === 'xmlVisualEditor.openTextView') {
        if (when.includes('xmlVisualEditor.gridView')) xmlNavOrder.set(id, slot);
        if (when.includes('schemaDiagramView')) xsdNavOrder.set(id, slot);
      } else {
        xmlNavOrder.set(id, slot);
        xsdNavOrder.set(id, slot);
      }
    }

    const expectedXmlSequence = [
      'xmlVisualEditor.openTextView',
      'xmlVisualEditor.toggleGridView',
      'xmlVisualEditor.openSchemaViewer',
      'xmlVisualEditor.editorTitleSep',
      'xmlVisualEditor.openSplitView',
      'xmlVisualEditor.semanticDiffWithFile',
      'xmlVisualEditor.generateSampleXml',
      'xmlVisualEditor.editorTitleSep2',
      'xmlVisualEditor.prettyPrint',
      'xmlVisualEditor.editorTitleTools',
      'xmlVisualEditor.openSettings',
    ];
    for (let i = 1; i < expectedXmlSequence.length; i++) {
      const prev = xmlNavOrder.get(expectedXmlSequence[i - 1]);
      const cur = xmlNavOrder.get(expectedXmlSequence[i]);
      assert.ok(prev !== undefined, `Missing XML navigation@ slot for ${expectedXmlSequence[i - 1]}`);
      assert.ok(cur !== undefined, `Missing XML navigation@ slot for ${expectedXmlSequence[i]}`);
      assert.ok(
        prev < cur,
        `Expected XML ${expectedXmlSequence[i - 1]} (@${prev}) before ${expectedXmlSequence[i]} (@${cur})`,
      );
    }

    const expectedXsdSequence = [
      'xmlVisualEditor.openXsdListView',
      'xmlVisualEditor.openXsdDiagramView',
      'xmlVisualEditor.openXsdGridView',
      'xmlVisualEditor.openTextView',
    ];
    for (let i = 1; i < expectedXsdSequence.length; i++) {
      const prev = xsdNavOrder.get(expectedXsdSequence[i - 1]);
      const cur = xsdNavOrder.get(expectedXsdSequence[i]);
      assert.ok(prev !== undefined, `Missing XSD navigation@ slot for ${expectedXsdSequence[i - 1]}`);
      assert.ok(cur !== undefined, `Missing XSD navigation@ slot for ${expectedXsdSequence[i]}`);
      assert.ok(
        prev < cur,
        `Expected XSD ${expectedXsdSequence[i - 1]} (@${prev}) before ${expectedXsdSequence[i]} (@${cur})`,
      );
    }

    const titles = pkg.contributes.configuration.map((g) => g.title);
    assert.deepStrictEqual(titles, [
      'General',
      'Formatting & Editing',
      'Validation',
      'Schemas & OASIS Catalogs',
      'Compare & Diff',
      'Helper Panels',
    ]);
    const totalProps = pkg.contributes.configuration.reduce(
      (sum, g) => sum + Object.keys(g.properties).length,
      0,
    );
    assert.strictEqual(totalProps, 53);
    const fmtGroup = pkg.contributes.configuration.find((g) => g.title === 'Formatting & Editing');
    assert.ok(fmtGroup && 'xmlVisualEditor.indentation' in fmtGroup.properties);
  });
});
