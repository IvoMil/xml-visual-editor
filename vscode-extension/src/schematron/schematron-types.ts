export interface SchematronNamespace {
  prefix: string;
  uri: string;
}

export interface SchematronLet {
  name: string;
  value: string;
}

export type SchematronMessagePart =
  | { kind: 'text'; text: string }
  | { kind: 'name'; path?: string }
  | { kind: 'value-of'; select: string };

export interface SchematronAssertion {
  kind: 'assert' | 'report';
  test: string;
  id?: string;
  role?: string;
  flag?: string;
  messageParts: SchematronMessagePart[];
}

export interface SchematronRule {
  context?: string;
  id?: string;
  abstract: boolean;
  extendsIds: string[];
  lets: SchematronLet[];
  assertions: SchematronAssertion[];
}

export interface SchematronPattern {
  id?: string;
  name?: string;
  abstract: boolean;
  lets: SchematronLet[];
  rules: SchematronRule[];
}

export interface SchematronPhase {
  id: string;
  activePatterns: string[];
  lets: SchematronLet[];
}

export interface SchematronSchema {
  title: string;
  queryBinding: string;
  defaultPhase?: string;
  sourceFile: string;
  namespaces: SchematronNamespace[];
  lets: SchematronLet[];
  phases: SchematronPhase[];
  patterns: SchematronPattern[];
}

export interface SchematronDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info' | 'hint';
  message: string;
  element_path: string;
  ruleId?: string;
  schemaFile: string;
}

export interface SchematronRef {
  filePath: string;
  phase?: string;
}
