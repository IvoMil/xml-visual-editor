export type DiagramThemeId =
  | 'auto'
  | 'xmlspyClassic'
  | 'delftFewsClassic'
  | 'visualStudioLight'
  | 'visualStudioDark'
  | 'highContrast';

export type ResolvedDiagramThemeId = Exclude<DiagramThemeId, 'auto' | 'delftFewsClassic'>;

export function normalizeDiagramThemeId(raw?: string | null): DiagramThemeId {
  if (!raw) return 'auto';
  if (raw === 'delftFewsClassic') return 'xmlspyClassic';
  if (
    raw === 'xmlspyClassic' ||
    raw === 'visualStudioLight' ||
    raw === 'visualStudioDark' ||
    raw === 'highContrast' ||
    raw === 'auto'
  ) {
    return raw;
  }
  return 'auto';
}

export interface DiagramThemePalette {
  id: ResolvedDiagramThemeId;
  label: string;
  isDark: boolean;
  // Full HTML page surface tokens
  pageBg: string;
  sidebarBg: string;
  cardBg: string;
  borderColor: string;
  textColor: string;
  textMuted: string;
  headingColor: string;
  linkColor: string;
  codeBg: string;
  btnBg: string;
  btnHoverBg: string;
  warnBg: string;
  warnBorder: string;
  reqBadgeBg: string;
  reqBadgeFg: string;
  optBadgeBg: string;
  optBadgeFg: string;
  enumColor: string;
  // SVG diagram tokens
  canvasBg: string;
  enclosureBg: string;
  enclosureStroke: string;
  enclosureLabel: string;
  elemBg: string;
  elemBackBg: string;
  elemStroke: string;
  elemText: string;
  elemPrefix: string;
  shadow: string;
  connector: string;
  compBg: string;
  compStroke: string;
  compGlyph: string;
  attrBg: string;
  attrHeaderBg: string;
  attrHeaderText: string;
  attrStroke: string;
  attrName: string;
  attrType: string;
  reqDot: string;
  optDot: string;
  docText: string;
  cardText: string;
  toggleBg: string;
  toggleStroke: string;
}

const PALETTES: Record<ResolvedDiagramThemeId, DiagramThemePalette> = {
  xmlspyClassic: {
    id: 'xmlspyClassic',
    label: 'XMLSpy Classic',
    isDark: false,
    pageBg: '#FFFFFF',
    sidebarBg: '#FAFBFC',
    cardBg: '#FAFBFC',
    borderColor: '#DFE1E6',
    textColor: '#172B4D',
    textMuted: '#6B778C',
    headingColor: '#172B4D',
    linkColor: '#0052CC',
    codeBg: '#F4F5F7',
    btnBg: '#F4F5F7',
    btnHoverBg: '#E8E9EB',
    warnBg: '#FFFAE6',
    warnBorder: '#FFE380',
    reqBadgeBg: '#FFEBE6',
    reqBadgeFg: '#BF2600',
    optBadgeBg: '#E3FCEF',
    optBadgeFg: '#006644',
    enumColor: '#403294',
    canvasBg: '#FEFDE0',
    enclosureBg: '#FAF8CC',
    enclosureStroke: '#9E9E70',
    enclosureLabel: '#5A5A3A',
    elemBg: '#FFFFFF',
    elemBackBg: '#F7F7F7',
    elemStroke: '#222222',
    elemText: '#111111',
    elemPrefix: '#666666',
    shadow: 'rgba(0, 0, 0, 0.14)',
    connector: '#333333',
    compBg: '#FFFFFF',
    compStroke: '#333333',
    compGlyph: '#222222',
    attrBg: '#FFFFFF',
    attrHeaderBg: '#ECECEC',
    attrHeaderText: '#222222',
    attrStroke: '#444444',
    attrName: '#111111',
    attrType: '#555555',
    reqDot: '#BF2600',
    optDot: '#006644',
    docText: '#444444',
    cardText: '#333333',
    toggleBg: '#FFFFFF',
    toggleStroke: '#333333',
  },
  visualStudioLight: {
    id: 'visualStudioLight',
    label: 'Light (Visual Studio)',
    isDark: false,
    pageBg: '#FFFFFF',
    sidebarBg: '#F3F3F3',
    cardBg: '#F8FAFC',
    borderColor: '#D4D4D4',
    textColor: '#1E1E1E',
    textMuted: '#616161',
    headingColor: '#0052CC',
    linkColor: '#006AB1',
    codeBg: '#EEF2F7',
    btnBg: '#EFEFEF',
    btnHoverBg: '#E0E0E0',
    warnBg: '#FFF8E6',
    warnBorder: '#E9C46A',
    reqBadgeBg: '#FDE8E8',
    reqBadgeFg: '#B91C1C',
    optBadgeBg: '#DEF7EC',
    optBadgeFg: '#03543F',
    enumColor: '#4338CA',
    canvasBg: '#FFFFFF',
    enclosureBg: '#F8FAFC',
    enclosureStroke: '#94A3B8',
    enclosureLabel: '#475569',
    elemBg: '#F3F7FD',
    elemBackBg: '#E6EFFA',
    elemStroke: '#0052CC',
    elemText: '#172B4D',
    elemPrefix: '#6B778C',
    shadow: 'rgba(23, 43, 77, 0.12)',
    connector: '#475569',
    compBg: '#FFF8E6',
    compStroke: '#B45309',
    compGlyph: '#78350F',
    attrBg: '#FFFFFF',
    attrHeaderBg: '#EEF2F7',
    attrHeaderText: '#172B4D',
    attrStroke: '#64748B',
    attrName: '#172B4D',
    attrType: '#475569',
    reqDot: '#BF2600',
    optDot: '#006644',
    docText: '#475569',
    cardText: '#334155',
    toggleBg: '#FFFFFF',
    toggleStroke: '#475569',
  },
  visualStudioDark: {
    id: 'visualStudioDark',
    label: 'Dark (Visual Studio)',
    isDark: true,
    pageBg: '#1E1E1E',
    sidebarBg: '#252526',
    cardBg: '#252526',
    borderColor: '#3C3C3C',
    textColor: '#D4D4D4',
    textMuted: '#9D9D9D',
    headingColor: '#E8E8E8',
    linkColor: '#4FC1FF',
    codeBg: '#2D2D30',
    btnBg: '#333337',
    btnHoverBg: '#3E3E42',
    warnBg: '#332C1E',
    warnBorder: '#B4882D',
    reqBadgeBg: 'rgba(244, 135, 113, 0.2)',
    reqBadgeFg: '#F48771',
    optBadgeBg: 'rgba(137, 209, 133, 0.18)',
    optBadgeFg: '#89D185',
    enumColor: '#C586C0',
    canvasBg: '#1E1E1E',
    enclosureBg: '#252526',
    enclosureStroke: '#5A5A5A',
    enclosureLabel: '#B5B5B5',
    elemBg: '#252D38',
    elemBackBg: '#1F2630',
    elemStroke: '#4FC1FF',
    elemText: '#E8E8E8',
    elemPrefix: '#9CDCFE',
    shadow: 'rgba(0, 0, 0, 0.45)',
    connector: '#8C8C8C',
    compBg: '#332C1E',
    compStroke: '#D7BA7D',
    compGlyph: '#F2D59B',
    attrBg: '#252526',
    attrHeaderBg: '#323234',
    attrHeaderText: '#E0E0E0',
    attrStroke: '#6E6E6E',
    attrName: '#9CDCFE',
    attrType: '#C5C5C5',
    reqDot: '#F48771',
    optDot: '#89D185',
    docText: '#B8B8B8',
    cardText: '#C5C5C5',
    toggleBg: '#2D2D30',
    toggleStroke: '#9E9E9E',
  },
  highContrast: {
    id: 'highContrast',
    label: 'High Contrast',
    isDark: true,
    pageBg: '#000000',
    sidebarBg: '#000000',
    cardBg: '#0A0A0A',
    borderColor: '#6FC3DF',
    textColor: '#FFFFFF',
    textMuted: '#D4D4D4',
    headingColor: '#FFFFFF',
    linkColor: '#6FC3DF',
    codeBg: '#141414',
    btnBg: '#000000',
    btnHoverBg: '#1E1E1E',
    warnBg: '#1A1700',
    warnBorder: '#FFFF00',
    reqBadgeBg: '#4A0000',
    reqBadgeFg: '#FF8A8A',
    optBadgeBg: '#003A1A',
    optBadgeFg: '#7EE787',
    enumColor: '#FFFF00',
    canvasBg: '#000000',
    enclosureBg: '#0A0A0A',
    enclosureStroke: '#6FC3DF',
    enclosureLabel: '#FFFFFF',
    elemBg: '#000000',
    elemBackBg: '#111111',
    elemStroke: '#6FC3DF',
    elemText: '#FFFFFF',
    elemPrefix: '#FFFF00',
    shadow: 'rgba(255, 255, 255, 0.08)',
    connector: '#FFFFFF',
    compBg: '#000000',
    compStroke: '#FFFF00',
    compGlyph: '#FFFF00',
    attrBg: '#000000',
    attrHeaderBg: '#1A1A1A',
    attrHeaderText: '#FFFFFF',
    attrStroke: '#FFFFFF',
    attrName: '#FFFFFF',
    attrType: '#6FC3DF',
    reqDot: '#FF6B6B',
    optDot: '#7EE787',
    docText: '#E0E0E0',
    cardText: '#FFFF00',
    toggleBg: '#000000',
    toggleStroke: '#FFFFFF',
  },
};

export function resolveDiagramThemeId(
  setting: DiagramThemeId,
  activeVsCodeKind: 'light' | 'dark' | 'highContrast' | 'highContrastLight' = 'light',
): ResolvedDiagramThemeId {
  const normalized = normalizeDiagramThemeId(setting);
  if (normalized !== 'auto') return normalized as ResolvedDiagramThemeId;
  switch (activeVsCodeKind) {
    case 'dark':
      return 'visualStudioDark';
    case 'highContrast':
      return 'highContrast';
    default:
      return 'visualStudioLight';
  }
}

export function getDiagramThemePalette(id: ResolvedDiagramThemeId | DiagramThemeId): DiagramThemePalette {
  const normalized = normalizeDiagramThemeId(id);
  const resolved: ResolvedDiagramThemeId = normalized === 'auto' ? 'visualStudioLight' : (normalized as ResolvedDiagramThemeId);
  return PALETTES[resolved] ?? PALETTES.visualStudioLight;
}

export const DIAGRAM_THEME_CHOICES: Array<{ id: DiagramThemeId; label: string; description: string }> = [
  { id: 'auto', label: 'Current VS Code Color Theme', description: 'Follows VS Code Select Color Theme automatically' },
  { id: 'xmlspyClassic', label: 'XMLSpy Classic', description: 'Classic pale-yellow diagram canvas with crisp black boxes' },
  { id: 'visualStudioLight', label: 'Light (Visual Studio)', description: 'Clean white canvas with Visual Studio blue accents' },
  { id: 'visualStudioDark', label: 'Dark (Visual Studio)', description: 'Dark editor canvas with cyan/gold accents' },
  { id: 'highContrast', label: 'High Contrast', description: 'Pure black canvas with high-contrast borders and text' },
];
