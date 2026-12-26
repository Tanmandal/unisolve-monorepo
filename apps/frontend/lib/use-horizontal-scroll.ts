"use client";

import { useCallback, useEffect, useState } from "react";

export interface HorizontalScrollEdges {
  scrollable: boolean;
  left: boolean;
  right: boolean;
}

interface UseHorizontalScrollOptions {
  /** Custom element tag name and inner shadow selector to observe after upgrade. */
  customElementTag?: string;
  shadowSelector?: string;
  /** Minimum pixel overflow before scroll affordances appear (avoids subpixel false positives). */
  threshold?: number;
  /** Re-measure when dynamic items inside the scroller change. */
  dependencyKey?: string | number;
}

const DEFAULT_THRESHOLD = 6;

/**
 * Tracks whether a horizontal scroll container overflows and which edges have hidden content,
 * returning smooth scroll helpers that respect prefers-reduced-motion.
 */
export function useHorizontalScroll(
  element: HTMLElement | null,
  {
    customElementTag,
    shadowSelector,
    threshold = DEFAULT_THRESHOLD,
    dependencyKey,
  }: UseHorizontalScrollOptions = {},
) {
  const [edges, setEdges] = useState<HorizontalScrollEdges>({
    scrollable: false,
    left: false,
    right: false,
  });

  const update = useCallback(() => {
    if (!element) {
      setEdges({ scrollable: false, left: false, right: false });
      return;
    }
    const { scrollLeft, scrollWidth, clientWidth } = element;
    const scrollable = scrollWidth - clientWidth > threshold;
    if (!scrollable && scrollLeft !== 0) element.scrollLeft = 0;
    const left = scrollable && scrollLeft > threshold;
    const right = scrollable && scrollLeft + clientWidth < scrollWidth - threshold;
    setEdges((prev) =>
      prev.scrollable === scrollable && prev.left === left && prev.right === right
        ? prev
        : { scrollable, left, right },
    );
  }, [element, threshold]);

  useEffect(() => {
    if (!element) return;
    update();
    element.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(update);
      observer.observe(element);
    }

    let cancelled = false;
    let rafId: number | null = null;
    if (customElementTag && typeof customElements !== "undefined") {
      void customElements.whenDefined(customElementTag).then(() => {
        if (cancelled) return;
        const inner = shadowSelector ? element.shadowRoot?.querySelector(shadowSelector) : null;
        if (observer && inner) observer.observe(inner);
        rafId = window.requestAnimationFrame(update);
      });
    } else {
      rafId = window.requestAnimationFrame(update);
    }

    void document.fonts?.ready.then(() => {
      if (!cancelled) update();
    });

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      element.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [element, update, customElementTag, shadowSelector, dependencyKey]);

  const scrollByDirection = useCallback(
    (direction: -1 | 1) => {
      if (!element) return;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollBy({
        left: direction * Math.max(140, Math.round(element.clientWidth * 0.65)),
        behavior: reducedMotion ? "auto" : "smooth",
      });
    },
    [element],
  );

  return { edges, scrollByDirection, update };
}
