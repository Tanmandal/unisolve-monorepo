---
title: LeetCode
parent: Configuration
nav_order: 6
---

# LeetCode

LeetCode works in two levels. A username alone gives you a basic profile. Adding a password, or browser cookies, unlocks your full solved-problem list and submission history.

1. TOC
{:toc}

## What each level gives you

| | Username only | With a password or cookies |
|---|---|---|
| Profile totals (easy, medium, hard solved) | Yes | Yes |
| Contest rating and contest history | Yes | Yes |
| Activity calendar | Yes | Yes |
| Full list of solved problems | No | Yes |
| Full submission history | No | Yes |

{: .note }
Without a password or cookies, the dashboard still shows your totals and contest rating. The detailed pieces that depend on your problem list and submissions will be empty.

## Level 1: Username only

In `.env`:

```
LEETCODE_USERNAME=your_username
```

Your username is in your profile address. For `leetcode.com/u/example_user`, it is `example_user`.

## Level 2: Full history

Pick **one** of the two ways below.

### Option A: Username and password (recommended)

In `.env`:

```
LEETCODE_USERNAME=your_username
LEETCODE_PASSWORD=your_password
```

You can use your email instead of your username on the first line.

This is the easiest option, and it keeps working without you having to refresh anything.

{: .tip }
If you normally sign in to LeetCode with Google or GitHub, you may not have a LeetCode password, and password login will not work for you. Use Option B instead.

### Option B: Browser cookies

Use this if you have two-factor authentication turned on, or sign in with Google or GitHub.

1. Open [leetcode.com](https://leetcode.com) in your browser and log in.
2. Open Developer Tools: press `F12`, or `Ctrl+Shift+I` on Windows and Linux, or `Cmd+Option+I` on macOS.
3. Open the **Application** tab. In Firefox it is called **Storage**.
4. In the left list, open **Cookies**, then click `https://leetcode.com`.
5. Find the cookie named `LEETCODE_SESSION` and copy its **Value**.
6. Find the cookie named `csrftoken` and copy its **Value**.
7. Put them in `.env`:

```
LEETCODE_SESSION=paste_the_long_value_here
LEETCODE_CSRF_TOKEN=paste_the_csrftoken_value_here
```

With cookies, `LEETCODE_USERNAME` is optional. UniSolve finds your username from the logged-in session.

{: .warning }
`LEETCODE_SESSION` is as powerful as your password: anyone who has it can act as you on LeetCode. Never share it or commit it. Cookies also expire after a while, and when they do you need to copy fresh ones.

### If you set both options

Password login is used, and the cookies are ignored.

## The username must match the account

The solved list always comes from the account that is logged in. If `LEETCODE_USERNAME` names one account but your password or cookies belong to another, UniSolve stops with an error rather than show one person's data under another's name. Make sure they match.

## First run and later runs

The first time, UniSolve reads your whole solved list and your whole submission history, which can take a while if you have solved a lot. After that it only reads what is new.

If LeetCode answers slowly or refuses a request, UniSolve waits and tries again, after 5, 10 and 15 seconds, before giving up on that page.

## Optional settings

| Setting | Default | What it does |
|---------|---------|--------------|
| `LEETCODE_CONCURRENCY` | `4` | How many pages are requested at once during a full read. Lower it if LeetCode keeps refusing requests. Raise it for speed. |
| `LEETCODE_CLIENT_ID` and `LEETCODE_CLIENT_SECRET` | built in | Advanced. Only for password login. Leave them alone. |

These are commented out in `.env.example`. Remove the `#` to use them.

## Common problems

| What you see | What to do |
|--------------|------------|
| Totals show but the solved list is empty | You only set a username. Add a password or cookies (Level 2). |
| "LeetCode reports the configured session is not signed in" or "LeetCode rejected login" | The password is wrong, or the cookies expired. Check the password, or copy new cookies. |
| "The configured session belongs to ..., not ..." | `LEETCODE_USERNAME` is a different account from the password or cookies. Make them the same account. |
| "LeetCode user '...' was not found." | The username is misspelled. Check your profile address. |
| Collection is slow or stops partway | LeetCode is rate-limiting. Lower `LEETCODE_CONCURRENCY` and try again later. |
