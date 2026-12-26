"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PlatformData } from "./types";
import { canonicalTopic, languageFamily, type LabelNormalizer } from "./unified-analytics";

const GROUPING_BATCH_SIZE = 50;

function scheduleBackgroundStep(run: () => void): () => void {
  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(() => run(), { timeout: 50 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(run, 0);
  return () => clearTimeout(id);
}

/**
 * Runs a single independent background grouping loop outside the main render pass.
 * Initial renders receive raw values immediately; each completed chunk updates state
 * asynchronously so the UI progressively auto-updates without blocking rendering.
 */
function useAsyncGroupingLoop(
  rawKeys: string[],
  classify: LabelNormalizer,
  batchSize = GROUPING_BATCH_SIZE,
): {
  groupedMap: Record<string, string>;
  normalize: LabelNormalizer;
} {
  const [groupedMap, setGroupedMap] = useState<Record<string, string>>({});
  const resolvedRef = useRef<Record<string, string>>({});
  const keysSignature = rawKeys.join("\0");

  useEffect(() => {
    const pending = rawKeys.filter((key) => !(key in resolvedRef.current));
    if (pending.length === 0) return;

    let cancelled = false;
    let cursor = 0;
    let cancelStep: (() => void) | null = null;

    const runChunk = () => {
      if (cancelled) return;

      const end = Math.min(cursor + batchSize, pending.length);
      const chunk: Record<string, string> = {};
      for (let i = cursor; i < end; i++) {
        const raw = pending[i];
        chunk[raw] = classify(raw);
      }
      cursor = end;

      const nextResolved = { ...resolvedRef.current, ...chunk };
      resolvedRef.current = nextResolved;
      setGroupedMap(nextResolved);

      if (cursor < pending.length) {
        cancelStep = scheduleBackgroundStep(runChunk);
      }
    };

    cancelStep = scheduleBackgroundStep(runChunk);

    return () => {
      cancelled = true;
      cancelStep?.();
    };
    // keysSignature captures the exact set of raw keys across snapshots.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keysSignature, classify, batchSize]);

  const normalize = useCallback(
    (raw: string): string => groupedMap[raw] ?? raw.trim(),
    [groupedMap],
  );

  return { groupedMap, normalize };
}

export function collectRawTopics(snapshots: PlatformData[]): string[] {
  const seen = new Set<string>();
  for (const snapshot of snapshots) {
    for (const raw of Object.keys(snapshot.statistics?.topic_stats ?? {})) {
      if (raw.trim() !== "") seen.add(raw);
    }
    for (const problem of snapshot.solved_problems ?? []) {
      for (const raw of problem.topics ?? []) {
        if (raw.trim() !== "") seen.add(raw);
      }
    }
  }
  return [...seen].sort();
}

export function collectRawLanguages(snapshots: PlatformData[]): string[] {
  const seen = new Set<string>();
  for (const snapshot of snapshots) {
    for (const raw of Object.keys(snapshot.statistics?.language_stats ?? {})) {
      if (raw.trim() !== "") seen.add(raw);
    }
    for (const submission of snapshot.recent_submissions ?? []) {
      if (submission.language && submission.language.trim() !== "") {
        seen.add(submission.language);
      }
    }
  }
  return [...seen].sort();
}

/** Independent background loop #1: groups raw topic labels without blocking rendering. */
export function useBackgroundTopicGrouping(snapshots: PlatformData[], batchSize = GROUPING_BATCH_SIZE) {
  const rawTopics = useMemo(() => collectRawTopics(snapshots), [snapshots]);
  return useAsyncGroupingLoop(rawTopics, canonicalTopic, batchSize);
}

/** Independent background loop #2: groups raw language names without blocking rendering. */
export function useBackgroundLanguageGrouping(
  snapshots: PlatformData[],
  batchSize = GROUPING_BATCH_SIZE,
) {
  const rawLanguages = useMemo(() => collectRawLanguages(snapshots), [snapshots]);
  return useAsyncGroupingLoop(rawLanguages, languageFamily, batchSize);
}
