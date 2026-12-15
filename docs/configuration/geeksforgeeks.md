---
title: GeeksforGeeks
parent: Configuration
nav_order: 5
---

# GeeksforGeeks

GeeksforGeeks (GFG) needs the email and password you use to log in.

## What you need

The email address (or username) and password of your GeeksforGeeks account.

## Set it up

In `.env`:

```
GFG_USERNAME=you@example.com
GFG_PASSWORD=your_password
```

Restart UniSolve after saving.

{: .warning }
The example file ships with sample values on these two lines. If you are **not** using GeeksforGeeks, make sure both lines are **blank**, or UniSolve will try to log in with the sample values.

{: .note }
Your password stays in your `.env` file and is used to log in to GeeksforGeeks. Do not put it in `profile.json` or share the file.

## What you will see

- Your solved problems and your submissions
- Your activity calendar

## First run and later runs

The first time, UniSolve opens every problem you have solved. After that it only opens the ones you solved recently.

## Optional settings

| Setting | Default | What it does |
|---------|---------|--------------|
| `GFG_CONCURRENCY` | `32` | How many requests are sent to GFG at the same time. Lower it if GFG starts refusing requests. |
| `GFG_UTC_OFFSET_MINUTES` | `330` | GFG reports times in Indian time (UTC+5:30). Leave this alone unless you know you need to change it. |

These are commented out in `.env.example`. Remove the `#` to use them.

## Common problems

| What you see | What to do |
|--------------|------------|
| "GFG rejected the login; check GFG_USERNAME and GFG_PASSWORD." | Check the email and password in `.env`. Try logging in on the GFG website with the same details. |
| No GFG data | One of the two lines is blank. Both are required. |
