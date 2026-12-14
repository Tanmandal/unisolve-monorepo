import { CACHE_TTL_MS } from "./cache-config";
import type { OwnerProfile, StoredSnapshot } from "./types";

// Remembers the last Gist API response together with its ETag, so the next request can send
// `If-None-Match` and GitHub can answer 304 Not Modified (which does not count against the
// rate limit) instead of resending everything. Same shape as platform-cache.ts: a module-level
// Map backed by localStorage, one entry per Gist, best-effort, and switched off when the
// shared cache window is 0.
//
// Unlike the snapshot cache this entry has no expiry of its own: an ETag is a validator, and
// GitHub decides whether it is still current. The ETag and the contents it describes are
// always stored together, so an ETag is never sent without the data a 304 would need.
const PREFIX = "dpa:gist:v1:";

export interface GistCacheContents {
  snapshots: Record<string, StoredSnapshot>;
  owner: OwnerProfile | null;
}

interface GistCacheEntry {
  etag: string;
  savedAt: number;
  contents: GistCacheContents;
}

const memory = new Map<string, GistCacheEntry>();

const keyOf = (gistId: string) => `${PREFIX}${gistId}`;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // blocked (private mode, disabled cookies)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Guards against entries written by an older schema or damaged storage. */
function isEntry(value: unknown): value is GistCacheEntry {
  if (!isRecord(value)) return false;
  const { etag, savedAt, contents } = value;
  return (
    typeof etag === "string" &&
    etag !== "" &&
    typeof savedAt === "number" &&
    isRecord(contents) &&
    isRecord(contents.snapshots) &&
    (contents.owner === null || isRecord(contents.owner))
  );
}

/** The ETag and contents last stored for this Gist, or null when there are none. */
export function readGistCache(gistId: string): { etag: string; contents: GistCacheContents } | null {
  if (CACHE_TTL_MS <= 0) return null;

  const key = keyOf(gistId);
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

/** Store a 200 response's ETag with the contents parsed from it. */
export function writeGistCache(gistId: string, etag: string, contents: GistCacheContents): void {
  if (CACHE_TTL_MS <= 0 || etag === "") return;

  const key = keyOf(gistId);
  const entry: GistCacheEntry = { etag, savedAt: Date.now(), contents };
  memory.set(key, entry);

  try {
    storage()?.setItem(key, JSON.stringify(entry));
  } catch {
    // Quota is shared with the snapshot cache, which matters more. Stay memory-only; the
    // next reload simply makes a normal request.
  }
}

/** Forget one Gist's cached response, or all of them when no id is given. */
export function clearGistCache(gistId?: string): void {
  const store = storage();

  if (gistId) {
    const key = keyOf(gistId);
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
