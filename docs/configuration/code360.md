---
title: Naukri Code360
parent: Configuration
nav_order: 8
---

# Naukri Code360

Code360 has no username setting. UniSolve signs in using two cookies copied from your browser, and the account those cookies belong to is the one that appears on the dashboard.

1. TOC
{:toc}

## What you need

- A Naukri Code360 (formerly Coding Ninjas) account that you can log in to in your browser
- About five minutes

## Step 1: Copy the two cookies

1. Open the Code360 site in your browser and make sure you are **logged in**.
2. Open Developer Tools: press `F12`, or `Ctrl+Shift+I` on Windows and Linux, or `Cmd+Option+I` on macOS.
3. Open the **Application** tab (Firefox: **Storage**).
4. In the left list, open **Cookies**, then click `https://www.naukri.com`.
5. Find the cookie named `studio_rt` and copy its **Value**.
6. Find the cookie named `ninja_auth_token` and copy its **Value**.

{: .note }
`studio_rt` may be marked as "HttpOnly". That is normal. Developer Tools can still show and copy it.

## Step 2: Put them in `.env`

```
CODE360_STUDIO_RT=paste_the_studio_rt_value_here
CODE360_NINJA_TOKEN=paste_the_ninja_auth_token_value_here
```

Both lines are required. Restart UniSolve after saving.

{: .warning }
These cookies let anyone act as you on Code360. Treat them like a password. Never share them or upload your `.env` file.

## What you will see

- Your solved problems, with difficulty and topics
- Every submission you made on those problems
- Your activity calendar

## First run and later runs

Unlike the other platforms, UniSolve opens **every** solved problem on **every** refresh, not only new ones. Code360 only records the first time you solve a problem, so a later re-solve would be missed otherwise. A refresh can therefore take longer here than elsewhere if you have solved many problems.

If some problems fail to load, the result is marked partial, and UniSolve keeps your earlier complete data instead of replacing it with a thinner copy.

## Optional settings

| Setting | Default | What it does |
|---------|---------|--------------|
| `CODE360_CONCURRENCY` | `8` | How many requests are sent to Code360 at the same time. Lower it if Code360 starts refusing requests. |

It is commented out in `.env.example`. Remove the `#` to use it.

## Common problems

| What you see | What to do |
|--------------|------------|
| No Code360 data | One of the two lines is blank. Both are required. |
| "Code360 refresh token rejected" | The cookies expired or were copied wrongly. Log in again and copy fresh ones. The `ninja_auth_token` lasts about 30 days. |
| Some problems are missing | A few requests failed. Run the refresh again later, or lower `CODE360_CONCURRENCY`. |
