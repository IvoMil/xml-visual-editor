import * as vscode from 'vscode';
import * as path from 'path';
import { ElementsPanelStatus } from '../shared-protocol/helper-panels-protocol';

export type EngineStatusState = 'starting' | 'ready' | 'error';

/**
 * Manages the VS Code Status Bar indicators for XML Visual Editor:
 * - Active XSD schema pill (click opens Schema Viewer or Load Schema)
 * - Validation status pill (click opens Problems or runs Validate)
 * - Engine startup / error indicator (hidden once ready while an XML/XSD file is active)
 */
export class XmlStatusBarController implements vscode.Disposable {
  private readonly schemaItem: vscode.StatusBarItem;
  private readonly validationItem: vscode.StatusBarItem;
  private readonly engineItem: vscode.StatusBarItem;

  private activeFilePath = '';
  private activeIsXsd = false;
  private schemaName = '';
  private schemaPath = '';
  private validationIssueCount = -1;
  private engineState: EngineStatusState = 'starting';
  private readonly onDidChangeStatusEmitter = new vscode.EventEmitter<ElementsPanelStatus>();
  readonly onDidChangeStatus: vscode.Event<ElementsPanelStatus> =
    this.onDidChangeStatusEmitter.event;

  constructor() {
    this.schemaItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 102);
    this.validationItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 101);
    this.engineItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.render();
  }

  setEngineState(state: EngineStatusState): void {
    this.engineState = state;
    this.render();
  }

  setActiveFile(filePath: string, isXsd?: boolean): void {
    this.activeFilePath = filePath;
    this.activeIsXsd = isXsd ?? filePath.toLowerCase().endsWith('.xsd');
    this.schemaName = '';
    this.schemaPath = '';
    this.validationIssueCount = -1;
    this.render();
  }

  setSchema(name: string, schemaPath?: string): void {
    const resolvedPath = schemaPath ?? '';
    const displayName = resolvedPath
      ? path.basename(resolvedPath)
      : name
        ? path.basename(name)
        : '';
    this.schemaName = displayName;
    this.schemaPath = resolvedPath;
    this.render();
  }

  setValidationStatus(issueCount: number): void {
    this.validationIssueCount = issueCount;
    this.render();
  }

  clear(): void {
    this.activeFilePath = '';
    this.activeIsXsd = false;
    this.schemaName = '';
    this.schemaPath = '';
    this.validationIssueCount = -1;
    this.render();
  }

  dispose(): void {
    this.schemaItem.dispose();
    this.validationItem.dispose();
    this.engineItem.dispose();
    this.onDidChangeStatusEmitter.dispose();
  }

  getSnapshot(): ElementsPanelStatus {
    return {
      hasFile: Boolean(this.activeFilePath),
      isXsd: this.activeIsXsd,
      schemaName: this.schemaName,
      schemaPath: this.schemaPath,
      validationIssueCount: this.validationIssueCount,
    };
  }

  private render(): void {
    this.renderEngine();
    const valState =
      !this.activeFilePath || this.activeIsXsd
        ? 'unknown'
        : this.validationIssueCount === 0
          ? 'valid'
          : this.validationIssueCount > 0 || this.validationIssueCount === -2
            ? 'invalid'
            : 'unknown';
    void vscode.commands.executeCommand('setContext', 'xmlvisualeditor.validationState', valState);
    this.onDidChangeStatusEmitter.fire(this.getSnapshot());
    if (!this.activeFilePath) {
      this.schemaItem.hide();
      this.validationItem.hide();
      return;
    }
    this.renderSchema();
    this.renderValidation();
  }

  private renderEngine(): void {
    if (this.engineState === 'starting') {
      this.engineItem.text = '$(loading~spin) XVE: Starting...';
      this.engineItem.tooltip = 'XML Visual Editor engine is starting';
      this.engineItem.backgroundColor = undefined;
      this.engineItem.command = undefined;
      this.engineItem.show();
      return;
    }
    if (this.engineState === 'error') {
      this.engineItem.text = '$(error) XVE: Error';
      this.engineItem.tooltip = 'XML Visual Editor engine encountered an error';
      this.engineItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
      this.engineItem.command = 'xmlVisualEditor.openSettings';
      this.engineItem.show();
      return;
    }
    if (this.activeFilePath) {
      this.engineItem.hide();
    } else {
      this.engineItem.text = '$(check) XVE';
      this.engineItem.tooltip = 'XML Visual Editor engine is ready';
      this.engineItem.backgroundColor = undefined;
      this.engineItem.command = undefined;
      this.engineItem.show();
    }
  }

  private renderSchema(): void {
    if (this.schemaName) {
      this.schemaItem.text = `$(book) ${this.schemaName}`;
      this.schemaItem.tooltip = this.schemaPath
        ? `XSD Schema: ${this.schemaPath}\nClick to open XSD Diagram View`
        : `XSD Schema: ${this.schemaName}\nClick to open XSD Diagram View`;
      this.schemaItem.command = this.activeIsXsd
        ? 'xmlVisualEditor.openXsdDiagramView'
        : 'xmlVisualEditor.openSchemaViewer';
    } else {
      this.schemaItem.text = '$(book) No Schema';
      this.schemaItem.tooltip = 'No XSD schema loaded — click to load an XSD schema';
      this.schemaItem.command = 'xmlVisualEditor.loadSchema';
    }
    this.schemaItem.backgroundColor = undefined;
    this.schemaItem.show();
  }

  private renderValidation(): void {
    if (this.activeIsXsd) {
      this.validationItem.hide();
      return;
    }
    if (this.validationIssueCount === -2) {
      this.validationItem.text = '$(warning) Schema unavailable';
      this.validationItem.tooltip =
        'Referenced XSD schema could not be loaded — click to load schema manually';
      this.validationItem.backgroundColor = new vscode.ThemeColor(
        'statusBarItem.warningBackground',
      );
      this.validationItem.command = 'xmlVisualEditor.loadSchema';
    } else if (this.validationIssueCount === 0) {
      this.validationItem.text = '$(pass) Valid';
      this.validationItem.tooltip = 'XML document is valid — click to re-validate';
      this.validationItem.backgroundColor = undefined;
      this.validationItem.command = 'xmlVisualEditor.validateDocument';
    } else if (this.validationIssueCount > 0) {
      const plural = this.validationIssueCount === 1 ? '' : 's';
      this.validationItem.text = `$(warning) ${this.validationIssueCount} issue${plural}`;
      this.validationItem.tooltip = `${this.validationIssueCount} XML validation issue${plural} — click to re-validate or open Problems`;
      this.validationItem.backgroundColor = new vscode.ThemeColor(
        'statusBarItem.warningBackground',
      );
      this.validationItem.command = 'xmlVisualEditor.validationStatusInvalid';
    } else {
      this.validationItem.text = '$(circle-outline) Validate';
      this.validationItem.tooltip = 'Not yet validated — click to validate XML document';
      this.validationItem.backgroundColor = undefined;
      this.validationItem.command = 'xmlVisualEditor.validateDocument';
    }
    this.validationItem.show();
  }
}
