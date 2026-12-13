import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CUSTOM_THEME_ID,
  DEFAULT_THEME,
  STORAGE_KEYS,
  THEMES,
  THEME_INIT_SCRIPT,
  isMode,
  isPresetThemeId,
} from "./themes";

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

// Theme ids declared in the Stylus registry: lines like `'sea-glass': #3fb5a8,`.
function stylusThemeIds(): string[] {
  return [...read("../styles/theme.styl").matchAll(/^\s*'([a-z0-9-]+)':\s*#[0-9a-f]{3,8}\b/gim)].map(
    (match) => match[1],
  );
}

describe("themes", () => {
  it("offers seven presets (the eighth slot is the custom circle) with unique ids and names", () => {
    expect(THEMES).toHaveLength(7);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(7);
    expect(new Set(THEMES.map((theme) => theme.name)).size).toBe(7);
    expect(THEMES.map((theme) => theme.id)).not.toContain("blueberry-milk");
    expect(THEMES.map((theme) => theme.id)).not.toContain(CUSTOM_THEME_ID);
  });

  it("matches the Stylus registry, in the same order", () => {
    expect(THEMES.map((theme) => theme.id)).toEqual(stylusThemeIds());
  });

  it("generates light and dark rules from a single palette spec", () => {
    const palette = read("../styles/palette.styl");
    const spec = JSON.parse(read("../styles/palette.json")) as {
      light: Record<string, number[]>;
      dark: Record<string, number[]>;
      bindings: Record<string, string>;
    };
    expect(palette).toContain("'light': light");
    expect(palette).toContain("'dark':  dark");
    expect(palette).toContain("[data-mode=dark]");
    expect(Object.keys(spec.light)).toEqual(Object.keys(spec.dark));
    expect(Object.keys(spec.bindings).length).toBeGreaterThan(0);
    expect(read("../styles/theme.styl")).toContain("@import 'palette'");
  });

  it("defaults to the first theme and recognises only known ids", () => {
    expect(DEFAULT_THEME).toBe(THEMES[0].id);
    expect(isPresetThemeId("sea-glass")).toBe(true);
    expect(isPresetThemeId(CUSTOM_THEME_ID)).toBe(false);
    expect(isMode("dark")).toBe(true);
    expect(isMode("sepia")).toBe(false);
  });

  it("keeps theme, mode and the custom stylesheet in separate storage keys", () => {
    const keys = Object.values(STORAGE_KEYS);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("builds a pre-paint script that restores the custom CSS and both attributes", () => {
    for (const key of [STORAGE_KEYS.theme, STORAGE_KEYS.mode, STORAGE_KEYS.customCss]) {
      expect(THEME_INIT_SCRIPT).toContain(key);
    }
    expect(THEME_INIT_SCRIPT).toContain('"data-theme"');
    expect(THEME_INIT_SCRIPT).toContain('"data-mode"');
    for (const theme of THEMES) expect(THEME_INIT_SCRIPT).toContain(theme.id);
  });
});
