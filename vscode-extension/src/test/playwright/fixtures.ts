import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { GridTreeNodeData } from '../../grid-view/grid-view-types';

export function getHarnessUrl(): string {
  const htmlPath = path.resolve(__dirname, '..', '..', '..', 'test-harness', 'grid-view.html');
  return 'file:///' + htmlPath.replace(/\\/g, '/');
}

export function findEngineBinary(): string | null {
  if (process.env.XVE_FORCE_STATIC_FIXTURES === '1') return null;
  const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
  const candidates = [
    path.join(repoRoot, 'build', 'debug', 'core', 'Debug', 'xve-engine.exe'),
    path.join(repoRoot, 'build', 'ci', 'core', 'Release', 'xve-engine.exe'),
    path.join(repoRoot, 'build', 'debug', 'core', 'xve-engine'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

/**
 * Optionally run the real C++ `xve-engine` binary on an XML string to produce
 * live `GridTreeNodeData` JSON. Returns null when no local engine binary exists
 * (e.g. on a web-only CI job) so callers can fall back to static fixtures.
 */
export async function buildTreeViaEngine(
  xmlContent: string,
  docId = 'file:///playwright/doc.xml',
): Promise<GridTreeNodeData | null> {
  const bin = findEngineBinary();
  if (!bin) return null;

  return new Promise<GridTreeNodeData | null>((resolve, reject) => {
    const proc = spawn(bin, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let stdoutBuf = '';
    let sent = false;

    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error('xve-engine timed out in Playwright fixture loader'));
    }, 10_000);

    const sendReq = (id: number, method: string, params: unknown): void => {
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    };

    proc.stderr.on('data', (chunk: Buffer) => {
      if (!sent && chunk.toString('utf8').includes('Engine server ready')) {
        sent = true;
        sendReq(1, 'document.update', { doc_id: docId, content: xmlContent });
        sendReq(2, 'gridView.getTreeData', { documentId: docId });
      }
    });

    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const resp = JSON.parse(trimmed) as { id?: number; result?: GridTreeNodeData };
          if (resp.id === 2) {
            clearTimeout(timer);
            proc.stdin.end();
            proc.kill();
            resolve(resp.result ?? null);
          }
        } catch {
          // Ignore non-JSON lines
        }
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function node(overrides: Partial<GridTreeNodeData> & { nodeId: string; name: string }): GridTreeNodeData {
  return {
    type: 'element',
    value: '',
    line: 0,
    column: 0,
    childCount: overrides.children ? overrides.children.filter((c) => c.type !== 'comment').length : 0,
    isTableCandidate: false,
    siblingIndex: 1,
    siblingCount: 1,
    attributes: [],
    children: [],
    ...overrides,
  };
}

/** Exact structure of ModifiersDisplay.xml — text-only repeated <modifierId> leaves + single container. */
export const MODIFIERS_DISPLAY_TREE: GridTreeNodeData = node({
  nodeId: '/modifierDisplay[1]',
  name: 'modifierDisplay',
  attributes: [
    { name: 'xmlns', value: 'http://www.wldelft.nl/fews' },
    { name: 'xmlns:xsi', value: 'http://www.w3.org/2001/XMLSchema-instance' },
  ],
  children: [
    node({ nodeId: '/modifierDisplay[1]/showImportButton[1]', name: 'showImportButton', value: 'false' }),
    node({ nodeId: '/modifierDisplay[1]/showExportButton[1]', name: 'showExportButton', value: 'false' }),
    node({
      nodeId: '/modifierDisplay[1]/createModifierButtons[1]',
      name: 'createModifierButtons',
      isTableCandidate: true,
      isHybridTableCandidate: true,
      tableRuns: [{ tag: 'modifierId', attrUnion: [], childUnion: [] }],
      children: [
        node({
          nodeId: '/modifierDisplay[1]/createModifierButtons[1]/modifierId[1]',
          name: 'modifierId',
          value: 'HEC-HMS_Parameters',
          siblingIndex: 1,
          siblingCount: 3,
        }),
        node({
          nodeId: '/modifierDisplay[1]/createModifierButtons[1]/modifierId[2]',
          name: 'modifierId',
          value: 'Raven_Parameters_SRB_Lower',
          siblingIndex: 2,
          siblingCount: 3,
        }),
        node({
          nodeId: '/modifierDisplay[1]/createModifierButtons[1]/modifierId[3]',
          name: 'modifierId',
          value: 'WATFLOOD_Parameters_LNRB',
          siblingIndex: 3,
          siblingCount: 3,
        }),
      ],
    }),
    node({
      nodeId: '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]',
      name: 'timeSeriesModifiersDisplayConfig',
      children: [
        node({
          nodeId: '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]/showTimeShiftModifierButtons[1]',
          name: 'showTimeShiftModifierButtons',
          value: 'true',
        }),
        node({
          nodeId: '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]/showTablePanel[1]',
          name: 'showTablePanel',
          value: 'true',
        }),
        node({
          nodeId: '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]/showChartPanel[1]',
          name: 'showChartPanel',
          value: 'true',
        }),
        node({
          nodeId: '/modifierDisplay[1]/timeSeriesModifiersDisplayConfig[1]/defaultOperationType[1]',
          name: 'defaultOperationType',
          value: 'Timeseries',
        }),
      ],
    }),
  ],
});

/** Exact structure of library.xml — hybrid table with mixed-content <price> + nested <categories> table. */
export const LIBRARY_TREE: GridTreeNodeData = node({
  nodeId: '/library[1]',
  name: 'library',
  isTableCandidate: false,
  isHybridTableCandidate: true,
  tableRuns: [
    {
      tag: 'book',
      attrUnion: ['id'],
      childUnion: ['title', 'author', 'year', 'price', 'categories'],
    },
  ],
  children: [
    node({
      nodeId: '/library[1]/book[1]',
      name: 'book',
      siblingIndex: 1,
      siblingCount: 2,
      attributes: [{ name: 'id', value: '1' }],
      children: [
        node({ nodeId: '/library[1]/book[1]/title[1]', name: 'title', value: 'Introduction to XML' }),
        node({ nodeId: '/library[1]/book[1]/author[1]', name: 'author', value: 'John Smith' }),
        node({ nodeId: '/library[1]/book[1]/year[1]', name: 'year', value: '2023' }),
        node({
          nodeId: '/library[1]/book[1]/price[1]',
          name: 'price',
          value: '29.99',
          attributes: [{ name: 'currency', value: 'USD' }],
        }),
        node({
          nodeId: '/library[1]/book[1]/categories[1]',
          name: 'categories',
          isTableCandidate: true,
          isHybridTableCandidate: true,
          tableRuns: [{ tag: 'category', attrUnion: [], childUnion: [] }],
          children: [
            node({
              nodeId: '/library[1]/book[1]/categories[1]/category[1]',
              name: 'category',
              value: 'Technology',
              siblingIndex: 1,
              siblingCount: 2,
            }),
            node({
              nodeId: '/library[1]/book[1]/categories[1]/category[2]',
              name: 'category',
              value: 'Programming',
              siblingIndex: 2,
              siblingCount: 2,
            }),
          ],
        }),
      ],
    }),
    node({
      nodeId: '/library[1]/book[2]',
      name: 'book',
      siblingIndex: 2,
      siblingCount: 2,
      attributes: [{ name: 'id', value: '2' }],
      children: [
        node({ nodeId: '/library[1]/book[2]/title[1]', name: 'title', value: 'Python Programming' }),
        node({ nodeId: '/library[1]/book[2]/author[1]', name: 'author', value: 'Jane Doe' }),
        node({ nodeId: '/library[1]/book[2]/year[1]', name: 'year', value: '2024' }),
        node({
          nodeId: '/library[1]/book[2]/price[1]',
          name: 'price',
          value: '39.99',
          attributes: [{ name: 'currency', value: 'USD' }],
        }),
        node({
          nodeId: '/library[1]/book[2]/categories[1]',
          name: 'categories',
          isTableCandidate: true,
          isHybridTableCandidate: true,
          tableRuns: [{ tag: 'category', attrUnion: [], childUnion: [] }],
          children: [
            node({
              nodeId: '/library[1]/book[2]/categories[1]/category[1]',
              name: 'category',
              value: 'Programming',
              siblingIndex: 1,
              siblingCount: 2,
            }),
            node({
              nodeId: '/library[1]/book[2]/categories[1]/category[2]',
              name: 'category',
              value: 'Python',
              siblingIndex: 2,
              siblingCount: 2,
            }),
          ],
        }),
      ],
    }),
  ],
});

/** Tree with pre/post-root comments and scalar table for interaction tests. */
export const INTERACTION_TREE: GridTreeNodeData = node({
  nodeId: '/root[1]',
  name: 'root',
  preRootComments: [
    node({ nodeId: '/#comment[1]', name: '', type: 'comment', value: 'Header comment' }),
  ],
  postRootComments: [
    node({ nodeId: '/#comment[2]', name: '', type: 'comment', value: 'Footer comment' }),
  ],
  children: [
    node({
      nodeId: '/root[1]/items[1]',
      name: 'items',
      isTableCandidate: true,
      isHybridTableCandidate: true,
      tableRuns: [{ tag: 'item', attrUnion: ['code'], childUnion: ['label'] }],
      children: [
        node({
          nodeId: '/root[1]/items[1]/item[1]',
          name: 'item',
          line: 4,
          siblingIndex: 1,
          siblingCount: 3,
          attributes: [{ name: 'code', value: 'A1' }],
          children: [node({ nodeId: '/root[1]/items[1]/item[1]/label[1]', name: 'label', line: 5, value: 'Alpha' })],
        }),
        node({
          nodeId: '/root[1]/items[1]/item[2]',
          name: 'item',
          siblingIndex: 2,
          siblingCount: 3,
          attributes: [{ name: 'code', value: 'B2' }],
          children: [node({ nodeId: '/root[1]/items[1]/item[2]/label[1]', name: 'label', value: 'Beta' })],
        }),
        node({
          nodeId: '/root[1]/items[1]/item[3]',
          name: 'item',
          siblingIndex: 3,
          siblingCount: 3,
          attributes: [{ name: 'code', value: 'C3' }],
          children: [node({ nodeId: '/root[1]/items[1]/item[3]/label[1]', name: 'label', value: 'Gamma' })],
        }),
      ],
    }),
    node({ nodeId: '/root[1]/note[1]', name: 'note', value: 'Standalone leaf' }),
  ],
});
