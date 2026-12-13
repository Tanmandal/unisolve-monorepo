/** OKLCH -> sRGB hex, with chroma reduction so the colour always fits the sRGB gamut. */

import {
  BASE_CHROMA as _BASE_CHROMA,
  BASE_LIGHTNESS as _BASE_LIGHTNESS,
  hexToOklchHue as _hexToOklchHue,
  hueToHex as _hueToHex,
  oklchToHex as _oklchToHex,
  resolveToneHex as _resolveToneHex,
  rgbToOklchHue as _rgbToOklchHue,
} from "./oklch-math.mjs";

/** Lightness and chroma of the custom theme's base colour: the same "pastel" band the
 * built-in primaries sit in. Only the hue is user-controlled. */
export const BASE_LIGHTNESS: number = _BASE_LIGHTNESS;
export const BASE_CHROMA: number = _BASE_CHROMA;

export function oklchToHex(L: number, C: number, hueDeg: number): string {
  return _oklchToHex(L, C, hueDeg);
}

export function rgbToOklchHue(r: number, g: number, b: number): number {
  return _rgbToOklchHue(r, g, b);
}

export function hexToOklchHue(hex: string): number {
  return _hexToOklchHue(hex);
}

export function resolveToneHex(baseHue: number, hueOffset: number, lightness: number, chroma: number): string {
  return _resolveToneHex(baseHue, hueOffset, lightness, chroma);
}

/** The custom theme's primary hex for a slider hue (0-360). */
export function hueToHex(hue: number): string {
  return _hueToHex(hue);
}
