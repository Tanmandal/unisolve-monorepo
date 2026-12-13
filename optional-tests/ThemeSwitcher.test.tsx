// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const compile = vi.fn(async (hex: string) => `/*css for ${hex}*/:root[data-theme=custom]{--accent:${hex}}`);
const load = vi.fn(async () => class {});
vi.mock("@/lib/customTheme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/customTheme")>()),
  compileCustomTheme: (hex: string) => compile(hex),
  loadStylusCompiler: () => load(),
}));

import ThemeSwitcher from "./ThemeSwitcher";
import { STORAGE_KEYS } from "@/lib/themes";

const html = document.documentElement;
const open = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Themes" }));

beforeEach(() => {
  localStorage.clear();
  document.getElementById("dp-custom-theme")?.remove();
  html.setAttribute("data-theme", "lavender-haze");
  html.setAttribute("data-mode", "light");
  compile.mockClear();
  load.mockClear();
});
afterEach(cleanup);

describe("ThemeSwitcher", () => {
  it("shows 7 presets + a Custom circle, and no Blueberry Milk", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitcher />);
    await open(user);
    expect(screen.getAllByRole("button", { pressed: false }).length + screen.getAllByRole("button", { pressed: true }).length).toBe(8);
    expect(screen.getByRole("button", { name: "Custom" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Blueberry Milk" })).toBeNull();
  });

  it("opens the editor in place of the grid, starts the download on click, and applies nothing until Confirm", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitcher />);
    await open(user);
    await user.click(screen.getByRole("button", { name: "Custom" }));
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Sea Glass" })).toBeNull(); // grid hidden
    expect(screen.getByRole("slider", { name: "Base colour" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(html.getAttribute("data-theme")).toBe("lavender-haze");
    expect(compile).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toBeNull();
  });

  it("Cancel leaves everything as it was, and writes nothing", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitcher />);
    await open(user);
    await user.click(screen.getByRole("button", { name: "Custom" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Sea Glass" })).toBeTruthy();
    expect(html.getAttribute("data-theme")).toBe("lavender-haze");
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toBeNull();
    expect(compile).not.toHaveBeenCalled();
  });

  it("Confirm compiles once, saves the CSS separately, injects it and selects the custom theme", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitcher />);
    await open(user);
    await user.click(screen.getByRole("button", { name: "Custom" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(html.getAttribute("data-theme")).toBe("custom"));
    expect(compile).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toContain("data-theme=custom");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.customMeta)!).hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(document.getElementById("dp-custom-theme")?.textContent).toContain("data-theme=custom");
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBe("custom");
    expect(screen.getByRole("button", { name: "Custom" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the saved custom theme after choosing a preset, and restores it (and its slider position) on click", async () => {
    localStorage.setItem(STORAGE_KEYS.customCss, ":root[data-theme=custom]{--accent:#123456}");
    localStorage.setItem(STORAGE_KEYS.customMeta, JSON.stringify({ hex: "#123456", hue: 42 }));
    const user = userEvent.setup();
    render(<ThemeSwitcher />);
    await open(user);
    await user.click(screen.getByRole("button", { name: "Sea Glass" }));
    expect(html.getAttribute("data-theme")).toBe("sea-glass");
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toContain("#123456"); // untouched
    await user.click(screen.getByRole("button", { name: "Custom" }));
    expect(html.getAttribute("data-theme")).toBe("custom"); // loaded onto the site
    expect((screen.getByRole("slider", { name: "Base colour" }) as HTMLInputElement).value).toBe("42");
    expect(compile).not.toHaveBeenCalled(); // no recompile just to look at it
    await user.click(screen.getByRole("button", { name: "Cancel" })); // and Cancel puts the previous theme back
    expect(html.getAttribute("data-theme")).toBe("sea-glass");
  });

  it("theme and dark/light mode are independent", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitcher />);
    await user.click(screen.getByRole("switch", { name: "Dark mode" }));
    expect(html.getAttribute("data-mode")).toBe("dark");
    await open(user);
    await user.click(screen.getByRole("button", { name: "Peach Fizz" }));
    expect(html.getAttribute("data-theme")).toBe("peach-fizz");
    expect(html.getAttribute("data-mode")).toBe("dark"); // theme change kept dark
    await user.click(screen.getByRole("switch", { name: "Dark mode" }));
    expect(html.getAttribute("data-mode")).toBe("light");
    expect(html.getAttribute("data-theme")).toBe("peach-fizz"); // mode change kept theme
    expect(localStorage.getItem(STORAGE_KEYS.mode)).toBe("light");
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBe("peach-fizz");
  });

  it("shows an error and stays in the editor if compiling fails", async () => {
    compile.mockRejectedValueOnce(new Error("boom"));
    const user = userEvent.setup();
    render(<ThemeSwitcher />);
    await open(user);
    await user.click(screen.getByRole("button", { name: "Custom" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect((await screen.findByRole("alert")).textContent).toBe("boom");
    expect(localStorage.getItem(STORAGE_KEYS.customCss)).toBeNull();
    expect(html.getAttribute("data-theme")).toBe("lavender-haze");
  });
});
