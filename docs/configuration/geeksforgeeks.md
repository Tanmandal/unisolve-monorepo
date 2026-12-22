---
title: GeeksforGeeks
parent: Configuration
nav_order: 5
---

# GeeksforGeeks

GeeksforGeeks (GFG) needs either your email and password, or a browser cookie, to collect your solved problems, submissions, and activity calendar.

1. TOC
{:toc}

## Set it up

Pick **one** of the two ways below.

### Option A: Email and password (recommended)

In `.env`:

```
GFG_USERNAME=you@example.com
GFG_PASSWORD=your_password
```

You can use your username instead of your email on the first line.

If you log in to GeeksforGeeks with Google (or Facebook) and have never set a password, set one first: open the [GFG login page](https://auth.geeksforgeeks.org/), click **Forgot password**, enter your email/username, and follow the link it sends to set a password. Then use that password in `.env`.

{: .note }
Your password stays in your `.env` file and is used to log in to GeeksforGeeks. Do not put it in `profile.json` or share the file.

### Option B: Browser cookie

Use this if you prefer not to store your password, or if password login does not work for your account.

1. Open [geeksforgeeks.org](https://www.geeksforgeeks.org) in your browser and log in.
2. Open Developer Tools: press `F12`, or `Ctrl+Shift+I` on Windows and Linux, or `Cmd+Option+I` on macOS.
3. Click the **Network** tab, refresh the page, and click a request to `geeksforgeeks.org`.
4. Copy the full `Cookie` request header value (make sure it includes `gfguserName=...`).
5. Put it in `.env`:

```
GFG_COOKIE=paste_the_cookie_header_here
```

With a cookie, `GFG_USERNAME` is optional. UniSolve finds your username from the logged-in session.

{: .warning }
`GFG_COOKIE` is as powerful as your password: anyone who has it can act as you on GeeksforGeeks. Never share it or commit it. Cookies also expire after a while, and when they do you need to copy a fresh one.

### If you set both options

`GFG_COOKIE` is used, and `GFG_USERNAME` and `GFG_PASSWORD` are ignored. Leave `GFG_COOKIE` blank when using password login.

If you are **not** using GeeksforGeeks, leave all three lines blank. Restart UniSolve after saving.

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
| No GFG data | Either `GFG_COOKIE` must be set, or both `GFG_USERNAME` and `GFG_PASSWORD` must be non-blank. |
