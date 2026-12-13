"use client";

import { useEffect, useState } from "react";
import { STORAGE_KEYS, isMode, type Mode } from "@/lib/themes";

/**
 * Pill-style dark/light switch. Independent of the colour theme: it only touches
 * <html data-mode> and its own storage key. Styling lives in styles/ui.styl.
 */
export default function ModeToggle() {
  const [mode, setMode] = useState<Mode>("light");

  // Pick up whatever the pre-paint script applied.
  useEffect(() => {
    const applied = document.documentElement.getAttribute("data-mode");
    if (isMode(applied)) setMode(applied);
  }, []);

  const toggle = () => {
    const next: Mode = mode === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-mode", next);
    setMode(next);
    try {
      localStorage.setItem(STORAGE_KEYS.mode, next);
    } catch {
      // Storage unavailable: the mode still applies for this visit.
    }
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={mode === "dark"}
      aria-label="Dark mode"
      title={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="mode-toggle"
      onClick={toggle}
    >
      <span className="mode-toggle__thumb" aria-hidden="true" />
      <svg className="mode-toggle__icon mode-toggle__icon--sun" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.2" fill="currentColor" />
        <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
        </g>
      </svg>
      <svg className="mode-toggle__icon mode-toggle__icon--moon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.6 8.6 0 1 0 11.1 11.1Z" fill="currentColor" />
      </svg>
    </button>
  );
}
