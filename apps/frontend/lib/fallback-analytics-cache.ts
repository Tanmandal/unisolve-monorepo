import { CACHE_TTL_MS } from "./cache-config";
import { deriveFallbackAnalytics, type FallbackAnalytics } from "./fallback-analytics";
import type { PlatformData } from "./types";

// Browser cache for the language/topic counts rebuilt from a platform's recent submissions
// (see fallback-analytics.ts). Same shape as platform-cache.ts: a module-level Map backed by
// localStorage, one entry per platform, best-effort, switched off when the cache window is 0.
//
// An entry belongs to one snapshot: it is only used while `updatedAt` matches that snapshot's
// `updated_at`, so a refreshed snapshot recomputes it. Entries older than the shared cache
// window are recomputed too.
const PREFIX = "dpa:fallback:v1:";

interface FallbackCacheEntry {
  savedAt: number;
  updatedAt: string;
  analytics: FallbackAnalytics;
}

const memory = new Map<string, FallbackCacheEntry>();

const keyOf = (platform: string) => `${PREFIX}${platform.trim().toLowerCase()}`;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // blocked (private mode, disabled cookies)
  }
}

function isStats(value: unknown): value is Record<string, number> | null {
  return value === null || (typeof value === "object" && !Array.isArray(value));
}

/** Guards against entries written by an older schema. */
function isEntry(value: unknown): value is FallbackCacheEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<FallbackCacheEntry>;
  const analytics = entry.analytics;
  return (
    typeof entry.savedAt === "number" &&
    typeof entry.updatedAt === "string" &&
    typeof analytics === "object" &&
    analytics !== null &&
    isStats(analytics.languages) &&
    isStats(analytics.topics)
  );
}

function readEntry(key: string): FallbackCacheEntry | null {
  const cached = memory.get(key);
  if (cached) return cached;

  const store = storage();
  try {
    const raw = store?.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isEntry(parsed)) {
      store?.removeItem(key);
      return null;
    }
    memory.set(key, parsed);
    return parsed;
  } catch {
    return null; // corrupt JSON or blocked storage
  }
}

function writeEntry(key: string, entry: FallbackCacheEntry): void {
  memory.set(key, entry);

  const store = storage();
  if (!store) return;

  try {
    store.setItem(key, JSON.stringify(entry));
  } catch {
    /* caching is best-effort; this session still has it in memory */
  }
}

/**
 * The fallback language/topic counts for a snapshot: from the cache while it still matches the
 * snapshot and is inside the cache window, otherwise rebuilt from `recent_submissions` and cached.
 */
export function fallbackAnalyticsFor(snapshot: PlatformData & { updated_at: string }): FallbackAnalytics {
  if (CACHE_TTL_MS <= 0) return deriveFallbackAnalytics(snapshot);

  const key = keyOf(snapshot.platform);
  const entry = readEntry(key);
  if (entry && entry.updatedAt === snapshot.updated_at) {
    const age = Date.now() - entry.savedAt;
    if (age >= 0 && age < CACHE_TTL_MS) return entry.analytics;
  }

  const analytics = deriveFallbackAnalytics(snapshot);
  writeEntry(key, { savedAt: Date.now(), updatedAt: snapshot.updated_at, analytics });
  return analytics;
}

/** Forget one platform's cached fallback counts, or all of them when no platform is given. */
export function clearFallbackAnalyticsCache(platform?: string): void {
  const store = storage();

  if (platform) {
    const key = keyOf(platform);
    memory.delete(key);
    try {
      store?.removeItem(key);
    } catch {
      /* ignore */
    }
    return;
  }

  memory.clear();
  try {
    if (!store) return;
    const keys: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
  } catch {
    /* ignore */
  }
}
