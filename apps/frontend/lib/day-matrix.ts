import { currentRun, isAcceptedStatus, utcDayIndex } from "./derived-stats";
import type { PlatformData, Submission } from "./types";

const DAY_MS = 86_400_000;

/** Snapshots whose daily buckets have already been reconciled, so they are not reconciled twice. */
const reconciledSnapshots = new WeakSet<PlatformData>();

/** One active UTC day on the submission calendar. */
export interface DayCell {
  /** YYYY-MM-DD, UTC. */
  date: string;
  /** Submissions that day, any verdict. */
  total: number;
  /** Null when the pass/fail split is not known for this day. */
  accepted: number | null;
  failed: number | null;
  /** True only when every submission of the day was seen with its verdict. */
  splitKnown: boolean;
  /** Last day of the current streak (only set for streaks of 2+ days). */
  isStreakHead: boolean;
  /** Highest-volume day in the history (only set when volume varies). */
  isPeak: boolean;
}

export interface DayMatrix {
  /** Active days only, ascending by date. */
  days: DayCell[];
  /** Years that have at least one active day, ascending. */
  years: number[];
  maxTotal: number;
  /** Active days whose pass/fail split is known. */
  splitDays: number;
  /** Where the per-day volume came from. */
  source: "calendar" | "submissions";
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function normalizeDateKey(raw: string): string | null {
  const key = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const ms = Date.parse(`${key}T00:00:00Z`);
  return !Number.isNaN(ms) && isoDay(ms) === key ? key : null;
}

function dayStartMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function shiftDate(date: string, days: number): string {
  return isoDay(dayStartMs(date) + days * DAY_MS);
}

interface SubmissionEntry {
  /** Original submission, kept so the returned snapshot preserves the input objects. */
  sub: Submission;
  /** Effective timestamp after any day reassignment. */
  ms: number;
}

function collectEntries(submissions: Submission[]): Map<string, SubmissionEntry[]> {
  const buckets = new Map<string, SubmissionEntry[]>();
  for (const sub of submissions) {
    if (!sub.submitted_at) continue;
    const ms = Date.parse(sub.submitted_at);
    if (Number.isNaN(ms)) continue;
    const key = isoDay(ms);
    const entries = buckets.get(key) ?? [];
    entries.push({ sub, ms });
    buckets.set(key, entries);
  }
  for (const entries of buckets.values()) entries.sort((a, b) => a.ms - b.ms);
  return buckets;
}

function collectCalendar(snapshot: PlatformData): Map<string, number> {
  const calendar = new Map<string, number>();
  for (const [raw, count] of Object.entries(snapshot.activity?.daily_counts ?? {})) {
    const key = normalizeDateKey(raw);
    if (key && count > 0) calendar.set(key, count);
  }
  return calendar;
}

interface NeighborCandidate {
  side: "prev" | "next";
  date: string;
  /** Only the neighbor's excess submissions (the ones its calendar does not count). */
  entries: SubmissionEntry[];
  /** Temporal distance from the deficit day's edge to the nearest movable submission. */
  gapMs: number;
}

function neighborCandidates(
  date: string,
  calendar: Map<string, number>,
  buckets: Map<string, SubmissionEntry[]>,
): NeighborCandidate[] {
  const startMs = dayStartMs(date);
  const endMs = startMs + DAY_MS;
  const candidates: NeighborCandidate[] = [];

  for (const side of ["prev", "next"] as const) {
    const neighbor = shiftDate(date, side === "prev" ? -1 : 1);
    const calendarCount = calendar.get(neighbor) ?? 0;
    const entries = buckets.get(neighbor) ?? [];
    const excess = Math.max(0, entries.length - calendarCount);
    if (excess === 0) continue;

    // Previous-day excess is taken from the end of the day (latest submissions), next-day
    // excess from the beginning (earliest submissions), so what stays matches the calendar.
    const movable = side === "prev" ? entries.slice(-excess) : entries.slice(0, excess);
    const edge = side === "prev" ? movable[movable.length - 1] : movable[0];
    const gapMs = side === "prev" ? Math.abs(startMs - edge.ms) : Math.abs(edge.ms - endMs);
    candidates.push({ side, date: neighbor, entries: movable, gapMs });
  }

  // When both neighbors have orphan volume, take from the one whose orphan submissions sit
  // closest in time to the deficit day. Ties prefer the previous day.
  candidates.sort((a, b) => a.gapMs - b.gapMs || (a.side === "prev" ? -1 : 1));
  return candidates;
}

interface DeficitDay {
  date: string;
  need: number;
}

function collectUndated(submissions: Submission[]): {
  all: Submission[];
  leading: Submission[];
  newestDatedDay: string | null;
} {
  const all: Submission[] = [];
  const leading: Submission[] = [];
  let sawDated = false;
  let newestDatedMs = Number.NEGATIVE_INFINITY;

  for (const sub of submissions) {
    const ms = sub.submitted_at ? Date.parse(sub.submitted_at) : Number.NaN;
    if (Number.isNaN(ms)) {
      all.push(sub);
      if (!sawDated) leading.push(sub);
    } else {
      sawDated = true;
      if (ms > newestDatedMs) newestDatedMs = ms;
    }
  }

  return {
    all,
    leading,
    newestDatedDay: Number.isFinite(newestDatedMs) ? isoDay(newestDatedMs) : null,
  };
}

function assignUndatedToDeficits(
  undated: Submission[],
  deficits: DeficitDay[],
  movedMs: Map<Submission, number>,
): void {
  // Assign newest-first so leading rows in newest-first feeds map to the most recent day.
  const newestFirst = [...deficits].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  let offset = 0;
  for (const { date, need } of newestFirst) {
    const noonMs = dayStartMs(date) + DAY_MS / 2;
    for (let i = 0; i < need && offset < undated.length; i += 1, offset += 1) {
      movedMs.set(undated[offset], noonMs);
    }
  }
}

/**
 * Reconciles a platform's calendar days with its submission timestamps when a platform
 * bucketed its calendar in a site timezone (for example IST) while submissions carry UTC
 * times. A submission just before or after UTC midnight can then appear on the neighboring
 * calendar day, leaving one day with volume but too few (or no) verdicts and its neighbor
 * with more verdicts than its own calendar counted.
 *
 * For every day with unaccounted volume (calendar total above the submissions seen on it),
 * oldest first, orphan verdicts are moved in from an adjacent day when one has excess. If
 * any calendar deficit still remains and undated submissions (`submitted_at: null`, such as
 * relative-time entries) account for the deficit 1-to-1 without ambiguity, they are placed
 * onto those deficit days. The reconciliation happens inside this single platform's snapshot
 * only, never across platforms.
 */
export function normalizePlatformDays(snapshot: PlatformData): PlatformData {
  if (reconciledSnapshots.has(snapshot)) return snapshot;

  const calendar = collectCalendar(snapshot);
  if (calendar.size === 0) {
    reconciledSnapshots.add(snapshot);
    return snapshot;
  }

  const buckets = collectEntries(snapshot.recent_submissions);
  const deficitDates = [...calendar.keys()]
    .filter((date) => (buckets.get(date)?.length ?? 0) < (calendar.get(date) ?? 0))
    .sort();
  const movedMs = new Map<Submission, number>();

  for (const date of deficitDates) {
    let need = (calendar.get(date) ?? 0) - (buckets.get(date)?.length ?? 0);
    if (need <= 0) continue;

    for (const candidate of neighborCandidates(date, calendar, buckets)) {
      if (need <= 0) break;
      const take = Math.min(need, candidate.entries.length);
      if (take <= 0) continue;

      const selected =
        candidate.side === "prev"
          ? candidate.entries.slice(-take)
          : candidate.entries.slice(0, take);
      const fullEntries = buckets.get(candidate.date) ?? [];
      const remaining =
        candidate.side === "prev"
          ? fullEntries.slice(0, fullEntries.length - take)
          : fullEntries.slice(take);

      if (remaining.length > 0) buckets.set(candidate.date, remaining);
      else buckets.delete(candidate.date);

      const target = buckets.get(date) ?? [];
      for (const entry of selected) {
        const timeOfDay = entry.ms - dayStartMs(isoDay(entry.ms));
        const newMs = dayStartMs(date) + timeOfDay;
        target.push({ sub: entry.sub, ms: newMs });
        movedMs.set(entry.sub, newMs);
      }
      target.sort((a, b) => a.ms - b.ms);
      buckets.set(date, target);
      need -= take;
    }
  }

  const remainingDeficits: DeficitDay[] = [];
  let totalDeficit = 0;
  for (const [date, count] of calendar) {
    const need = count - (buckets.get(date)?.length ?? 0);
    if (need > 0) {
      remainingDeficits.push({ date, need });
      totalDeficit += need;
    }
  }

  if (remainingDeficits.length > 0) {
    const { all, leading, newestDatedDay } = collectUndated(snapshot.recent_submissions);
    if (all.length > 0 && all.length === totalDeficit) {
      assignUndatedToDeficits(all, remainingDeficits, movedMs);
    } else if (leading.length > 0 && newestDatedDay !== null) {
      const recentDeficits = remainingDeficits.filter((d) => d.date >= newestDatedDay);
      const recentNeed = recentDeficits.reduce((sum, d) => sum + d.need, 0);
      if (recentNeed > 0 && leading.length === recentNeed) {
        assignUndatedToDeficits(leading, recentDeficits, movedMs);
      }
    }
  }

  if (movedMs.size === 0) {
    reconciledSnapshots.add(snapshot);
    return snapshot;
  }

  const normalized: PlatformData = {
    ...snapshot,
    recent_submissions: snapshot.recent_submissions.map((sub) => {
      const ms = movedMs.get(sub);
      return ms === undefined ? sub : { ...sub, submitted_at: new Date(ms).toISOString() };
    }),
  };
  reconciledSnapshots.add(normalized);
  return normalized;
}

/** Marks a snapshot whose per-platform days were already normalized (e.g. a merged one). */
export function markDaysNormalized(snapshot: PlatformData): PlatformData {
  reconciledSnapshots.add(snapshot);
  return snapshot;
}

/**
 * Merges the activity calendar (volume per day, no verdicts) with the submission list
 * (verdicts, but possibly only the newest few) into one cell per active day.
 *
 * A day's pass/fail split is only reported when the submission list accounts for every
 * submission the calendar counted that day. Otherwise it stays unknown rather than being
 * guessed, so a half-covered day never shows a misleading pass rate.
 */
export function buildDayMatrix(snapshot: PlatformData, nowMs: number = Date.now()): DayMatrix {
  const normalized = normalizePlatformDays(snapshot);
  const seen = new Map<string, { accepted: number; failed: number }>();
  for (const submission of normalized.recent_submissions) {
    if (!submission.submitted_at) continue;
    const ms = Date.parse(submission.submitted_at);
    if (Number.isNaN(ms)) continue;
    const key = isoDay(ms);
    const entry = seen.get(key) ?? { accepted: 0, failed: 0 };
    if (isAcceptedStatus(submission.status)) entry.accepted += 1;
    else entry.failed += 1;
    seen.set(key, entry);
  }

  const calendar = collectCalendar(normalized);

  const source = calendar.size > 0 ? "calendar" : "submissions";
  const keys = [...new Set([...calendar.keys(), ...seen.keys()])].sort();

  const days: DayCell[] = keys.map((date) => {
    const verdicts = seen.get(date);
    const counted = verdicts ? verdicts.accepted + verdicts.failed : 0;
    const calendarTotal = calendar.get(date) ?? 0;
    const splitKnown = verdicts !== undefined && counted > 0 && counted >= calendarTotal;
    return {
      date,
      total: Math.max(calendarTotal, counted),
      accepted: splitKnown ? verdicts.accepted : null,
      failed: splitKnown ? verdicts.failed : null,
      splitKnown,
      isStreakHead: false,
      isPeak: false,
    };
  });

  let maxTotal = 0;
  for (const day of days) if (day.total > maxTotal) maxTotal = day.total;

  // Peak day: the latest day that reached the maximum volume.
  if (maxTotal >= 2) {
    for (let i = days.length - 1; i >= 0; i -= 1) {
      if (days[i].total === maxTotal) {
        days[i].isPeak = true;
        break;
      }
    }
  }

  // Streak head: the newest day of the run that ends today (or yesterday).
  const dayIndexes = new Set(days.map((day) => Math.floor(Date.parse(`${day.date}T00:00:00Z`) / DAY_MS)));
  const today = utcDayIndex(nowMs);
  const run = currentRun(dayIndexes, today);
  if (run >= 2) {
    const head = dayIndexes.has(today) ? today : today - 1;
    const headDate = isoDay(head * DAY_MS);
    const cell = days.find((day) => day.date === headDate);
    if (cell) cell.isStreakHead = true;
  }

  return {
    days,
    years: [...new Set(days.map((day) => Number(day.date.slice(0, 4))))].sort((a, b) => a - b),
    maxTotal,
    splitDays: days.filter((day) => day.splitKnown).length,
    source,
  };
}
