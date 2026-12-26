// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlatformData } from "@/lib/types";
import SubmissionsPage from "./SubmissionsPage";

function platformSnap(
  platform: string,
  topics: string[],
  languages: string[],
): PlatformData {
  return {
    platform,
    username: "user",
    profile_url: null,
    fetched_at: "2026-12-20T00:00:00Z",
    statistics: {
      total_solved: 1,
      easy_solved: null,
      medium_solved: null,
      hard_solved: null,
      total_submissions: languages.length,
      accepted_submissions: languages.length,
      language_stats: {},
      topic_stats: {},
      contest: null,
    },
    solved_problems: [
      {
        problem_id: `${platform}-1`,
        title: `${platform} Problem`,
        problem_url: null,
        difficulty: "easy",
        last_submitted_at: null,
        first_submitted_at: null,
        topics,
      },
    ],
    recent_submissions: languages.map((lang, idx) => ({
      submission_id: `${platform}-sub-${idx}`,
      problem_id: `${platform}-1`,
      problem_title: `${platform} Problem`,
      problem_url: null,
      submitted_at: `2026-12-${String(10 + idx).padStart(2, "0")}T10:00:00Z`,
      status: "Accepted",
      language: lang,
    })),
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

describe("SubmissionsPage dropdown search and scroll threshold", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("omits search and scroll when <= 6 options are present", async () => {
    vi.useFakeTimers();
    // 5 platforms + "All platforms" = 6, 5 languages + "All languages" = 6, 5 topics + "All topics" = 6
    const snapshots = [
      platformSnap("codeforces", ["Array", "String", "Graph", "Tree", "Greedy"], ["cpp"]),
      platformSnap("leetcode", ["Array"], ["Python"]),
      platformSnap("codechef", ["Array"], ["Java"]),
      platformSnap("cses", ["Array"], ["Rust"]),
      platformSnap("dmoj", ["Array"], ["Go"]),
    ];

    render(<SubmissionsPage snapshots={snapshots} onBack={() => {}} />);
    await act(async () => {
      vi.runAllTimers();
    });

    for (const label of ["Filter by platform", "Filter by language", "Filter by topic"]) {
      fireEvent.click(screen.getByRole("combobox", { name: label }));
      const listbox = screen.getByRole("listbox", { name: label });
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(listbox.style.maxHeight).toBe("");
      fireEvent.keyDown(screen.getByRole("combobox", { name: label }), { key: "Escape" });
    }
  });

  it("shows 6-row scroll window and search input when > 6 options are present", async () => {
    vi.useFakeTimers();
    // 7 platforms + "All platforms" = 8, 7 languages + "All languages" = 8, 7 topics + "All topics" = 8
    const snapshots = [
      platformSnap(
        "codeforces",
        ["Array", "String", "Graph", "Tree", "Greedy", "Sorting", "dfs"],
        ["cpp"],
      ),
      platformSnap("leetcode", ["Array"], ["Python"]),
      platformSnap("codechef", ["Array"], ["Java"]),
      platformSnap("cses", ["Array"], ["Rust"]),
      platformSnap("dmoj", ["Array"], ["Go"]),
      platformSnap("hackerrank", ["Array"], ["Kotlin"]),
      platformSnap("neetcode", ["Array"], ["TypeScript"]),
    ];

    render(<SubmissionsPage snapshots={snapshots} onBack={() => {}} />);
    await act(async () => {
      vi.runAllTimers();
    });

    // Platform dropdown
    fireEvent.click(screen.getByRole("combobox", { name: "Filter by platform" }));
    expect(screen.getByRole("listbox", { name: "Filter by platform" }).style.maxHeight).toBe("195px");
    const platformSearch = screen.getByPlaceholderText("Search platforms…");
    fireEvent.change(platformSearch, { target: { value: "leet" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["leetcode"]);
    fireEvent.keyDown(platformSearch, { key: "Escape" });

    // Language dropdown (also supports alias keyword "cpp" -> "C++")
    fireEvent.click(screen.getByRole("combobox", { name: "Filter by language" }));
    expect(screen.getByRole("listbox", { name: "Filter by language" }).style.maxHeight).toBe("195px");
    const languageSearch = screen.getByPlaceholderText("Search languages…");
    fireEvent.change(languageSearch, { target: { value: "cpp" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["C++"]);
    fireEvent.keyDown(languageSearch, { key: "Escape" });

    // Topic dropdown (also supports alias keyword "dfs" -> "Depth-First Search")
    fireEvent.click(screen.getByRole("combobox", { name: "Filter by topic" }));
    expect(screen.getByRole("listbox", { name: "Filter by topic" }).style.maxHeight).toBe("195px");
    const topicSearch = screen.getByPlaceholderText("Search topics…");
    fireEvent.change(topicSearch, { target: { value: "dfs" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Depth-First Search"]);
  });
});
