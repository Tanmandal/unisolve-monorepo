import { describe, expect, it } from "vitest";
import { BASE_CHROMA, BASE_LIGHTNESS, hexToOklchHue, hueToHex, oklchToHex, resolveToneHex } from "./oklch";

describe("oklch", () => {
  it("returns valid hex for every slider position", () => {
    for (let hue = 0; hue <= 360; hue += 1) expect(hueToHex(hue)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("wraps hues and gives distinct colours around the wheel", () => {
    expect(hueToHex(360)).toBe(hueToHex(0));
    expect(hueToHex(-90)).toBe(hueToHex(270));
    const wheel = new Set([0, 60, 120, 180, 240, 300].map(hueToHex));
    expect(wheel.size).toBe(6);
  });

  it("matches known conversions", () => {
    expect(oklchToHex(1, 0, 0)).toBe("#ffffff");
    expect(oklchToHex(0, 0, 0)).toBe("#000000");
  });

  it("extracts OKLCH hue from sRGB hex and resolves rotated tones", () => {
    for (const targetHue of [20, 95, 170, 260, 325]) {
      const hex = hueToHex(targetHue);
      const extracted = hexToOklchHue(hex);
      const diff = Math.abs(((extracted - targetHue + 540) % 360) - 180);
      expect(diff).toBeLessThan(2);
    }
    expect(hexToOklchHue("#ffffff")).toBe(0);
    expect(() => hexToOklchHue("not-a-hex")).toThrow();
    expect(resolveToneHex(hexToOklchHue("#8f8df7"), -45, 0.92, 0.06)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("keeps the pastel band: constant lightness means similar luminance at every hue", () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const values = Array.from({ length: 12 }, (_, i) => lum(hueToHex(i * 30)));
    expect(BASE_LIGHTNESS).toBeGreaterThan(0.6);
    expect(BASE_CHROMA).toBeLessThan(0.2);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThan(0.45);
  });
});
