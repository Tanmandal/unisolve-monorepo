"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import styles from "./ThemedSelect.module.css";

export interface ThemedSelectOption<T extends string> {
  value: T;
  label: string;
}

interface ThemedSelectProps<T extends string> {
  value: T;
  options: Array<ThemedSelectOption<T>>;
  onChange: (value: T) => void;

  /** Accessible name for the control (there is no visible text label inside it). */
  label: string;
}

/**
 * A dropdown drawn with the app's own look instead of the browser's native list, which
 * ignores the theme. Keyboard: Enter / Space / ArrowDown open it, arrows move, Enter picks,
 * Escape closes. Clicking outside closes it.
 */
export function ThemedSelect<T extends string>({
  value,
  options,
  onChange,
  label,
}: ThemedSelectProps<T>) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const openList = () => {
    setActiveIndex(selectedIndex);
    setOpen(true);
  };

  const pick = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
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
        setActiveIndex((index) => Math.min(index + 1, options.length - 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((index) => Math.max(index - 1, 0));
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        pick(activeIndex);
        break;
      case "Escape":
        event.preventDefault();
        setOpen(false);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        type="button"
        role="combobox"
        className={`${styles.trigger} ${open ? styles.triggerOpen : ""}`}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${baseId}-option-${activeIndex}` : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
      >
        <span>{options[selectedIndex]?.label}</span>
        <svg className={styles.chevron} viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1.5 1.5 6 6l4.5-4.5" />
        </svg>
      </button>

      {open ? (
        <ul className={styles.list} id={listId} role="listbox" aria-label={label}>
          {options.map((option, index) => {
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
                // mousedown keeps focus on the trigger so the keyboard still works afterwards.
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
          })}
        </ul>
      ) : null}
    </div>
  );
}
