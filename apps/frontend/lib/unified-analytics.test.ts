import { describe, expect, it } from "vitest";
import {
  languageFamily,
  languageShares,
  mergeLanguages,
  mergeTopics,
  recentActivity,
} from "./unified-analytics";
import type { PlatformData, Submission } from "./types";

function platform(
  name: string,
  over: {
    topics?: Record<string, number>;
    languages?: Record<string, number>;
    submissions?: Submission[];
  } = {},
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
      language_stats: over.languages ?? {},
      topic_stats: over.topics ?? {},
      contest: null,
    },
    solved_problems: [],
    recent_submissions: over.submissions ?? [],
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

function submission(title: string, at: string | null, status: string, language: string | null = null): Submission {
  return {
    submission_id: `${title}-${at}`,
    problem_id: null,
    problem_title: title,
    problem_url: null,
    submitted_at: at,
    status,
    language,
  };
}

describe("languageFamily", () => {
  it("folds platform-specific names into one family", () => {
    expect(languageFamily("GNU C++17 (64)")).toBe("C++");
    expect(languageFamily("cpp")).toBe("C++");
    expect(languageFamily("Python 3")).toBe("Python");
    expect(languageFamily("PyPy 3-64")).toBe("Python");
    expect(languageFamily("python3")).toBe("Python");
    expect(languageFamily("Java 21")).toBe("Java");
    expect(languageFamily("JavaScript")).toBe("JavaScript");
    expect(languageFamily("Kotlin 1.9")).toBe("Kotlin");
    expect(languageFamily("GNU C11")).toBe("C");
    expect(languageFamily("c")).toBe("C");
  });
  it("keeps unknown names as written", () => {
    expect(languageFamily(" MySQL ")).toBe("MySQL");
  });
});

describe("mergeTopics", () => {
  it("adds counts across platforms and maps well-known tags to one name", () => {
    const merged = mergeTopics([
      platform("codeforces", { topics: { dp: 10, graphs: 4, "very odd tag": 1 } }),
      platform("leetcode", { topics: { "Dynamic Programming": 5, Graph: 3, Array: 20 } }),
      platform("cses"), // no topics at all
    ]);
    expect(merged).toEqual([
      { label: "Array", count: 20 },
      { label: "Dynamic Programming", count: 15 },
      { label: "Graph", count: 7 },
      { label: "Very Odd Tag", count: 1 },
    ]);
  });
  it("ignores zero counts and blank names", () => {
    expect(mergeTopics([platform("a", { topics: { Math: 0, " ": 3 } })])).toEqual([]);
  });
});

describe("mergeLanguages and languageShares", () => {
  const entries = mergeLanguages([
    platform("codeforces", { languages: { "GNU C++17": 50, "Python 3": 10 } }),
    platform("leetcode", { languages: { cpp: 30, python3: 15, java: 5, rust: 2, go: 1 } }),
  ]);

  it("adds counts by language family", () => {
    expect(entries.slice(0, 3)).toEqual([
      { label: "C++", count: 80 },
      { label: "Python", count: 25 },
      { label: "Java", count: 5 },
    ]);
  });

  it("shows the top languages and groups the rest as Other", () => {
    const shares = languageShares(entries, 3);
    expect(shares.map((share) => share.label)).toEqual(["C++", "Python", "Java", "Other"]);
    expect(shares.find((share) => share.label === "Other")?.count).toBe(3);
    expect(shares[0].percent).toBe(71); // 80 of 113
  });

  it("is empty when nothing was counted", () => {
    expect(languageShares([])).toEqual([]);
  });
});

describe("recentActivity", () => {
  it("pools submissions newest first, with the platform, and skips ones without a time", () => {
    const items = recentActivity(
      [
        platform("leetcode", {
          submissions: [submission("Two Sum", "2026-12-10T10:00:00Z", "Accepted", "cpp")],
        }),
        platform("codeforces", {
          submissions: [
            submission("Graph Traversal", "2026-12-11T09:00:00Z", "WRONG_ANSWER", "Python 3"),
            submission("No time", null, "Accepted"),
            submission("Bad time", "not a date", "Accepted"),
          ],
        }),
      ],
      5,
    );
    expect(items.map((item) => `${item.platform}:${item.title}`)).toEqual([
      "codeforces:Graph Traversal",
      "leetcode:Two Sum",
    ]);
    expect(items[0]).toMatchObject({ accepted: false, language: "Python" });
    expect(items[1]).toMatchObject({ accepted: true, language: "C++" });
  });

  it("honours the limit", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      submission(`P${i}`, `2026-12-${String(i + 1).padStart(2, "0")}T00:00:00Z`, "Accepted"),
    );
    expect(recentActivity([platform("a", { submissions: many })], 8)).toHaveLength(8);
  });
});
