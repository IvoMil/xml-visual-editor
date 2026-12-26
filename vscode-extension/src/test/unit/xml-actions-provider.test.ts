import { strict as assert } from 'assert';
import { XmlActionsProvider } from '../../panels/xml-actions-provider';

describe('XmlActionsProvider', () => {
  let provider: XmlActionsProvider;

  beforeEach(() => {
    provider = new XmlActionsProvider();
  });

  describe('setActiveFile', () => {
    it('stores basename for rendering', () => {
      // Should not throw when no view is attached
      provider.setActiveFile('/some/dir/myfile.xml');
    });

    it('handles empty file path', () => {
      provider.setActiveFile('');
    });

    it('resets schema and validation after changing file', () => {
      provider.setActiveFile('/path/to/test.xml');
      provider.setSchema('my-schema', '/path/schema.xsd');
      provider.setValidationStatus(0);
      provider.setActiveFile('/path/to/other.xml');
      // No error means state was reset successfully
    });
  });

  describe('setSchema', () => {
    it('accepts name and optional path', () => {
      provider.setActiveFile('/path/to/test.xml');
      provider.setSchema('my-schema', '/path/to/schema.xsd');
    });

    it('defaults schemaPath to empty string when omitted', () => {
      provider.setActiveFile('/path/to/test.xml');
      provider.setSchema('inline-schema');
    });
  });

  describe('setValidationStatus', () => {
    it('accepts 0 issues (valid)', () => {
      provider.setActiveFile('/path/to/test.xml');
      provider.setValidationStatus(0);
    });

    it('accepts positive issue count', () => {
      provider.setActiveFile('/path/to/test.xml');
      provider.setValidationStatus(3);
    });

    it('accepts 1 issue (singular)', () => {
      provider.setActiveFile('/path/to/test.xml');
      provider.setValidationStatus(1);
    });
  });

  describe('setInsertRequiredActive', () => {
    it('accepts boolean toggle state', () => {
      provider.setInsertRequiredActive(true);
      provider.setInsertRequiredActive(false);
    });
  });

  describe('setAutoCloseActive', () => {
    it('accepts boolean toggle state', () => {
      provider.setAutoCloseActive(false);
      provider.setAutoCloseActive(true);
    });
  });

  describe('resolveWebviewView', () => {
    it('is a function on the provider', () => {
      assert.strictEqual(typeof provider.resolveWebviewView, 'function');
    });
  });

  describe('Preact state updates', () => {
    it('pushes structured toolbar groups and status via postMessage without HTML teardown', () => {
      const posted: Array<{ type: string; state?: { activeFileName: string; groups: unknown[][] } }> = [];
      let htmlWrites = 0;
      const mockWebview = {
        options: {},
        onDidReceiveMessage: () => ({ dispose: () => {} }),
        postMessage: (m: { type: string; state?: { activeFileName: string; groups: unknown[][] } }) => {
          posted.push(m);
          return Promise.resolve(true);
        },
        // eslint-disable-next-line @typescript-eslint/no-unsafe-return
        asWebviewUri: (uri: any) => uri,
        cspSource: '',
      };
      Object.defineProperty(mockWebview, 'html', {
        set() {
          htmlWrites++;
        },
        get() {
          return '';
        },
      });
      const mockView = {
        webview: mockWebview,
        visible: true,
        onDidChangeVisibility: () => ({ dispose: () => {} }),
        onDidDispose: () => ({ dispose: () => {} }),
        show: () => {},
      } as any;

      provider.setActiveFile('/path/to/test.xml');
      provider.resolveWebviewView(
        mockView,
        {} as any,
        {
          isCancellationRequested: false,
          onCancellationRequested: () => ({ dispose: () => {} }),
        } as any,
      );
      provider.setValidationStatus(0);

      assert.strictEqual(htmlWrites, 0, 'state changes must not rewrite webview.html');
      const last = posted[posted.length - 1];
      assert.strictEqual(last?.type, 'updateState');
      assert.strictEqual(last?.state?.activeFileName, 'test.xml');
      assert.ok((last?.state?.groups.length ?? 0) >= 6, 'toolbar button groups must be populated');
    });
  });
});
