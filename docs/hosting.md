---
title: Hosting
nav_order: 6
---

# Hosting

By default you run UniSolve on your own computer. This page shows how to put your dashboard online with **Vercel**, **Docker**, or **your own server**.

{: .warning }
**UniSolve has no login.** Anyone who can reach its address can see your dashboard and ask it to check for updates. Your passwords and tokens are never sent to the browser. To keep the page private, restrict access at the host or network level.

1. TOC
{:toc}

## Before you start

- Fill in `profile.json` with your own details. It is public.
- Create a GitHub token with **gist** access. See [Storage]({{ site.baseurl }}{% link configuration/storage.md %}).
- Note the settings you use in `.env`. [`.env.example`](https://github.com/sinster23/unisolve-monorepo/blob/main/.env.example) lists them all.
- Never commit `.env`.

## Vercel

The repository already includes `vercel.json`, which runs the dashboard and the backend as two services on one domain.

1. **Fork** the repository, then edit `profile.json` in your fork and commit it.
2. In Vercel, choose **Add New > Project** and import your fork.
3. Keep the root directory as `./` and the application preset as **Services**.
4. Open **Environment Variables** and add your settings. One list serves both services. Add at least `GITHUB_TOKEN` and your platform accounts.
5. Click **Deploy**.
6. Open `https://<your-domain>/api/health`. It should answer `{"status":"ok"}`. Then open `/api/profile` and check that your platforms and profile details are listed.

{: .note }
**Do not add `NEXT_PUBLIC_API_BASE_URL`.** If you import a `.env` file, remove that line first. Otherwise your visitors' browsers look for the backend on their own computers.

- Set `GITHUB_GIST_ID` once your Gist exists (copy `gist_id` from `/api/profile`), then redeploy. This stops a second Gist being created.
- Changes to environment variables or `profile.json` take effect after a new deployment.
- Share the production domain. Preview deployment links may ask visitors to sign in to Vercel.
- Vercel limits how long one request may run. A very large first collection, or a platform that blocks cloud servers, may fail. Check the function logs.

## Docker

You need Docker with Compose.

1. Copy `.env.example` to `.env` and fill it in. Put single quotes around values that contain `$`.
2. Fill in `profile.json`.
3. Start it:

   ```bash
   docker compose up -d --build
   ```

4. Open `http://localhost:8000`.

| Task | Command |
|------|---------|
| See the logs | `docker compose logs -f` |
| Stop | `docker compose down` |
| Apply `.env` changes | `docker compose up -d --build` |
| Update | `git pull`, then `docker compose up -d --build` |

To use another port, set `HOST_PORT=3000` in `.env`. Changes to `profile.json` apply without a rebuild.

Without Compose:

```bash
docker build -t unisolve .
docker run -d -p 8000:8000 --env-file .env unisolve
```

`docker run` keeps quote marks as part of each value, so leave values unquoted there. To change `profile.json`, build the image again.

## Your own server

In production UniSolve is **one app on one port**: the Python part serves both the data (`/api/...`) and the dashboard page. You need Python 3.11 or newer, Node.js with npm to build the page, and outgoing access to the platforms and GitHub.

1. Follow [Getting started]({{ site.baseurl }}{% link getting-started.md %}) on the server, including creating `.env` and `profile.json`.
2. Build the dashboard page:

   ```bash
   npm run build
   ```

3. With the Python environment active, start UniSolve:

   ```bash
   npm start
   ```

4. Open `http://your-host:8000`.

`npm start` listens on all network addresses on port 8000. For another port, run the command yourself:

```bash
python -m uvicorn app.main:app --app-dir apps/backend --host 0.0.0.0 --port 3000
```

Use your host's service manager to keep it running. For HTTPS, put a reverse proxy in front of it. To update, pull the new version, install dependencies again, build and restart.

## Backend and frontend on separate hosts

You can run the Python backend on one host and serve the dashboard page from another. The browser then calls a different address, so each side needs to know about the other.

The examples use `https://api.example.com` for the backend and `https://me.example.com` for the dashboard. Replace them with your own addresses.

1. **Deploy the backend.** Put the repository on the backend host, including `profile.json`. Install `apps/backend/requirements.txt` and add your settings (at least `GITHUB_TOKEN` and your platform accounts).
2. **Allow the dashboard's address** in the backend's settings, then restart it:

   ```bash
   CORS_ORIGINS=https://me.example.com
   ```

3. **Start the backend** from the repository root:

   ```bash
   python -m uvicorn app.main:app --app-dir apps/backend --host 0.0.0.0 --port 8000
   ```

4. **Build the dashboard** with the backend's address set. On a static host, add this as a build environment variable:

   ```bash
   NEXT_PUBLIC_API_BASE_URL=https://api.example.com
   ```

   From the repository root, the build command is `npm ci && npm run build`.
5. **Publish** the `apps/frontend/out` folder.
6. Open the dashboard. If it cannot reach the backend, check the browser console for a CORS error.

- `CORS_ORIGINS` takes the scheme, host and port only, with no path or trailing slash. Separate several addresses with commas. It replaces the default local addresses.
- Preview deployments have their own addresses, so the backend rejects them unless you list them too.
- Use HTTPS for the backend if the dashboard uses HTTPS. Browsers block the request otherwise.
- CORS only limits which web pages can call the backend from a browser. It is not a login.

## Build-time settings

These are fixed when the dashboard is built, so rebuild or redeploy after changing them.

| Setting | Default | What it does |
|---------|---------|--------------|
| `NEXT_PUBLIC_DATA_REFRESH_INTERVAL_HOURS` | `24` | How many hours saved stats count as fresh in the browser. Keep it equal to `DATA_REFRESH_INTERVAL_HOURS`. |
| `NEXT_PUBLIC_CACHE_TTL_MINUTES` | `30` | How long the browser keeps data before asking again. `0` turns this off. |
| `NEXT_PUBLIC_SYNC_CONCURRENCY` | `4` | How many platforms are checked at the same time. |
| `NEXT_PUBLIC_API_BASE_URL` | empty | The backend's address. Set it only when the [backend and frontend are on separate hosts](#backend-and-frontend-on-separate-hosts). |

Where to set them:

- **Vercel:** in Environment Variables.
- **Docker Compose:** in `.env`. The refresh interval follows `DATA_REFRESH_INTERVAL_HOURS` automatically.
- **Your own server:** in `apps/frontend/.env.local`.

## Common problems

| What you see | What to do |
|--------------|------------|
| Profile header is missing or out of date | The browser keeps your profile for 30 minutes. Try a private window. |
| "Cannot reach the backend" | Check that `/api/health` opens. On Vercel, make sure `NEXT_PUBLIC_API_BASE_URL` is not set. |
| A platform keeps showing the same error after you fixed its settings | A failed platform is retried after 30 minutes (`FAILURE_RETRY_MINUTES`). |
| "Backend is running. Start the Next.js frontend on port 3000." | The page has not been built. Run `npm run build` and restart. |
| "No module named uvicorn" | Activate the Python environment and install `apps/backend/requirements.txt`. |
