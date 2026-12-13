import { describe, expect, it } from "vitest";
import { compileCustomTheme } from "./customTheme";

describe("custom theme generator", () => {
  it("generates concrete light and dark rules for one colour with its own selector", () => {
    const css = compileCustomTheme("#d96ac0", 330);
    expect(css).toContain(":root[data-theme=custom] {\n  --accent: #d96ac0;");
    expect(css).toContain(":root[data-theme=custom][data-mode=dark]");
    expect(css).toMatch(/--pastel-bg:\s*#[0-9a-f]{6};/);
    expect(css).toContain("--page: var(--pastel-bg);");
    expect(css).not.toContain("oklch(from");
    expect(css).not.toContain("lavender-haze"); // never mixes in the built-in themes
  });

  it("derives hue from the hex when no explicit hue is passed", () => {
    const css = compileCustomTheme("#8f8df7");
    expect(css).toContain("--accent: #8f8df7;");
    expect(css).toMatch(/--pastel-primary:\s*#[0-9a-f]{6};/);
  });

  it("rejects anything that is not a 6-digit hex", () => {
    expect(() => compileCustomTheme("red")).toThrow();
    expect(() => compileCustomTheme("#fff; } body { display:none")).toThrow();
  });
});
