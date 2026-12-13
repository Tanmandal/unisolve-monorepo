/**
 * Shared OKLCH <-> sRGB hex conversion helpers (used by both scripts/styles.mjs at build time
 * and lib/oklch.ts / lib/customTheme.ts in the browser).
 */

export const BASE_LIGHTNESS = 0.72;
export const BASE_CHROMA = 0.13;

const HEX_RE = /^#[0-9a-f]{6}$/i;

function toLinearRgb(L, C, hueDeg) {
  const a = C * Math.cos((hueDeg * Math.PI) / 180);
  const b = C * Math.sin((hueDeg * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

const encodeChannel = (v) => {
  const c = Math.min(1, Math.max(0, v));
  const g = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(g * 255).toString(16).padStart(2, "0");
};

const decodeChannel = (byte) => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Converts OKLCH (with chroma reduction into sRGB gamut) to a #rrggbb hex colour. */
export function oklchToHex(L, C, hueDeg) {
  let chroma = C;
  if (!inGamut(toLinearRgb(L, C, hueDeg))) {
    let lo = 0;
    let hi = C;
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) / 2;
      if (inGamut(toLinearRgb(L, mid, hueDeg))) lo = mid;
      else hi = mid;
    }
    chroma = lo;
  }
  const [r, g, b] = toLinearRgb(L, chroma, hueDeg);
  return `#${encodeChannel(r)}${encodeChannel(g)}${encodeChannel(b)}`;
}

/** Extracts the OKLCH hue (0..360) from an sRGB triplet (0..255). */
export function rgbToOklchHue(rByte, gByte, bByte) {
  const r = decodeChannel(rByte);
  const g = decodeChannel(gByte);
  const b = decodeChannel(bByte);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bLab = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  if (Math.hypot(a, bLab) < 1e-7) return 0;
  const deg = (Math.atan2(bLab, a) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** Extracts the OKLCH hue (0..360) from a #rrggbb hex colour. */
export function hexToOklchHue(hex) {
  if (!HEX_RE.test(hex)) throw new Error(`Invalid colour: ${hex}`);
  return rgbToOklchHue(
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  );
}

/** Computes a concrete #rrggbb palette token from a base hue and (hueOffset, L, C) recipe. */
export function resolveToneHex(baseHue, hueOffset, lightness, chroma) {
  const hue = (((baseHue + hueOffset) % 360) + 360) % 360;
  return oklchToHex(lightness, chroma, hue);
}

/** The custom theme's primary hex for a slider hue (0-360). */
export function hueToHex(hue) {
  const wrapped = ((Math.round(hue) % 360) + 360) % 360;
  return oklchToHex(BASE_LIGHTNESS, BASE_CHROMA, wrapped);
}
