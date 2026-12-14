import { isAcceptedStatus } from "./derived-stats";
import type { PlatformData } from "./types";

/**
 * Language and topic counts rebuilt from `recent_submissions`, for platforms whose own
 * `language_stats` / `topic_stats` came back empty. A field is null when the platform already
 * supplied that data (it is never overridden) or when the submissions give nothing to build it from.
 */
export interface FallbackAnalytics {
  languages: Record<string, number> | null;
  topics: Record<string, number> | null;
}

function isEmpty(stats: Record<string, number> | null | undefined): boolean {
  return !stats || Object.keys(stats).length === 0;
}

/** Finds the solved problem a submission belongs to: by id, then by URL, then by title. */
function solvedLookup(snapshot: PlatformData) {
  const byId = new Map<string, string[]>();
  const byUrl = new Map<string, string[]>();
  const byTitle = new Map<string, string[]>();

  for (const problem of snapshot.solved_problems ?? []) {
    const topics = problem.topics ?? [];
    if (topics.length === 0) continue;
    if (problem.problem_id) byId.set(problem.problem_id, topics);
    if (problem.problem_url) byUrl.set(problem.problem_url, topics);
    if (problem.title) byTitle.set(problem.title.trim().toLowerCase(), topics);
  }

  return (submission: PlatformData["recent_submissions"][number]): string[] | undefined =>
    (submission.problem_id ? byId.get(submission.problem_id) : undefined) ??
    (submission.problem_url ? byUrl.get(submission.problem_url) : undefined) ??
    byTitle.get(submission.problem_title.trim().toLowerCase());
}

/**
 * Languages count every recent submission (accepted or not). Topics count only successful
 * submissions, once per problem, using the topics listed on the matching solved problem.
 */
export function deriveFallbackAnalytics(snapshot: PlatformData): FallbackAnalytics {
  const submissions = snapshot.recent_submissions ?? [];
  let languages: Record<string, number> | null = null;
  let topics: Record<string, number> | null = null;

  if (isEmpty(snapshot.statistics.language_stats)) {
    const counts: Record<string, number> = {};
    for (const submission of submissions) {
      const language = submission.language?.trim();
      if (language) counts[language] = (counts[language] ?? 0) + 1;
    }
    if (Object.keys(counts).length > 0) languages = counts;
  }

  if (isEmpty(snapshot.statistics.topic_stats)) {
    const topicsOf = solvedLookup(snapshot);
    const seen = new Set<string>();
    const counts: Record<string, number> = {};

    for (const submission of submissions) {
      if (!isAcceptedStatus(submission.status)) continue;
      const problemKey =
        submission.problem_id ?? submission.problem_url ?? submission.problem_title.trim().toLowerCase();
      if (seen.has(problemKey)) continue;
      seen.add(problemKey);

      for (const topic of new Set(topicsOf(submission) ?? [])) {
        if (topic.trim() !== "") counts[topic] = (counts[topic] ?? 0) + 1;
      }
    }
    if (Object.keys(counts).length > 0) topics = counts;
  }

  return { languages, topics };
}

/**
 * The snapshot with any missing language/topic stats filled in. Returns the same object when
 * nothing needed filling. The stored snapshot is never changed.
 */
export function withFallbackAnalytics(
  snapshot: PlatformData,
  fallback: FallbackAnalytics,
): PlatformData {
  if (!fallback.languages && !fallback.topics) return snapshot;
  return {
    ...snapshot,
    statistics: {
      ...snapshot.statistics,
      language_stats: fallback.languages ?? snapshot.statistics.language_stats,
      topic_stats: fallback.topics ?? snapshot.statistics.topic_stats,
    },
  };
}
