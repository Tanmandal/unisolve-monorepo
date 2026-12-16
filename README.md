# Developer Profile Aggregator

An open-source, self-hostable dashboard that aggregates your coding statistics from Codeforces, CodeChef, LeetCode, GeeksforGeeks, NeetCode, CSES and Naukri Code360, and saves them in a GitHub Gist.

**Documentation:** https://sinster23.github.io/unisolve-monorepo

## Architecture

- **Monorepo:** npm workspaces
- **Frontend:** Next.js + TypeScript, configured for static export
- **Backend:** Python + FastAPI
- **Production serving:** FastAPI serves both `/api/*` endpoints and the exported frontend from one application and one public URL
- **Database:** None planned for the initial version
- **Docker:** Optional; not required for local development

During development, Next.js and FastAPI run as two local processes started together by `npm run dev`. In production, Next.js is built into static files under `apps/frontend/out`, and FastAPI serves those files.

## Requirements

- Node.js LTS and npm
- Python 3.11+

## Setup

### 1. Install frontend and root tooling

From the repository root:

```bash
npm install
```

### 2. Install backend dependencies

Windows PowerShell:

```powershell
cd apps/backend
py -3 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd ../..
```

macOS/Linux:

```bash
cd apps/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd ../..
```

### 3. Point the frontend at the backend

The frontend reads its own settings from `apps/frontend/.env.local` (git ignores it, so create it once). The example file already points at the local backend:

Windows PowerShell: `copy apps\frontend\.env.example apps\frontend\.env.local`

macOS/Linux: `cp apps/frontend/.env.example apps/frontend/.env.local`

Without it the dev page cannot find the API and shows "Could not load your profile". Before a production build, empty `NEXT_PUBLIC_API_BASE_URL` in that file (or delete it): the value is baked in at build time, and in production the page and API share one address.

### 4. Run both apps together

Activate the backend virtual environment first, then from the repository root:

```bash
npm run dev
```

- Frontend: http://localhost:3000
- Backend: http://127.0.0.1:8000
- API health: http://127.0.0.1:8000/api/health

### 5. Production build

```bash
npm run build
```

This generates `apps/frontend/out`. Start the combined production application with:

```bash
npm start
```

Then open http://localhost:8000.

## API tests (Bruno)

The backend API has a Bruno collection with smoke and contract tests. See
[bruno/README.md](bruno/README.md) for setup, environments and the
`bru run bruno --env Local` command.

## Hosting

The intended production model is one FastAPI application serving the frontend and API. Hosts that support Python/FastAPI can run this as one application. Vercel also documents FastAPI deployments and static frontend support; its function runtime, build configuration, duration and bundle limits must be tested and documented separately before claiming full compatibility.

Docker support may be added as an optional deployment path. It is not needed for local development.

## Supported platforms

| Platform | What you need in `.env` |
|----------|-------------------------|
| Codeforces | Username |
| CodeChef | Username |
| LeetCode | Username. A password or browser cookies give the full solved history. |
| GeeksforGeeks | Username and password |
| CSES | Username and password |
| NeetCode | A refresh token copied from your browser |
| Naukri Code360 | Two cookies copied from your browser |

A platform is on when its setting is filled in and off when it is blank. GitHub is used for storage (a public Gist), not as a stats source, and needs `GITHUB_TOKEN`.

HackerRank is not supported yet: a `HACKERRANK_USERNAME` setting is recognised by the backend, but it has no effect and no scraper exists.

Per-platform setup is in the [documentation](https://sinster23.github.io/unisolve-monorepo).
