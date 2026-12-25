---
title: HackerRank
parent: Configuration
nav_order: 10
---

# HackerRank

HackerRank needs your username **and** password. You need an active account — the submission history requires a logged-in session.

## What you need

Your HackerRank **username** (the handle shown on your profile) and your **account password**.

To find your username, open your profile on HackerRank. For `hackerrank.com/profile/your_username`, the username is `your_username`.

## Set it up

In `.env`:

```
HACKERRANK_USERNAME=your_username
HACKERRANK_PASSWORD=your_password
```

Both lines are required. Restart UniSolve after saving.

{: .note }
Your password stays in your `.env` file and is used to log in to HackerRank. Do not put it in `profile.json` or share the file.

## What you will see

- Your submissions and solved problems, including problem difficulty and topic tags
- Your activity calendar
- Per-language breakdown of your solved problems

## First run and later runs

The first time, UniSolve reads your whole submission history, which can take a little while if you have many submissions. After that it only reads what is new since the last time, so it is much faster.

## Optional settings

| Setting | Default | What it does |
|---------|---------|--------------|
| `HACKERRANK_CONCURRENCY` | `8` | How many requests are sent to HackerRank at the same time. Lower it if HackerRank starts refusing requests. |

It is commented out in `.env.example`. Remove the `#` to use it.

## Common problems

| What you see | What to do |
|--------------|-----------|
| No HackerRank tab or data | One of `HACKERRANK_USERNAME` or `HACKERRANK_PASSWORD` is blank. Both are required; fill in both and restart. |
| "HackerRank rejected the login; check HACKERRANK_USERNAME and HACKERRANK_PASSWORD." | Your username or password is wrong, or HackerRank refused the login. Check both lines in `.env` and try logging in at hackerrank.com. |
| "HackerRank login page rate limit or block" / "dashboard check rate limit or block" | HackerRank/Akamai temporarily blocked or rate-limited the request (HTTP 403/429/503). Wait and try again, or lower `HACKERRANK_CONCURRENCY`. |
| Data looks old | Saved stats are refreshed every 24 hours by default. See `DATA_REFRESH_INTERVAL_HOURS` on the [Storage]({{ site.baseurl }}{% link configuration/storage.md %}) page. |
