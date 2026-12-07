export type ThemeId = 'dark' | 'light' | 'christmas' | 'crt';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  isLight: boolean;
}

export const THEMES: readonly ThemeMeta[] = [
  { id: 'dark', label: 'UTM Ingeniería (Oscuro)', isLight: false },
  { id: 'light', label: 'Laboratorio Claro', isLight: true },
  { id: 'christmas', label: 'Navidad', isLight: false },
  { id: 'crt', label: 'Retro CRT', isLight: false },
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
