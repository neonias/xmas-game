export type Theme = 'classic' | 'winter';
export const themeIds: Theme[] = ['classic', 'winter'];

const preference = 'xmas-scooter.theme';

export function loadThemePreference(): Theme {
  try {
    const saved = localStorage.getItem(preference);
    if (saved === 'classic' || saved === 'winter') return saved;
  } catch {
    // The theme can still be changed for this session.
  }
  return 'classic';
}

export function saveThemePreference(theme: Theme) {
  try {
    localStorage.setItem(preference, theme);
  } catch {
    // The theme remains selected for this session.
  }
}
