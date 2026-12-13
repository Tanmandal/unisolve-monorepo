import palette from "../styles/palette.json";
import { hexToOklchHue, resolveToneHex } from "./oklch";
import { CUSTOM_STYLE_ID, CUSTOM_THEME_ID, STORAGE_KEYS } from "./themes";

export interface CustomThemeMeta {
  hex: string;
  hue: number;
}

const HEX = /^#[0-9a-f]{6}$/i;

type ToneSpec = readonly [number, number, number];
type ToneMap = Record<string, ToneSpec>;

function renderModeBlock(
  selector: string,
  baseHue: number,
  tokens: ToneMap,
  options: { accentHex?: string; includeBindings?: boolean } = {},
): string {
  const lines: string[] = [];
  if (options.accentHex) lines.push(`  --accent: ${options.accentHex};`);
  for (const [token, [offset, lightness, chroma]] of Object.entries(tokens)) {
    lines.push(`  --pastel-${token}: ${resolveToneHex(baseHue, offset, lightness, chroma)};`);
  }
  if (options.includeBindings) {
    for (const [key, token] of Object.entries(palette.bindings)) {
      lines.push(`  --${key}: var(--pastel-${token});`);
    }
  }
  return `${selector} {\n${lines.join("\n")}\n}`;
}

/** Generates light + dark CSS rules with concrete #rrggbb values for one custom primary colour. */
export function compileCustomTheme(hex: string, hue?: number): string {
  if (!HEX.test(hex)) throw new Error(`Invalid colour: ${hex}`);
  const baseHue = typeof hue === "number" && Number.isFinite(hue) ? hue : hexToOklchHue(hex);
  const lightSelector = `:root[data-theme=${CUSTOM_THEME_ID}]`;
  const darkSelector = `:root[data-theme=${CUSTOM_THEME_ID}][data-mode=dark]`;
  return [
    renderModeBlock(lightSelector, baseHue, palette.light as unknown as ToneMap, {
      accentHex: hex,
      includeBindings: true,
    }),
    renderModeBlock(darkSelector, baseHue, palette.dark as unknown as ToneMap),
  ].join("\n");
}

/** (Re)writes the dedicated <style> element, replacing any previous custom theme. */
export function applyCustomCss(css: string): void {
  let style = document.getElementById(CUSTOM_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = CUSTOM_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = css;
}

export function readCustomTheme(): { css: string; meta: CustomThemeMeta } | null {
  try {
    const css = localStorage.getItem(STORAGE_KEYS.customCss);
    const raw = localStorage.getItem(STORAGE_KEYS.customMeta);
    if (!css || !raw) return null;
    const meta = JSON.parse(raw) as Partial<CustomThemeMeta>;
    if (typeof meta.hex !== "string" || !HEX.test(meta.hex) || typeof meta.hue !== "number") return null;
    return { css, meta: { hex: meta.hex, hue: meta.hue } };
  } catch {
    return null;
  }
}

/** Overwrites the previously saved custom theme. Throws if storage is unavailable or full. */
export function saveCustomTheme(css: string, meta: CustomThemeMeta): void {
  localStorage.setItem(STORAGE_KEYS.customCss, css);
  localStorage.setItem(STORAGE_KEYS.customMeta, JSON.stringify(meta));
}
