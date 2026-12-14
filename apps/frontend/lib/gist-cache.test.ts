import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearGistCache } from "./gist-cache";
import { fetchGistContents, GistSyncError } from "./gist-sync";

const GIST_URL = "https://gist.github.com/someone/abc123";
const API_URL = "https://api.github.com/gists/abc123";

const snapshot = {
  platform: "leetcode",
  username: "u",
  profile_url: null,
  fetched_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  statistics: { language_stats: {}, topic_stats: {} },
  solved_problems: [],
  recent_submissions: [],
  activity: null,
  metadata: { failed_sections: [], warnings: [] },
};

function gistResponse(etag: string | null): Response {
  return new Response(
    JSON.stringify({ files: { "leetcode.json": { content: JSON.stringify(snapshot) } } }),
    { status: 200, headers: etag ? { etag } : {} },
  );
}

function sentHeaders(fetchMock: ReturnType<typeof vi.fn>, call: number): Record<string, string> {
  return (fetchMock.mock.calls[call][1] as RequestInit).headers as Record<string, string>;
}

describe("fetchGistContents conditional requests", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clearGistCache();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearGistCache();
  });

  it("sends no If-None-Match the first time, then the stored ETag", async () => {
    fetchMock.mockResolvedValueOnce(gistResponse('W/"v1"'));
    await fetchGistContents(GIST_URL);
    expect(fetchMock.mock.calls[0][0]).toBe(API_URL);
    expect(sentHeaders(fetchMock, 0)["If-None-Match"]).toBeUndefined();

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }));
    await fetchGistContents(GIST_URL);
    expect(sentHeaders(fetchMock, 1)["If-None-Match"]).toBe('W/"v1"');
  });

  it("serves the stored contents on 304 Not Modified", async () => {
    fetchMock.mockResolvedValueOnce(gistResponse('"v1"'));
    const first = await fetchGistContents(GIST_URL);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }));
    const second = await fetchGistContents(GIST_URL);

    expect(second.snapshots.leetcode?.updated_at).toBe(first.snapshots.leetcode?.updated_at);
    expect(second.owner).toBe(first.owner);
  });

  it("replaces the stored ETag when the Gist changed", async () => {
    fetchMock.mockResolvedValueOnce(gistResponse('"v1"'));
    await fetchGistContents(GIST_URL);
    fetchMock.mockResolvedValueOnce(gistResponse('"v2"'));
    await fetchGistContents(GIST_URL);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }));
    await fetchGistContents(GIST_URL);
    expect(sentHeaders(fetchMock, 2)["If-None-Match"]).toBe('"v2"');
  });

  it("does not store anything when the response has no ETag", async () => {
    fetchMock.mockResolvedValueOnce(gistResponse(null));
    await fetchGistContents(GIST_URL);

    fetchMock.mockResolvedValueOnce(gistResponse(null));
    await fetchGistContents(GIST_URL);
    expect(sentHeaders(fetchMock, 1)["If-None-Match"]).toBeUndefined();
  });

  it("forgets the stored copy when the Gist is gone", async () => {
    fetchMock.mockResolvedValueOnce(gistResponse('"v1"'));
    await fetchGistContents(GIST_URL);

    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 404 }));
    await expect(fetchGistContents(GIST_URL)).rejects.toMatchObject({ kind: "not_found" });

    fetchMock.mockResolvedValueOnce(gistResponse('"v2"'));
    await fetchGistContents(GIST_URL);
    expect(sentHeaders(fetchMock, 2)["If-None-Match"]).toBeUndefined();
  });

  it("still reports other errors", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    await expect(fetchGistContents(GIST_URL)).rejects.toBeInstanceOf(GistSyncError);
  });
});
