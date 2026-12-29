/**
 * Reproducible documentation screenshot generator using Playwright Chromium
 * and the compiled C++ xve-engine binary against real sample XML/XSD files.
 *
 * Output directory: vscode-extension/resources/screenshots/
 * Themes: Visual Studio Light for Grid/Helper/XPath/Compare/Dialogs,
 *         Theme VS Code (Light) + Delft-FEWS / XMLSpy Classic (yellow) for XSD Diagrams.
 */
import { chromium } from '@playwright/test';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extDir, '..');
const outDir = path.join(extDir, 'resources', 'screenshots');
const sampleDir = path.join(repoRoot, 'resources', 'sample_files');
const require = createRequire(import.meta.url);

fs.mkdirSync(outDir, { recursive: true });

const VS_LIGHT_VARS = {
  '--vscode-font-family': "'Segoe UI', system-ui, sans-serif",
  '--vscode-font-size': '13px',
  '--vscode-editor-font-family': "Consolas, 'Courier New', monospace",
  '--vscode-editor-background': '#ffffff',
  '--vscode-editor-foreground': '#1e1e1e',
  '--vscode-foreground': '#1e1e1e',
  '--vscode-sideBar-background': '#f3f3f3',
  '--vscode-sideBar-foreground': '#333333',
  '--vscode-sideBarSectionHeader-background': '#e8e8e8',
  '--vscode-panel-background': '#f8f8f8',
  '--vscode-panel-border': '#d4d4d4',
  '--vscode-editorWidget-background': '#f3f3f3',
  '--vscode-editorWidget-border': '#c8c8c8',
  '--vscode-editorGroupHeader-tabsBackground': '#f3f3f3',
  '--vscode-menu-background': '#ffffff',
  '--vscode-menu-foreground': '#1e1e1e',
  '--vscode-menu-border': '#cecece',
  '--vscode-dropdown-background': '#ffffff',
  '--vscode-dropdown-foreground': '#1e1e1e',
  '--vscode-dropdown-border': '#cecece',
  '--vscode-keybindingTable-headerBackground': '#f3f3f3',
  '--vscode-sideBarTitle-foreground': '#333333',
  '--vscode-list-hoverBackground': '#e8e8e8',
  '--vscode-list-activeSelectionBackground': '#0060c0',
  '--vscode-list-activeSelectionForeground': '#ffffff',
  '--vscode-list-inactiveSelectionBackground': '#e4e6f1',
  '--vscode-input-background': '#ffffff',
  '--vscode-input-foreground': '#1e1e1e',
  '--vscode-input-border': '#cecece',
  '--vscode-button-background': '#007acc',
  '--vscode-button-foreground': '#ffffff',
  '--vscode-button-hoverBackground': '#0062a3',
  '--vscode-button-secondaryBackground': '#e5e5e5',
  '--vscode-button-secondaryForeground': '#1e1e1e',
  '--vscode-button-secondaryHoverBackground': '#d6d6d6',
  '--vscode-focusBorder': '#0090f1',
  '--vscode-descriptionForeground': '#595959',
  '--vscode-textLink-foreground': '#006ab1',
  '--vscode-errorForeground': '#c72e0f',
  '--vscode-editorLineNumber-foreground': '#6e7681',
  '--vscode-testing-iconPassed': '#2c7a4b',
  '--vscode-badge-background': '#c4c4c4',
  '--vscode-badge-foreground': '#1e1e1e',
  '--xve-tag-color': '#800000',
  '--xve-attr-color': '#a31515',
  '--xve-attr-value-color': '#0451a5',
};

function harnessUrl(file) {
  return pathToFileURL(path.join(extDir, 'test-harness', file)).toString();
}

async function applyVsLight(page) {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate((vars) => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.body.classList.remove('vscode-dark', 'vscode-high-contrast');
    document.body.classList.add('vscode-light');
    for (const [k, v] of Object.entries(vars)) {
      document.documentElement.style.setProperty(k, v);
    }
  }, VS_LIGHT_VARS);
}

class SimpleRpc {
  constructor(binPath) {
    this.proc = spawn(binPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.nextId = 1;
    this.pending = new Map();
    this.buf = '';
    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk.toString('utf8');
      let nl;
      while ((nl = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id && this.pending.has(msg.id)) {
            const { resolve, reject } = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
            else resolve(msg.result);
          }
        } catch {
          // ignore non-JSON lines
        }
      }
    });
  }
  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  close() {
    this.proc.kill();
  }
}

function findEngine() {
  const candidates = [
    path.join(repoRoot, 'build', 'debug', 'core', 'Debug', 'xve-engine.exe'),
    path.join(repoRoot, 'build', 'release', 'core', 'Release', 'xve-engine.exe'),
    path.join(extDir, 'bin', 'win32-x64', 'xve-engine.exe'),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('Could not locate xve-engine.exe');
}

async function loadDocTree(rpc, docId, content) {
  try {
    await rpc.request('document.open', { doc_id: docId, content });
  } catch {
    await rpc.request('document.update', { doc_id: docId, content });
  }
  return rpc.request('gridView.getTreeData', { documentId: docId });
}

function collectDirectChildren(node) {
  const out = [];
  const walk = (comp) => {
    for (const ch of comp.children || []) {
      if (ch.itemKind === 'element') out.push(ch.element);
      else walk(ch.compositor);
    }
  };
  if (node.compositor) walk(node.compositor);
  return out;
}

function collectCompositorIds(comp, ids) {
  if (!comp) return;
  ids.add(comp.id);
  for (const ch of comp.children || []) {
    if (ch.itemKind === 'compositor') collectCompositorIds(ch.compositor, ids);
  }
}

async function expandNode(rpc, schemaId, node, visited = new Set(), maxDepth = 2, depth = 0) {
  if (depth > maxDepth || node.isRecursive) return;
  if (!node.compositor && node.hasChildren) {
    if (node.typeName && visited.has(node.typeName)) return;
    if (node.typeName) visited.add(node.typeName);
    try {
      const resp = await rpc.request('schema.expandGraphNode', {
        schema_id: schemaId,
        node_id: node.id,
        element_name: node.name,
        type_name: node.typeName || '',
        ancestor_types: Array.from(visited),
      });
      if (resp?.compositor) node.compositor = resp.compositor;
      if (resp?.attributes && (!node.attributes || node.attributes.length === 0)) {
        node.attributes = resp.attributes;
      }
      if (resp?.enclosureTypeName) node.enclosureTypeName = resp.enclosureTypeName;
    } catch {
      return;
    }
  } else if (node.typeName) {
    visited.add(node.typeName);
  }
  for (const ch of collectDirectChildren(node)) {
    await expandNode(rpc, schemaId, ch, visited, maxDepth, depth + 1);
  }
}

async function main() {
  const rpc = new SimpleRpc(findEngine());
  const browser = await chromium.launch();
  try {
    const gridsXmlPath = path.join(sampleDir, 'Grids.xml');
    const gridsXsdPath = path.join(sampleDir, 'grids.xsd');
    const gridsXml = fs
      .readFileSync(gridsXmlPath, 'utf8')
      .replace(/<!--\s*edited with XMLSpy[\s\S]*?-->\r?\n?/gi, '');
    const gridsXsd = fs.readFileSync(gridsXsdPath, 'utf8');

    const schemaId = 'doc_grids_xsd';
    await rpc.request('schema.load', { schema_id: schemaId, file_path: gridsXsdPath });

    // 1. Grid Editor (Light) + 2. Grid Editor Filter & Replace (Light)
    const gridTree = await loadDocTree(rpc, 'file:///sample_files/Grids.xml', gridsXml);

    const gridCtx = await browser.newContext({ viewport: { width: 1180, height: 420 }, deviceScaleFactor: 2 });
    const gridPage = await gridCtx.newPage();
    await gridPage.goto(harnessUrl('grid-view.html'));
    await applyVsLight(gridPage);
    await gridPage.evaluate((t) => {
      window.__harness.loadTree(t, 'file:///sample_files/Grids.xml', false);
      window.__harness.setDiagnostics([]);
    }, gridTree);
    await gridPage.waitForTimeout(150);
    const rootToggle = gridPage.locator('.expand-toggle').first();
    if (await rootToggle.isVisible()) await rootToggle.click();
    await gridPage.waitForTimeout(120);
    const regGroup = gridPage.locator('.g-row[data-node-id*="/regular"][data-node-id*="#group"] .expand-toggle').first();
    if (await regGroup.isVisible()) await regGroup.click();
    await gridPage.waitForTimeout(150);
    const cellToSelect = gridPage.locator('.g-row[data-node-id*="/regular[2]"] .t-cell').nth(2);
    if (await cellToSelect.isVisible()) await cellToSelect.click();
    await gridPage.waitForTimeout(120);
    const onlyFilter = process.argv.includes('--only-filter');
    if (!onlyFilter) {
      await gridPage.screenshot({ path: path.join(outDir, 'grid-editor-light.png') });
    }

    // Screenshot 2: Filter popover + Replace bar (Ctrl+H)
    await gridPage.setViewportSize({ width: 1180, height: 470 });
    await gridPage.locator('.g-tb-search-input').fill('WGS 1984');
    await gridPage.keyboard.press('Control+h');
    await gridPage.waitForTimeout(120);
    await gridPage.locator('.g-rp-input').fill('EPSG:4326');
    const geoFilter = gridPage.locator('[data-filter-column-id*="#col/geoDatum"]').first();
    if (await geoFilter.isVisible()) await geoFilter.click();
    await gridPage.waitForTimeout(150);
    await gridPage.screenshot({ path: path.join(outDir, 'grid-editor-filter-replace-light.png') });
    await gridCtx.close();
    if (onlyFilter) {
      console.log('Regenerated grid-editor-filter-replace-light.png cleanly');
      return;
    }

    // 3. Schema Diagram View — Theme: VS Code (Light) & 4. Delft-FEWS / XMLSpy Classic (yellow) & 5. List View
    const graphRes = await rpc.request('schema.getGraphOverview', {
      schema_id: schemaId,
      root_name: 'GridCornersComplexType',
      root_kind: 'complexType',
      target_path: [],
    });
    const fullGraphRes = await rpc.request('schema.getGraphOverview', {
      schema_id: schemaId,
      root_name: '',
      root_kind: 'element',
      target_path: ['grids', 'regular', 'gridCorners'],
    });
    // Expand grids -> regular (with attributes & nested choice/sequence/group) for rich diagram
    const diagramRoot = structuredClone(fullGraphRes.rootNode);
    const expandedSet = new Set([diagramRoot.id]);
    collectCompositorIds(diagramRoot.compositor, expandedSet);
    const regularNode = collectDirectChildren(diagramRoot).find((c) => c.name === 'regular');
    if (regularNode) {
      await expandNode(rpc, schemaId, regularNode, new Set(['GridsComplexType']), 0, 0);
      expandedSet.add(regularNode.id);
      if (regularNode.compositor) {
        expandedSet.add(regularNode.compositor.id);
        for (const ch of regularNode.compositor.children || []) {
          if (ch.itemKind === 'compositor' && ch.compositor.kind !== 'group') {
            expandedSet.add(ch.compositor.id);
          }
        }
      }
    }

    const svCtx = await browser.newContext({ viewport: { width: 1180, height: 650 }, deviceScaleFactor: 2 });
    const svPage = await svCtx.newPage();
    await svPage.goto(harnessUrl('schema-viewer.html'));
    await applyVsLight(svPage);
    await svPage.waitForFunction(() => Boolean(window.__svHarness));
    await svPage.evaluate(({ overview, rootNode, expanded }) => {
      window.__svHarness.loadSchema(overview, rootNode, expanded);
    }, {
      overview: fullGraphRes.overview,
      rootNode: diagramRoot,
      expanded: Array.from(expandedSet),
    });
    await svPage.waitForTimeout(200);
    // Toggle Docs off so the diagram fits super crisply & legibly
    const docsBtn = svPage.locator('button', { hasText: /^Docs$/ });
    if (await docsBtn.isVisible()) await docsBtn.click();
    await svPage.waitForTimeout(120);
    const fitBtn = svPage.locator('button', { hasText: /^Fit$/ });
    if (await fitBtn.isVisible()) await fitBtn.click();
    await svPage.waitForTimeout(150);
    // Theme: VS Code (Light)
    await svPage.screenshot({ path: path.join(outDir, 'schema-diagram-vscode-light.png') });

    // Delft-FEWS / XMLSpy Classic (crisp yellow)
    await svPage.locator('[data-sv-action="diagram-theme"]').selectOption('delftFewsClassic');
    await svPage.waitForTimeout(150);
    await svPage.screenshot({ path: path.join(outDir, 'schema-diagram-classic.png') });

    // Reset theme to VS Code Light before capturing List View so canvas is crisp white
    await svPage.locator('[data-sv-action="diagram-theme"]').selectOption('auto');
    await svPage.waitForTimeout(100);
    await svPage.setViewportSize({ width: 1180, height: 500 });
    await svPage.locator('[data-view-mode="list"]').click();
    await svPage.waitForTimeout(150);
    await svPage.screenshot({ path: path.join(outDir, 'schema-list-light.png') });
    await svCtx.close();

    // 6. Read-Only XSD Grid View (Light)
    const xsdTree = await loadDocTree(rpc, 'file:///sample_files/grids.xsd', gridsXsd);
    const xsdGridCtx = await browser.newContext({ viewport: { width: 1120, height: 520 }, deviceScaleFactor: 2 });
    const xsdGridPage = await xsdGridCtx.newPage();
    await xsdGridPage.goto(harnessUrl('grid-view.html'));
    await applyVsLight(xsdGridPage);
    await xsdGridPage.evaluate((t) => {
      window.__harness.loadTree(t, 'file:///sample_files/grids.xsd', true);
    }, xsdTree);
    await xsdGridPage.waitForTimeout(150);
    const xsdRootToggle = xsdGridPage.locator('.expand-toggle').first();
    if (await xsdRootToggle.isVisible()) await xsdRootToggle.click();
    await xsdGridPage.waitForTimeout(120);
    const ctGroup = xsdGridPage.locator('.g-row[data-node-id*="complexType"][data-node-id*="#group"] .expand-toggle').first();
    if (await ctGroup.isVisible()) await ctGroup.click();
    await xsdGridPage.waitForTimeout(150);
    await xsdGridPage.screenshot({ path: path.join(outDir, 'xsd-grid-readonly-light.png') });
    await xsdGridCtx.close();

    // 7, 8, 9. Helper Panels (Elements, Attributes, Info) in Light theme
    const elData = await rpc.request('helper.getElementsPanelData', {
      schema_id: schemaId,
      element_name: 'regular',
      element_path: ['grids', 'regular'],
    });
    const attrData = await rpc.request('helper.getAttributesPanelData', {
      schema_id: schemaId,
      element_name: 'regular',
      element_path: ['grids', 'regular'],
      doc_id: 'file:///sample_files/Grids.xml',
    });
    const infoData = await rpc.request('helper.getNodeDetails', {
      schema_id: schemaId,
      element_name: 'geoDatum',
      element_path: ['grids', 'regular', 'geoDatum'],
      doc_id: 'file:///sample_files/Grids.xml',
    });

    const elCtx = await browser.newContext({ viewport: { width: 490, height: 420 }, deviceScaleFactor: 2 });
    const elPage = await elCtx.newPage();
    await elPage.goto(harnessUrl('elements-panel.html'));
    await applyVsLight(elPage);
    await elPage.waitForFunction(() => Boolean(window.__xveElementsHarness));
    await elPage.evaluate((cm) => {
      window.__xveElementsHarness.deliver({
        type: 'updateStatus',
        status: { hasFile: true, isXsd: false, schemaName: 'grids.xsd', schemaPath: 'grids.xsd', validationIssueCount: 0 },
      });
      window.__xveElementsHarness.deliver({ type: 'updateModel', contentModel: cm, readOnly: false });
    }, elData.content_model || []);
    await elPage.waitForTimeout(180);
    await elPage.screenshot({ path: path.join(outDir, 'elements-panel-light.png') });
    await elCtx.close();

    const attrCtx = await browser.newContext({ viewport: { width: 490, height: 220 }, deviceScaleFactor: 2 });
    const attrPage = await attrCtx.newPage();
    await attrPage.goto(harnessUrl('attributes-panel.html'));
    await applyVsLight(attrPage);
    await attrPage.waitForFunction(() => Boolean(window.__xveAttributesHarness));
    await attrPage.evaluate((res) => {
      window.__xveAttributesHarness.deliver({
        type: 'updateAttributes',
        elementName: res.element_name || 'regular',
        attributes: res.attributes || [],
        minOccurs: res.min_occurs ?? 1,
        readOnly: false,
        cursorContext: null,
        currentAttribute: null,
      });
    }, attrData);
    await attrPage.waitForTimeout(150);
    await attrPage.screenshot({ path: path.join(outDir, 'attributes-panel-light.png') });
    await attrCtx.close();

    const infoCtx = await browser.newContext({ viewport: { width: 490, height: 390 }, deviceScaleFactor: 2 });
    const infoPage = await infoCtx.newPage();
    await infoPage.goto(harnessUrl('info-panel.html'));
    await applyVsLight(infoPage);
    await infoPage.waitForFunction(() => Boolean(window.__xveInfoPanelHarness));
    await infoPage.evaluate((details) => {
      window.__xveInfoPanelHarness.deliver({ type: 'updateInfo', details, isPreview: false });
    }, infoData);
    await infoPage.waitForTimeout(150);
    await infoPage.screenshot({ path: path.join(outDir, 'info-panel-light.png') });
    await infoCtx.close();

    // 10. XPath Evaluator (Light)
    const xpCtx = await browser.newContext({ viewport: { width: 960, height: 260 }, deviceScaleFactor: 2 });
    const xpPage = await xpCtx.newPage();
    await xpPage.goto(harnessUrl('xpath-panel.html'));
    await applyVsLight(xpPage);
    await xpPage.waitForFunction(() => Boolean(window.__xveXPathHarness));
    await xpPage.evaluate(() => {
      window.__xveXPathHarness.deliver({
        type: 'activeDocument', fileName: 'Grids.xml', uri: 'file:///Grids.xml', isGrid: true, hasDocument: true,
      });
      window.__xveXPathHarness.deliver({
        type: 'history', items: ['//regular[rows > 20]/@locationId', 'count(//regular)', '//regular/geoDatum'],
      });
      window.__xveXPathHarness.deliver({
        type: 'evalResult',
        expression: '//regular[rows > 20]/@locationId',
        result: {
          success: true,
          resultType: 'nodeset',
          scalarValue: '',
          totalMatches: 4,
          truncated: false,
          error: '',
          matches: [
            { kind: 'attribute', nodeId: '/grids/regular[2]/@locationId', xpath: '/grids/regular[2]/@locationId', name: 'locationId', value: 'AWRA', line: 16, column: 12, xmlSnippet: 'locationId="AWRA"' },
            { kind: 'attribute', nodeId: '/grids/regular[4]/@locationId', xpath: '/grids/regular[4]/@locationId', name: 'locationId', value: 'SeqGrid', line: 37, column: 12, xmlSnippet: 'locationId="SeqGrid"' },
            { kind: 'attribute', nodeId: '/grids/regular[5]/@locationId', xpath: '/grids/regular[5]/@locationId', name: 'locationId', value: 'STEPS_BriM', line: 48, column: 12, xmlSnippet: 'locationId="STEPS_BriM"' },
            { kind: 'attribute', nodeId: '/grids/regular[6]/@locationId', xpath: '/grids/regular[6]/@locationId', name: 'locationId', value: 'IMPROVER_Grid', line: 59, column: 12, xmlSnippet: 'locationId="IMPROVER_Grid"' },
          ],
        },
      });
    });
    await xpPage.locator('#xpathInput').fill('//regular[rows > 20]/@locationId');
    await xpPage.keyboard.press('Escape');
    await xpPage.waitForTimeout(150);
    await xpPage.screenshot({ path: path.join(outDir, 'xpath-evaluator-light.png') });
    await xpCtx.close();

    // 11. Compare & Merge — Grid Mode (Light)
    const leftXml = `<grids>\n  <regular locationId="AWRA">\n    <description>AWRA Grid</description>\n    <rows>61</rows>\n    <columns>62</columns>\n    <geoDatum>WGS 1984</geoDatum>\n  </regular>\n  <regular locationId="BrisbaneGrid">\n    <description>Coarse grid</description>\n    <rows>19</rows>\n    <columns>14</columns>\n    <geoDatum>WGS 1984</geoDatum>\n  </regular>\n</grids>`;
    const rightXml = `<grids>\n  <regular locationId="AWRA">\n    <description>AWRA Grid v2</description>\n    <rows>65</rows>\n    <columns>62</columns>\n    <geoDatum>WGS 1984</geoDatum>\n  </regular>\n  <regular locationId="BrisbaneGrid">\n    <description>Coarse grid</description>\n    <rows>19</rows>\n    <columns>14</columns>\n    <geoDatum>GDA94</geoDatum>\n  </regular>\n</grids>`;
    const cmpLeftTree = await loadDocTree(rpc, 'file:///cmp_left.xml', leftXml);
    const cmpRightTree = await loadDocTree(rpc, 'file:///cmp_right.xml', rightXml);
    const cmpResult = await rpc.request('xml.compare', { leftXml, rightXml, options: {} });

    const cmpCtx = await browser.newContext({ viewport: { width: 1220, height: 420 }, deviceScaleFactor: 2 });
    const cmpPage = await cmpCtx.newPage();
    await cmpPage.goto(harnessUrl('compare-view.html'));
    await applyVsLight(cmpPage);
    await cmpPage.waitForFunction(() =>
      Boolean(window.__xveCompareHarness && window.__xveCompareHarness.getOutgoingMessages().some((m) => m.type === 'ready')),
    );
    await cmpPage.evaluate(({ leftGridTree, rightGridTree, diffs, leftText, rightText }) => {
      window.__xveCompareHarness.deliver({
        type: 'setState',
        state: {
          leftLabel: 'Grids.xml (Working)',
          rightLabel: 'Grids_v2.xml',
          leftPath: 'C:\\workspace\\Grids.xml',
          rightPath: 'C:\\workspace\\Grids_v2.xml',
          leftReadOnly: false,
          rightReadOnly: false,
          canUndo: true,
          settings: {
            viewMode: 'grid',
            whitespaceMode: 'normalize',
            ignoreCase: false,
            preserveNodeNameCase: true,
            ignoreNamespace: false,
            ignorePrefixes: false,
            ignoreChildOrder: false,
            ignoreAttributeOrder: true,
            resolveEntities: true,
            ignoreText: false,
            ignoreDepth: false,
            ignoreAttributes: false,
            ignoreCData: false,
            ignoreComments: false,
            ignorePI: false,
            ignoreDoctype: false,
            ignoreXmlDeclaration: false,
          },
          showSettingsModal: false,
          isInitialSetup: false,
          loading: false,
          gridRows: [],
          leftGridTree,
          rightGridTree,
          diffs: diffs || [],
          leftText,
          rightText,
          activeDiffIndex: 0,
        },
      });
    }, {
      leftGridTree: cmpLeftTree,
      rightGridTree: cmpRightTree,
      diffs: cmpResult.diffs,
      leftText: leftXml,
      rightText: rightXml,
    });
    await cmpPage.waitForTimeout(180);
    const editBtn = cmpPage.getByTestId('btn-edit-mode');
    if (await editBtn.isVisible()) await editBtn.click();
    await cmpPage.waitForTimeout(150);
    await cmpPage.screenshot({ path: path.join(outDir, 'compare-grid-light.png') });
    await cmpCtx.close();

    // 12. Sample XML Dialog (Light)
    const sxCtx = await browser.newContext({ viewport: { width: 660, height: 740 }, deviceScaleFactor: 2 });
    const sxPage = await sxCtx.newPage();
    await sxPage.goto(harnessUrl('sample-xml-dialog.html'));
    await applyVsLight(sxPage);
    await sxPage.waitForFunction(() => Boolean(window.__sampleXmlHarness));
    await sxPage.evaluate(() => {
      window.__sampleXmlHarness.init({
        schemaFileName: 'grids.xsd',
        schemaFilePath: 'C:/schemas/grids.xsd',
        targetNamespace: 'http://www.wldelft.nl/fews',
        rootElements: ['grids'],
        defaultRootElement: 'grids',
      });
    });
    await sxPage.waitForTimeout(150);
    await sxPage.screenshot({ path: path.join(outDir, 'sample-xml-dialog-light.png') });
    await sxCtx.close();

    // 13. Export XSD HTML Documentation Dialog (Light)
    const hdCtx = await browser.newContext({ viewport: { width: 660, height: 760 }, deviceScaleFactor: 2 });
    const hdPage = await hdCtx.newPage();
    await hdPage.goto(harnessUrl('html-docs-dialog.html'));
    await applyVsLight(hdPage);
    await hdPage.waitForFunction(() => Boolean(window.__htmlDocsDialogHarness));
    await hdPage.evaluate(() => {
      window.__htmlDocsDialogHarness.init({
        schemaFileName: 'grids.xsd',
        schemaBaseName: 'grids',
        schemaFilePath: 'C:/schemas/grids.xsd',
        partialContext: {
          elementName: 'gridCorners',
          elementPath: ['grids', 'regular', 'gridCorners'],
          sourceFile: 'grids.xsd',
          sourceLine: 28,
        },
        defaultDiagramTheme: 'delftFewsClassic',
        activeVsCodeThemeKind: 'light',
        defaultScope: 'subtree',
        defaultIncludeDiagrams: true,
        defaultIncludeChildDiagrams: true,
      });
    });
    await hdPage.waitForTimeout(150);
    await hdPage.screenshot({ path: path.join(outDir, 'html-docs-dialog-light.png') });
    await hdCtx.close();

    // 14. Exported Standalone HTML Documentation (Delft-FEWS / XMLSpy Classic yellow)
    const { renderStandaloneXsdHtml } = require(path.join(extDir, 'out', 'schema-viewer', 'xsd-html-exporter.js'));
    const htmlDoc = renderStandaloneXsdHtml(fullGraphRes.overview, diagramRoot, {
      includeDiagrams: true,
      includeChildDiagrams: true,
      diagramTheme: 'delftFewsClassic',
      scope: 'full',
      sourceSchemaFile: 'grids.xsd',
    });
    const outHtmlCtx = await browser.newContext({ viewport: { width: 1180, height: 760 }, deviceScaleFactor: 2 });
    const outHtmlPage = await outHtmlCtx.newPage();
    await outHtmlPage.setContent(htmlDoc);
    await outHtmlPage.waitForTimeout(180);
    await outHtmlPage.screenshot({ path: path.join(outDir, 'html-docs-output-classic.png') });
    await outHtmlCtx.close();

    console.log('Captured 14 polished documentation screenshots in', outDir);
  } finally {
    await browser.close();
    rpc.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
