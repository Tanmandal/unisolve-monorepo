import { isAcceptedStatus } from "./derived-stats";
import type { PlatformData } from "./types";

export interface CountEntry {
  label: string;
  count: number;
}

// Platforms name the same idea differently (Codeforces "dp", LeetCode "Dynamic Programming"),
// so well-known tags are mapped to one name before counts are added together.
const TOPIC_ALIASES: Record<string, string> = {
  dp: "Dynamic Programming",
  "dynamic programming": "Dynamic Programming",
  graph: "Graph",
  graphs: "Graph",
  array: "Array",
  arrays: "Array",
  string: "String",
  strings: "String",
  tree: "Tree",
  trees: "Tree",
  "binary tree": "Tree",
  sortings: "Sorting",
  sorting: "Sorting",
  hashing: "Hash Table",
  "hash table": "Hash Table",
  bitmasks: "Bit Manipulation",
  "bit manipulation": "Bit Manipulation",
  "dfs and similar": "Depth-First Search",
  "depth-first search": "Depth-First Search",
  "shortest paths": "Shortest Path",
  "shortest path": "Shortest Path",
  dsu: "Union Find",
  "union find": "Union Find",
  "data structures": "Data Structures",
  "binary search": "Binary Search",
};

function titleCase(text: string): string {
  return text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export function canonicalTopic(raw: string): string {
  const key = raw.trim().toLowerCase();
  return TOPIC_ALIASES[key] ?? (raw === key ? titleCase(key) : raw.trim());
}

/**
 * The language family behind a platform-specific name, so "GNU C++17", "cpp" and "C++ (g++ 9)"
 * all count as C++. Names that are not recognised are kept as written.
 */
export function languageFamily(raw: string): string {
  const name = raw.trim();
  const lower = name.toLowerCase();
  if (lower === "") return name;
  if (lower.includes("c++") || lower === "cpp" || lower.startsWith("cpp")) return "C++";
  if (lower.includes("c#") || lower.includes("csharp") || lower.includes("mono")) return "C#";
  if (lower.includes("python") || lower.includes("pypy")) return "Python";
  if (lower.includes("javascript") || lower.includes("node")) return "JavaScript";
  if (lower.includes("typescript")) return "TypeScript";
  if (lower.includes("kotlin")) return "Kotlin";
  if (lower.includes("java")) return "Java";
  if (lower === "go" || lower.includes("golang")) return "Go";
  if (lower.includes("rust")) return "Rust";
  if (lower.includes("ruby")) return "Ruby";
  if (lower.includes("swift")) return "Swift";
  if (lower.includes("scala")) return "Scala";
  if (lower.includes("php")) return "PHP";
  if (/^(gnu )?c(\d\d)?( \(.*\))?$/.test(lower)) return "C";
  return name;
}

function addCounts(
  snapshots: PlatformData[],
  pick: (snapshot: PlatformData) => Record<string, number>,
  normalize: (raw: string) => string,
): CountEntry[] {
  const totals = new Map<string, number>();
  for (const snapshot of snapshots) {
    for (const [raw, count] of Object.entries(pick(snapshot) ?? {})) {
      if (!(count > 0) || raw.trim() === "") continue;
      const label = normalize(raw);
      totals.set(label, (totals.get(label) ?? 0) + count);
    }
  }
  return [...totals]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Topic counts added across platforms, biggest first. Platforms with no topics add nothing. */
export function mergeTopics(snapshots: PlatformData[]): CountEntry[] {
  return addCounts(snapshots, (snapshot) => snapshot.statistics.topic_stats, canonicalTopic);
}

/** Language counts added across platforms (by language family), biggest first. */
export function mergeLanguages(snapshots: PlatformData[]): CountEntry[] {
  return addCounts(snapshots, (snapshot) => snapshot.statistics.language_stats, languageFamily);
}

export interface LanguageShare {
  label: string;
  count: number;

  /** Whole-number percentage of all counted languages. */
  percent: number;
}

/** The `top` biggest languages, plus one "Other" row for the rest. */
export function languageShares(entries: CountEntry[], top = 4): LanguageShare[] {
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  if (total === 0) return [];
  const head = entries.slice(0, top);
  const otherCount = entries.slice(top).reduce((sum, entry) => sum + entry.count, 0);
  const rows = otherCount > 0 ? [...head, { label: "Other", count: otherCount }] : head;
  return rows.map((row) => ({ ...row, percent: Math.round((row.count / total) * 100) }));
}

export interface RecentItem {
  platform: string;
  title: string;
  url: string | null;
  language: string | null;
  status: string;
  accepted: boolean;
  at: string;
}

/** The newest submissions across all platforms. Submissions without a usable time are skipped. */
export function recentActivity(snapshots: PlatformData[], limit = 8): RecentItem[] {
  const items: Array<{ ms: number; item: RecentItem }> = [];
  for (const snapshot of snapshots) {
    for (const submission of snapshot.recent_submissions) {
      if (!submission.submitted_at) continue;
      const ms = Date.parse(submission.submitted_at);
      if (Number.isNaN(ms)) continue;
      items.push({
        ms,
        item: {
          platform: snapshot.platform,
          title: submission.problem_title,
          url: submission.problem_url,
          language: submission.language ? languageFamily(submission.language) : null,
          status: submission.status,
          accepted: isAcceptedStatus(submission.status),
          at: submission.submitted_at,
        },
      });
    }
  }
  return items
    .sort((a, b) => b.ms - a.ms)
    .slice(0, limit)
    .map(({ item }) => item);
}
