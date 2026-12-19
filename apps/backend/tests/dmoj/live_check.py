"""Live check for the DMOJ adapter against the real API.

Run from apps/backend:   python -m tests.dmoj.live_check Xyene
"""

import asyncio
import sys
from datetime import datetime, timezone

from app.config import Settings
from app.scrapers.dmoj.scraper import DmojScraper


async def run(handle: str) -> int:
    settings = Settings(_env_file=None, dmoj_username=handle)
    async with DmojScraper(settings=settings, store=None) as scraper:
        # Bypass storage: pretend this is a first run.
        scraper._previous_snapshot = lambda: asyncio.sleep(0, result=None)  # type: ignore[method-assign]
        data = await scraper.fetch_all(handle)

    print(f"platform={data.platform} username={data.username}")
    print(f"profile_url={data.profile_url}")
    print(f"statistics={data.statistics.model_dump(exclude_none=True)}")
    print(f"solved={len(data.solved_problems)} submissions={len(data.recent_submissions)}")
    print(f"complete={data.metadata.is_complete} status={data.metadata.solved_problems_status}")
    print(f"failed={data.metadata.failed_sections}")
    for w in data.metadata.warnings:
        print(f"  warn: {w}")

    if data.solved_problems:
        p = data.solved_problems[0]
        print(f"first solved: {p.problem_id} {p.title!r} url={p.problem_url} "
              f"first={p.first_submitted_at} last={p.last_submitted_at} topics={p.topics}")
    if data.recent_submissions:
        s = data.recent_submissions[0]
        print(f"newest sub: id={s.submission_id} {s.problem_id} {s.problem_title!r} "
              f"at={s.submitted_at} status={s.status} lang={s.language}")
        print(f"oldest sub: {data.recent_submissions[-1].submitted_at}")
    if data.activity:
        print(f"activity: days={data.activity.total_active_days} "
              f"streak={data.activity.current_streak} years={data.activity.active_years}")

    # Basic sanity: newest submission must be no older than the oldest one.
    subs = [s for s in data.recent_submissions if s.submitted_at]
    if subs:
        assert subs[0].submitted_at >= subs[-1].submitted_at, "submissions not newest-first"
    assert data.metadata.is_complete, f"expected complete, got {data.metadata.solved_problems_status}"
    print("\nOK")
    return 0


if __name__ == "__main__":
    handle = sys.argv[1] if len(sys.argv) > 1 else "Xyene"
    raise SystemExit(asyncio.run(run(handle)))
