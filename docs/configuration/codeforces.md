---
title: Codeforces
parent: Configuration
nav_order: 2
---

# Codeforces

Codeforces is the easiest platform to connect. It only needs your username, with no password or token.

## What you need

Your Codeforces **handle**, which is the name shown on your profile.

To find it, open your profile on Codeforces and look at the address. For `codeforces.com/profile/tourist`, the handle is `tourist`.

## Set it up

In `.env`:

```
CODEFORCES_USERNAME=tourist
```

Restart UniSolve after saving.

## What you will see

- Your current rating, peak rating and rank title
- The number of contests you took part in
- Your submissions and solved problems, including practice-room (gym) submissions
- Your activity calendar

## First run and later runs

The first time, UniSolve reads your whole submission history, which can take a little while if you have many submissions. After that it only reads what is new since the last time, so it is much faster.

## Common problems

| What you see | What to do |
|--------------|------------|
| No Codeforces tab or data | `CODEFORCES_USERNAME` is blank. Fill it in and restart. |
| "Codeforces user '...' was not found." | The handle is misspelled. Check it against your profile address. |
| Data looks old | Saved stats are refreshed every 24 hours by default. See `DATA_REFRESH_INTERVAL_HOURS` on the [Storage]({{ site.baseurl }}{% link configuration/storage.md %}) page. |
