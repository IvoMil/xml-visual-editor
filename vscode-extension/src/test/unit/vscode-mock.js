// Minimal vscode mock for unit tests that import modules with vscode dependencies
// but only test pure functions that don't use vscode APIs.
module.exports = {
  EventEmitter: class {
    constructor() {
      this._listeners = [];
      this.event = (listener) => {
        this._listeners.push(listener);
        return { dispose: () => {} };
      };
    }
    fire(data) { this._listeners.forEach((l) => l(data)); }
    dispose() { this._listeners = []; }
  },
  Range: class {
    constructor(startLine, startChar, endLine, endChar) {
      if (typeof startLine === 'object') {
        this.start = startLine;
        this.end = startChar;
      } else {
        this.start = { line: startLine, character: startChar };
        this.end = { line: endLine, character: endChar };
      }
    }
  },
  Position: class {
    constructor(line, character) {
      this.line = line;
      this.character = character;
    }
  },
  Selection: class {
    constructor(anchorLine, anchorChar, activeLine, activeChar) {
      if (typeof anchorLine === 'object') {
        // Selection(Position, Position) overload
        this.anchor = anchorLine;
        this.active = anchorChar;
        this.start = anchorLine;
        this.end = anchorChar;
      } else {
        this.anchor = { line: anchorLine, character: anchorChar };
        this.active = { line: activeLine, character: activeChar };
        this.start = this.anchor;
        this.end = this.active;
      }
    }
  },
  TextEditorRevealType: { AtTop: 0, InCenter: 1, InCenterIfOutsideViewport: 2, Default: 3 },
  TreeItem: class {
    constructor(label, collapsibleState) {
      this.label = label;
      this.collapsibleState = collapsibleState;
    }
  },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  ThemeIcon: class {
    constructor(id) { this.id = id; }
  },
  ThemeColor: class {
    constructor(id) { this.id = id; }
  },
  MarkdownString: class {
    constructor(value = '') {
      this.value = value;
      this.isTrusted = false;
    }
    appendMarkdown(str) {
      this.value += str;
      return this;
    }
    appendText(str) {
      this.value += str;
      return this;
    }
    appendCodeblock(code, lang = '') {
      this.value += '```' + lang + '\n' + code + '\n```\n';
      return this;
    }
  },
  SnippetString: class {
    constructor(value = '') {
      this.value = value;
    }
  },
  CompletionItemKind: {
    Text: 0,
    Method: 1,
    Function: 2,
    Constructor: 3,
    Field: 4,
    Variable: 5,
    Class: 6,
    Interface: 7,
    Module: 8,
    Property: 9,
    Unit: 10,
    Value: 11,
    Enum: 12,
    Keyword: 13,
    Snippet: 14,
    Color: 15,
    File: 16,
    Reference: 17,
    Folder: 18,
    EnumMember: 19,
    Constant: 20,
    Struct: 21,
    Event: 22,
    Operator: 23,
    TypeParameter: 24,
  },
  CompletionItemTag: { Deprecated: 1 },
  CompletionItem: class {
    constructor(label, kind) {
      this.label = label;
      this.kind = kind;
    }
  },
  CompletionList: class {
    constructor(items = [], isIncomplete = false) {
      this.items = items;
      this.isIncomplete = isIncomplete;
    }
  },
  TabInputCustom: class {
    constructor(uri, viewType) {
      this.uri = uri;
      this.viewType = viewType;
    }
  },
  TabInputText: class {
    constructor(uri) {
      this.uri = uri;
    }
  },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  Diagnostic: class {
    constructor(range, message, severity) {
      this.range = range;
      this.message = message;
      this.severity = severity;
    }
  },
  OverviewRulerLane: { Left: 1, Center: 2, Right: 4, Full: 7 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  CodeActionKind: (() => {
    const makeKind = (value) => ({
      value,
      append: (part) => makeKind(`${value}.${part}`),
      contains: (other) =>
        value === other.value || value.startsWith(`${other.value}.`),
    });
    return {
      QuickFix: makeKind('quickfix'),
      SourceFixAll: makeKind('source.fixAll'),
    };
  })(),
  ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
  CodeAction: class {
    constructor(title, kind) {
      this.title = title;
      this.kind = kind;
      this.diagnostics = [];
    }
  },
  Hover: class {
    constructor(contents, range) {
      this.contents = contents;
      this.range = range;
    }
  },
  LinkedEditingRanges: class {
    constructor(ranges, wordPattern) {
      this.ranges = ranges;
      this.wordPattern = wordPattern;
    }
  },
  Location: class {
    constructor(uri, rangeOrPosition) {
      this.uri = uri;
      this.range = rangeOrPosition;
    }
  },
  SymbolKind: { Struct: 22, Field: 7 },
  DocumentSymbol: class {
    constructor(name, detail, kind, range, selectionRange) {
      this.name = name;
      this.detail = detail;
      this.kind = kind;
      this.range = range;
      this.selectionRange = selectionRange;
      this.children = [];
    }
  },
  FoldingRangeKind: { Comment: 1, Imports: 2, Region: 3 },
  FoldingRange: class {
    constructor(start, end, kind) {
      this.start = start;
      this.end = end;
      this.kind = kind;
    }
  },
  QuickPickItemKind: { Separator: -1, Default: 0 },
  WorkspaceEdit: class {
    constructor() { this._edits = []; }
    insert(uri, position, text) { this._edits.push({ type: 'insert', uri, position, text }); }
    replace(uri, range, text) { this._edits.push({ type: 'replace', uri, range, text }); }
    delete(uri, range) { this._edits.push({ type: 'delete', uri, range }); }
  },
  commands: {
    registerCommand: (id, handler) => ({ dispose: () => {} }),
    executeCommand: () => Promise.resolve(),
  },
  window: {
    activeTextEditor: undefined,
    tabGroups: { activeTabGroup: undefined, all: [] },
    createTextEditorDecorationType: () => ({ dispose: () => {} }),
    createOutputChannel: () => ({ appendLine: () => {}, dispose: () => {}, info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, trace: () => {} }),
    setStatusBarMessage: () => ({ dispose: () => {} }),
    showWarningMessage: () => Promise.resolve(undefined),
    showInformationMessage: () => Promise.resolve(undefined),
    showErrorMessage: () => Promise.resolve(undefined),
    showInputBox: () => Promise.resolve(undefined),
    showOpenDialog: () => Promise.resolve(undefined),
    showQuickPick: () => Promise.resolve(undefined),
    withProgress: (_opts, task) => task({ report: () => {} }, { isCancellationRequested: false }),
  },
  workspace: {
    getConfiguration: () => ({ get: (_k, def) => def, update: () => Promise.resolve() }),
    getWorkspaceFolder: () => undefined,
    workspaceFolders: [],
    applyEdit: () => Promise.resolve(true),
    onDidChangeTextDocument: () => ({ dispose: () => {} }),
    onDidSaveTextDocument: () => ({ dispose: () => {} }),
    onDidChangeConfiguration: () => ({ dispose: () => {} }),
    textDocuments: [],
  },
  env: {
    clipboard: { writeText: () => Promise.resolve(), readText: () => Promise.resolve('') },
  },
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  TextEdit: {
    replace: (range, text) => ({ range, newText: text }),
  },
  Uri: {
    file: (f) => ({
      fsPath: f,
      scheme: 'file',
      toString: () => f,
      with: (change) => ({
        fsPath: f,
        scheme: change.scheme || 'file',
        fragment: change.fragment || '',
        toString: () => `${f}${change.fragment ? '#' + change.fragment : ''}`,
      }),
    }),
    parse: (s) => {
      const idx = s.indexOf(':');
      const scheme = idx > 0 ? s.slice(0, idx) : 'file';
      const rest = idx > 0 ? s.slice(idx + 1) : s;
      return { scheme, path: rest, fsPath: rest, toString: () => s };
    },
    joinPath: (base, ...segs) => {
      const joined = [base.fsPath || base.toString(), ...segs].join('/');
      return { fsPath: joined, toString: () => joined };
    },
  },
  languages: {
    getDiagnostics: () => [],
    createDiagnosticCollection: () => ({
      set: () => {},
      get: () => [],
      delete: () => {},
      dispose: () => {},
    }),
    registerDocumentFormattingEditProvider: () => ({ dispose: () => {} }),
  },
};
