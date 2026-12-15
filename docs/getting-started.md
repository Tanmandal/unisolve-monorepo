---
title: Getting started
nav_order: 2
---

# Getting started

This page takes you from nothing to a running dashboard on your own computer. It should take about 15 minutes.

{: .note }
You will type a few commands into a terminal. Every command is shown in full, so you can copy and paste each one.

1. TOC
{:toc}

## What you need

| Tool | Version | What it is for |
|------|---------|----------------|
| **Node.js** (with npm) | Current LTS | Builds and runs the dashboard page |
| **Python** | 3.11 or newer | Runs the part that collects your stats |
| **Git** (optional) | Any | Downloads the project. You can use a ZIP file instead. |

To check what you already have, open a terminal and run:

```bash
node --version
python --version
```

On macOS or Linux, use `python3 --version` if `python` is not found.

If a tool is missing, install it from [nodejs.org](https://nodejs.org) or [python.org](https://www.python.org/downloads/).

{: .tip }
**How to open a terminal.** On Windows, search for **PowerShell** in the Start menu. On macOS, open **Terminal** from Applications → Utilities.

## Step 1: Download the project

With Git:

```bash
git clone https://github.com/sinster23/unisolve-monorepo.git
cd unisolve-monorepo
```

Without Git, open the [repository page](https://github.com/sinster23/unisolve-monorepo), click **Code → Download ZIP**, unzip it, and open a terminal inside the unzipped folder.

## Step 2: Install the dashboard part

From the project folder:

```bash
npm install
```

This downloads what the dashboard page needs. It can take a few minutes.

## Step 3: Install the stats-collecting part

This is the Python part. It runs in its own isolated space (called a *virtual environment*) so it does not affect anything else on your computer.

**Windows (PowerShell):**

```powershell
cd apps/backend
py -3 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd ../..
```

**macOS / Linux:**

```bash
cd apps/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd ../..
```

{: .note }
If PowerShell says scripts are disabled, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, answer **Y**, and try the activate line again.

## Step 4: Add your accounts

UniSolve reads your platform usernames from a file called `.env` in the project folder.

1. Copy the example file:

   **Windows:** `copy .env.example .env`

   **macOS / Linux:** `cp .env.example .env`

2. Open `.env` in any text editor.
3. Fill in `GITHUB_TOKEN` first. UniSolve needs it to save your stats, and the dashboard will not work without it. [Storage]({{ site.baseurl }}{% link configuration/storage.md %}) shows how to create one.
4. Fill in your username for each platform you use, for example `CODEFORCES_USERNAME=your_handle`.
5. **Leave a platform blank to turn it off.** You only need to fill in the ones you use.

Some platforms need more than a username, such as a password or a token. The [Configuration]({{ site.baseurl }}{% link configuration/index.md %}) section lists what each one needs. For a first run, a token plus a username on one or two platforms is enough.

{: .note }
UniSolve saves your stats in a **public** GitHub Gist on your own account. [Privacy and FAQ]({{ site.baseurl }}{% link privacy-and-faq.md %}) shows exactly what is stored and what never is.

## Step 5: Add your profile details

Your name, headline and links shown at the top of the dashboard come from `profile.json` in the project folder. Open it and replace the sample values with your own:

```json
{
  "name": "Your Name",
  "username": "your_handle",
  "headline": "What you do",
  "bio": "A line or two about you.",
  "location": "Your city",
  "links": {
    "github": "https://github.com/your-username"
  }
}
```

{: .warning }
`profile.json` is public information. Never put passwords or tokens in it. Those go in `.env` only.

Every field is optional. [Profile setup]({{ site.baseurl }}{% link profile.md %}) explains each one, how to override them from `.env`, and how your picture and GitHub link fill in on their own from `GITHUB_USERNAME`.

## Step 6: Run it

Make sure the Python environment from Step 3 is still active (your terminal line starts with `(.venv)`). If not, activate it again with the activate line from Step 3, run from `apps/backend`.

From the project folder:

```bash
npm run dev
```

Wait until the terminal stops printing new lines, then open:

- **Dashboard:** [http://localhost:3000](http://localhost:3000)

The first load can take a while, because UniSolve is collecting your stats from each platform. Later loads are faster.

To stop it, press `Ctrl + C` in the terminal.

## Running it for real

`npm run dev` is for trying things out. To run the finished version, as one app on one address:

```bash
npm run build
npm start
```

Then open [http://localhost:8000](http://localhost:8000). Keep the Python environment from Step 3 active, because `npm start` needs it. To run UniSolve on a server so you can open it from anywhere, see [Hosting]({{ site.baseurl }}{% link hosting.md %}).

## If something goes wrong

| What you see | Likely cause |
|--------------|--------------|
| `python` or `node` is not recognized | The tool is not installed, or the terminal needs to be reopened after installing |
| `No module named uvicorn` | The Python environment is not active. Repeat the activate line from Step 3 |
| A platform shows no data | Its username in `.env` is blank or misspelled |
| An error mentioning `GITHUB_TOKEN` | The storage token is missing. See [Storage]({{ site.baseurl }}{% link configuration/storage.md %}) |
| Page does not load at `localhost:3000` | Wait a little longer, then check the terminal for red error text |

For the full list of error messages and how to fix each one, see [Troubleshooting]({{ site.baseurl }}{% link troubleshooting.md %}). It has a search box, so you can paste the message you see.

## Next steps

- [Configuration]({{ site.baseurl }}{% link configuration/index.md %}): connect the rest of your platforms.
- [Using the dashboard]({{ site.baseurl }}{% link dashboard.md %}): what each number and chart means.
- [Profile setup]({{ site.baseurl }}{% link profile.md %}): your name, picture and links.
- [Hosting]({{ site.baseurl }}{% link hosting.md %}): run UniSolve on a server.
- [Privacy and FAQ]({{ site.baseurl }}{% link privacy-and-faq.md %}): what is public, and answers to common questions.
