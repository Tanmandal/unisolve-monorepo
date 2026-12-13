import { CUSTOM_STYLE_ID, CUSTOM_THEME_ID, STORAGE_KEYS } from "./themes";

/** Pinned to an exact version; the SHA-384 below is checked before the file is executed. */
export const STYLUS_BUNDLE_URL =
  "https://cdn.jsdelivr.net/npm/stylus-lang-bundle@0.64.0/dist/stylus-renderer.min.js";
export const STYLUS_BUNDLE_SRI =
  "sha384-AquqaxJmgbaHIs36HN/KYizk6pF00+n7csCUPLpLt6zcf57KeNrHcTP6GPi9Daq/";

/** Copy of styles/palette.styl, published by scripts/styles.mjs. Same source the build compiles. */
export const PALETTE_URL = "/theme/palette.styl";

const CACHE_NAME = "dp-theme-assets-v1";

type StylusRendererCtor = new (source: string) => { render(): string };

export interface CustomThemeMeta {
  hex: string;
  hue: number;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The exact Stylus program compiled for a custom theme: a one-entry registry + palette.styl. */
export function buildCustomSource(hex: string, palette: string): string {
  if (!HEX.test(hex)) throw new Error(`Invalid colour: ${hex}`);
  return `themes = {\n  '${CUSTOM_THEME_ID}': ${hex}\n}\n${palette}`;
}

async function sha384(text: string): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-384", new TextEncoder().encode(text));
  let binary = "";
  new Uint8Array(digest).forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return `sha384-${btoa(binary)}`;
}

async function fetchBundle(): Promise<string> {
  const response = await fetch(STYLUS_BUNDLE_URL);
  if (!response.ok) throw new Error(`Could not download the Stylus compiler (${response.status})`);
  return response.text();
}

/** Download once, keep in Cache Storage forever (the URL is version-pinned), verify before use. */
async function getBundleSource(): Promise<string> {
  const cache = typeof caches !== "undefined" ? await caches.open(CACHE_NAME) : null;
  const cached = cache ? await cache.match(STYLUS_BUNDLE_URL) : undefined;
  if (cached) {
    const text = await cached.text();
    const hash = await sha384(text);
    if (hash === null || hash === STYLUS_BUNDLE_SRI) return text;
    await cache?.delete(STYLUS_BUNDLE_URL); // corrupted or tampered copy: fetch a fresh one
  }
  const text = await fetchBundle();
  const hash = await sha384(text);
  if (hash !== null && hash !== STYLUS_BUNDLE_SRI) {
    throw new Error("Stylus compiler failed its integrity check");
  }
  if (cache) {
    await cache.put(
      STYLUS_BUNDLE_URL,
      new Response(text, { headers: { "Content-Type": "application/javascript" } }),
    );
  }
  return text;
}

let compilerPromise: Promise<StylusRendererCtor> | null = null;

/** Starts the download on first call (the moment the custom circle is clicked); later calls reuse it. */
export function loadStylusCompiler(): Promise<StylusRendererCtor> {
  if (!compilerPromise) {
    compilerPromise = (async () => {
      const source = await getBundleSource();
      // The bundle is a top-level `var StylusRenderer = ...`; wrap it so it never touches globals.
      const ctor = new Function(`${source}\n;return typeof StylusRenderer==="undefined"?undefined:StylusRenderer;`)();
      if (typeof ctor !== "function") throw new Error("Stylus compiler did not initialise");
      return ctor as StylusRendererCtor;
    })().catch((error) => {
      compilerPromise = null; // allow a retry
      throw error;
    });
  }
  return compilerPromise;
}

async function fetchPalette(): Promise<string> {
  const response = await fetch(PALETTE_URL, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Could not load the palette source (${response.status})`);
  return response.text();
}

/** Compiles palette.styl for one custom primary colour: light + dark rules in one stylesheet. */
export async function compileCustomTheme(hex: string): Promise<string> {
  const [Renderer, palette] = await Promise.all([loadStylusCompiler(), fetchPalette()]);
  return new Renderer(buildCustomSource(hex, palette)).render();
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
