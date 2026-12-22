---
title: Storage
parent: Configuration
nav_order: 1
---

# Storage (GitHub token and Gist)

UniSolve collects your stats from each platform and saves them in a **GitHub Gist**. A Gist is a small file store that comes free with every GitHub account. Saving the stats means the dashboard does not have to contact every platform each time you open it.

To do this, UniSolve needs permission to create and edit Gists on your account. You give it that permission with a **personal access token**.

{: .warning }
**The Gist is public.** Anyone with its link can read the stats stored in it, and the details from your `profile.json`. Your passwords and tokens are never stored in it. If you do not want your stats to be public, do not use UniSolve.

1. TOC
{:toc}

## Step 1: Create a token

1. Log in to GitHub and open [github.com/settings/tokens](https://github.com/settings/tokens).
2. Click **Generate new token**, then **Generate new token (classic)**.
3. In **Note**, type a name you will recognise, such as `UniSolve`.
4. Pick an **Expiration**. A longer one means you re-create the token less often.
5. Under scopes, tick **only `gist`**. Leave everything else unticked.
6. Click **Generate token** at the bottom.
7. Copy the token now. It starts with `ghp_`. GitHub will not show it again.

{: .note }
If you lose the token, delete it and make a new one. You cannot view it again.

## Step 2: Put it in `.env`

Open `.env` and set:

```
GITHUB_TOKEN=ghp_your_token_here
GITHUB_USERNAME=your-github-username
```

`GITHUB_TOKEN` is required. `GITHUB_USERNAME` is optional. When it is set, your GitHub picture and profile link are used on the dashboard if you have not set your own in `profile.json`.

## Step 3: Create the Gist

You have two options.

**Automatic (recommended).** Do nothing. The first time UniSolve saves stats, it looks for a Gist it created before and makes a new one if it finds none.

**Manual, then pin it.** Create the Gist yourself and tell UniSolve which one to use. This avoids any chance of it making a second Gist by mistake.

1. Activate the Python environment, as in Step 3 of [Getting started]({{ site.baseurl }}{% link getting-started.md %}).
2. Run:

   ```bash
   cd apps/backend
   python -m app.storage.bootstrap
   cd ../..
   ```

3. The terminal prints a line like this:

   ```
   GITHUB_GIST_ID=0123456789abcdef0123456789abcdef
   ```

4. Add that line to `.env` and restart UniSolve.

If `GITHUB_GIST_ID` is already set, the command refuses to run. That is on purpose, so you cannot create a second Gist by accident.

## Settings in this section

| Setting | Required | What it does |
|---------|----------|--------------|
| `GITHUB_TOKEN` | Yes | Lets UniSolve create and edit your Gist |
| `GITHUB_USERNAME` | No | Fills in your GitHub picture and link |
| `GITHUB_GIST_ID` | No | Pins UniSolve to one specific Gist |
| `DATA_REFRESH_INTERVAL_HOURS` | No | How long saved stats count as fresh before they are collected again. The backend also keeps the Gist snapshots in memory for this long, so repeated refresh requests do not re-download them from GitHub. Default `24`. If you build the dashboard yourself, also set `NEXT_PUBLIC_DATA_REFRESH_INTERVAL_HOURS` to the same number (see [Hosting]({{ site.baseurl }}{% link hosting.md %}#build-time-settings)). |
| `FAILURE_RETRY_MINUTES` | No | How long to wait before trying a platform again after its collection failed. Until then you see the same error. Default `30`, `0` turns the wait off. It is not a limit on how many requests visitors can send. |
| `ALLOW_PARTIAL_SNAPSHOTS` | No | Default `false`: only complete collections are saved. Set `true` to also save partial ones, which helps on platforms that cut off mid-collection. |

## Common problems

| What you see | What to do |
|--------------|------------|
| "Set GITHUB_TOKEN in the root .env file" | The token is missing or blank. Check the line in `.env` and restart. |
| "GitHub rejected the token (HTTP 401)" (or 403) | The token expired, was deleted, or does not have the `gist` scope. Make a new one. |
| "Gist ... was not found or is not accessible with this token" | The `GITHUB_GIST_ID` is wrong, or belongs to another account. Check it, or remove the line. |
