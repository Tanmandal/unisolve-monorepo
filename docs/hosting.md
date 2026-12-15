---
title: Hosting
nav_order: 6
---

# Hosting

By default you run UniSolve on your own computer. This page explains how to run it on a server instead, so you can open your dashboard from anywhere.

{: .note }
This page only covers what has been tested: running UniSolve as one app on a server you control. Vercel and Docker are **not covered yet**. See [Not covered yet](#not-covered-yet).

1. TOC
{:toc}

## How it runs

In production, UniSolve is **one app on one port**. The Python part serves both the data (`/api/...`) and the dashboard page itself, so there is only one address to open.

- The dashboard page is built once into plain files (in `apps/frontend/out`). After that it needs no Node.js to be served.
- There is no database. Your stats live in your Gist (see [Storage]({{ site.baseurl }}{% link configuration/storage.md %})).
- Nothing runs on a schedule in the background. Stats are collected when someone opens the dashboard and the saved data is older than the refresh interval. If nobody opens it, nothing is collected.

## What the host needs

| Tool | Version | Needed for |
|------|---------|------------|
| **Python** | 3.11 or newer | Running UniSolve |
| **Node.js** (with npm) | Current LTS | Building the dashboard page. `npm start` is also just a shortcut that starts the Python part. |

You also need a host where you can run a program that keeps running and is reachable from the internet, with outgoing access to the platforms and to GitHub.

## Set it up

Do these steps on the host. Steps 1 to 4 are the same as on your own computer, so they link back to [Getting started]({{ site.baseurl }}{% link getting-started.md %}).

1. **Get the project** onto the host (Step 1 of Getting started).
2. **Install the dashboard part:** `npm install` (Step 2).
3. **Install the stats-collecting part:** create the Python environment and install the requirements (Step 3).
4. **Add your accounts and profile:** create `.env` and fill in `profile.json` on the host (Steps 4 and 5). `.env` is not part of the downloaded project, so it has to be created on the host.
5. **Build the dashboard page.** From the project folder:

   ```bash
   npm run build
   ```

   This creates the `apps/frontend/out` folder. See [Build-time settings](#build-time-settings) first if you want to change any of them.

6. **Start UniSolve.** With the Python environment active:

   ```bash
   npm start
   ```

7. **Check it.** Open `http://your-host:8000`. To check only that it is alive, open `http://your-host:8000/api/health`. It should answer `{"status":"ok"}`.

`npm start` runs this one command, which you can also run yourself:

```bash
python -m uvicorn app.main:app --app-dir apps/backend --host 0.0.0.0 --port 8000
```

## Build-time settings

A few dashboard settings are fixed when you run `npm run build`. They are **not** read from the root `.env`. Put them in a file called `.env.local` inside `apps/frontend`, then build again whenever you change one.

| Setting | Default | What it does |
|---------|---------|--------------|
| `NEXT_PUBLIC_DATA_REFRESH_INTERVAL_HOURS` | `24` | How many hours saved stats count as fresh in the browser. **Keep it equal to `DATA_REFRESH_INTERVAL_HOURS` in `.env`.** |
| `NEXT_PUBLIC_CACHE_TTL_MINUTES` | `30` | How long the browser keeps stats before asking again. `0` turns browser caching off. |
| `NEXT_PUBLIC_SYNC_CONCURRENCY` | `4` | How many platforms are checked at the same time. |
| `NEXT_PUBLIC_API_BASE_URL` | empty | Where the dashboard finds the data. Leave it empty when UniSolve runs as one app, so it uses its own address. |

Example `apps/frontend/.env.local`:

```
NEXT_PUBLIC_DATA_REFRESH_INTERVAL_HOURS=12
```

{: .note }
If you change `DATA_REFRESH_INTERVAL_HOURS` in `.env`, change `NEXT_PUBLIC_DATA_REFRESH_INTERVAL_HOURS` to match and rebuild. If the two differ, the dashboard and the backend disagree about when data is out of date.

## Keeping it running

`npm start` stops when you close the terminal or the host restarts. To keep UniSolve running, use whatever your host offers for keeping programs running, and give it the `npm start` command (or the `python -m uvicorn ...` command above), run from the project folder with the Python environment active. UniSolve does not include its own service setup.

Uptime checkers and host health checks can use `/api/health`. `/health` also works.

## Port and access

- `npm start` always uses port **8000** and listens on all network addresses. If your host needs another port, run the `python -m uvicorn` command yourself with a different `--port`.
- UniSolve serves plain HTTP. If you want HTTPS, put something in front of it that provides it. This is not included.

{: .warning }
**UniSolve has no login.** Anyone who can reach its address can see your dashboard and ask it to check for updates. A check only collects new data when the saved data is older than the refresh interval, and your stats are already in a public Gist. Your passwords and tokens are never sent to the browser. If you want the page to be private, restrict access at the host or network level.

## Updating

When a new version of UniSolve comes out:

1. Download the new version of the project.
2. Run `npm install` and `pip install -r requirements.txt` again, in case dependencies changed.
3. Run `npm run build`.
4. Restart UniSolve.

Changes to `.env` also need a restart. Changes to `profile.json` do not, because it is read each time the dashboard asks for your profile (see [Profile setup]({{ site.baseurl }}{% link profile.md %})).

## Not covered yet

- **Vercel and similar serverless hosts.** The project does not yet claim to work on them. Their time limits and size limits have not been tested against UniSolve, so there are no steps here.
- **Docker.** There is no Docker setup in the project yet.

This page will be extended when those are tested.

## Common problems

| What you see | What to do |
|--------------|------------|
| A short message saying "Backend is running. Start the Next.js frontend on port 3000." instead of the dashboard | The dashboard page has not been built. Run `npm run build`, then restart UniSolve. |
| "Cannot reach the backend at this origin." on the dashboard | The page loaded, but the data part is not answering. Check that UniSolve is still running and that `/api/health` opens. |
| "No module named uvicorn" when starting | The Python environment is not active, or the requirements are not installed. Activate it and run `pip install -r requirements.txt` in `apps/backend`. |
| The dashboard still shows old behaviour after a setting change | Changes to `.env` need a restart. Changes to the `NEXT_PUBLIC_` settings need `npm run build` and then a restart. |
