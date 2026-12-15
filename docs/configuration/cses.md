---
title: CSES
parent: Configuration
nav_order: 4
---

# CSES

CSES needs your username **and** your password, because it only shows your solved problems to a logged-in account.

## What you need

The username and password you use to log in at [cses.fi](https://cses.fi).

## Set it up

In `.env`:

```
CSES_USERNAME=your_username
CSES_PASSWORD=your_password
```

Restart UniSolve after saving.

{: .note }
Your password stays in your `.env` file and is used to log in to CSES. Do not put it in `profile.json` or share the file.

## What you will see

- Your solved CSES problems
- Your submissions, including failed attempts
- Your submission totals

## First run and later runs

The first time, UniSolve opens every problem you have solved. After that it only checks for newer submissions.

## Common problems

| What you see | What to do |
|--------------|------------|
| "CSES rejected the login" | The username or password is wrong. Check both lines in `.env`. |
| No CSES data | One of the two lines is blank. Both are required. |
