// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const compile = vi.fn((hex: string, hue?: number) => {
  void hue;
  return `/*css for ${hex}*/:root[data-theme=custom]{--accent:${hex}}`;
});
vi.mock("@/lib/customTheme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/customTheme")>()),
  compileCustomTheme: (hex: string, hue?: number) => compile(hex, hue),
}));

import ThemeSwitcher from "./ThemeSwitcher";
import { STORAGE_KEYS } from "@/lib/themes";

const html = document.documentElement;
const open = () => fireEvent.click(screen.getByRole("button", { name: "Themes" }));

beforeEach(() => {
  localStorage.clear();
  document.getElementById("dp-custom-theme")?.remove();
  html.setAttribute("data-theme", "lavender-haze");
  html.setAttribute("data-mode", "light");
  compile.mockClear();
});
afterEach(cleanup);

describe("ThemeSwitcher", () => {
  it("shows 7 presets + a Custom circle, and no Blueberry Milk", () => {
    render(<ThemeSwitcher />);
    open();
    expect(
      screen.getAllByRole("button", { pressed: false }).length +
        screen.getAllByRole("button", { pressed: true }).length,
    ).toBe(8);
    expect(screen.getByRole("button", { name: "Custom" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Blueberry Milk" })).toBeNull();
  });

  it("opens the editor in place of the grid and applies nothing until Confirm", () => {
    render(<ThemeSwitcher />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    expect(screen.queryByRole("button", { name: "Sea Glass" })).toBeNull(); // grid hidden
    expect(screen.getByRole("slider", { name: "Base colour" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(html.getAttribute("data-theme")).toBe("lavender-haze");
    expect(compile).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toBeNull();
  });

  it("Cancel leaves everything as it was, and writes nothing", () => {
    render(<ThemeSwitcher />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Sea Glass" })).toBeTruthy();
    expect(html.getAttribute("data-theme")).toBe("lavender-haze");
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toBeNull();
    expect(compile).not.toHaveBeenCalled();
  });

  it("Confirm generates once, saves the CSS separately, injects it and selects the custom theme", () => {
    render(<ThemeSwitcher />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    const confirm = screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    expect(html.getAttribute("data-theme")).toBe("custom");
    expect(compile).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toContain("data-theme=custom");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.customMeta)!).hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(document.getElementById("dp-custom-theme")?.textContent).toContain("data-theme=custom");
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBe("custom");
    expect(screen.getByRole("button", { name: "Custom" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the saved custom theme after choosing a preset, and restores it (and its slider position) on click", () => {
    localStorage.setItem(STORAGE_KEYS.customCss, ":root[data-theme=custom]{--accent:#123456}");
    localStorage.setItem(STORAGE_KEYS.customMeta, JSON.stringify({ hex: "#123456", hue: 42 }));
    render(<ThemeSwitcher />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Sea Glass" }));
    expect(html.getAttribute("data-theme")).toBe("sea-glass");
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toContain("#123456"); // untouched
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    expect(html.getAttribute("data-theme")).toBe("custom"); // loaded onto the site
    expect((screen.getByRole("slider", { name: "Base colour" }) as HTMLInputElement).value).toBe("42");
    expect(compile).not.toHaveBeenCalled(); // no recompile just to look at it
    fireEvent.click(screen.getByRole("button", { name: "Cancel" })); // and Cancel puts the previous theme back
    expect(html.getAttribute("data-theme")).toBe("sea-glass");
  });

  it("theme and dark/light mode are independent", () => {
    render(<ThemeSwitcher />);
    fireEvent.click(screen.getByRole("switch", { name: "Dark mode" }));
    expect(html.getAttribute("data-mode")).toBe("dark");
    open();
    fireEvent.click(screen.getByRole("button", { name: "Peach Fizz" }));
    expect(html.getAttribute("data-theme")).toBe("peach-fizz");
    expect(html.getAttribute("data-mode")).toBe("dark"); // theme change kept dark
    fireEvent.click(screen.getByRole("switch", { name: "Dark mode" }));
    expect(html.getAttribute("data-mode")).toBe("light");
    expect(html.getAttribute("data-theme")).toBe("peach-fizz"); // mode change kept theme
    expect(localStorage.getItem(STORAGE_KEYS.mode)).toBe("light");
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBe("peach-fizz");
  });

  it("shows an error and stays in the editor if generating fails", () => {
    compile.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    render(<ThemeSwitcher />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(screen.getByRole("alert").textContent).toBe("boom");
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toBeNull();
    expect(html.getAttribute("data-theme")).toBe("lavender-haze");
  });
});
