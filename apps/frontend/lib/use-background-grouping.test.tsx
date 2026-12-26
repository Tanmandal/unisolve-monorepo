// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SubmissionsPage from "@/components/SubmissionsPage";
import type { PlatformData } from "./types";
import {
  useBackgroundLanguageGrouping,
  useBackgroundTopicGrouping,
} from "./use-background-grouping";

function makeSnapshot(
  platform: string,
  topics: string[],
  languages: string[],
): PlatformData {
  return {
    platform,
    username: "tester",
    profile_url: null,
    fetched_at: "2026-12-20T00:00:00Z",
    statistics: {
      total_solved: topics.length,
      easy_solved: null,
      medium_solved: null,
      hard_solved: null,
      total_submissions: languages.length,
      accepted_submissions: languages.length,
      language_stats: Object.fromEntries(languages.map((l) => [l, 1])),
      topic_stats: Object.fromEntries(topics.map((t) => [t, 1])),
      contest: null,
    },
    solved_problems: topics.map((topic, index) => ({
      problem_id: `${platform}-${index}`,
      title: `${platform} Problem ${index}`,
      problem_url: null,
      difficulty: "medium",
      last_submitted_at: null,
      first_submitted_at: null,
      topics: [topic],
    })),
    recent_submissions: Array.from(
      { length: Math.max(languages.length, topics.length) },
      (_, index) => ({
        submission_id: `${platform}-sub-${index}`,
        problem_id: `${platform}-${index % Math.max(1, topics.length)}`,
        problem_title: `${platform} Problem ${index % Math.max(1, topics.length)}`,
        problem_url: null,
        submitted_at: `2026-12-${String(10 + index).padStart(2, "0")}T10:00:00Z`,
        status: "Accepted",
        language: languages[index % Math.max(1, languages.length)] ?? null,
      }),
    ),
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

function DualLoopProbe({
  snapshots,
  batchSize = 1,
}: {
  snapshots: PlatformData[];
  batchSize?: number;
}) {
  const { normalize: normalizeTopic } = useBackgroundTopicGrouping(snapshots, batchSize);
  const { normalize: normalizeLanguage } = useBackgroundLanguageGrouping(snapshots, batchSize);

  return (
    <div>
      <div data-testid="topics">
        {[
          normalizeTopic("dfs"),
          normalizeTopic("depth first search"),
          normalizeTopic("deapth-first search"),
        ].join("|")}
      </div>
      <div data-testid="languages">
        {[
          normalizeLanguage("cpp"),
          normalizeLanguage("GNU C++17"),
          normalizeLanguage("c"),
          normalizeLanguage("csharp"),
        ].join("|")}
      </div>
    </div>
  );
}

describe("background grouping loops", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders raw values immediately and auto-updates in two independent background loops", async () => {
    vi.useFakeTimers();
    const snapshots = [
      makeSnapshot(
        "codeforces",
        ["dfs", "depth first search", "deapth-first search"],
        ["cpp", "GNU C++17", "c", "csharp"],
      ),
    ];

    render(<DualLoopProbe snapshots={snapshots} batchSize={1} />);

    // Initial render happens immediately with raw values before background loops run.
    expect(screen.getByTestId("topics").textContent).toBe(
      "dfs|depth first search|deapth-first search",
    );
    expect(screen.getByTestId("languages").textContent).toBe("cpp|GNU C++17|c|csharp");

    // Advance one tick: both independent loops make partial progress without blocking.
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId("topics").textContent).toContain("Depth-First Search");
    expect(screen.getByTestId("languages").textContent).toContain("C");

    // Flush remaining background chunks until both loops complete.
    await act(async () => {
      vi.runAllTimers();
    });

    expect(screen.getByTestId("topics").textContent).toBe(
      "Depth-First Search|Depth-First Search|Depth-First Search",
    );
    expect(screen.getByTestId("languages").textContent).toBe("C++|C++|C|C#");
  });

  it("auto-groups newly arrived snapshots without losing already-grouped entries", async () => {
    vi.useFakeTimers();
    const initial = [makeSnapshot("codeforces", ["dfs"], ["cpp"])];
    const { rerender } = render(<DualLoopProbe snapshots={initial} batchSize={10} />);

    await act(async () => {
      vi.runAllTimers();
    });
    expect(screen.getByTestId("topics").textContent).toBe("Depth-First Search|depth first search|deapth-first search");

    const updated = [
      ...initial,
      makeSnapshot("leetcode", ["deapth-first search", "depth first search"], ["GNU C++17", "c", "csharp"]),
    ];
    rerender(<DualLoopProbe snapshots={updated} batchSize={10} />);

    // Already grouped "dfs" stays grouped immediately while new items flush in the background.
    expect(screen.getByTestId("topics").textContent).toBe(
      "Depth-First Search|depth first search|deapth-first search",
    );

    await act(async () => {
      vi.runAllTimers();
    });
    expect(screen.getByTestId("topics").textContent).toBe(
      "Depth-First Search|Depth-First Search|Depth-First Search",
    );
    expect(screen.getByTestId("languages").textContent).toBe("C++|C++|C|C#");
  });

  it("renders SubmissionsPage immediately and preserves active filter & search aliases when grouping finishes", async () => {
    vi.useFakeTimers();
    const snapshots = [
      makeSnapshot(
        "codeforces",
        ["dfs", "deapth-first search", "Array", "String", "Graph", "Tree", "Greedy", "Sorting"],
        ["cpp", "c"],
      ),
    ];

    render(<SubmissionsPage snapshots={snapshots} onBack={() => {}} />);

    // Before background loops finish, all submissions render immediately.
    expect(screen.getByText("8 of 8 submissions")).toBeTruthy();

    // Pick raw "dfs" from the topic filter before background grouping finishes.
    const topicTrigger = screen.getByRole("combobox", { name: "Filter by topic" });
    fireEvent.click(topicTrigger);
    const dfsOption = screen.getByRole("option", { name: "dfs" });
    fireEvent.click(dfsOption);
    expect(screen.getByText("1 of 8 submissions")).toBeTruthy();

    // Complete background grouping loops: both "dfs" and "deapth-first search" merge into
    // "Depth-First Search", and the active filter automatically upgrades to match both rows.
    await act(async () => {
      vi.runAllTimers();
    });
    expect(screen.getByText("2 of 8 submissions")).toBeTruthy();

    // Searching "dfs" in the dropdown still finds "Depth-First Search" via alias keywords.
    fireEvent.click(screen.getByRole("combobox", { name: "Filter by topic" }));
    const searchInput = screen.getByPlaceholderText("Search topics…");
    fireEvent.change(searchInput, { target: { value: "dfs" } });
    expect(screen.getByRole("option", { name: "Depth-First Search" })).toBeTruthy();
  });
});
