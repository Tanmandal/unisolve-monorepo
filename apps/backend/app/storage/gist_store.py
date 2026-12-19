"""Snapshot storage on top of GitHubGistClient.

One Gist holds manifest.json plus one <platform>.json per platform. Every write is a
single PATCH containing only the files that changed, so other platforms' files are
never touched.

Which Gist? Resolved once per process and cached:
  1. GITHUB_GIST_ID, if set. If it is invalid or inaccessible that is an error; a
     replacement is never created.
  2. Otherwise the token owner's Gists are listed and the one whose description equals
     GITHUB_GIST_NAME (and whose manifest.json is valid) is used. If several match, the
     oldest valid one wins; the others are left untouched and a warning is logged.
  3. Only if listing completed and nothing matched, a new public Gist is created -- and
     only by write paths (save, record_failure, initialize). Reads never create or modify.
  Discovery that fails, is incomplete or finds only invalid candidates raises instead of
  creating anything.

Concurrency: resolution and read-modify-write are serialized by in-process locks. They do
NOT coordinate separate processes/serverless instances: GitHub has no atomic
create-if-absent or conditional write, so two cold instances can each create a Gist, and
overlapping writes can lose a manifest update (platform files are unaffected). After
creating, the store re-lists and adopts the oldest Gist, which converges later restarts.
Pin GITHUB_GIST_ID in production to avoid the race entirely.
"""

import asyncio
import json
import logging
import re
from collections.abc import Callable
from datetime import datetime, timedelta, timezone

from pydantic import ValidationError

from app.config import Settings, get_settings
from app.models.common import PlatformData
from app.models.owner import OwnerProfile
from app.storage.exceptions import (
    GistCreationError,
    GistDiscoveryError,
    GistNotFoundError,
    InvalidPlatformError,
    SnapshotCorruptedError,
    StorageError,
)
from app.storage.models import (
    SCHEMA_VERSION,
    Manifest,
    PlatformEntry,
    SaveResult,
    StoredSnapshot,
    entry_for,
)
from app.storage.snapshot_policy import should_replace
from app.tools.github_gist import (
    Gist,
    GitHubGistClient,
    GitHubGistError,
    RequestError,
    ResponseParsingError,
)

logger = logging.getLogger(__name__)

MANIFEST_FILE = "manifest.json"
PROFILE_FILE = "profile.json"  # the owner's public details; not a platform snapshot
_RESERVED_KEYS = frozenset({"manifest", "profile"})
_PLATFORM_KEY = re.compile(r"^[a-z0-9_-]{1,32}$")
_MAX_ERROR_LEN = 300
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _file_name(platform: str) -> str:
    if not _PLATFORM_KEY.match(platform) or platform in _RESERVED_KEYS:
        raise InvalidPlatformError(f"Invalid platform key: {platform!r}")
    return f"{platform}.json"


class GistStore:
    # In-memory cache for snapshots to avoid repeated Gist fetches within TTL
    _snapshot_cache: dict[str, tuple[StoredSnapshot, datetime]]
    _all_cache: dict[str, StoredSnapshot] | None
    _all_cache_time: datetime | None
    _cache_ttl: timedelta
    _cache_version: int

    def __init__(
        self,
        client: GitHubGistClient | None = None,
        settings: Settings | None = None,
        *,
        clock: Callable[[], datetime] = _utcnow,
        discovery_page_size: int = 100,
        discovery_max_pages: int = 10,
    ) -> None:
        self._settings = settings or (client.settings if client else None) or get_settings()
        self._allow_partial = self._settings.allow_partial_snapshots
        self._owns_client = client is None
        self._client = client or GitHubGistClient(self._settings)
        self._clock = clock
        self._page_size = discovery_page_size
        self._max_pages = discovery_max_pages
        # Initialize in-memory caches
        self._snapshot_cache = {}
        self._all_cache = None
        self._all_cache_time = None
        self._cache_ttl = timedelta(hours=self._settings.data_refresh_interval_hours)
        self._cache_version = 0

        self._explicit_id = (self._settings.github_gist_id or "").strip() or None
        self._marker = self._settings.github_gist_name.strip()
        if not self._marker:
            raise ValueError("GITHUB_GIST_NAME must not be blank.")
        self._gist_id: str | None = None  # resolved Gist, cached for the process
        self._resolve_lock = asyncio.Lock()
        self._write_lock = asyncio.Lock()

    @property
    def gist_id(self) -> str | None:
        """The resolved Gist ID once known (after the first operation), else None."""
        return self._gist_id

    async def gist_url(self) -> str | None:
        """Public HTML URL of the snapshot Gist, or None if none exists. Never creates."""
        gist_id = await self._resolve(create=False)
        return f"https://gist.github.com/{gist_id}" if gist_id else None

    async def __aenter__(self) -> "GistStore":
        return self

    async def __aexit__(self, *exc_info: object) -> None:
        await self.close()

    async def close(self) -> None:
        if self._owns_client:
            await self._client.close()

    # ---- Gist resolution --------------------------------------------------------
    async def _resolve(self, *, create: bool) -> str | None:
        """Gist ID to use, or None if there is none and `create` is False."""
        if self._gist_id:
            return self._gist_id
        async with self._resolve_lock:
            if self._gist_id:
                return self._gist_id
            if self._explicit_id:
                await self._fetch(self._explicit_id)  # must exist and be accessible
                self._gist_id = self._explicit_id
                return self._gist_id
            found = await self._discover()
            if found is None and create:
                found = await self._create_gist()
            self._gist_id = found
            return found

    async def _fetch(self, gist_id: str) -> Gist:
        try:
            return await self._client.get(gist_id)
        except RequestError as exc:
            if exc.status_code == 404:
                if self._gist_id == gist_id:
                    self._gist_id = None
                # The Gist is gone, so every cached snapshot is stale.
                self._cache_version += 1
                self._snapshot_cache.clear()
                self._all_cache = None
                self._all_cache_time = None
                raise GistNotFoundError(
                    f"Gist {gist_id} was not found or is not accessible with this token. "
                    "If GITHUB_GIST_ID is set, check it; it is never replaced automatically."
                ) from exc
            raise

    async def _discover(self) -> str | None:
        """Oldest valid Gist matching the marker; None only if listing completed with no match."""
        matches: list[Gist] = []
        complete = False
        for page in range(1, self._max_pages + 1):
            try:
                gists = await self._client.list_gists(page, self._page_size)
            except (RequestError, ResponseParsingError) as exc:
                raise GistDiscoveryError(
                    f"Could not list Gists to find '{self._marker}': {exc} Nothing was created. "
                    "Retry, or set GITHUB_GIST_ID."
                ) from exc
            matches.extend(g for g in gists if g.description == self._marker)
            if len(gists) < self._page_size:
                complete = True
                break
        if not complete:
            raise GistDiscoveryError(
                f"Gist listing was not exhausted after {self._max_pages} pages, so '{self._marker}' "
                "cannot be ruled out. Nothing was created. Set GITHUB_GIST_ID."
            )
        if not matches:
            return None

        matches.sort(key=lambda g: (g.created_at is None, g.created_at or _EPOCH, g.id))
        if len(matches) > 1:
            logger.warning(
                "Found %d Gists named %r (%s). Using the oldest valid one; the others are left untouched.",
                len(matches), self._marker, ", ".join(g.id for g in matches),
            )
        for gist in matches:
            if await self._has_valid_manifest(gist.id):
                return gist.id
        raise GistDiscoveryError(
            f"Found Gist(s) named '{self._marker}' ({', '.join(g.id for g in matches)}) but none has a "
            f"valid {MANIFEST_FILE} (schema_version {SCHEMA_VERSION}). Nothing was created. Fix or "
            "remove them, set GITHUB_GIST_ID, or change GITHUB_GIST_NAME."
        )

    async def _has_valid_manifest(self, gist_id: str) -> bool:
        try:
            gist = await self._fetch(gist_id)
            text = await self._read_text(gist, MANIFEST_FILE)
        except GistNotFoundError:
            return False
        except RequestError as exc:
            raise GistDiscoveryError(f"Could not read {MANIFEST_FILE} of Gist {gist_id}: {exc}") from exc
        if text is None:
            return False
        try:
            raw = json.loads(text)
            if not isinstance(raw, dict) or raw.get("schema_version") != SCHEMA_VERSION:
                return False
            Manifest.model_validate(raw)
        except (ValueError, ValidationError):
            return False
        return True

    async def _create_gist(self) -> str:
        try:
            gist = await self._client.create(
                {MANIFEST_FILE: Manifest().model_dump_json(indent=2)},
                description=self._marker,
                public=True,
            )
        except GitHubGistError as exc:
            raise GistCreationError(
                f"Could not create the snapshot Gist: {exc} No fallback storage is used."
            ) from exc
        logger.info("Created public Gist %s. Set GITHUB_GIST_ID=%s to pin it.", gist.id, gist.id)
        # Converge with any Gist another instance created meanwhile: the oldest wins.
        try:
            found = await self._discover()
        except (StorageError, GitHubGistError) as exc:
            logger.warning("Could not re-check for duplicate Gists after creating %s: %s", gist.id, exc)
            return gist.id
        if found and found != gist.id:
            logger.warning("Using older Gist %s; the newly created %s is left untouched.", found, gist.id)
        return found or gist.id

    # ---- low-level reads --------------------------------------------------------
    async def _read_text(self, gist: Gist, name: str) -> str | None:
        file = gist.files.get(name)
        if file is None:
            return None
        if file.truncated or file.content is None:
            if not file.raw_url:
                raise SnapshotCorruptedError(f"{name} is truncated and has no raw_url.")
            return await self._client.fetch_raw(file.raw_url)
        return file.content

    async def _parse_snapshot(self, gist: Gist, platform: str) -> StoredSnapshot | None:
        name = _file_name(platform)
        text = await self._read_text(gist, name)
        if text is None:
            return None
        try:
            return StoredSnapshot.model_validate_json(text)
        except ValidationError as exc:
            raise SnapshotCorruptedError(f"{name} is not a valid snapshot.") from exc

    async def _parse_manifest(self, gist: Gist) -> Manifest:
        text = await self._read_text(gist, MANIFEST_FILE)
        if text is None:
            return Manifest()
        try:
            return Manifest.model_validate_json(text)
        except ValidationError:
            # Never block saving because of a damaged manifest; it is rewritten on the next save.
            logger.warning("%s is invalid; starting from an empty manifest.", MANIFEST_FILE)
            return Manifest()

    async def _existing_gist(self) -> Gist | None:
        """Reads: the resolved Gist, or None if none exists. Never creates."""
        gist_id = await self._resolve(create=False)
        return None if gist_id is None else await self._fetch(gist_id)

    async def _resolve_for_write(self) -> str:
        gist_id = await self._resolve(create=True)
        assert gist_id is not None
        return gist_id

    # ---- public API -------------------------------------------------------------
    async def initialize(self) -> Manifest:
        """Locate (or create) the Gist and add manifest.json if it is missing.

        Idempotent and safe to call repeatedly or concurrently. Never overwrites existing
        files. Raises ConfigurationError (no token), GistNotFoundError (bad GITHUB_GIST_ID),
        GistDiscoveryError, GistCreationError or AuthenticationError.
        """
        gist_id = await self._resolve_for_write()
        async with self._write_lock:
            gist = await self._fetch(gist_id)
            if not gist.public:
                logger.warning("Gist %s is not public; the frontend contract expects a public Gist.", gist.id)
            if MANIFEST_FILE in gist.files:
                return await self._parse_manifest(gist)
            manifest = Manifest()
            await self._client.update(gist_id, {MANIFEST_FILE: manifest.model_dump_json(indent=2)})
            return manifest

    async def load_manifest(self) -> Manifest:
        gist = await self._existing_gist()
        return Manifest() if gist is None else await self._parse_manifest(gist)

    def _cache_is_fresh(self, now: datetime, cached_at: datetime) -> bool:
        age = now - cached_at
        return timedelta(0) <= age < self._cache_ttl

    async def load(self, platform: str) -> StoredSnapshot | None:
        """Stored snapshot, or None if there is none. Raises SnapshotCorruptedError.

        Uses an in-memory cache to avoid repeated Gist fetches within TTL.
        """
        _file_name(platform)
        now = self._clock()
        cached = self._snapshot_cache.get(platform)
        if cached is not None:
            snapshot, cached_at = cached
            if self._cache_is_fresh(now, cached_at):
                return snapshot

        version = self._cache_version
        try:
            gist = await self._existing_gist()
            snapshot = None if gist is None else await self._parse_snapshot(gist, platform)
        except Exception:
            if self._cache_version == version:
                self._snapshot_cache.pop(platform, None)
            raise

        if self._cache_version == version:
            cached = self._snapshot_cache.get(platform)
            if cached is None or cached[1] <= now:
                if snapshot is not None:
                    self._snapshot_cache[platform] = (snapshot, now)
                else:
                    self._snapshot_cache.pop(platform, None)
        return snapshot

    async def load_all(self) -> dict[str, StoredSnapshot]:
        """All readable snapshots keyed by platform. Corrupted files are logged and skipped.

        Uses an in-memory cache to avoid repeated Gist fetches within TTL.
        """
        now = self._clock()
        if self._all_cache is not None and self._all_cache_time is not None:
            if self._cache_is_fresh(now, self._all_cache_time):
                return dict(self._all_cache)

        version = self._cache_version
        gist = await self._existing_gist()
        result: dict[str, StoredSnapshot] = {}
        if gist is not None:
            for name in sorted(gist.files):
                if name in (MANIFEST_FILE, PROFILE_FILE) or not name.endswith(".json"):
                    continue
                platform = name.removesuffix(".json")
                if not _PLATFORM_KEY.match(platform):
                    continue
                try:
                    snapshot = await self._parse_snapshot(gist, platform)
                except SnapshotCorruptedError:
                    logger.warning("Skipping unreadable snapshot file %s.", name)
                    continue
                if snapshot is not None:
                    result[platform] = snapshot

        if self._cache_version == version and (
            self._all_cache_time is None or self._all_cache_time <= now
        ):
            self._all_cache = result
            self._all_cache_time = now
            # Keep per-platform cache aligned with the full Gist read.
            for platform in list(self._snapshot_cache):
                if platform not in result:
                    del self._snapshot_cache[platform]
            for platform, snapshot in result.items():
                self._snapshot_cache[platform] = (snapshot, now)
        return dict(result)

    async def save(self, platform: str, data: PlatformData) -> SaveResult:
        """Apply snapshot protection, then persist snapshot (if accepted) and manifest in one PATCH."""
        name = _file_name(platform)
        gist_id = await self._resolve_for_write()
        async with self._write_lock:
            gist = await self._fetch(gist_id)
            manifest = await self._parse_manifest(gist)
            try:
                existing = await self._parse_snapshot(gist, platform)
            except SnapshotCorruptedError:
                logger.warning("Existing %s is unreadable; treating as missing.", name)
                existing = None

            now = self._clock()
            replace, reason = should_replace(existing, data, allow_partial=self._allow_partial)
            files: dict[str, str | None] = {}

            if replace:
                snapshot = StoredSnapshot(**data.model_dump(), updated_at=now)
                status = "success" if snapshot.metadata.is_complete else "partial"
                files[name] = snapshot.model_dump_json(indent=2)
            else:
                snapshot = existing
                status = "rejected"

            entry = entry_for(snapshot, status=status, attempted_at=now)
            manifest.platforms[platform] = entry
            manifest.last_sync_attempt = now
            files[MANIFEST_FILE] = manifest.model_dump_json(indent=2)

            await self._client.update(gist_id, files)

            # Invalidate caches after a write so the next read reflects the new Gist state.
            self._cache_version += 1
            self._snapshot_cache.pop(platform, None)
            self._all_cache = None
            self._all_cache_time = None

            return SaveResult(accepted=replace, reason=reason, snapshot=snapshot, entry=entry)

    async def record_failure(self, platform: str, error: str) -> PlatformEntry:
        """Record a failed refresh attempt. The stored snapshot is left untouched."""
        _file_name(platform)
        gist_id = await self._resolve_for_write()
        async with self._write_lock:
            gist = await self._fetch(gist_id)
            manifest = await self._parse_manifest(gist)
            now = self._clock()
            previous = manifest.platforms.get(platform)
            entry = previous.model_copy() if previous else PlatformEntry(status="failed")
            entry.status = "failed"
            entry.last_attempted_at = now
            entry.last_error = error[:_MAX_ERROR_LEN]
            manifest.platforms[platform] = entry
            manifest.last_sync_attempt = now
            await self._client.update(gist_id, {MANIFEST_FILE: manifest.model_dump_json(indent=2)})
            return entry

    async def load_owner(self) -> OwnerProfile | None:
        """The owner details stored in the Gist, or None if absent or unreadable."""
        gist = await self._existing_gist()
        return None if gist is None else await self._parse_owner(gist)

    async def sync_owner(self, owner: OwnerProfile) -> bool:
        """Store `owner` as profile.json in the Gist if it differs from what is there.

        Returns True when the file was written. Only profile.json is touched, so snapshots
        and the manifest are never affected. The frontend reads this file straight from the
        Gist, so the backend is not needed to show the profile header.
        """
        gist_id = await self._resolve_for_write()
        async with self._write_lock:
            gist = await self._fetch(gist_id)
            if await self._parse_owner(gist) == owner:
                return False
            await self._client.update(gist_id, {PROFILE_FILE: owner.model_dump_json(indent=2)})
            return True

    async def _parse_owner(self, gist: Gist) -> OwnerProfile | None:
        text = await self._read_text(gist, PROFILE_FILE)
        if text is None:
            return None
        try:
            return OwnerProfile.model_validate_json(text)
        except ValidationError:
            logger.warning("%s is invalid; it will be rewritten on the next sync.", PROFILE_FILE)
            return None