/**
 * Typed protocol between the VS Code Extension Host and the bundled Preact
 * "Generate Sample XML File" options dialog webview.
 */

export type SampleChoiceStrategy = 'first' | 'all' | 'smallest';
export type SampleSchemaPathMode = 'relative' | 'absolute';
export type SampleValueMode = 'first' | 'cycle' | 'random';

export interface SampleXmlOptions {
  rootElement: string;
  choiceStrategy: SampleChoiceStrategy;
  repeatCount: number;
  generateOptionalElements: boolean;
  maxNestingDepth: number;
  generateOptionalAttributes: boolean;
  fillElementsWithData: boolean;
  fillAttributesWithData: boolean;
  nillableAsOptional: boolean;
  useNonAbstractXsiType: boolean;
  assignSchema: boolean;
  schemaPathMode: SampleSchemaPathMode;
  sampleValueMode: SampleValueMode;
}

export interface SampleXmlDialogInitData {
  schemaFileName: string;
  schemaFilePath: string;
  targetNamespace: string;
  rootElements: string[];
  defaultRootElement: string;
}

export type HostToSampleXmlDialogMessage =
  | { type: 'init'; data: SampleXmlDialogInitData }
  | { type: 'error'; message: string };

export type SampleXmlDialogToHostMessage =
  | { type: 'ready' }
  | { type: 'generate'; options: SampleXmlOptions }
  | { type: 'cancel' };

export function createDefaultSampleXmlOptions(defaultRoot: string): SampleXmlOptions {
  return {
    rootElement: defaultRoot,
    choiceStrategy: 'first',
    repeatCount: 1,
    generateOptionalElements: false,
    maxNestingDepth: 10,
    generateOptionalAttributes: false,
    fillElementsWithData: true,
    fillAttributesWithData: true,
    nillableAsOptional: false,
    useNonAbstractXsiType: true,
    assignSchema: true,
    schemaPathMode: 'relative',
    sampleValueMode: 'first',
  };
}
