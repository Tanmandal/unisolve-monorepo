import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STYLUS_BUNDLE_SRI, STYLUS_BUNDLE_URL, buildCustomSource } from "./customTheme";

const palette = readFileSync(fileURLToPath(new URL("../styles/palette.styl", import.meta.url)), "utf8");

// `stylus` ships no type declarations, so load it untyped with the one call we use.
type Stylus = (source: string) => { render(done: (error: Error | null, css: string) => void): void };
const stylus = createRequire(import.meta.url)("stylus") as Stylus;

function compile(source: string): string {
  let css = "";
  stylus(source).render((error, out) => {
    if (error) throw error;
    css = out;
  });
  return css;
}

describe("custom theme source", () => {
  it("compiles the shared palette for one colour, in light and dark, with its own selector", () => {
    const css = compile(buildCustomSource("#d96ac0", palette));
    expect(css).toContain(":root[data-theme=custom] {\n  --accent: #d96ac0;");
    expect(css).toContain(":root[data-theme=custom][data-mode=dark]");
    expect(css).toContain("--pastel-bg: oklch(from var(--accent)");
    expect(css).not.toContain("lavender-haze"); // never mixes in the built-in themes
  });

  it("rejects anything that is not a 6-digit hex (the value goes into Stylus source)", () => {
    expect(() => buildCustomSource("red", palette)).toThrow();
    expect(() => buildCustomSource("#fff; } body { display:none", palette)).toThrow();
  });

  it("pins the compiler to an exact version with an integrity hash", () => {
    expect(STYLUS_BUNDLE_URL).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/npm\/stylus-lang-bundle@\d+\.\d+\.\d+\//);
    expect(STYLUS_BUNDLE_SRI).toMatch(/^sha384-[A-Za-z0-9+/]{64}$/);
  });
});
