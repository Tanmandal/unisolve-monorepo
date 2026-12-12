import { describe, expect, it } from "vitest";
import { buildDayMatrix } from "./day-matrix";
import { firstAcceptedView } from "./first-accepted";
import type { PlatformData, SolvedProblem } from "./types";

function problem(id: string, first: string | null, last: string | null = first): SolvedProblem {
  return {
    problem_id: id,
    title: `Problem ${id}`,
    problem_url: null,
    difficulty: "easy",
    first_submitted_at: first,
    last_submitted_at: last,
    topics: [],
  };
}

function platform(name: string, solved: SolvedProblem[]): PlatformData {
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
    solved_problems: solved,
    recent_submissions: [],
    activity: null,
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

describe("firstAcceptedView", () => {
  it("counts each problem once, on the day of its first successful submission", () => {
    const view = firstAcceptedView([
      platform("leetcode", [
        // Re-solved much later: only the first day counts.
        problem("1", "2026-12-01T10:00:00Z", "2026-12-09T10:00:00Z"),
        problem("2", "2026-12-01T22:00:00Z"),
        problem("3", "2026-12-03T01:00:00Z"),
      ]),
    ]);
    expect(view?.snapshot.activity?.daily_counts).toEqual({ "2026-12-01": 2, "2026-12-03": 1 });
    expect(view).toMatchObject({ known: 3, total: 3 });
  });

  it("adds up platforms and reports problems with no known first-solve time", () => {
    const view = firstAcceptedView([
      platform("leetcode", [problem("1", "2026-12-01T10:00:00Z"), problem("2", null)]),
      platform("codeforces", [problem("A", "2026-12-01T11:00:00Z"), problem("B", "garbage")]),
    ]);
    expect(view?.snapshot.activity?.daily_counts).toEqual({ "2026-12-01": 2 });
    expect(view).toMatchObject({ known: 2, total: 4 });
  });

  it("is null when no problem has a first-solve time", () => {
    expect(firstAcceptedView([])).toBeNull();
    expect(firstAcceptedView([platform("cses", [problem("1", null)])])).toBeNull();
    expect(firstAcceptedView([platform("cses", [])])).toBeNull();
  });

  it("draws every day as fully accepted, with a known split", () => {
    const view = firstAcceptedView([
      platform("leetcode", [problem("1", "2026-12-01T10:00:00Z"), problem("2", "2026-12-01T11:00:00Z")]),
    ]);
    const matrix = buildDayMatrix(view!.snapshot, Date.parse("2026-12-10T00:00:00Z"));
    expect(matrix.days).toHaveLength(1);
    expect(matrix.days[0]).toMatchObject({ total: 2, accepted: 2, failed: 0, splitKnown: true });
  });
});
