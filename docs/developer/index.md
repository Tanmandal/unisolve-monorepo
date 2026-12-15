---
title: Developer guide
nav_order: 9
has_children: true
permalink: /developer/
---

# Developer guide

This section is for people who want to change UniSolve or add a platform. You do not need it to use UniSolve. If you only want to run your own dashboard, start with [Getting started]({{ site.baseurl }}{% link getting-started.md %}).

1. TOC
{:toc}

## Pages in this section

| Page | Read it to |
|------|------------|
| [Architecture]({{ site.baseurl }}{% link developer/architecture.md %}) | See how the frontend, backend and Gist fit together |
| [Adding a platform]({{ site.baseurl }}{% link developer/adding-a-platform.md %}) | Write a new scraper adapter |
| [API tests (Bruno)]({{ site.baseurl }}{% link developer/api-tests.md %}) | Run the API smoke and contract tests |

## Set up for development

You need Node.js and npm, and Python 3.11 or newer.

1. From the repository root, install the root and frontend tooling:

   ```bash
   npm install
   ```

2. Create a virtual environment for the backend and install its requirements:

   ```bash
   cd apps/backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   cd ../..
   ```

   On Windows PowerShell, use `py -3 -m venv .venv` and `.venv\Scripts\Activate.ps1` instead.

3. Copy `.env.example` to `.env` and fill in what you need, as described in [Configuration]({{ site.baseurl }}{% link configuration/index.md %}).

4. With the virtual environment active, start both apps from the repository root:

   ```bash
   npm run dev
   ```

   The frontend runs at `http://localhost:3000` and the backend at `http://127.0.0.1:8000`. The backend's own API docs are at `http://127.0.0.1:8000/docs`.

## Run the tests

| What | Command | Run from |
|------|---------|----------|
| Backend unit tests | `python -m pytest` | `apps/backend`, with the virtual environment active |
| Frontend unit tests | `npm run test --workspace=@developer-profile/frontend` | Repository root |
| Frontend lint | `npm run lint --workspace=@developer-profile/frontend` | Repository root |
| API tests | `bru run bruno --env Local` | Repository root. See [API tests (Bruno)]({{ site.baseurl }}{% link developer/api-tests.md %}). |

The backend unit tests do not use the network. Files named `live_check.py` in the test folders are separate scripts you run by hand. They talk to the real platforms and need real credentials in `.env`, so `pytest` does not collect them.

## Contributing

- Open an issue on the [project page](https://github.com/sinster23/unisolve-monorepo/issues) before a large change, so the approach can be agreed first.
- Keep platform code independent of the FastAPI routes and of the frontend.
- Prefer a platform's documented API, and respect its policies and request limits.
- Never put a secret in a log message, a warning or a committed file.
