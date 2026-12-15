---
title: CodeChef
parent: Configuration
nav_order: 3
---

# CodeChef

CodeChef only needs your username, with no password or token.

## What you need

Your CodeChef **username**. Open your profile on CodeChef and look at the address. For `codechef.com/users/example_user`, the username is `example_user`.

## Set it up

In `.env`:

```
CODECHEF_USERNAME=example_user
```

Restart UniSolve after saving.

## What you will see

- Your rating, peak rating and stars
- The number of contests you took part in
- Your full submission history, including failed attempts
- Your activity calendar

## First run and later runs

The first time, UniSolve reads every page of your submission history. After that it only reads what is new.

CodeChef limits how fast it answers, so a long history can take a while. If CodeChef cuts the collection off partway, the result is saved as a **partial** one only if you allow it. To allow it, add this to `.env`:

```
ALLOW_PARTIAL_SNAPSHOTS=true
```

A complete snapshot is never replaced by a partial one. See [Storage]({{ site.baseurl }}{% link configuration/storage.md %}) for details.

## Common problems

| What you see | What to do |
|--------------|------------|
| No CodeChef data | `CODECHEF_USERNAME` is blank. Fill it in and restart. |
| "CodeChef user '...' was not found." | The username is misspelled. Check it against your profile address. |
| Collection stops partway | CodeChef rate-limiting. Wait a while and try again, or turn on `ALLOW_PARTIAL_SNAPSHOTS`. |
