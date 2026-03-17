export type ThemeName = "default" | "dark";

export const THEME_STORAGE_KEY = "bookmate_theme";

export function normalizeTheme(value: string | null | undefined): ThemeName {
  return value === "dark" ? "dark" : "default";
}

export function getStoredTheme(): ThemeName {
  if (typeof window === "undefined") return "default";
  return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
}

export function setStoredTheme(theme: ThemeName) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(THEME_STORAGE_KEY, theme);
}

export function applyThemeToDocument(theme: ThemeName) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme);
}
