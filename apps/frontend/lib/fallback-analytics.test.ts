import { describe, expect, it } from "vitest";
import { deriveFallbackAnalytics, withFallbackAnalytics } from "./fallback-analytics";
import type { PlatformData } from "./types";

function snapshot(over: {
  languages?: Record<string, number>;
  topics?: Record<string, number>;
}): PlatformData {
  return {
    platform: "demo",
    username: "u",
    profile_url: null,
    fetched_at: "2026-01-01T00:00:00Z",
    statistics: {
      total_solved: null,
      easy_solved: null,
      medium_solved: null,
      hard_solved: null,
      total_submissions: null,
      accepted_submissions: null,
      language_stats: over.languages ?? {},
      topic_stats: over.topics ?? {},
      contest: null,
    },
    solved_problems: [
      {
        problem_id: "1",
        title: "Two Sum",
        problem_url: null,
        difficulty: "easy",
        last_submitted_at: null,
        first_submitted_at: null,
        topics: ["Array", "Hash Table"],
      },
      {
        problem_id: "2",
        title: "Graph Walk",
        problem_url: null,
        difficulty: "medium",
        last_submitted_at: null,
        first_submitted_at: null,
        topics: ["Graph"],
      },
    ],
    recent_submissions: [
      sub("a", "1", "Two Sum", "Accepted", "Python"),
      sub("b", "1", "Two Sum", "Accepted", "Python"),
      sub("c", "2", "Graph Walk", "Wrong Answer", "C++"),
    ],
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

function sub(id: string, problemId: string, title: string, status: string, language: string) {
  return {
    submission_id: id,
    problem_id: problemId,
    problem_title: title,
    problem_url: null,
    submitted_at: "2026-01-01T00:00:00Z",
    status,
    language,
  };
}

describe("deriveFallbackAnalytics", () => {
  it("counts every submission for languages and only successful problems for topics", () => {
    const result = deriveFallbackAnalytics(snapshot({}));
    expect(result.languages).toEqual({ Python: 2, "C++": 1 });
    // "Two Sum" is counted once even though it was accepted twice; the failed one adds nothing.
    expect(result.topics).toEqual({ Array: 1, "Hash Table": 1 });
  });

  it("leaves stats the platform already supplied alone", () => {
    const result = deriveFallbackAnalytics(snapshot({ languages: { Go: 5 }, topics: { DP: 3 } }));
    expect(result).toEqual({ languages: null, topics: null });
  });

  it("fills only the missing half", () => {
    const base = snapshot({ languages: { Go: 5 } });
    const result = deriveFallbackAnalytics(base);
    expect(result.languages).toBeNull();
    expect(result.topics).not.toBeNull();

    const merged = withFallbackAnalytics(base, result);
    expect(merged.statistics.language_stats).toEqual({ Go: 5 });
    expect(merged.statistics.topic_stats).toEqual({ Array: 1, "Hash Table": 1 });
    expect(base.statistics.topic_stats).toEqual({});
  });
});
