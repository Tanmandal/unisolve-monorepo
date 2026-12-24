import { markDaysNormalized, normalizeDateKey, normalizePlatformDays } from "./day-matrix";
import type { ActivityCalendar, PlatformData, PlatformStatistics, Submission } from "./types";

export const NO_STATISTICS: PlatformStatistics = {
  total_solved: null,
  easy_solved: null,
  medium_solved: null,
  hard_solved: null,
  total_submissions: null,
  accepted_submissions: null,
  language_stats: {},
  topic_stats: {},
  contest: null,
};

/**
 * Combines every platform's activity into one pseudo-snapshot, so the same calendar that
 * draws a single platform can draw all of them together.
 *
 * Daily volumes are added up per UTC day, and the submissions are pooled. The calendar only
 * reports a day's pass/fail split when the pooled submissions account for every submission
 * counted that day, so a platform that reports volume only keeps a day "volume only"
 * instead of showing a made-up pass rate.
 *
 * Returns null when no platform has any activity.
 */
export function mergeActivity(snapshots: PlatformData[]): PlatformData | null {
  const counts: Record<string, number> = {};
  const submissions: Submission[] = [];

  for (const snapshot of snapshots) {
    // Normalize each platform's midnight-shifted days on its own snapshot first; different
    // platforms can bucket days in different timezones, so they must not borrow from each other.
    const normalized = normalizePlatformDays(snapshot);
    for (const [raw, count] of Object.entries(normalized.activity?.daily_counts ?? {})) {
      const key = normalizeDateKey(raw);
      if (count > 0 && key) counts[key] = (counts[key] ?? 0) + count;
    }
    submissions.push(...normalized.recent_submissions);
  }

  if (Object.keys(counts).length === 0 && submissions.length === 0) return null;

  const activity: ActivityCalendar = {
    active_years: [...new Set(Object.keys(counts).map((day) => Number(day.slice(0, 4))))].sort(
      (a, b) => a - b,
    ),
    current_streak: null,
    total_active_days: Object.keys(counts).length,
    daily_counts: counts,
  };

  const first = snapshots[0];
  return markDaysNormalized({
    platform: "unified",
    username: "all platforms",
    profile_url: null,
    fetched_at: first.fetched_at,
    statistics: NO_STATISTICS,
    solved_problems: [],
    recent_submissions: submissions,
    activity,
    metadata: first.metadata,
  });
}
