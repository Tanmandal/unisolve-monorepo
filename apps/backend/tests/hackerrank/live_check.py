"""One-shot live check for the HackerRank adapter.

Reads HACKERRANK_USERNAME / HACKERRANK_PASSWORD from the root .env, runs
fetch_all(), and writes everything needed for verification to
tests/hackerrank/live_output.json:

  - the normalized PlatformData
  - a summary of every request the adapter made
  - automatic consistency checks

Run from apps/backend:   python -m tests.hackerrank.live_check
"""

import asyncio
import json
import time
from collections import Counter
from pathlib import Path

from app.config import get_settings
from app.scrapers.hackerrank.scraper import HackerRankScraper

OUTPUT = Path(__file__).with_name("live_output.json")


def run_checks(data) -> list[dict]:
    stats, solved, meta, subs = (
        data.statistics,
        data.solved_problems,
        data.metadata,
        data.recent_submissions,
    )
    by_diff = Counter(p.difficulty.value for p in solved)
    ids = [p.problem_id for p in solved]
    stamps = (
        [p.last_submitted_at for p in solved]
        + [p.first_submitted_at for p in solved]
        + [s.submitted_at for s in subs]
    )
    accepted = sum(1 for s in subs if s.status == "Accepted")
    calendar_total = (
        sum(data.activity.daily_counts.values()) if data.activity is not None else None
    )

    def check(name: str, ok: bool, detail: str = "") -> dict:
        return {"check": name, "ok": bool(ok), "detail": detail}

    return [
        check(
            "auth status authenticated",
            meta.auth_status.value == "authenticated",
            meta.auth_status.value,
        ),
        check(
            "recent submissions present",
            len(subs) > 0,
            f"{len(subs)} items",
        ),
        check(
            "submission ids unique",
            len({s.submission_id for s in subs}) == len(subs),
            f"{len(subs)} rows",
        ),
        check(
            "status breakdown (info only)",
            True,
            f"{dict(Counter(s.status for s in subs))}; failed attempts are kept when present",
        ),
        check(
            "solved count == statistics.total_solved",
            len(solved) == stats.total_solved,
            f"{len(solved)} vs {stats.total_solved}",
        ),
        check("no duplicate solved problems", len(ids) == len(set(ids))),
        check(
            "difficulty split matches statistics",
            (by_diff["easy"], by_diff["medium"], by_diff["hard"])
            == (stats.easy_solved, stats.medium_solved, stats.hard_solved),
            f"fetched={dict(by_diff)}",
        ),
        check(
            "accepted submissions match statistics",
            accepted == stats.accepted_submissions,
            f"{accepted} vs {stats.accepted_submissions}",
        ),
        check(
            "language stats present",
            bool(stats.language_stats),
            str(stats.language_stats),
        ),
        check(
            "calendar total == submission count",
            calendar_total == len(subs),
            f"{calendar_total} vs {len(subs)}",
        ),
        check(
            "all timestamps timezone-aware",
            all(t is None or t.tzinfo is not None for t in stamps),
        ),
        check(
            "solved problems have difficulty/topics",
            all(p.difficulty.value != "unknown" for p in solved),
            str(dict(Counter(p.difficulty.value for p in solved))),
        ),
        check(
            "badge expected count (info only)",
            meta.solved_problems_expected is None
            or meta.solved_problems_expected == len(solved),
            f"expected={meta.solved_problems_expected} solved={len(solved)}",
        ),
        check(
            "submission history complete",
            meta.solved_problems_status.value == "complete",
            meta.solved_problems_status.value,
        ),
        check("is_complete", meta.is_complete, f"failed_sections={meta.failed_sections}"),
    ]


async def main() -> int:
    settings = get_settings()
    print(f"Username configured : {bool(settings.hackerrank_username)}")
    print(f"Credentials complete: {settings.has_hackerrank_credentials}")

    raw: list[dict] = []
    started = time.perf_counter()
    result: dict = {"error": None}

    async with HackerRankScraper(settings=settings) as scraper:
        client = scraper._client

        def wrap(name: str):
            original = getattr(client, name)

            async def wrapper(*args, **kwargs):
                entry: dict = {"method": name, "args": [str(a) for a in args]}
                raw.append(entry)
                try:
                    response = await original(*args, **kwargs)
                except Exception as exc:  # recorded, then re-raised for the scraper
                    entry["error"] = f"{type(exc).__name__}: {exc}"
                    raise
                if name == "get_submissions_page":
                    entry["result_count"] = len(response.get("models") or [])
                    entry["total"] = response.get("total")
                elif name == "get_challenge":
                    model = response.get("model") or {}
                    entry["result"] = {
                        "name": model.get("name"),
                        "difficulty": model.get("difficulty_name"),
                        "topics": [t.get("title") for t in model.get("topics") or []],
                    }
                elif name == "login":
                    entry["result"] = "ok"
                else:
                    entry["result"] = response
                return response

            return wrapper

        for method_name in (
            "login",
            "get_profile",
            "get_badges",
            "get_submissions_page",
            "get_challenge",
        ):
            setattr(client, method_name, wrap(method_name))

        try:
            data = await scraper.fetch_all()
            result["platform_data"] = json.loads(data.model_dump_json())
            result["checks"] = run_checks(data)
        except Exception as exc:
            result["error"] = f"{type(exc).__name__}: {exc}"

    result["elapsed_seconds"] = round(time.perf_counter() - started, 2)
    result["raw_requests"] = raw
    OUTPUT.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nWritten: {OUTPUT}  ({result['elapsed_seconds']}s, {len(raw)} requests)")

    if result["error"]:
        print(f"fetch_all raised: {result['error']}")
        return 1
    for item in result["checks"]:
        print(f"[{'PASS' if item['ok'] else 'FAIL'}] {item['check']}  {item['detail']}")
    for warning in result["platform_data"]["metadata"]["warnings"]:
        print(f"warning: {warning}")
    stats = result["platform_data"]["statistics"]
    print(
        f"\nsolved={stats['total_solved']} submissions={stats['total_submissions']} "
        f"accepted={stats['accepted_submissions']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
