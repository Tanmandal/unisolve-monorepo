"""Live incremental check for the DMOJ adapter (full walk, then a resumed walk)."""

import asyncio
import sys
from datetime import datetime, timezone

from app.config import Settings
from app.models.common import PlatformData
from app.scrapers.dmoj.scraper import DmojScraper


class MemStore:
    def __init__(self, snapshot: PlatformData | None = None) -> None:
        self.snapshot = snapshot

    async def load(self, platform: str) -> PlatformData | None:
        return self.snapshot

    async def save(self, platform: str, data: PlatformData) -> None:
        self.snapshot = data

    async def close(self) -> None:
        pass


async def run(handle: str) -> int:
    settings = Settings(_env_file=None, dmoj_username=handle)
    store = MemStore()
    async with DmojScraper(settings=settings, store=store) as scraper:
        first = await scraper.fetch_all(handle)
    print(f"[full]  solved={len(first.solved_problems)} subs={len(first.recent_submissions)} "
          f"status={first.metadata.solved_problems_status} warnings={first.metadata.warnings}")
    assert first.metadata.is_complete

    # Resume with a snapshot whose newest submission is the current newest one.
    # The incremental walk should only fetch the pages holding newer rows.
    store.snapshot = first
    async with DmojScraper(settings=settings, store=store) as scraper:
        calls: list[str] = []
        orig = scraper._client.get

        async def counting_get(path, params=None):
            calls.append(f"{path}?{params}")
            return await orig(path, params)

        scraper._client.get = counting_get  # type: ignore[method-assign]
        second = await scraper.fetch_all(handle)
    print(f"[incr]  solved={len(second.solved_problems)} subs={len(second.recent_submissions)} "
          f"status={second.metadata.solved_problems_status}")
    print(f"        requests={len(calls)}: {calls}")
    print(f"        warnings={second.metadata.warnings}")
    assert second.metadata.is_complete
    assert len(second.recent_submissions) == len(first.recent_submissions), (
        "incremental merge changed the history size with no new submissions"
    )
    assert len(second.solved_problems) == len(first.solved_problems)

    # Now pretend the stored snapshot's newest row is an old one so the walk has to
    # walk several pages back to overlap it.
    from app.models.common import Submission

    older = first.model_copy(
        update={
            "recent_submissions": [
                Submission(
                    submission_id=str(first.recent_submissions[-1].submission_id),
                    problem_id=first.recent_submissions[-1].problem_id,
                    problem_title=first.recent_submissions[-1].problem_title,
                    submitted_at=datetime(2010, 1, 1, tzinfo=timezone.utc),
                    status="Accepted",
                )
            ]
        }
    )
    store.snapshot = older
    async with DmojScraper(settings=settings, store=store) as scraper:
        calls = []
        orig = scraper._client.get

        async def counting_get(path, params=None):
            calls.append(path)
            return await orig(path, params)

        scraper._client.get = counting_get  # type: ignore[method-assign]
        third = await scraper.fetch_all(handle)
    print(f"[heal]  solved={len(third.solved_problems)} subs={len(third.recent_submissions)} "
          f"status={third.metadata.solved_problems_status} requests={len(calls)}")
    assert third.metadata.is_complete
    assert len(third.recent_submissions) >= len(first.recent_submissions)
    print("\nOK")
    return 0


if __name__ == "__main__":
    handle = sys.argv[1] if len(sys.argv) > 1 else "Ninjaclasher"
    raise SystemExit(asyncio.run(run(handle)))
