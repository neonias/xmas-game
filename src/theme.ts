export type Theme = 'classic' | 'winter' | 'cartoon';
export const themeIds: Theme[] = ['classic', 'winter', 'cartoon'];

const preference = 'xmas-scooter.theme';

export function loadThemePreference(): Theme {
  try {
    const saved = localStorage.getItem(preference) as Theme | null;
    if (saved && themeIds.includes(saved)) return saved;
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
