---
title: DMOJ
parent: Configuration
nav_order: 9
---

# DMOJ

DMOJ only needs your username, with no password. UniSolve uses DMOJ's public API, and you can optionally add an API token.

## What you need

Your DMOJ **username**, which is the name shown on your profile.

To find it, open your profile on DMOJ and look at the address. For `dmoj.ca/user/tourist`, the username is `tourist`.

An optional **API token** is also supported: it signs requests in as your account instead of anonymous. How to get one is described below.

## Set it up

In `.env`:

```
DMOJ_USERNAME=tourist
```

Optionally, add your API token:

```
DMOJ_TOKEN=your_api_token
```

To get a token:

1. Log in at [dmoj.ca](https://dmoj.ca) and open [dmoj.ca/edit/profile](https://dmoj.ca/edit/profile), the **Edit profile** page.
2. Find the **API token** row and click **Generate**.
3. Confirm the dialog. The 48-character token is then shown on the page — copy it before you leave.
4. Paste it into `.env` as `DMOJ_TOKEN=your_token`.

{: .warning }
The token is shown only once on that page. Generating a new one invalidates the old one, and a token signs in as your account (even without two-factor authentication), so keep it out of `profile.json` and do not share it.

Leave `DMOJ_TOKEN` blank to use the public API. With a token, requests are authenticated as your account rather than anonymous; DMOJ does not document how it counts the 90-requests-a-minute limit, but we expect it to then apply to your account rather than the IP address you share with others, which would help on shared hosting. If DMOJ rejects the token, UniSolve falls back to the public API and records a warning in the snapshot.

Restart UniSolve after saving.

## What you will see

- Your current rating and peak rating
- The number of contests you took part in
- Your solved problems and submissions, including failed attempts, with problem names and topic tags
- Your activity calendar, worked out from your submission times
- Problems grouped by their DMOJ points, since DMOJ has no difficulty labels: up to 10 points is easy, up to 20 is medium, and higher is hard. Problems without a point value are unclassified.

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
