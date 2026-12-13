"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import ModeToggle from "@/components/ModeToggle";
import {
  applyCustomCss,
  compileCustomTheme,
  loadStylusCompiler,
  readCustomTheme,
  saveCustomTheme,
  type CustomThemeMeta,
} from "@/lib/customTheme";
import { hueToHex } from "@/lib/oklch";
import {
  CUSTOM_THEME_ID,
  CUSTOM_THEME_NAME,
  DEFAULT_THEME,
  STORAGE_KEYS,
  THEMES,
  isPresetThemeId,
  type ThemeId,
} from "@/lib/themes";

type View = "themes" | "custom";
type CompilerState = "idle" | "loading" | "ready" | "compiling" | "error";

const DEFAULT_HUE = 300;

function setThemeAttribute(id: ThemeId) {
  document.documentElement.setAttribute("data-theme", id);
}

function persistTheme(id: ThemeId) {
  try {
    localStorage.setItem(STORAGE_KEYS.theme, id);
  } catch {
    // Storage unavailable: the theme still applies for this visit.
  }
}

/**
 * Fixed top-right controls: the dark/light switch and the "Themes" popover.
 * The popover has two views of identical size: the swatch grid and the custom-colour editor.
 * Theme and mode are independent (data-theme / data-mode on <html>, separate storage keys).
 * The custom theme is only compiled and saved on Confirm; Cancel restores the previous theme.
 */
export default function ThemeSwitcher() {
  const popoverId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const previousThemeRef = useRef<ThemeId>(DEFAULT_THEME);

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("themes");
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const [saved, setSaved] = useState<CustomThemeMeta | null>(null);
  const [hue, setHue] = useState(DEFAULT_HUE);
  const [compiler, setCompiler] = useState<CompilerState>("idle");
  const [error, setError] = useState<string | null>(null);

  // Pick up what the pre-paint script applied, and the saved custom colour (if any).
  useEffect(() => {
    const applied = document.documentElement.getAttribute("data-theme");
    if (applied === CUSTOM_THEME_ID || isPresetThemeId(applied)) setTheme(applied);
    setSaved(readCustomTheme()?.meta ?? null);
  }, []);

  const closeAll = useCallback(
    (restore: boolean) => {
      if (restore && view === "custom") {
        setThemeAttribute(previousThemeRef.current);
        setTheme(previousThemeRef.current);
      }
      setView("themes");
      setError(null);
      setOpen(false);
    },
    [view],
  );

  const cancelEditor = useCallback(() => {
    setThemeAttribute(previousThemeRef.current);
    setTheme(previousThemeRef.current);
    setView("themes");
    setError(null);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) closeAll(true);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (view === "custom") cancelEditor();
      else {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, view, closeAll, cancelEditor]);

  const choosePreset = (id: ThemeId) => {
    setThemeAttribute(id);
    setTheme(id);
    persistTheme(id); // the saved custom theme is left untouched
  };

  const openEditor = () => {
    previousThemeRef.current = theme;
    setError(null);

    // The moment the custom circle is clicked: start downloading (or load from cache) the compiler.
    setCompiler("loading");
    loadStylusCompiler().then(
      () => setCompiler("ready"),
      (reason: unknown) => {
        setCompiler("error");
        setError(reason instanceof Error ? reason.message : "Could not load the Stylus compiler.");
      },
    );

    // A previously confirmed custom theme is loaded onto the site and shown on the slider.
    const stored = readCustomTheme();
    if (stored) {
      applyCustomCss(stored.css);
      setThemeAttribute(CUSTOM_THEME_ID);
      setTheme(CUSTOM_THEME_ID);
      setHue(stored.meta.hue);
    } else {
      setHue(DEFAULT_HUE);
    }
    setView("custom");
  };

  const confirmCustom = async () => {
    const hex = hueToHex(hue);
    setError(null);
    setCompiler("compiling");
    try {
      const css = await compileCustomTheme(hex);
      const meta = { hex, hue };
      saveCustomTheme(css, meta); // overwrites the previous custom theme
      applyCustomCss(css);
      setThemeAttribute(CUSTOM_THEME_ID);
      persistTheme(CUSTOM_THEME_ID);
      setTheme(CUSTOM_THEME_ID);
      setSaved(meta);
      setCompiler("ready");
      setView("themes");
    } catch (reason) {
      setCompiler("error");
      setError(reason instanceof Error ? reason.message : "Could not build your theme.");
    }
  };

  const currentName =
    theme === CUSTOM_THEME_ID
      ? CUSTOM_THEME_NAME
      : (THEMES.find((entry) => entry.id === theme)?.name ?? THEMES[0].name);

  const draftHex = hueToHex(hue);
  const busy = compiler === "loading" || compiler === "compiling";
  const confirmLabel = compiler === "loading" ? "Loading…" : compiler === "compiling" ? "Compiling…" : "Confirm";
  const hint =
    compiler === "loading"
      ? "Downloading the Stylus compiler (first time only)…"
      : "Nothing changes until you press Confirm.";

  return (
    // rootRef spans both controls, so using the dark/light switch never counts as an outside click.
    <div className="theme-controls" ref={rootRef}>
      <ModeToggle />
      <div className="theme-switcher">
        <button
          ref={buttonRef}
          type="button"
          className="theme-switcher__button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
          onClick={() => (open ? closeAll(true) : setOpen(true))}
        >
          <span className="theme-switcher__dot" aria-hidden="true" />
          Themes
        </button>

        {open ? (
          <div
            className="theme-switcher__popover"
            id={popoverId}
            role="dialog"
            aria-label={view === "custom" ? "Create a custom theme" : "Choose a theme"}
          >
            {view === "themes" ? (
              <>
                <h2 className="theme-switcher__title">Pick a vibe</h2>
                <p className="theme-switcher__current">Now: {currentName}</p>
                <div className="theme-switcher__grid">
                  {THEMES.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className="theme-swatch"
                      data-theme={entry.id}
                      aria-pressed={entry.id === theme}
                      aria-label={entry.name}
                      onClick={() => choosePreset(entry.id)}
                    >
                      <span className="theme-swatch__dot" aria-hidden="true" />
                      {entry.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="theme-swatch theme-swatch--custom"
                    data-saved={saved ? "" : undefined}
                    style={saved ? ({ "--swatch": saved.hex } as CSSProperties) : undefined}
                    aria-pressed={theme === CUSTOM_THEME_ID}
                    aria-label={CUSTOM_THEME_NAME}
                    onClick={openEditor}
                  >
                    <span className="theme-swatch__dot" aria-hidden="true" />
                    {CUSTOM_THEME_NAME}
                  </button>
                </div>
              </>
            ) : (
              <div className="theme-editor">
                <h2 className="theme-switcher__title">Make it yours</h2>
                <p className="theme-switcher__current">Slide to choose your base colour</p>
                <div
                  className="theme-preview"
                  style={{ "--swatch": draftHex } as CSSProperties}
                  aria-live="polite"
                >
                  {draftHex}
                </div>
                <input
                  className="theme-slider"
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  value={hue}
                  aria-label="Base colour"
                  onChange={(event) => setHue(Number(event.target.value))}
                />
                {error ? (
                  <p className="theme-editor__error" role="alert">
                    {error}
                  </p>
                ) : (
                  <p className="theme-editor__hint">{hint}</p>
                )}
                <div className="theme-editor__footer">
                  <button type="button" className="theme-btn theme-btn--cancel" onClick={cancelEditor}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="theme-btn theme-btn--confirm"
                    disabled={busy}
                    onClick={confirmCustom}
                  >
                    {confirmLabel}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
