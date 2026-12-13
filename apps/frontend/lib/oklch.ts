/** OKLCH -> sRGB hex, with chroma reduction so the colour always fits the sRGB gamut. */

/** Lightness and chroma of the custom theme's base colour: the same "pastel" band the
 * built-in primaries sit in. Only the hue is user-controlled. */
export const BASE_LIGHTNESS = 0.72;
export const BASE_CHROMA = 0.13;

function toLinearRgb(L: number, C: number, hueDeg: number): [number, number, number] {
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

const inGamut = (rgb: number[]) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
const encode = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  const g = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(g * 255).toString(16).padStart(2, "0");
};

export function oklchToHex(L: number, C: number, hueDeg: number): string {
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
  return `#${encode(r)}${encode(g)}${encode(b)}`;
}

/** The custom theme's primary hex for a slider hue (0-360). */
export function hueToHex(hue: number): string {
  const wrapped = ((Math.round(hue) % 360) + 360) % 360;
  return oklchToHex(BASE_LIGHTNESS, BASE_CHROMA, wrapped);
}
