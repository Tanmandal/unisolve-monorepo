import { describe, expect, it } from "vitest";
import { buildDayMatrix } from "./day-matrix";
import { mergeActivity } from "./unified-calendar";
import type { PlatformData, Submission } from "./types";

function platform(
  name: string,
  dailyCounts: Record<string, number> | null,
  submissions: Submission[] = [],
): PlatformData {
  return {
    platform: name,
    username: "user",
    profile_url: null,
    fetched_at: "2026-12-10T00:00:00Z",
    statistics: {
      total_solved: null,
      easy_solved: null,
      medium_solved: null,
      hard_solved: null,
      total_submissions: null,
      accepted_submissions: null,
      language_stats: {},
      topic_stats: {},
      contest: null,
    },
    solved_problems: [],
    recent_submissions: submissions,
    activity: dailyCounts
      ? { active_years: [], current_streak: null, total_active_days: null, daily_counts: dailyCounts }
      : null,
    metadata: {
      auth_status: "not_required",
      solved_problems_status: "complete",
      solved_problems_expected: null,
      failed_sections: [],
      warnings: [],
      is_complete: true,
    },
  };
}

function submission(id: string, at: string, status: string): Submission {
  return {
    submission_id: id,
    problem_id: null,
    problem_title: "P",
    problem_url: null,
    submitted_at: at,
    status,
    language: null,
  };
}

describe("mergeActivity", () => {
  it("adds up each day's volume across platforms", () => {
    const merged = mergeActivity([
      platform("leetcode", { "2026-12-01": 2, "2026-12-02": 1 }),
      platform("codeforces", { "2026-12-01": 3, "2026-11-30T10:00:00Z": 4 }),
    ]);
    expect(merged?.activity?.daily_counts).toEqual({
      "2026-12-01": 5,
      "2026-12-02": 1,
      "2026-11-30": 4,
    });
    expect(merged?.activity?.total_active_days).toBe(3);
  });

  it("ignores zero counts and malformed dates", () => {
    const merged = mergeActivity([
      platform("a", {
        "2026-12-01": 0,
        "2026-13-01": 5,
        "2026-02-30": 4,
        nope: 5,
        "2026-12-02": 1,
      }),
    ]);
    expect(merged?.activity?.daily_counts).toEqual({ "2026-12-02": 1 });
  });

  it("pools submissions, and works for platforms with no calendar", () => {
    const merged = mergeActivity([
      platform("cses", null),
      platform("codeforces", null, [submission("1", "2026-12-05T10:00:00Z", "Accepted")]),
    ]);
    expect(merged?.recent_submissions).toHaveLength(1);
    expect(merged?.activity?.daily_counts).toEqual({});
  });

  it("returns null when nothing has any activity", () => {
    expect(mergeActivity([])).toBeNull();
    expect(mergeActivity([platform("a", null), platform("b", {})])).toBeNull();
  });

  it("feeds the day matrix, keeping the pass/fail split unknown when a platform reports volume only", () => {
    const merged = mergeActivity([
      platform("leetcode", { "2026-12-01": 2 }), // volume only
      platform("codeforces", { "2026-12-01": 1 }, [
        submission("1", "2026-12-01T09:00:00Z", "Accepted"),
      ]),
    ]);
    const matrix = buildDayMatrix(merged!, Date.parse("2026-12-10T00:00:00Z"));
    expect(matrix.days).toHaveLength(1);
    expect(matrix.days[0].total).toBe(3);
    expect(matrix.days[0].splitKnown).toBe(false);
  });

  it("reconciles midnight-shifted days per platform and never borrows verdicts across platforms", () => {
    const merged = mergeActivity([
      // Code360-shaped platform: IST calendar day 24, UTC submissions on the 23rd.
      platform("code360", { "2026-12-23": 1, "2026-12-24": 1 }, [
        submission("a", "2026-12-23T10:00:00Z", "Accepted"),
        submission("b", "2026-12-23T20:00:00Z", "Accepted"),
      ]),
      // Another platform with volume on the 24th only, no submissions of its own.
      platform("leetcode", { "2026-12-24": 2 }),
    ]);

    expect(merged?.activity?.daily_counts).toEqual({ "2026-12-23": 1, "2026-12-24": 3 });
    const movedOnto24th = merged!.recent_submissions.filter((sub) =>
      sub.submitted_at?.startsWith("2026-12-24"),
    );
    expect(movedOnto24th).toHaveLength(1);
    const matrix = buildDayMatrix(merged!, Date.parse("2026-12-10T00:00:00Z"));
    const cells = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    // The 24th has volume-only data from LeetCode too, so its split stays unknown rather
    // than borrowing LeetCode's volume against Code360's verdicts.
    expect(cells["2026-12-24"]).toMatchObject({ total: 3, splitKnown: false });
    expect(cells["2026-12-23"]).toMatchObject({ total: 1, splitKnown: true, accepted: 1 });
  });
});
