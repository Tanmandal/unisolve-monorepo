---
title: Troubleshooting
nav_order: 7
---

# Troubleshooting

This page helps you fix the most common problems. Every message below is copied from UniSolve itself, so you can search this page for the text you see.

{: .tip }
**Search first.** Paste the message you see into the box below, or type a few words. Words that only apply to you, such as your username, are ignored, so you can paste the whole message.

<div id="ts-search"></div>
<script src="{{ '/assets/js/troubleshooting-search.js' | relative_url }}" defer></script>

1. TOC
{:toc}

## Start here: find the real error

When something goes wrong, the dashboard shows only a **short summary**, such as:

```
codeforces refresh failed: UserNotFoundError
```

The full sentence is kept out of the browser on purpose, because summaries are saved in a public Gist. **The full message is printed in the terminal where UniSolve is running.** Look for a line that starts with `Refresh of`, for example:

```
Refresh of codeforces failed: Codeforces user 'someone' was not found.
```

1. Note which platform tab has the problem.
2. Look in the terminal (or your host's log) for the `Refresh of <platform> failed:` line.
3. Find that sentence in the tables below, or paste it into the search box at the top of this page.

### What the summary names mean

| Name in the dashboard | What it means | Usual fix |
|-----------------------|---------------|-----------|
| `ConfigurationError` | A value this platform needs is missing in `.env`. | Fill it in and restart. |
| `AuthenticationError` | The platform or GitHub rejected your password, token or cookies. | Check the password, or copy a fresh token or cookies. |
| `UserNotFoundError` | The username does not exist on that platform. | Check the spelling in `.env`. |
| `RateLimitedError` | The platform is limiting how many requests you can make. | Wait and try again later. |
| `RequestError` | A network problem, a timeout, or an unexpected reply. | Check your internet connection and try again. |
| `ResponseParsingError` | The platform answered with something UniSolve did not expect. This often means the platform changed its website. | Try again later. If it keeps happening, report it. |
| `APIError` | The platform's own service reported an error. | Read the full message in the terminal. |
| `SessionOwnerMismatchError` | LeetCode only: the password or cookies belong to a different account than `LEETCODE_USERNAME`. | Use the same account for both. |

A number after the name, such as `AuthenticationError (HTTP 403)`, is the reply code the platform sent back.

{: .note }
When a refresh fails, your existing saved stats are **not** replaced. The dashboard keeps showing them.

{: .note }
After a failure, UniSolve waits **30 minutes** before trying that platform again, so the same error stays even if you have fixed the cause. No new `Refresh of` line is logged during the wait. To change it, set `FAILURE_RETRY_MINUTES` (`0` turns the wait off), then restart or redeploy.

## Messages on the dashboard

| What you see | What it means and what to do |
|--------------|------------------------------|
| **No platforms configured**: "Add at least one platform username or credential in the backend configuration." | Nothing is filled in yet. Add at least one platform to `.env` and restart. See [Configuration]({{ site.baseurl }}{% link configuration/index.md %}). |
| **Could not load your profile** | The page could not get your platform list. The line under the heading says why. See **Backend unavailable** below. |
| **Backend unavailable**, or "Cannot reach the backend at this origin." | The page loaded, but UniSolve's data part is not answering. Check that UniSolve is still running. Open `/api/health` on the same address. It should show `{"status":"ok"}`. |
| **Could not collect data**: "`<platform> refresh failed: ...`" | Collecting that platform failed. Use [Start here](#start-here-find-the-real-error). |
| **Could not collect data**: "Snapshot storage failed." | Saving to your Gist failed. See [Storage](#storage-github-token-and-gist). |
| **Platform not configured**: "Platform '`<n>`' is not configured in the environment." | That platform has no username or credentials in `.env`. Add them and restart. |
| **Platform not supported**: "Unsupported platform: `<n>`" | UniSolve has no support for that platform name. |
| **No snapshot yet**: "Refresh this platform to collect its first profile snapshot." | Nothing has been collected for this platform yet. Press **Collect snapshot**. |
| "The update check failed: ... The existing snapshot is still shown." | **Check for updates** failed. The saved stats are still shown. Use [Start here](#start-here-find-the-real-error). |
| **Backend error**, **Request rejected** or **Something went wrong** | UniSolve's data part hit a problem it did not expect. Look in the terminal for the details. If it keeps happening, report it (see [Still stuck?](#still-stuck)). |
| **Partial data** or **Collection notes** | Not an error. Some sections could not be collected, or collection had notes. See [Using the dashboard]({{ site.baseurl }}{% link dashboard.md %}). |

## Storage (GitHub token and Gist)

These come from the GitHub side. See [Storage]({{ site.baseurl }}{% link configuration/storage.md %}) for setup.

| Message | What to do |
|---------|------------|
| `Set GITHUB_TOKEN in the root .env file.` | The token line is missing or blank in `.env`. Fill it in and restart. |
| `GitHub rejected the token (HTTP 401).` or `(HTTP 403)` | The token expired, was deleted, or lacks the `gist` permission. Create a new one. |
| `Gist <id> was not found or is not accessible with this token. If GITHUB_GIST_ID is set, check it; it is never replaced automatically.` | `GITHUB_GIST_ID` is wrong, or the Gist belongs to a different account than the token. Fix the ID, or remove the line to let UniSolve find or create one. |
| `Could not list Gists to find '...': ... Nothing was created. Retry, or set GITHUB_GIST_ID.` | UniSolve could not get your list of Gists, often a temporary network or GitHub problem. Try again, or set `GITHUB_GIST_ID`. |
| `Gist listing was not exhausted after ... pages ... Nothing was created. Set GITHUB_GIST_ID.` | You have too many Gists for UniSolve to search them all. Set `GITHUB_GIST_ID`. |
| `Found Gist(s) named '...' (...) but none has a valid manifest.json ... Nothing was created.` | UniSolve found a Gist that looks like its own, but it is damaged. Set `GITHUB_GIST_ID` to the Gist you want, or remove the damaged one. |
| `Could not create the snapshot Gist: ... No fallback storage is used.` | Creating the Gist failed. Read the reason after the colon, usually a token problem. |
| `GitHub Gist request timed out.` | A network problem. Try again. |
| `Raw Gist request timed out.`, `Raw Gist request failed (...)` or `Raw Gist returned HTTP ...` | Reading your saved stats back from GitHub failed. This is usually a network problem or a short GitHub outage. Try again. |
| `[WARN] GITHUB_GIST_ID is already set (...). Not creating another public Gist.` | Printed by the manual Gist setup command. It is safe: you already have a Gist ID set. |

## Platforms

Each table below lists what you may see in the terminal. `...` stands for text that varies. Setup steps are on each platform's page.

### Codeforces and CodeChef

See [Codeforces]({{ site.baseurl }}{% link configuration/codeforces.md %}) and [CodeChef]({{ site.baseurl }}{% link configuration/codechef.md %}).

| Message | What to do |
|---------|------------|
| `Codeforces user '<handle>' was not found.` or `Codeforces user was not found.` | The handle is misspelled. Compare it with your profile address. |
| `CodeChef user '<handle>' was not found.` | The username is misspelled. Compare it with your profile address. |
| `Codeforces rate limit or outage (HTTP ...).` | Codeforces is limiting requests or is down. Wait and try again. |
| `Codeforces rate limit reached (call limit exceeded).` | Codeforces says too many requests were made. Wait a few minutes and try again. |
| `Codeforces API error: ...` | Codeforces reported a problem of its own. The text after the colon is Codeforces' own message. |
| `CodeChef rate limit or bot challenge (HTTP ...).` | CodeChef's protection blocked the requests. Wait a while and try again. You can also set `ALLOW_PARTIAL_SNAPSHOTS=true` (see [Storage]({{ site.baseurl }}{% link configuration/storage.md %})). |
| `CodeChef page is not a user profile (layout may have changed).` | CodeChef may have changed its website, or the username is wrong. Check the username first. If it is right, report it. |

### AtCoder

See [AtCoder]({{ site.baseurl }}{% link configuration/atcoder.md %}).

| Message | What to do |
|---------|------------|
| `No AtCoder username given and ATCODER_USERNAME is not set.` | `ATCODER_USERNAME` is blank. Fill it in and restart. |
| `AtCoder user '<handle>' was not found.` or `AtCoder user was not found.` | The handle is misspelled. Compare it with your profile address. |
| `AtCoder rate limit or outage (HTTP ...).` | AtCoder Problems is limiting requests or is down. Wait and try again. |
| `AtCoder API error: ...` | AtCoder Problems reported a problem of its own. The text after the colon is its own message. |
| `Fetching AtCoder submissions from ... failed (...); the stored AtCoder data was not modified.` or `The incremental AtCoder fetch did not reach the end of the history; the stored AtCoder data was not modified.` | An update did not finish, so UniSolve kept your previous saved stats. Try again later. |

### CSES

See [CSES]({{ site.baseurl }}{% link configuration/cses.md %}).

| Message | What to do |
|---------|------------|
| `This request needs CSES credentials. Set CSES_USERNAME and CSES_PASSWORD in the root .env file.` | The username or password is blank. Fill in both and restart. |
| `CSES rejected the login; check CSES_USERNAME and CSES_PASSWORD.` | The username or password is wrong. Try logging in on the CSES website with the same details. |
| `CSES rate limit reached (HTTP 429).` | Wait and try again. |
| `CSES returned HTTP ... during login.` | The CSES login page answered with an error. Try again later. |

### GeeksforGeeks

See [GeeksforGeeks]({{ site.baseurl }}{% link configuration/geeksforgeeks.md %}).

| Message | What to do |
|---------|------------|
| `This request needs GFG credentials. Set GFG_COOKIE, or GFG_USERNAME and GFG_PASSWORD.` | The login details are missing. Fill in `GFG_USERNAME` and `GFG_PASSWORD` (or `GFG_COOKIE`), then restart. |
| `GFG rejected the login; check GFG_USERNAME and GFG_PASSWORD.` | The email/password is wrong or the login was rejected. Try logging in on the GeeksforGeeks website with the same details, or use `GFG_COOKIE`. |
| `GFG login did not return JSON.` | The login endpoint returned an unexpected non-JSON response. Try again later or use `GFG_COOKIE`. |
| `GFG returned HTTP 403 for ...; cookies invalid/expired or request blocked.` (also 401) | GeeksforGeeks refused the request. Check your login details and try again later. |
| `GFG getUserInfo returned no handle; cookies invalid or expired.` | The login is no longer valid. Check your details. |
| `No GFG credentials configured; the stored GFG data was not modified.` | The login details were removed, so UniSolve left your saved stats alone. Put them back to update. |
| `No GFG credentials configured: solved_problems is empty, not complete.` | Shown as a note on the dashboard. No login details are set, so the solved list is empty. Fill in `GFG_USERNAME` and `GFG_PASSWORD`, or `GFG_COOKIE`. |
| `GFG rate limit reached (HTTP 429) for ...` | Wait, or lower `GFG_CONCURRENCY`. |

### LeetCode

See [LeetCode]({{ site.baseurl }}{% link configuration/leetcode.md %}).

| Message | What to do |
|---------|------------|
| `LeetCode user '<n>' was not found.` or `LeetCode user was not found.` | The username is misspelled. Check your profile address. |
| `LeetCode rejected login: ...` | The username or password is wrong. The reason after the colon comes from LeetCode. |
| `LeetCode requested two-step verification; use LEETCODE_SESSION and LEETCODE_CSRF_TOKEN.` | Your account uses two-step verification, so password login cannot work. Use the cookie method instead. |
| `LeetCode reports the configured session is not signed in. Check LEETCODE_USERNAME/LEETCODE_PASSWORD or refresh LEETCODE_SESSION and LEETCODE_CSRF_TOKEN.` | The password is wrong, or the cookies expired. Check the password, or copy new cookies. |
| `LeetCode rejected the session (HTTP 403); it may be invalid, expired or blocked. ...` | Same fix as above. Also try again later. |
| `The configured session belongs to '<a>', not '<b>'. Solved problems can only be fetched for the session owner.` | `LEETCODE_USERNAME` is a different account from the password or cookies. Make them the same account. |
| `LeetCode returned no solved-problem data; the session is likely invalid or expired.` (or `no submission history`) | The login is no longer valid. Check the password, or copy new cookies. |
| `No LeetCode credentials configured: solved_problems is empty, not complete.` (or `the submission history is empty, not complete.`) | Shown as a note on the dashboard. You set only a username, so the full solved list or submission history was skipped. Add a password or cookies. |
| `No LeetCode username available: set LEETCODE_USERNAME ...` | Set `LEETCODE_USERNAME`, or use the cookie method. |
| `LeetCode rate limit reached (HTTP 429).` | Wait and try again, or lower `LEETCODE_CONCURRENCY`. |

### NeetCode

See [NeetCode]({{ site.baseurl }}{% link configuration/neetcode.md %}).

| Message | What to do |
|---------|------------|
| `No NeetCode credential configured. Set NEETCODE_REFRESH_TOKEN ...` | The token is blank. Fill it in and restart. |
| `NeetCode rejected the refresh token (Firebase exchange failed). Copy a fresh token ...` | The token was revoked or is wrong. Get a new one with the steps on the NeetCode page. |
| `NeetCode getUserInfo returned no anonUsername; the token is invalid or expired.` | Same as above: get a fresh token. |
| `Could not fetch the Firebase web key from neetcode.io's JavaScript bundle; ...` | UniSolve could not read what it needs from the NeetCode website. Try again later. If it keeps happening, report it. |
| `No NeetCode credentials configured; the stored NeetCode data was not modified.` | The token was removed, so UniSolve left your saved stats alone. Put it back to update. |
| `No NeetCode credentials configured: solved_problems is empty, not complete.` | Shown as a note on the dashboard. No token is set, so the solved list is empty. Fill in `NEETCODE_REFRESH_TOKEN`. |
| `NeetCode rate limit reached for ... (HTTP 429).` | Wait and try again, or lower `NEETCODE_CONCURRENCY`. |

### Code360

See [Code360]({{ site.baseurl }}{% link configuration/code360.md %}).

| Message | What to do |
|---------|------------|
| `This request needs Code360 credentials. Set CODE360_STUDIO_RT and CODE360_NINJA_TOKEN (... missing).` | The names in brackets are blank. Fill in both lines and restart. |
| `Code360 refresh token rejected; re-copy CODE360_STUDIO_RT from the browser.` | The cookie expired. Log in again and copy a fresh one. |
| `Code360 returned HTTP 403 for ...; the session cookies are invalid or expired.` (also 401) | Copy fresh cookies. |
| `Code360 auth details returned no profile uuid; cookies invalid.` | Copy fresh cookies. |
| `Code360 rate limit reached (HTTP 429) for ...` | Wait, or lower `CODE360_CONCURRENCY`. |

### HackerRank

See [HackerRank]({{ site.baseurl }}{% link configuration/hackerrank.md %}).

| Message | What to do |
|---------|------------|
| `This request needs HackerRank credentials. Set HACKERRANK_USERNAME and HACKERRANK_PASSWORD in the root .env file.` | One or both lines are blank. Fill in both and restart. |
| `HackerRank rejected the login; check HACKERRANK_USERNAME and HACKERRANK_PASSWORD.` | The username or password is wrong. Try logging in on the HackerRank website with the same details. |
| `HackerRank rejected the session; check HACKERRANK_USERNAME and HACKERRANK_PASSWORD.` or `HackerRank session was rejected or expired.` | HackerRank refused the session (HTTP 401/403 or a redirect to the login page). Check your credentials and try again later. |
| `HackerRank login page rate limit or block (HTTP ...).` (also `login` / `dashboard check`) or `HackerRank rate limit or outage (HTTP ...).` | HackerRank/Akamai limited or blocked the request (HTTP 403/429/503). Wait and try again, or lower `HACKERRANK_CONCURRENCY`. |
| `HackerRank login page did not contain a CSRF token.` | HackerRank may have changed its login page or blocked the request. Try again later; report it if it keeps happening. |
| `No HackerRank credentials configured: solved_problems is empty, not complete.` | Shown as a note on the dashboard. No login details are set, so the solved list is empty. Fill in `HACKERRANK_USERNAME` and `HACKERRANK_PASSWORD`. |

### Messages that appear for every platform

| Message | What to do |
|---------|------------|
| `<Platform> request timed out.` | The platform was too slow. Try again. |
| `<Platform> request failed (ConnectError).` (the word in brackets can differ) | UniSolve could not reach the platform. Check your internet connection. |
| `<Platform> returned HTTP ... .` | The platform sent an error reply. Try again later. |
| `... did not return JSON.`, `Unexpected ... shape.` or `Codeforces response was not a JSON object.` | The platform answered with something unexpected, often because its website changed. Try again later, and report it if it keeps happening. |
| `...; the stored <Platform> data was not modified.` | Not something you need to fix. The attempt did not finish, so UniSolve kept your previous saved stats exactly as they were. The first part of the message gives the reason. Try again later. |

## Setting changes have no effect

| Situation | What to do |
|-----------|------------|
| You changed `.env` | Restart UniSolve. |
| You changed `profile.json` | Save it and reload the dashboard. See [Profile setup]({{ site.baseurl }}{% link profile.md %}). |
| You changed a `NEXT_PUBLIC_` setting | Run `npm run build` again and restart. See [Hosting]({{ site.baseurl }}{% link hosting.md %}). |
| You see a short message saying "Backend is running. Start the Next.js frontend on port 3000." | The dashboard page has not been built. Run `npm run build` and restart. See [Hosting]({{ site.baseurl }}{% link hosting.md %}). |

## Still stuck?

Open an issue on the [project page](https://github.com/sinster23/unisolve-monorepo/issues) and include the `Refresh of ... failed:` line from your terminal. Remove any passwords, tokens or cookies first.
