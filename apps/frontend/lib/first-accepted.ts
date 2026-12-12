import type { ActivityCalendar, PlatformData, Submission } from "./types";
import { NO_STATISTICS } from "./unified-calendar";

export interface FirstAcceptedView {
  /**
   * A pseudo-snapshot the submission calendar can draw: one accepted "submission" per problem,
   * dated at that problem's first known successful submission.
   */
  snapshot: PlatformData;

  /** Solved problems that have a usable first-solve time (these are the ones drawn). */
  known: number;

  /** All solved problems across the given platforms. */
  total: number;
}

/**
 * The days on which problems were solved for the first time, across the given platforms.
 *
 * Each solved problem counts once, on the UTC day of its first successful submission, no
 * matter how many times it was submitted or re-solved later. Problems without a known
 * first-solve time are left out (the caller can say how many, from `known` and `total`).
 * Returns null when no problem has a first-solve time.
 */
export function firstAcceptedView(snapshots: PlatformData[]): FirstAcceptedView | null {
  const counts: Record<string, number> = {};
  const submissions: Submission[] = [];
  let total = 0;

  for (const snapshot of snapshots) {
    for (const problem of snapshot.solved_problems) {
      total += 1;
      if (!problem.first_submitted_at) continue;
      const ms = Date.parse(problem.first_submitted_at);
      if (Number.isNaN(ms)) continue;

      const day = new Date(ms).toISOString().slice(0, 10);
      counts[day] = (counts[day] ?? 0) + 1;
      submissions.push({
        submission_id: `first:${snapshot.platform}:${problem.problem_id ?? problem.title}`,
        problem_id: problem.problem_id,
        problem_title: problem.title,
        problem_url: problem.problem_url,
        submitted_at: problem.first_submitted_at,
        status: "Accepted",
        language: null,
      });
    }
  }

  if (submissions.length === 0) return null;

  const activity: ActivityCalendar = {
    active_years: [...new Set(Object.keys(counts).map((day) => Number(day.slice(0, 4))))].sort(
      (a, b) => a - b,
    ),
    current_streak: null,
    total_active_days: Object.keys(counts).length,
    daily_counts: counts,
  };

  const first = snapshots[0];
  return {
    known: submissions.length,
    total,
    snapshot: {
      platform: "first-accepted",
      username: "all platforms",
      profile_url: null,
      fetched_at: first.fetched_at,
      statistics: NO_STATISTICS,
      solved_problems: [],
      recent_submissions: submissions,
      activity,
      metadata: first.metadata,
    },
  };
}
