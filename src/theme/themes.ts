export type ThemeId = 'dark' | 'light' | 'christmas' | 'crt';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  shortLabel: string;
  tagline: string;
  isLight: boolean;
  swatches: readonly [string, string, string];
}

export const THEMES: readonly ThemeMeta[] = [
  {
    id: 'dark',
    label: 'UTM Ingeniería (Oscuro)',
    shortLabel: 'UTM Oscuro',
    tagline: 'Osciloscopio aeroespacial · ámbar y cian',
    isLight: false,
    swatches: ['#070B12', '#F59E0B', '#22D3EE'],
  },
  {
    id: 'light',
    label: 'Laboratorio Claro',
    shortLabel: 'Lab Claro',
    tagline: 'Chasis aluminio cálido + pantallas OLED',
    isLight: true,
    swatches: ['#EAE6DF', '#EA580C', '#0284C7'],
  },
  {
    id: 'christmas',
    label: 'Navidad',
    shortLabel: 'Navidad',
    tagline: 'Taller navideño pino, oro y carmesí 8-bit',
    isLight: false,
    swatches: ['#071A14', '#F5C451', '#E11D48'],
  },
  {
    id: 'crt',
    label: 'Retro CRT',
    shortLabel: 'Retro CRT',
    tagline: 'Fósforo verde P31 + alertas ámbar Tektronix',
    isLight: false,
    swatches: ['#030906', '#39FF14', '#FFB000'],
  },
];

export type StageBadgeKind = 'IF' | 'ID' | 'EX' | 'MEM' | 'WB' | 'STALL' | 'FLUSH';

export interface StageStyleSpec {
  color: string;
  bg: string;
  border: string;
  label: string;
}

export const STAGE_STYLE_MAP: Record<StageBadgeKind, StageStyleSpec> = {
  IF: {
    color: 'var(--stage-if)',
    bg: 'var(--stage-if-bg)',
    border: 'var(--stage-if-border)',
    label: 'Fetch',
  },
  ID: {
    color: 'var(--stage-id)',
    bg: 'var(--stage-id-bg)',
    border: 'var(--stage-id-border)',
    label: 'Decode',
  },
  EX: {
    color: 'var(--stage-ex)',
    bg: 'var(--stage-ex-bg)',
    border: 'var(--stage-ex-border)',
    label: 'Execute',
  },
  MEM: {
    color: 'var(--stage-mem)',
    bg: 'var(--stage-mem-bg)',
    border: 'var(--stage-mem-border)',
    label: 'Memory',
  },
  WB: {
    color: 'var(--stage-wb)',
    bg: 'var(--stage-wb-bg)',
    border: 'var(--stage-wb-border)',
    label: 'Write-Back',
  },
  STALL: {
    color: 'var(--signal-stall)',
    bg: 'var(--signal-stall-bg)',
    border: 'var(--signal-stall-border)',
    label: 'Load-Use Stall',
  },
  FLUSH: {
    color: 'var(--signal-flush)',
    bg: 'var(--signal-flush-bg)',
    border: 'var(--signal-flush-border)',
    label: 'Branch Flush',
  },
};
