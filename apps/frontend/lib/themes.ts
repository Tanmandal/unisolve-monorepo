/**
 * Theme registry. Colours live in styles/theme.styl (build time) and styles/palette.styl
 * (also compiled in the browser for the custom theme); this file only holds ids, names and
 * storage keys. themes.test.ts fails if it drifts from theme.styl. First entry = default.
 */
export const THEMES = [
  { id: "lavender-haze", name: "Lavender Haze" },
  { id: "bubblegum-pop", name: "Bubblegum Pop" },
  { id: "peach-fizz", name: "Peach Fizz" },
  { id: "lemon-drop", name: "Lemon Drop" },
  { id: "matcha-latte", name: "Matcha Latte" },
  { id: "sea-glass", name: "Sea Glass" },
  { id: "cotton-sky", name: "Cotton Sky" },
] as const;

export const CUSTOM_THEME_ID = "custom";
export const CUSTOM_THEME_NAME = "Custom";

export type PresetThemeId = (typeof THEMES)[number]["id"];
export type ThemeId = PresetThemeId | typeof CUSTOM_THEME_ID;
export type Mode = "light" | "dark";

export const DEFAULT_THEME: PresetThemeId = THEMES[0].id;

export const STORAGE_KEYS = {
  theme: "dp-theme",
  mode: "dp-mode",
  /** Compiled stylesheet of the user's custom theme (kept apart from the built-in CSS). */
  customCss: "dp-custom-theme-css",
  /** {hex, hue} of the custom theme, used to restore the slider. */
  customMeta: "dp-custom-theme-meta",
} as const;

/** id of the <style> element that holds the custom theme's CSS. */
export const CUSTOM_STYLE_ID = "dp-custom-theme";

export function isPresetThemeId(value: unknown): value is PresetThemeId {
  return THEMES.some((theme) => theme.id === value);
}

export function isMode(value: unknown): value is Mode {
  return value === "light" || value === "dark";
}

/**
 * Inline script run in <head> before first paint: re-attaches the saved custom stylesheet,
 * then sets data-theme / data-mode so nothing flashes. Theme and mode are read from separate
 * keys, so they stay independent. Storage can throw (private mode), hence the try/catch.
 */
export const THEME_INIT_SCRIPT = `(function(){var d=document.documentElement,ok=${JSON.stringify(
  THEMES.map((theme) => theme.id),
)},t=${JSON.stringify(DEFAULT_THEME)},m=null,css=null;try{css=localStorage.getItem(${JSON.stringify(
  STORAGE_KEYS.customCss,
)});if(css){var s=document.createElement("style");s.id=${JSON.stringify(
  CUSTOM_STYLE_ID,
)};s.textContent=css;document.head.appendChild(s)}var st=localStorage.getItem(${JSON.stringify(
  STORAGE_KEYS.theme,
)});if(ok.indexOf(st)>-1||(st===${JSON.stringify(
  CUSTOM_THEME_ID,
)}&&css))t=st;m=localStorage.getItem(${JSON.stringify(
  STORAGE_KEYS.mode,
)})}catch(e){}if(m!=="light"&&m!=="dark"){m=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}d.setAttribute("data-theme",t);d.setAttribute("data-mode",m)})();`;
