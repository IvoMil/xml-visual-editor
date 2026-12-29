import { strict as assert } from 'assert';
import * as vscode from 'vscode';
import {
  sanitizeCssColor,
  sanitizeCssFontFamily,
  getPanelFontCss,
} from '../../shared/panel-utils';
import { InfoPanelProvider } from '../../panels/info-panel';
import { EngineClient } from '../../engine/engine-client';
import { computeGridCols } from '../../grid-view/model/compute-grid-cols';
import { GridNode } from '../../grid-view/model/grid-node';
import { GridSelectionModel } from '../../grid-view/model/grid-selection';
import { GridTreeNodeData } from '../../grid-view/grid-view-types';
import { handleDocumentOpen } from '../../extension/document-handlers';
import { XmlStatusBarController } from '../../services/xml-status-bar';
import { SchemaService } from '../../services/schema-service';
import { ValidationService } from '../../services/validation-service';

type AnyRecord = Record<string, unknown>;

function makeGridData(
  nodeId: string,
  name: string,
  opts: {
    value?: string;
    attrs?: Array<{ name: string; value: string }>;
    children?: GridTreeNodeData[];
    isTableCandidate?: boolean;
    siblingIndex?: number;
    siblingCount?: number;
  } = {},
): GridTreeNodeData {
  const children = opts.children ?? [];
  return {
    nodeId,
    name,
    type: 'element',
    value: opts.value ?? '',
    line: 1,
    column: 1,
    attributes: opts.attrs ?? [],
    children,
    childCount: children.length,
    isTableCandidate: opts.isTableCandidate ?? false,
    siblingIndex: opts.siblingIndex ?? 0,
    siblingCount: opts.siblingCount ?? 1,
  };
}

describe('Hardening: CSS Sanitization, InfoPanelProvider, computeGridCols, GridSelection & DocumentHandlers', () => {
  describe('CSS injection guards in panel-utils', () => {
    it('rejects non-hex colors and strips style-breakout characters from fontFamily', () => {
      assert.strictEqual(sanitizeCssColor('#4EC9B0', '#000000'), '#4EC9B0');
      assert.strictEqual(sanitizeCssColor('#fff', '#000000'), '#fff');
      assert.strictEqual(sanitizeCssColor('red; }</style><script>alert(1)</script>', '#123456'), '#123456');
      assert.strictEqual(sanitizeCssColor('expression(evil())', '#abcdef'), '#abcdef');

      const sanitized = sanitizeCssFontFamily('Segoe UI; }</style><img src=x>\nMalicious');
      assert.ok(!sanitized.includes('<'));
      assert.ok(!sanitized.includes('>'));
      assert.ok(!sanitized.includes('{'));
      assert.ok(!sanitized.includes('}'));
      assert.ok(!sanitized.includes(';'));
      assert.ok(!sanitized.includes('\n'));
    });

    it('clamps panels.fontSize and sanitizes panels.fontFamily in getPanelFontCss()', () => {
      const origGetCfg = vscode.workspace.getConfiguration;
      (vscode.workspace as unknown as AnyRecord).getConfiguration = () => ({
        get: <T>(key: string, def: T): T => {
          if (key === 'panels.fontSize') return 999 as unknown as T;
          if (key === 'panels.fontFamily') return 'Consolas}</style><x>' as unknown as T;
          return def;
        },
      });
      try {
        const css = getPanelFontCss();
        assert.ok(css.includes('font-size: 48px;'), 'fontSize must clamp to 48px max');
        assert.ok(!css.includes('</style>'), 'must strip </style> breakout');
        assert.ok(css.includes('Consolas/stylex'));
      } finally {
        (vscode.workspace as unknown as AnyRecord).getConfiguration = origGetCfg;
      }
    });
  });

  describe('InfoPanelProvider lifecycle & generation guard', () => {
    it('prevents stale update() response from overwriting newer showElementInfo() preview', async () => {
      let resolveSlow!: (v: unknown) => void;
      const slowPromise = new Promise((r) => {
        resolveSlow = r;
      });
      let calls = 0;
      const fakeEngine = {
        isReady: () => true,
        sendRequest: () => {
          calls += 1;
          if (calls === 1) return slowPromise;
          return Promise.resolve({ name: 'newerPreview', type_name: 'string' });
        },
      } as unknown as EngineClient;

      const posted: unknown[] = [];
      let onMsg: ((m: { type?: string }) => void) | undefined;
      const fakeView = {
        visible: true,
        webview: {
          options: {},
          html: '',
          cspSource: 'vscode-webview://test',
          asWebviewUri: (u: vscode.Uri) => u,
          postMessage: (m: unknown) => {
            posted.push(m);
            return Promise.resolve(true);
          },
          onDidReceiveMessage: (cb: (m: { type?: string }) => void) => {
            onMsg = cb;
            return { dispose: () => undefined };
          },
        },
        onDidChangeVisibility: () => ({ dispose: () => undefined }),
      } as unknown as vscode.WebviewView;

      const provider = new InfoPanelProvider(fakeEngine, vscode.Uri.file('/ext'));
      provider.resolveWebviewView(
        fakeView,
        {} as vscode.WebviewViewResolveContext,
        {} as vscode.CancellationToken,
      );

      // Start slow update() then immediately fire newer showElementInfo()
      const slowTask = provider.update({
        documentUri: 'file:///a.xml',
        elementName: 'staleElem',
        elementPath: ['root', 'staleElem'],
        schemaId: 's1',
      } as never);
      await provider.showElementInfo('newerPreview', 's1');
      resolveSlow({ name: 'staleElem', type_name: 'int' });
      await slowTask;

      const infoMsgs = posted.filter(
        (m): m is { type: string; details?: { name?: string } } =>
          typeof m === 'object' && m !== null && (m as { type?: string }).type === 'updateInfo',
      );
      assert.strictEqual(infoMsgs.length, 1, 'stale response must be discarded');
      assert.strictEqual(infoMsgs[0].details?.name, 'newerPreview');

      // Ready handshake replays last message cleanly
      onMsg?.({ type: 'ready' });
      assert.ok(posted.length >= 2);
    });
  });

  describe('computeGridCols across tree, table, and flipped modes', () => {
    it('computes accurate column track counts for table mode ON, OFF, and flipped', () => {
      const row1 = makeGridData('0/0', 'item', {
        attrs: [{ name: 'id', value: '1' }],
        siblingIndex: 0,
        siblingCount: 2,
        children: [
          makeGridData('0/0/0', 'title', { value: 'A' }),
          makeGridData('0/0/1', 'price', { value: '10' }),
        ],
      });
      const row2 = makeGridData('0/1', 'item', {
        attrs: [{ name: 'id', value: '2' }],
        siblingIndex: 1,
        siblingCount: 2,
        children: [
          makeGridData('0/1/0', 'title', { value: 'B' }),
          makeGridData('0/1/1', 'price', { value: '20' }),
        ],
      });
      const root = new GridNode(
        makeGridData('0', 'catalog', { children: [row1, row2], isTableCandidate: true }),
        3,
      );

      const tableCols = computeGridCols(root, {
        isTableModeOn: () => true,
        isFlipped: () => false,
      });
      const flippedCols = computeGridCols(root, {
        isTableModeOn: () => true,
        isFlipped: () => true,
      });
      const ladderCols = computeGridCols(root, {
        isTableModeOn: () => false,
        isFlipped: () => false,
      });

      assert.ok(tableCols >= 5, `expected >= 5 tracks in table mode, got ${tableCols}`);
      assert.ok(flippedCols >= 4, `expected >= 4 tracks in flipped mode, got ${flippedCols}`);
      assert.ok(ladderCols >= 3, `expected >= 3 tracks in tree-ladder mode, got ${ladderCols}`);
    });
  });

  describe('GridSelectionModel.reconcileWithFingerprints column cleanup', () => {
    it('clears stale column selections when their table parent disappears during fingerprint reconcile', () => {
      const sel = new GridSelectionModel();
      sel.selectColumn('0/0#col:@id');
      assert.strictEqual(sel.columnSize, 1);

      sel.reconcileWithFingerprints(['0', '0/1'], new Map([['0', 'root'], ['0/1', 'other']]), '0');
      assert.strictEqual(sel.columnSize, 0, 'column on deleted parent must be reconciled away');
    });
  });

  describe('handleDocumentOpen active-editor guard', () => {
    it('does not clobber active editor status in XmlStatusBarController when a background XML opens', async () => {
      const origWindow = vscode.window as unknown as AnyRecord;
      const savedActive = origWindow.activeTextEditor;
      const activeUri = vscode.Uri.file('/workspace/Active.xml');
      const bgUri = vscode.Uri.file('/workspace/Background.xml');
      origWindow.activeTextEditor = { document: { uri: activeUri, languageId: 'xml' } };

      const schemaCalls: string[] = [];
      const valCalls: number[] = [];
      const fakeStatusBar = {
        setSchema: (s: string) => schemaCalls.push(s),
        setValidationStatus: (n: number) => valCalls.push(n),
      } as unknown as XmlStatusBarController;
      const fakeSchema = {
        loadSchemaForDocument: () => Promise.resolve('loaded'),
        getSchemaIdForDocument: () => 'bg_schema',
        getSchemaFilePathForDocument: () => '/schemas/bg.xsd',
      } as unknown as SchemaService;
      const fakeVal = {
        validateFull: () => Promise.resolve(),
      } as unknown as ValidationService;

      try {
        await handleDocumentOpen(
          { uri: bgUri, languageId: 'xml', getText: () => '<bg/>' } as unknown as vscode.TextDocument,
          {
            schemaService: fakeSchema,
            statusBar: fakeStatusBar,
            engineClient: undefined,
            cursorTrackingService: undefined,
            validationService: fakeVal,
          },
        );
        assert.deepStrictEqual(schemaCalls, [], 'background open must not overwrite active schema status');
        assert.deepStrictEqual(valCalls, [], 'background open must not overwrite active validation status');
      } finally {
        origWindow.activeTextEditor = savedActive;
      }
    });
  });
});
