---
title: DMOJ
parent: Configuration
nav_order: 9
---

# DMOJ

DMOJ only needs your username, with no password or token. UniSolve uses DMOJ's public API.

## What you need

Your DMOJ **username**, which is the name shown on your profile.

To find it, open your profile on DMOJ and look at the address. For `dmoj.ca/user/tourist`, the username is `tourist`.

You can also add an optional **API token**, which you generate on your DMOJ *Edit profile* page. With a token, UniSolve's requests are authenticated as your account rather than anonymous. DMOJ does not document how it counts the 90-requests-a-minute limit, but we expect a token to make it apply to your account rather than the IP address you share with others, which would help on shared hosting. If DMOJ rejects the token, UniSolve falls back to the public API and records a warning in the snapshot.

## Set it up

In `.env`:

```
DMOJ_USERNAME=tourist
```

Optionally, add your API token:

```
DMOJ_TOKEN=your_api_token
```

Leave `DMOJ_TOKEN` blank to use the public API. If you add one, keep it out of `profile.json` and do not share it.

Restart UniSolve after saving.

## What you will see

- Your current rating and peak rating
- The number of contests you took part in
- Your solved problems and submissions, including failed attempts, with problem names and topic tags
- Your activity calendar, worked out from your submission times
- Problems are shown without a difficulty label, because DMOJ does not publish one

## First run and later runs

The first time, UniSolve reads your whole submission history, which can take a little while if you have many submissions. After that it reads backwards from the newest submissions until it reaches ones it already saved (matched by time and id), merges the new ones in, and only looks up problem details for codes it has not stored before.

DMOJ allows 90 requests a minute and blocks you with a captcha if you go over, so UniSolve keeps itself to 60 requests a minute. A long history can take a while. If DMOJ cuts the collection off partway, the result is saved as a **partial** one only if you allow it. To allow it, add this to `.env`:

```
ALLOW_PARTIAL_SNAPSHOTS=true
```

A complete snapshot is never replaced by a partial one. See [Storage]({{ site.baseurl }}{% link configuration/storage.md %}) for details.

## Common problems

| What you see | What to do |
|--------------|------------|
| No DMOJ tab or data | `DMOJ_USERNAME` is blank. Fill it in and restart. |
| "DMOJ not found: page/object not found" | The username is misspelled. Check it against your profile address. |
| Collection stops partway | DMOJ rate-limiting. Wait a while and try again, or turn on `ALLOW_PARTIAL_SNAPSHOTS`. |
| Data looks old | Saved stats are refreshed every 24 hours by default. See `DATA_REFRESH_INTERVAL_HOURS` on the [Storage]({{ site.baseurl }}{% link configuration/storage.md %}) page. |
