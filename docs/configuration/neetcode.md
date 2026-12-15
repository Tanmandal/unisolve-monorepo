---
title: NeetCode
parent: Configuration
nav_order: 7
---

# NeetCode

NeetCode has no username and password login that UniSolve can use. Instead, you copy a long-lived **refresh token** from your browser once, and UniSolve uses it to sign in as you.

1. TOC
{:toc}

## What you need

- A NeetCode account that you can log in to in your browser
- About five minutes

## Step 1: Get the token

1. Open [neetcode.io](https://neetcode.io) in your browser and make sure you are **logged in**.
2. Open Developer Tools: press `F12`, or `Ctrl+Shift+I` on Windows and Linux, or `Cmd+Option+I` on macOS.
3. Click the **Console** tab.
4. If the browser stops you from pasting, type `allow pasting` and press **Enter**. Then try again.
5. Paste the script below and press **Enter**.

{: .warning }
Only paste scripts you trust into a browser console. This one reads your NeetCode login token from your own browser and copies it to your clipboard. It does not send it anywhere. You can read it before running it.

```js
(async () => {
  if (!location.hostname.includes("neetcode.io")) {
    console.error("Open neetcode.io first (you must be logged in), then run this there.");
    return;
  }
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open("firebaseLocalStorageDb");
    r.onerror = () => rej(r.error);
    r.onsuccess = () => res(r.result);
  });
  const rows = await new Promise((res, rej) => {
    const rq = db.transaction("firebaseLocalStorage", "readonly")
      .objectStore("firebaseLocalStorage").getAll();
    rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => res(rq.result || []);
  });
  db.close();

  const candidates = (rows || []).filter(r => r?.value?.stsTokenManager?.refreshToken);
  if (!candidates.length) {
    console.error("No Firebase token found. Make sure you are logged in, refresh the page, then run again.");
    return;
  }
  const entry = candidates.find(r => String(r.fbase_key || "").includes("neetcode")) || candidates[0];
  const token = entry.value.stsTokenManager.refreshToken;
  const line = "NEETCODE_REFRESH_TOKEN=" + token;

  console.log("%c" + line, "color:#090;font-weight:bold;font-size:14px");
  try {
    await navigator.clipboard.writeText(line);
    console.log("Copied! Paste it into your .env file.");
  } catch {
    console.log("Select and copy the green line above into your .env file.");
  }
})();
```

6. The script copies a line starting with `NEETCODE_REFRESH_TOKEN=` to your clipboard. If the browser blocks the clipboard, the line is printed in green in the console, and you can select and copy it by hand.

### Getting it by hand instead

If you would rather not run a script:

1. In Developer Tools, open the **Application** tab (Firefox: **Storage**).
2. Open **IndexedDB**, then `firebaseLocalStorageDb`, then `firebaseLocalStorage`.
3. Click the row whose value contains `stsTokenManager`.
4. Open `value`, then `stsTokenManager`, and copy the `refreshToken`.

Use the `refreshToken`, not the `accessToken`. The access token stops working after about an hour.

## Step 2: Put it in `.env`

```
NEETCODE_REFRESH_TOKEN=paste_the_token_here
```

If you used the script, you can paste the whole copied line as it is. Restart UniSolve after saving.

{: .warning }
Treat this token like a password. Never share it or upload your `.env` file.

## What you will see

- Your solved problems and your streak
- Your stats and your activity calendar

## First run and later runs

The first time, UniSolve reads every day you were active. After that it only reads recent days.

## Optional settings

| Setting | Default | What it does |
|---------|---------|--------------|
| `NEETCODE_CONCURRENCY` | `8` | How many days of activity are requested at once. Lower it if NeetCode starts refusing requests. |
| `NEETCODE_USERNAME` | blank | A label only. UniSolve reads your real handle from NeetCode, so you can leave this blank. |
| `NEETCODE_ID_TOKEN` | blank | A short-lived token that lasts about an hour. UniSolve makes its own from the refresh token, so you do not need this. |

These are commented out in `.env.example`.

## Common problems

| What you see | What to do |
|--------------|------------|
| "No Firebase token found" in the console | You are not logged in, or the page has not finished loading. Log in, refresh the page, and run the script again. |
| NeetCode data is missing | `NEETCODE_REFRESH_TOKEN` is blank. Fill it in and restart. |
| "NeetCode rejected the refresh token" | The token was revoked, for example after you logged out of NeetCode everywhere. Get a new token with the steps above. |
| Requests are refused | NeetCode is rate-limiting. Lower `NEETCODE_CONCURRENCY` and try again later. |
