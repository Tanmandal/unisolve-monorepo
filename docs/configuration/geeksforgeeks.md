---
title: GeeksforGeeks
parent: Configuration
nav_order: 5
---

# GeeksforGeeks

GeeksforGeeks (GFG) needs the email and password you use to log in.

## What you need

The email address (or username) and password of your GeeksforGeeks account.

If you log in to GeeksforGeeks with Google (or Facebook) and have never set a password, set one first: open the [GFG login page](https://auth.geeksforgeeks.org/), click **Forgot password**, enter your email/username, and follow the link it sends to set a password. Then use that password in `.env`.

## Set it up

In `.env`:

```
GFG_USERNAME=you@example.com
GFG_PASSWORD=your_password
```

Restart UniSolve after saving.

{: .warning }
Replace the sample values above with your own email and password. If you are **not** using GeeksforGeeks, leave both lines **blank**; if either line is blank, UniSolve skips GeeksforGeeks.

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
| "GFG rejected the login; check GFG_USERNAME and GFG_PASSWORD." | Check the email and password in `.env`. Try logging in on the GFG website with the same details; if you never set a password, use **Forgot password** on the login page to set one. |
| No GFG data | One of the two lines is blank. Both are required. |
