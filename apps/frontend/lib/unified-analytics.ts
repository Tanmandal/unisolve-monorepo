import { isAcceptedStatus } from "./derived-stats";
import type { PlatformData } from "./types";

export interface CountEntry {
  label: string;
  count: number;
}

// Canonical topic -> recognized aliases/abbreviations. All keys are structurally normalized
// (lowercase, separators collapsed to spaces, singularized) at module init.
const CANONICAL_TOPIC_ALIASES: Record<string, readonly string[]> = {
  "Dynamic Programming": ["dp", "dynamic programming", "memoization"],
  "Depth-First Search": ["dfs", "dfs and similar", "depth first search"],
  "Breadth-First Search": ["bfs", "breadth first search"],
  "Binary Search": ["binary search", "bsearch"],
  Graph: ["graph", "graphs", "graph theory"],
  Tree: ["tree", "trees", "binary tree", "binary trees"],
  "Binary Search Tree": ["bst", "binary search tree"],
  "Segment Tree": ["segment tree", "segtree"],
  "Binary Indexed Tree": ["binary indexed tree", "fenwick", "fenwick tree"],
  Trie: ["trie", "tries", "prefix tree"],
  Array: ["array", "arrays"],
  String: ["string", "strings"],
  Sorting: ["sorting", "sortings", "sort"],
  "Hash Table": ["hash table", "hashing", "hashmap", "hash map", "hash set", "hashset"],
  "Bit Manipulation": ["bit manipulation", "bitmasks", "bitmask", "bitwise"],
  "Shortest Path": ["shortest path", "shortest paths", "dijkstra", "bellman ford", "floyd warshall"],
  "Minimum Spanning Tree": ["mst", "minimum spanning tree"],
  "Lowest Common Ancestor": ["lca", "lowest common ancestor"],
  "Union Find": ["dsu", "union find", "disjoint set", "disjoint set union"],
  "Data Structures": ["data structure", "data structures"],
  "Two Pointers": ["two pointer", "two pointers", "2 pointers"],
  "Sliding Window": ["sliding window"],
  "Divide and Conquer": ["divide and conquer"],
  Backtracking: ["backtracking", "back tracking"],
  Recursion: ["recursion", "recursive"],
  Greedy: ["greedy", "greedy algorithm"],
  Math: ["math", "maths", "mathematics"],
  "Number Theory": ["number theory", "prime", "primes", "modular arithmetic"],
  Combinatorics: ["combinatorics", "combinatorial", "permutation", "combination"],
  Probability: ["probability", "probabilities", "expected value"],
  Geometry: ["geometry", "computational geometry"],
  Matrix: ["matrix", "matrices", "2d array"],
  "Linked List": ["linked list", "linked lists"],
  Stack: ["stack", "stacks", "monotonic stack"],
  Queue: ["queue", "queues", "monotonic queue", "deque"],
  Heap: ["heap", "heaps", "priority queue", "min heap", "max heap"],
  "Topological Sort": ["topological sort", "topo sort", "toposort"],
  "Prefix Sum": ["prefix sum", "cumulative sum"],
  Simulation: ["simulation"],
  "Brute Force": ["brute force", "complete search"],
  Constructive: ["constructive", "constructive algorithms"],
  Interactive: ["interactive"],
  "Game Theory": ["game theory", "games", "nim"],
  Flow: ["flow", "flows", "max flow", "network flow"],
  "Meet in the Middle": ["meet in the middle"],
  "Z Algorithm": ["z algorithm", "z function"],
};

const NON_PLURAL_WORDS = new Set([
  "dfs",
  "bfs",
  "cses",
  "dp",
  "dsu",
  "mst",
  "lca",
  "bst",
  "js",
  "ts",
  "mathematics",
  "maths",
  "physics",
  "dynamics",
  "combinatorics",
  "greedy",
  "status",
  "analysis",
  "series",
  "bitwise",
]);

const TOPIC_NOISE_SUFFIX_RE = /\s+and similar$/g;
const SEPARATOR_RE = /[-_/.,]+/g;
const MULTI_SPACE_RE = /\s+/g;

function normalizeTopicStructure(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(SEPARATOR_RE, " ")
    .replace(MULTI_SPACE_RE, " ")
    .trim();
  if (!cleaned) return "";
  const stripped = cleaned.replace(TOPIC_NOISE_SUFFIX_RE, "").trim();
  return stripped || cleaned;
}

function singularizeWord(word: string): string {
  if (word.length <= 3 || NON_PLURAL_WORDS.has(word)) return word;
  if (word.endsWith("ices") && word.length > 5) return `${word.slice(0, -4)}ix`;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("sses") && word.length > 5) return word.slice(0, -2);
  if (word.endsWith("ss") || word.endsWith("us") || word.endsWith("is")) return word;
  if (word.endsWith("s")) return word.slice(0, -1);
  return word;
}

function singularizePhrase(phrase: string): string {
  return phrase.split(" ").map(singularizeWord).join(" ");
}

interface FuzzyCandidate {
  canonical: string;
  phrase: string;
  tokens: string[];
}

const TOPIC_ALIAS_MAP = new Map<string, string>();
const TOPIC_KEYWORDS_MAP = new Map<string, string[]>();
const FUZZY_TOPIC_CANDIDATES: FuzzyCandidate[] = [];

for (const [canonical, aliases] of Object.entries(CANONICAL_TOPIC_ALIASES)) {
  const keywordSet = new Set<string>();
  const register = (rawKey: string, includeInFuzzy: boolean) => {
    const struct = normalizeTopicStructure(rawKey);
    if (!struct) return;
    const singular = singularizePhrase(struct);
    if (!TOPIC_ALIAS_MAP.has(struct)) TOPIC_ALIAS_MAP.set(struct, canonical);
    if (!TOPIC_ALIAS_MAP.has(singular)) TOPIC_ALIAS_MAP.set(singular, canonical);
    if (includeInFuzzy && singular.length >= 6) {
      FUZZY_TOPIC_CANDIDATES.push({
        canonical,
        phrase: singular,
        tokens: singular.split(" "),
      });
    }
  };

  register(canonical, true);
  for (const alias of aliases) {
    keywordSet.add(alias);
    register(alias, true);
  }
  TOPIC_KEYWORDS_MAP.set(canonical, [...keywordSet]);
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = best;
    }
  }
  return dp[m][n];
}

function fuzzyMatchTopic(singularPhrase: string): string | null {
  // Never fuzzy-match short strings/acronyms (protects "dfs" vs "bfs", "tree" vs "trie").
  if (singularPhrase.length < 6) return null;
  const tokens = singularPhrase.split(" ");

  let bestCanonical: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let tied = false;

  for (const candidate of FUZZY_TOPIC_CANDIDATES) {
    if (candidate.tokens.length !== tokens.length) continue;
    if (Math.abs(candidate.phrase.length - singularPhrase.length) > 2) continue;

    let totalDistance = 0;
    let compatible = true;

    for (let i = 0; i < tokens.length; i++) {
      const a = tokens[i];
      const b = candidate.tokens[i];
      if (a === b) continue;
      // Short tokens must match identically so "dfs"/"bfs" or "min"/"max" never collide.
      if (a.length < 5 || b.length < 5) {
        compatible = false;
        break;
      }
      const maxTokenEdits = Math.max(a.length, b.length) >= 11 ? 2 : 1;
      if (Math.abs(a.length - b.length) > maxTokenEdits) {
        compatible = false;
        break;
      }
      const d = damerauLevenshtein(a, b);
      if (d > maxTokenEdits) {
        compatible = false;
        break;
      }
      totalDistance += d;
      if (totalDistance > 2) {
        compatible = false;
        break;
      }
    }

    if (!compatible) continue;

    if (totalDistance < bestDistance) {
      bestDistance = totalDistance;
      bestCanonical = candidate.canonical;
      tied = false;
    } else if (totalDistance === bestDistance && candidate.canonical !== bestCanonical) {
      tied = true;
    }
  }

  return tied ? null : bestCanonical;
}

function titleCase(text: string): string {
  return text.replace(/(?:^|\s)[a-z]/g, (match) => match.toUpperCase());
}

const TOPIC_CACHE_LIMIT = 2000;
const topicCache = new Map<string, string>();

export function canonicalTopic(raw: string): string {
  const cached = topicCache.get(raw);
  if (cached !== undefined) return cached;

  const struct = normalizeTopicStructure(raw);
  let resolved: string;
  if (!struct) {
    resolved = raw.trim();
  } else {
    const singular = singularizePhrase(struct);
    resolved =
      TOPIC_ALIAS_MAP.get(struct) ??
      TOPIC_ALIAS_MAP.get(singular) ??
      fuzzyMatchTopic(singular) ??
      titleCase(struct);
  }

  if (topicCache.size >= TOPIC_CACHE_LIMIT) topicCache.clear();
  topicCache.set(raw, resolved);
  return resolved;
}

/** Searchable alias keywords for a canonical topic label (used in searchable filter dropdowns). */
export function topicSearchKeywords(canonicalLabel: string): string[] {
  return TOPIC_KEYWORDS_MAP.get(canonicalLabel) ?? [];
}

const LANGUAGE_EXACT_ALIASES: Record<string, string> = {
  c: "C",
  gcc: "C",
  clang: "C",
  cpp: "C++",
  "c++": "C++",
  "g++": "C++",
  "clang++": "C++",
  cxx: "C++",
  cs: "C#",
  csharp: "C#",
  "c#": "C#",
  c_sharp: "C#",
  py: "Python",
  py2: "Python",
  py3: "Python",
  pyth: "Python",
  python: "Python",
  python2: "Python",
  python3: "Python",
  pypy: "Python",
  pypy3: "Python",
  js: "JavaScript",
  javascript: "JavaScript",
  node: "JavaScript",
  nodejs: "JavaScript",
  "node.js": "JavaScript",
  ts: "TypeScript",
  typescript: "TypeScript",
  go: "Go",
  golang: "Go",
  kt: "Kotlin",
  kotlin: "Kotlin",
  rs: "Rust",
  rust: "Rust",
  rb: "Ruby",
  ruby: "Ruby",
  objc: "Objective-C",
  "objective-c": "Objective-C",
  objectivec: "Objective-C",
  java: "Java",
  swift: "Swift",
  scala: "Scala",
  php: "PHP",
  dart: "Dart",
  haskell: "Haskell",
  perl: "Perl",
  r: "R",
};

const LANGUAGE_KEYWORDS_MAP = new Map<string, string[]>();
for (const [alias, family] of Object.entries(LANGUAGE_EXACT_ALIASES)) {
  const list = LANGUAGE_KEYWORDS_MAP.get(family) ?? [];
  list.push(alias);
  LANGUAGE_KEYWORDS_MAP.set(family, list);
}

/** Searchable alias keywords for a canonical language family (used in searchable filter dropdowns). */
export function languageSearchKeywords(family: string): string[] {
  return LANGUAGE_KEYWORDS_MAP.get(family) ?? [];
}

const LANGUAGE_FAMILY_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bobjective[- ]?c\b/, "Objective-C"],
  [/c\+\+|g\+\+|clang\+\+|\bcpp\d*\b|\bcxx\b/, "C++"],
  [/c#|c[_ ]?sharp|\bmono\b|\bdotnet\b/, "C#"],
  [/^(?:gnu\s+|gcc\s+|clang\s+)?c(?:\d{2})?(?:\s+strict)?(?:\s*\(.*\))?$|\bc\s*\((?:gcc|clang)/, "C"],
  [/\b(?:javascript|node(?:\.js|js)?\d*|js)\b/, "JavaScript"],
  [/\b(?:typescript\d*|ts)\b/, "TypeScript"],
  [/\bjava\d*\b/, "Java"],
  [/\b(?:pythondata|c?python\d*|pypy\d*|pyth(?:\s*\d+(?:\.\d+)*)?|py[23])\b/, "Python"],
  [/^go(?:\s+\d|\s*\(|$)|\bgolang\b/, "Go"],
  [/\bkotlin\d*\b/, "Kotlin"],
  [/\brust\d*\b/, "Rust"],
  [/\bruby\d*\b/, "Ruby"],
  [/\bswift\d*\b/, "Swift"],
  [/\bscala\d*\b/, "Scala"],
  [/\bphp\d*\b/, "PHP"],
  [/\bdart\b/, "Dart"],
  [/\bhaskell\b/, "Haskell"],
  [/\bperl\b/, "Perl"],
];

const LANGUAGE_CACHE_LIMIT = 1000;
const languageCache = new Map<string, string>();

/**
 * The language family behind a platform-specific name, so "GNU C++17", "cpp", "g++", and
 * "C++ (g++ 9)" all count as C++, while keeping C, C#, and Objective-C distinct.
 * Names that are not recognised are kept as written.
 */
export function languageFamily(raw: string): string {
  const cached = languageCache.get(raw);
  if (cached !== undefined) return cached;

  const name = raw.trim();
  const lower = name.toLowerCase();
  let resolved = name;

  if (lower !== "") {
    const exact = LANGUAGE_EXACT_ALIASES[lower];
    if (exact) {
      resolved = exact;
    } else {
      for (const [pattern, family] of LANGUAGE_FAMILY_RULES) {
        if (pattern.test(lower)) {
          resolved = family;
          break;
        }
      }
    }
  }

  if (languageCache.size >= LANGUAGE_CACHE_LIMIT) languageCache.clear();
  languageCache.set(raw, resolved);
  return resolved;
}

export type LabelNormalizer = (raw: string) => string;

function addCounts(
  snapshots: PlatformData[],
  pick: (snapshot: PlatformData) => Record<string, number>,
  normalize: LabelNormalizer,
): CountEntry[] {
  const totals = new Map<string, number>();
  for (const snapshot of snapshots) {
    for (const [raw, count] of Object.entries(pick(snapshot) ?? {})) {
      if (!(count > 0) || raw.trim() === "") continue;
      const label = normalize(raw);
      if (label === "") continue;
      totals.set(label, (totals.get(label) ?? 0) + count);
    }
  }
  return [...totals]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * One platform's topic counts per group. When several of its tags fall into one group, a solved
 * problem carrying more than one of them is counted once. Only problems listed in
 * `solved_problems` can be checked, and a group never drops below its largest single tag.
 */
function groupTopicCounts(
  snapshot: PlatformData,
  normalizeTopic: LabelNormalizer,
): Record<string, number> {
  const groups = new Map<string, { sum: number; largest: number; repeats: number }>();
  const tags = new Map<string, { raw: string; label: string }>();

  for (const [raw, count] of Object.entries(snapshot.statistics.topic_stats ?? {})) {
    if (!(count > 0) || raw.trim() === "") continue;
    const label = normalizeTopic(raw);
    if (label === "") continue;
    const group = groups.get(label) ?? { sum: 0, largest: 0, repeats: 0 };
    group.sum += count;
    group.largest = Math.max(group.largest, count);
    groups.set(label, group);
    tags.set(raw.trim().toLowerCase(), { raw, label });
  }

  const seenProblems = new Set<string>();
  for (const problem of snapshot.solved_problems ?? []) {
    const key = problem.problem_id || problem.problem_url || problem.title;
    if (seenProblems.has(key)) continue;
    seenProblems.add(key);

    const counted = new Set<string>();
    for (const topic of new Set((problem.topics ?? []).map((t) => t.trim().toLowerCase()))) {
      const tag = tags.get(topic);
      if (!tag) continue;
      if (counted.has(tag.label)) groups.get(tag.label)!.repeats += 1;
      else counted.add(tag.label);
    }
  }

  return Object.fromEntries(
    [...groups].map(([label, { sum, largest, repeats }]) => [
      label,
      Math.max(largest, sum - repeats),
    ]),
  );
}

/** Topic counts added across platforms, biggest first. Platforms with no topics add nothing. */
export function mergeTopics(
  snapshots: PlatformData[],
  normalizeTopic: LabelNormalizer = canonicalTopic,
): CountEntry[] {
  // The per-platform counts are already keyed by group, so they are only added up here.
  return addCounts(
    snapshots,
    (snapshot) => groupTopicCounts(snapshot, normalizeTopic),
    (label) => label,
  );
}

/** Language counts added across platforms (by language family), biggest first. */
export function mergeLanguages(
  snapshots: PlatformData[],
  normalizeLanguage: LabelNormalizer = languageFamily,
): CountEntry[] {
  return addCounts(snapshots, (snapshot) => snapshot.statistics.language_stats, normalizeLanguage);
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
export function recentActivity(
  snapshots: PlatformData[],
  limit = 8,
  normalizeLanguage: LabelNormalizer = languageFamily,
): RecentItem[] {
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
          language: submission.language ? normalizeLanguage(submission.language) : null,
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
