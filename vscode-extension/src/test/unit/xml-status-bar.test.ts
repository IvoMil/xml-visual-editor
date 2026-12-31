import { strict as assert } from 'assert';
import * as vscode from 'vscode';
import { XmlStatusBarController } from '../../services/xml-status-bar';

interface FakeStatusBarItem {
  text: string;
  tooltip: string | undefined;
  command: string | undefined;
  backgroundColor: unknown;
  visible: boolean;
  disposed: boolean;
  show: () => void;
  hide: () => void;
  dispose: () => void;
}

describe('XmlStatusBarController', () => {
  let createdItems: FakeStatusBarItem[];
  let origCreateStatusBarItem: typeof vscode.window.createStatusBarItem;

  beforeEach(() => {
    createdItems = [];
    origCreateStatusBarItem = vscode.window.createStatusBarItem;
    (vscode.window as unknown as { createStatusBarItem: () => FakeStatusBarItem }).createStatusBarItem =
      () => {
        const item: FakeStatusBarItem = {
          text: '',
          tooltip: undefined,
          command: undefined,
          backgroundColor: undefined,
          visible: false,
          disposed: false,
          show() {
            this.visible = true;
          },
          hide() {
            this.visible = false;
          },
          dispose() {
            this.disposed = true;
          },
        };
        createdItems.push(item);
        return item;
      };
  });

  afterEach(() => {
    (
      vscode.window as unknown as { createStatusBarItem: typeof origCreateStatusBarItem }
    ).createStatusBarItem = origCreateStatusBarItem;
  });

  it('starts in engine-starting state with schema and validation items hidden', () => {
    const ctrl = new XmlStatusBarController();
    assert.strictEqual(createdItems.length, 3);
    const [schemaItem, valItem, engineItem] = createdItems;
    assert.strictEqual(schemaItem.visible, false);
    assert.strictEqual(valItem.visible, false);
    assert.strictEqual(engineItem.visible, true);
    assert.ok(engineItem.text.includes('Starting'));
    ctrl.dispose();
    assert.ok(createdItems.every((i) => i.disposed));
  });

  it('shows human-friendly schema basename and validation status for active XML files', () => {
    const ctrl = new XmlStatusBarController();
    const [schemaItem, valItem, engineItem] = createdItems;

    ctrl.setEngineState('ready');
    ctrl.setActiveFile('/workspace/Grids.xml', false);
    ctrl.setSchema('schema_1', '/schemas/grids.xsd');
    ctrl.setValidationStatus(0);

    assert.strictEqual(engineItem.visible, false, 'engine item hides once ready when XML is active');
    assert.strictEqual(schemaItem.visible, true);
    assert.strictEqual(schemaItem.text, '$(book) grids.xsd');
    assert.strictEqual(schemaItem.command, 'xmlVisualEditor.openSchemaQuickMenu');

    assert.strictEqual(valItem.visible, true);
    assert.strictEqual(valItem.text, '$(pass) Valid');
    assert.strictEqual(valItem.command, 'xmlVisualEditor.validateDocument');

    ctrl.setValidationStatus(3);
    assert.strictEqual(valItem.text, '$(warning) 3 issues');
    assert.strictEqual(valItem.command, 'xmlVisualEditor.validationStatusInvalid');
    assert.ok(valItem.backgroundColor !== undefined);

    ctrl.setValidationStatus(-2);
    assert.strictEqual(valItem.text, '$(warning) Schema unavailable');
    assert.strictEqual(valItem.command, 'xmlVisualEditor.loadSchema');
    ctrl.dispose();
  });

  it('hides validation pill and targets XSD Diagram View when inspecting an XSD file', () => {
    const ctrl = new XmlStatusBarController();
    const [schemaItem, valItem] = createdItems;

    ctrl.setEngineState('ready');
    ctrl.setActiveFile('/schemas/grids.xsd', true);
    ctrl.setSchema('grids.xsd', '/schemas/grids.xsd');

    assert.strictEqual(schemaItem.visible, true);
    assert.strictEqual(schemaItem.text, '$(book) grids.xsd');
    assert.strictEqual(schemaItem.command, 'xmlVisualEditor.openSchemaQuickMenu');
    assert.strictEqual(valItem.visible, false);
    ctrl.dispose();
  });
});
