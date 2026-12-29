import { JSX } from 'preact';
import { ElementsPanelStatus } from '../../shared-protocol/helper-panels-protocol';

interface Props {
  status: ElementsPanelStatus | null;
  onRunCommand: (command: string) => void;
}

export function ElementsStatusStrip({ status, onRunCommand }: Props): JSX.Element | null {
  if (!status || !status.hasFile) return null;

  let valIcon = '\u25CB';
  let valLabel = 'Validate';
  let valClass = 'status-pill status-neutral';
  let valCmd = 'xmlVisualEditor.validateDocument';
  let valTitle = 'Click to validate XML document';

  if (status.isXsd) {
    valIcon = '\u25C8';
    valLabel = 'XSD';
    valClass = 'status-pill status-xsd';
    valCmd = 'xmlVisualEditor.openXsdDiagramView';
    valTitle = 'Open in XSD Diagram View';
  } else if (status.validationIssueCount === 0) {
    valIcon = '\u2714';
    valLabel = 'Valid';
    valClass = 'status-pill status-valid';
    valCmd = 'xmlVisualEditor.validateDocument';
    valTitle = 'XML is valid — click to re-validate';
  } else if (status.validationIssueCount > 0) {
    const plural = status.validationIssueCount === 1 ? '' : 's';
    valIcon = '\u26A0';
    valLabel = `${status.validationIssueCount} issue${plural}`;
    valClass = 'status-pill status-invalid';
    valCmd = 'xmlVisualEditor.validationStatusInvalid';
    valTitle = `${status.validationIssueCount} validation issue${plural} — click to re-validate or open Problems`;
  } else if (status.validationIssueCount === -2) {
    valIcon = '\u26A0';
    valLabel = 'No schema';
    valClass = 'status-pill status-invalid';
    valCmd = 'xmlVisualEditor.loadSchema';
    valTitle = 'Referenced XSD could not be loaded — click to load schema';
  }

  const hasSchema = Boolean(status.schemaName);
  const schemaCmd = hasSchema
    ? status.isXsd
      ? 'xmlVisualEditor.openXsdDiagramView'
      : 'xmlVisualEditor.openSchemaViewer'
    : 'xmlVisualEditor.loadSchema';
  const schemaTitle = hasSchema
    ? `${status.schemaPath || status.schemaName} — click to open XSD Diagram View`
    : 'No schema loaded — click to load XSD schema';

  return (
    <div class="status-strip" id="elementsStatusStrip">
      <button
        type="button"
        class={valClass}
        data-status-action="validation"
        title={valTitle}
        onClick={(): void => onRunCommand(valCmd)}
      >
        <span class="status-pill-icon">{valIcon}</span>
        <span>{valLabel}</span>
      </button>
      <button
        type="button"
        class={`status-schema${hasSchema ? '' : ' status-schema-missing'}`}
        data-status-action="schema"
        title={schemaTitle}
        onClick={(): void => onRunCommand(schemaCmd)}
      >
        {hasSchema ? status.schemaName : 'Load Schema\u2026'}
      </button>
    </div>
  );
}
