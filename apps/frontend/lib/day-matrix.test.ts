import { describe, expect, it } from "vitest";
import { buildDayMatrix, normalizePlatformDays } from "./day-matrix";
import type { PlatformData, Submission } from "./types";

const NOW = Date.parse("2026-12-10T12:00:00Z");

function submission(id: string, at: string | null, status: string): Submission {
  return {
    submission_id: id,
    problem_id: null,
    problem_title: `Problem ${id}`,
    problem_url: null,
    submitted_at: at,
    status,
    language: null,
  };
}

function snapshot(overrides: {
  daily?: Record<string, number> | null;
  submissions?: Submission[];
}): PlatformData {
  return {
    platform: "test",
    username: "tester",
    profile_url: null,
    fetched_at: "2026-12-10T12:00:00Z",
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
    recent_submissions: overrides.submissions ?? [],
    activity:
      overrides.daily === null || overrides.daily === undefined
        ? null
        : {
            active_years: [],
            current_streak: null,
            total_active_days: null,
            daily_counts: overrides.daily,
          },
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

describe("buildDayMatrix", () => {
  it("uses calendar volume and leaves the split unknown without submissions", () => {
    const matrix = buildDayMatrix(snapshot({ daily: { "2026-03-01": 4, "2026-03-02": 0 } }), NOW);

    expect(matrix.source).toBe("calendar");
    expect(matrix.days).toHaveLength(1);
    expect(matrix.days[0]).toMatchObject({
      date: "2026-03-01",
      total: 4,
      accepted: null,
      failed: null,
      splitKnown: false,
    });
    expect(matrix.splitDays).toBe(0);
  });

  it("reports a split only when the submission list covers the whole day", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-12-08": 5, "2026-12-09": 2 },
        submissions: [
          submission("1", "2026-12-09T10:00:00Z", "Accepted"),
          submission("2", "2026-12-09T09:00:00Z", "Wrong Answer"),
          // Only 1 of the 5 submissions on the 8th is visible: not enough to split.
          submission("3", "2026-12-08T23:00:00Z", "Accepted"),
        ],
      }),
      NOW,
    );

    const [eighth, ninth] = matrix.days;
    expect(eighth).toMatchObject({ date: "2026-12-08", total: 5, splitKnown: false, accepted: null });
    expect(ninth).toMatchObject({
      date: "2026-12-09",
      total: 2,
      splitKnown: true,
      accepted: 1,
      failed: 1,
    });
    expect(matrix.splitDays).toBe(1);
  });

  it("falls back to submission timestamps when there is no calendar", () => {
    const matrix = buildDayMatrix(
      snapshot({
        submissions: [
          submission("1", "2026-12-01T10:00:00Z", "Accepted"),
          submission("2", "2026-12-01T11:00:00Z", "Time Limit Exceeded"),
        ],
      }),
      NOW,
    );

    expect(matrix.source).toBe("submissions");
    expect(matrix.days).toEqual([
      expect.objectContaining({ date: "2026-12-01", total: 2, accepted: 1, failed: 1, splitKnown: true }),
    ]);
  });

  it("trusts the submission list when it shows more than the calendar counted", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-12-01": 1 },
        submissions: [
          submission("1", "2026-12-01T10:00:00Z", "Accepted"),
          submission("2", "2026-12-01T11:00:00Z", "Accepted"),
        ],
      }),
      NOW,
    );

    expect(matrix.days[0]).toMatchObject({ total: 2, accepted: 2, failed: 0, splitKnown: true });
  });

  it("flags the streak head and the peak day", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-12-01": 9, "2026-12-08": 1, "2026-12-09": 2, "2026-12-10": 3 },
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-12-10"].isStreakHead).toBe(true);
    expect(byDate["2026-12-09"].isStreakHead).toBe(false);
    expect(byDate["2026-12-01"].isPeak).toBe(true);
    expect(matrix.maxTotal).toBe(9);
  });

  it("does not flag a one-day streak or a flat history", () => {
    const matrix = buildDayMatrix(snapshot({ daily: { "2026-12-10": 1, "2026-11-01": 1 } }), NOW);

    expect(matrix.days.some((day) => day.isStreakHead)).toBe(false);
    expect(matrix.days.some((day) => day.isPeak)).toBe(false);
  });

  it("lists the years that have activity", () => {
    const matrix = buildDayMatrix(
      snapshot({ daily: { "2024-05-05": 1, "2026-01-02": 3, "2026-02-02": 1 } }),
      NOW,
    );

    expect(matrix.years).toEqual([2024, 2026]);
  });

  it("moves orphan verdicts forward into a day that has volume but too few submissions", () => {
    const matrix = buildDayMatrix(
      snapshot({
        // Calendar bucketed in IST: the five evening UTC submissions land on the 24th.
        daily: { "2026-12-23": 1, "2026-12-24": 5 },
        submissions: [
          submission("1", "2026-12-23T18:03:03Z", "Accepted"),
          submission("2", "2026-12-23T19:48:52Z", "Wrong Answer"),
          submission("3", "2026-12-23T19:57:11Z", "Wrong Answer"),
          submission("4", "2026-12-23T20:08:47Z", "Accepted"),
          submission("5", "2026-12-23T20:10:36Z", "Accepted"),
          submission("6", "2026-12-23T20:24:15Z", "Accepted"),
        ],
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-12-23"]).toMatchObject({
      total: 1,
      accepted: 1,
      failed: 0,
      splitKnown: true,
    });
    expect(byDate["2026-12-24"]).toMatchObject({
      total: 5,
      accepted: 3,
      failed: 2,
      splitKnown: true,
    });
    expect(matrix.splitDays).toBe(2);
  });

  it("keeps a neighbor's own verdicts when its excess is split across both adjacent days", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-12-22": 1, "2026-12-23": 1, "2026-12-24": 2 },
        submissions: [
          submission("1", "2026-12-23T00:30:00Z", "Accepted"),
          submission("2", "2026-12-23T10:00:00Z", "Wrong Answer"),
          submission("3", "2026-12-23T12:00:00Z", "Accepted"),
          submission("4", "2026-12-23T23:30:00Z", "Accepted"),
        ],
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-12-22"]).toMatchObject({
      total: 1,
      accepted: 1,
      failed: 0,
      splitKnown: true,
    });
    expect(byDate["2026-12-23"]).toMatchObject({
      total: 1,
      accepted: 0,
      failed: 1,
      splitKnown: true,
    });
    expect(byDate["2026-12-24"]).toMatchObject({
      total: 2,
      accepted: 2,
      failed: 0,
      splitKnown: true,
    });
  });

  it("moves orphan verdicts backward from the following day when that is the closer neighbor", () => {
    const matrix = buildDayMatrix(
      snapshot({
        // Calendar west of UTC: day 23 counted two submissions, but only one sits on
        // UTC day 23 and the other is early on UTC day 24.
        daily: { "2026-12-23": 2 },
        submissions: [
          submission("1", "2026-12-23T10:00:00Z", "Accepted"),
          submission("2", "2026-12-24T03:00:00Z", "Wrong Answer"),
        ],
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-12-23"]).toMatchObject({ total: 2, accepted: 1, failed: 1, splitKnown: true });
    expect(byDate["2026-12-24"]).toBeUndefined();
  });

  it("picks the neighboring orphan closest in time when both sides have orphan volume", () => {
    const submissions = [
      submission("prev", "2026-12-23T22:00:00Z", "Accepted"),
      submission("next", "2026-12-25T00:30:00Z", "Wrong Answer"),
    ];
    const daily = { "2026-12-24": 1 };
    const matrix = buildDayMatrix(snapshot({ daily, submissions }), NOW);

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-12-24"]).toMatchObject({ total: 1, accepted: 0, failed: 1, splitKnown: true });
    expect(byDate["2026-12-23"]).toMatchObject({ total: 1, accepted: 1, failed: 0, splitKnown: true });
    expect(byDate["2026-12-25"]).toBeUndefined();
  });

  it("picks the previous neighbor's orphan when it is closer in time", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-12-24": 1 },
        submissions: [
          submission("prev", "2026-12-23T23:30:00Z", "Accepted"),
          submission("next", "2026-12-25T02:00:00Z", "Wrong Answer"),
        ],
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-12-24"]).toMatchObject({ total: 1, accepted: 1, failed: 0, splitKnown: true });
    expect(byDate["2026-12-25"]).toMatchObject({ total: 1, accepted: 0, failed: 1, splitKnown: true });
    expect(byDate["2026-12-23"]).toBeUndefined();
  });

  it("prefers the previous day when both neighbors' orphan volume is equally close", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-12-24": 1 },
        submissions: [
          submission("prev", "2026-12-23T23:00:00Z", "Accepted"),
          submission("next", "2026-12-25T01:00:00Z", "Wrong Answer"),
        ],
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-12-24"]).toMatchObject({ total: 1, accepted: 1, failed: 0, splitKnown: true });
    expect(byDate["2026-12-25"]).toMatchObject({ total: 1, accepted: 0, failed: 1, splitKnown: true });
  });

  it("ignores invalid calendar dates instead of throwing", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-13-01": 2, "2026-02-30": 3, "2026-12-01": 1 },
      }),
      NOW,
    );

    expect(matrix.days.map((day) => day.date)).toEqual(["2026-12-01"]);
    expect(matrix.source).toBe("calendar");
  });

  it("leaves a day's split unknown when no adjacent day has orphan volume", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-12-08": 5, "2026-12-20": 1 },
        submissions: [submission("1", "2026-12-08T10:00:00Z", "Accepted")],
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-12-08"]).toMatchObject({ total: 5, accepted: null, splitKnown: false });
    expect(byDate["2026-12-20"]).toMatchObject({ total: 1, accepted: null, splitKnown: false });
  });

  it("exposes the same reconciled snapshot through normalizePlatformDays", () => {
    const original = snapshot({
      daily: { "2026-12-23": 1, "2026-12-24": 5 },
      submissions: [
        submission("1", "2026-12-23T18:03:03Z", "Accepted"),
        submission("2", "2026-12-23T19:48:52Z", "Wrong Answer"),
        submission("3", "2026-12-23T19:57:11Z", "Wrong Answer"),
        submission("4", "2026-12-23T20:08:47Z", "Accepted"),
        submission("5", "2026-12-23T20:10:36Z", "Accepted"),
        submission("6", "2026-12-23T20:24:15Z", "Accepted"),
      ],
    });
    const normalized = normalizePlatformDays(original);
    const byDay = (date: string) =>
      normalized.recent_submissions.filter((sub) => sub.submitted_at?.startsWith(date)).length;
    expect(byDay("2026-12-23")).toBe(1);
    expect(byDay("2026-12-24")).toBe(5);
    // Idempotent: a second pass does not move anything again.
    expect(normalizePlatformDays(normalized)).toBe(normalized);
  });

  it("assigns undated submissions to an exact remaining deficit day without guessing", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-10-07": 3, "2026-12-25": 4 },
        submissions: [
          submission("u1", null, "Accepted"),
          submission("u2", null, "Accepted"),
          submission("u3", null, "Wrong Answer"),
          submission("u4", null, "Partially Accepted"),
          submission("d1", "2026-10-06T20:37:00Z", "Wrong Answer"),
          submission("d2", "2026-10-06T19:33:00Z", "Accepted"),
          submission("d3", "2026-10-06T19:32:00Z", "Partially Accepted"),
        ],
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2026-10-07"]).toMatchObject({
      total: 3,
      accepted: 1,
      failed: 2,
      splitKnown: true,
    });
    expect(byDate["2026-12-25"]).toMatchObject({
      total: 4,
      accepted: 2,
      failed: 2,
      splitKnown: true,
    });
  });

  it("assigns leading undated submissions to recent deficits even when older days lack submissions", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2025-05-01": 3, "2026-10-07": 1, "2026-12-25": 2 },
        submissions: [
          submission("u1", null, "Accepted"),
          submission("u2", null, "Wrong Answer"),
          submission("d1", "2026-10-06T20:37:00Z", "Accepted"),
        ],
      }),
      NOW,
    );

    const byDate = Object.fromEntries(matrix.days.map((day) => [day.date, day]));
    expect(byDate["2025-05-01"]).toMatchObject({ total: 3, accepted: null, splitKnown: false });
    expect(byDate["2026-10-07"]).toMatchObject({ total: 1, accepted: 1, failed: 0, splitKnown: true });
    expect(byDate["2026-12-25"]).toMatchObject({ total: 2, accepted: 1, failed: 1, splitKnown: true });
  });

  it("leaves deficit days unknown when undated submissions do not match the deficit count", () => {
    const matrix = buildDayMatrix(
      snapshot({
        daily: { "2026-12-25": 4 },
        submissions: [submission("u1", null, "Accepted"), submission("u2", null, "Wrong Answer")],
      }),
      NOW,
    );

    expect(matrix.days[0]).toMatchObject({
      date: "2026-12-25",
      total: 4,
      accepted: null,
      splitKnown: false,
    });
  });
});
