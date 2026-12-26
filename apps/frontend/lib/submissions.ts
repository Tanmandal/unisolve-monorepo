import { isAcceptedStatus } from "./derived-stats";
import type { Difficulty, PlatformData, SolvedProblem } from "./types";
import { canonicalTopic, languageFamily, type LabelNormalizer } from "./unified-analytics";

export interface SubmissionRow {
  id: string;
  platform: string;
  title: string;
  url: string | null;
  language: string | null;
  status: string;
  accepted: boolean;
  at: string;
  ms: number;
  difficulty: Difficulty;
  topics: string[];
}

export type ResultFilter = "all" | "accepted" | "failed";
export type SortOrder = "newest" | "oldest";

export interface SubmissionFilters {
  platforms: string[]; // empty array = no filter
  result: ResultFilter;
  languages: string[];
  topics: string[];
  difficulties: Difficulty[];
}

export const NO_FILTERS: SubmissionFilters = {
  platforms: [],
  result: "all",
  languages: [],
  topics: [],
  difficulties: [],
};

function indexProblems(problems: SolvedProblem[]) {
  const byId = new Map<string, SolvedProblem>();
  const byTitle = new Map<string, SolvedProblem>();
  for (const problem of problems) {
    if (problem.problem_id) byId.set(problem.problem_id, problem);
    byTitle.set(problem.title.trim().toLowerCase(), problem);
  }
  return { byId, byTitle };
}

export interface BuildSubmissionRowOptions {
  normalizeTopic?: LabelNormalizer;
  normalizeLanguage?: LabelNormalizer;
}

/** Every recent submission from every platform, enriched with difficulty and topics. */
export function buildSubmissionRows(
  snapshots: PlatformData[],
  options: BuildSubmissionRowOptions = {},
): SubmissionRow[] {
  const normalizeTopic = options.normalizeTopic ?? canonicalTopic;
  const normalizeLanguage = options.normalizeLanguage ?? languageFamily;
  const rows: SubmissionRow[] = [];
  for (const snapshot of snapshots) {
    const { byId, byTitle } = indexProblems(snapshot.solved_problems ?? []);
    for (const submission of snapshot.recent_submissions ?? []) {
      if (!submission.submitted_at) continue;
      const ms = Date.parse(submission.submitted_at);
      if (Number.isNaN(ms)) continue;

      const problem =
        (submission.problem_id ? byId.get(submission.problem_id) : undefined) ??
        byTitle.get(submission.problem_title.trim().toLowerCase());

      rows.push({
        id: `${snapshot.platform}-${submission.submission_id}`,
        platform: snapshot.platform,
        title: submission.problem_title,
        url: submission.problem_url ?? problem?.problem_url ?? null,
        language: submission.language ? normalizeLanguage(submission.language) : null,
        status: submission.status,
        accepted: isAcceptedStatus(submission.status),
        at: submission.submitted_at,
        ms,
        difficulty: problem?.difficulty ?? "unknown",
        topics: [
          ...new Set(
            (problem?.topics ?? [])
              .map((raw) => normalizeTopic(raw))
              .filter((topic) => topic !== ""),
          ),
        ],
      });
    }
  }
  return rows;
}

export function filterSubmissions(rows: SubmissionRow[], f: SubmissionFilters): SubmissionRow[] {
  return rows.filter((row) => {
    if (f.platforms.length > 0 && !f.platforms.includes(row.platform)) return false;
    if (f.result === "accepted" && !row.accepted) return false;
    if (f.result === "failed" && row.accepted) return false;
    if (f.languages.length > 0 && (!row.language || !f.languages.includes(row.language))) {
      return false;
    }
    if (f.difficulties.length > 0 && !f.difficulties.includes(row.difficulty)) return false;
    if (f.topics.length > 0 && !row.topics.some((topic) => f.topics.includes(topic))) {
      return false;
    }
    return true;
  });
}

export function sortSubmissions(rows: SubmissionRow[], order: SortOrder): SubmissionRow[] {
  const sign = order === "newest" ? -1 : 1;
  return [...rows].sort((a, b) => sign * (a.ms - b.ms) || a.id.localeCompare(b.id));
}

export interface FilterOptions {
  platforms: string[];
  languages: string[];
  topics: string[];
}

/** The values each filter dropdown can offer, taken from what is actually loaded. */
export function filterOptions(rows: SubmissionRow[]): FilterOptions {
  const platforms = new Set<string>();
  const languages = new Set<string>();
  const topics = new Set<string>();
  for (const row of rows) {
    platforms.add(row.platform);
    if (row.language) languages.add(row.language);
    row.topics.forEach((topic) => topics.add(topic));
  }
  const sorted = (set: Set<string>) => [...set].sort((a, b) => a.localeCompare(b));
  return { platforms: sorted(platforms), languages: sorted(languages), topics: sorted(topics) };
}
