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
