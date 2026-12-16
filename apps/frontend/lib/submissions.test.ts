import { describe, expect, it } from "vitest";
import {
  buildSubmissionRows,
  filterSubmissions,
  NO_FILTERS,
  sortSubmissions,
} from "./submissions";
import type { PlatformData } from "./types";

function snap(platform: string, over: Partial<PlatformData> = {}): PlatformData {
  return {
    platform,
    username: "u",
    profile_url: null,
    fetched_at: "2026-01-01T00:00:00Z",
    statistics: {} as PlatformData["statistics"],
    solved_problems: [],
    recent_submissions: [],
    activity: null,
    metadata: {} as PlatformData["metadata"],
    ...over,
  };
}

const leet = snap("leetcode", {
  solved_problems: [
    {
      problem_id: "1",
      title: "Two Sum",
      problem_url: "https://leetcode.com/problems/two-sum/",
      difficulty: "easy",
      last_submitted_at: null,
      first_submitted_at: null,
      topics: ["array", "Hash Table"],
    },
  ],
  recent_submissions: [
    {
      submission_id: "a",
      problem_id: "1",
      problem_title: "Two Sum",
      problem_url: null,
      submitted_at: "2026-02-02T10:00:00Z",
      status: "Accepted",
      language: "python3",
    },
    {
      submission_id: "b",
      problem_id: null,
      problem_title: "Unknown Problem",
      problem_url: null,
      submitted_at: "2026-02-01T10:00:00Z",
      status: "Wrong Answer",
      language: "cpp",
    },
    {
      submission_id: "c",
      problem_id: "9",
      problem_title: "No Time",
      problem_url: null,
      submitted_at: null,
      status: "Accepted",
      language: null,
    },
  ],
});

describe("submissions", () => {
  const rows = buildSubmissionRows([leet]);

  it("joins difficulty, topics and url from solved problems, skips undated", () => {
    expect(rows).toHaveLength(2);
    const two = rows.find((r) => r.title === "Two Sum")!;
    expect(two.difficulty).toBe("easy");
    expect(two.topics).toEqual(["Array", "Hash Table"]);
    expect(two.url).toBe("https://leetcode.com/problems/two-sum/");
    expect(two.language).toBe("Python");
  });

  it("falls back to unknown difficulty when no solved problem matches", () => {
    expect(rows.find((r) => r.title === "Unknown Problem")!.difficulty).toBe("unknown");
  });

  it("filters by result, language, topic and difficulty", () => {
    expect(filterSubmissions(rows, { ...NO_FILTERS, result: "failed" })).toHaveLength(1);
    expect(filterSubmissions(rows, { ...NO_FILTERS, languages: ["Python"] })).toHaveLength(1);
    expect(filterSubmissions(rows, { ...NO_FILTERS, topics: ["Array"] })).toHaveLength(1);
    expect(filterSubmissions(rows, { ...NO_FILTERS, difficulties: ["unknown"] })).toHaveLength(1);
    expect(filterSubmissions(rows, { ...NO_FILTERS, platforms: ["codeforces"] })).toHaveLength(0);
  });

  it("sorts by date", () => {
    expect(sortSubmissions(rows, "newest")[0].title).toBe("Two Sum");
    expect(sortSubmissions(rows, "oldest")[0].title).toBe("Unknown Problem");
  });
});
