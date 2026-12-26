"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import styles from "./ThemedSelect.module.css";

export interface ThemedSelectOption<T extends string> {
  value: T;
  label: string;
  keywords?: string[];
}

interface ThemedSelectProps<T extends string> {
  value: T;
  options: Array<ThemedSelectOption<T>>;
  onChange: (value: T) => void;

  /** Accessible name for the control (there is no visible text label inside it). */
  label: string;

  /** Adds a search box at the top of the list that filters the options as you type. */
  searchable?: boolean;
  searchPlaceholder?: string;

  /** How many options show before the list scrolls. Unlimited when not set. */
  maxVisible?: number;
}

/** Height of one option row in px; the scroll area is sized from it. Keep in sync with the CSS. */
const ROW_HEIGHT = 30;

/**
 * A dropdown drawn with the app's own look instead of the browser's native list, which
 * ignores the theme. Keyboard: Enter / Space / ArrowDown open it, arrows move, Enter picks,
 * Escape closes. Clicking outside closes it. With `searchable`, opening it focuses a search
 * box (type to filter; Space types a space instead of picking).
 */
export function ThemedSelect<T extends string>({
  value,
  options,
  onChange,
  label,
  searchable = false,
  searchPlaceholder = "Search…",
  maxVisible,
}: ThemedSelectProps<T>) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!searchable || needle === "") return options;
    return options.filter(
      (option) =>
        option.label.toLowerCase().includes(needle) ||
        option.keywords?.some((keyword) => keyword.toLowerCase().includes(needle)),
    );
  }, [options, query, searchable]);

  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  useEffect(() => {
    if (open && searchable) searchRef.current?.focus();
  }, [open, searchable]);

  // Keep the highlighted option in view when the list scrolls.
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${baseId}-option-${activeIndex}`)?.scrollIntoView?.({
      block: "nearest",
    });
  }, [open, activeIndex, baseId]);

  const openList = () => {
    setQuery("");
    setActiveIndex(selectedIndex);
    setOpen(true);
  };

  const closeList = (restoreFocus = false) => {
    setOpen(false);
    setQuery("");
    if (restoreFocus && searchable) triggerRef.current?.focus();
  };

  const pick = (index: number) => {
    const option = shown[index];
    if (option) onChange(option.value);
    closeList(true);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openList();
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((index) => Math.min(index + 1, shown.length - 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((index) => Math.max(index - 1, 0));
        break;
      case "Home":
        if (searchable) break; // moves the text cursor in the search box
        event.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        if (searchable) break;
        event.preventDefault();
        setActiveIndex(shown.length - 1);
        break;
      case "Enter":
        event.preventDefault();
        pick(activeIndex);
        break;
      case " ":
        if (searchable) break; // a space belongs to the search text
        event.preventDefault();
        pick(activeIndex);
        break;
      case "Escape":
        event.preventDefault();
        closeList(true);
        break;
      case "Tab":
        closeList();
        break;
    }
  };

  const scrollStyle =
    maxVisible !== undefined
      ? { maxHeight: `${(maxVisible + 0.5) * ROW_HEIGHT}px` } // half a row peeks out: "scroll for more"
      : undefined;

  const optionItems = shown.map((option, index) => {
    const selected = option.value === value;
    return (
      <li
        key={option.value}
        id={`${baseId}-option-${index}`}
        role="option"
        aria-selected={selected}
        className={[
          styles.option,
          index === activeIndex ? styles.optionActive : "",
          selected ? styles.optionSelected : "",
        ].join(" ")}
        onPointerEnter={() => setActiveIndex(index)}
        // mousedown keeps focus on the trigger/search box so the keyboard still works afterwards.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => pick(index)}
      >
        <span>{option.label}</span>
        {selected ? (
          <svg className={styles.check} viewBox="0 0 12 10" aria-hidden="true">
            <path d="M1.5 5.2 4.6 8.2 10.5 1.8" />
          </svg>
        ) : null}
      </li>
    );
  });

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        className={`${styles.trigger} ${open ? styles.triggerOpen : ""}`}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && !searchable ? `${baseId}-option-${activeIndex}` : undefined}
        onClick={() => (open ? closeList() : openList())}
        onKeyDown={onKeyDown}
      >
        <span>{options[selectedIndex]?.label}</span>
        <svg className={styles.chevron} viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1.5 1.5 6 6l4.5-4.5" />
        </svg>
      </button>

      {open && searchable ? (
        <div className={styles.list}>
          <input
            ref={searchRef}
            type="search"
            className={styles.search}
            placeholder={searchPlaceholder}
            aria-label={`Search ${label.toLowerCase()}`}
            aria-controls={listId}
            aria-activedescendant={
              shown.length > 0 ? `${baseId}-option-${activeIndex}` : undefined
            }
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onKeyDown}
          />
          <ul
            className={styles.scroll}
            id={listId}
            role="listbox"
            aria-label={label}
            style={scrollStyle}
          >
            {optionItems}
            {shown.length === 0 ? <li className={styles.none}>No matches</li> : null}
          </ul>
        </div>
      ) : null}

      {open && !searchable ? (
        <ul
          className={`${styles.list} ${maxVisible !== undefined ? styles.scroll : ""}`}
          id={listId}
          role="listbox"
          aria-label={label}
          style={scrollStyle}
        >
          {optionItems}
        </ul>
      ) : null}
    </div>
  );
}
