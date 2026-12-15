---
title: Profile setup
nav_order: 5
---

# Profile setup

The top of your dashboard shows your picture, name, headline and links. This page explains where those details come from and how to change them.

{: .warning }
**Your profile is public.** The details are saved in your public Gist (see [Storage]({{ site.baseurl }}{% link configuration/storage.md %})), and `profile.json` is committed with the project. Only put in what you are happy for anyone to see. Never put passwords or tokens here.

1. TOC
{:toc}

## Where the details come from

Your details are read from `profile.json` in the project folder. You can also override any single field with a `PROFILE_*` setting in `.env`. When both are set, **`.env` wins**.

Every field is optional. A `profile.json` with only a name still works. Anything you leave out is simply not shown.

## The `profile.json` file

```json
{
  "name": "Your Name",
  "username": "your_handle",
  "headline": "What you do",
  "bio": "A line or two about you.",
  "avatar_url": "https://example.com/me.png",
  "banner_url": null,
  "location": "Your city",
  "organization": "Your college or company",
  "joined_year": 2024,
  "links": {
    "github": "https://github.com/your-username",
    "linkedin": "https://www.linkedin.com/in/your-name",
    "youtube": "https://www.youtube.com/@your-channel",
    "portfolio": "https://your-site.example.com"
  }
}
```

| Field | What it does |
|-------|--------------|
| `name` | Your name, shown as the main heading. |
| `username` | Your handle, shown as `@handle` next to your name. |
| `headline` | A short line under your name, such as your role. |
| `bio` | A longer line or two about you. |
| `avatar_url` | Link to your picture. See [Picture and GitHub link](#picture-and-github-link) below. |
| `banner_url` | Link to a wide image behind your details. Leave it empty to get the default dark header. |
| `location` | Your city or country, shown as a small tag. |
| `organization` | Your college or company, shown as a small tag. |
| `joined_year` | The year you started, as a number such as `2024`. It shows a tile like "Joined 2024" with how many years that is. A year in the future is not shown. |
| `links.github` | Your GitHub profile. Shown as a round icon button. |
| `links.linkedin` | Your LinkedIn profile. Shown as a round icon button. |
| `links.youtube` | Your YouTube channel. Shown as a round icon button. |
| `links.portfolio` | Your website. Shown as a **Portfolio** tag next to your location. |

The dashboard also shows a tile with how many platforms you have connected. That one is automatic and does not come from your profile.

{: .note }
All links must start with `http://` or `https://`. Anything else is ignored, so a typo in one link never breaks the rest of your profile. Use `null` or `""` (or delete the line) for fields you do not want.

## Overriding fields in `.env`

Each field has a matching setting. Set it only if you want it to replace the value in `profile.json`:

| Setting | Replaces |
|---------|----------|
| `PROFILE_NAME` | `name` |
| `PROFILE_USERNAME` | `username` |
| `PROFILE_HEADLINE` | `headline` |
| `PROFILE_BIO` | `bio` |
| `PROFILE_AVATAR_URL` | `avatar_url` |
| `PROFILE_BANNER_URL` | `banner_url` |
| `PROFILE_LOCATION` | `location` |
| `PROFILE_ORGANIZATION` | `organization` |
| `PROFILE_JOINED_YEAR` | `joined_year` |
| `PROFILE_GITHUB_URL` | `links.github` |
| `PROFILE_LINKEDIN_URL` | `links.linkedin` |
| `PROFILE_YOUTUBE_URL` | `links.youtube` |
| `PROFILE_PORTFOLIO_URL` | `links.portfolio` |
| `PROFILE_FILE` | Advanced. Use a different file instead of `profile.json`. |

A blank setting does nothing, so the value from `profile.json` is used.

{: .note }
Overrides are handy when you do not want to edit a file that is committed to the project. The values still end up in your public Gist, so they are just as public as `profile.json`.

## Picture and GitHub link

If you do not set a picture or a GitHub link yourself, UniSolve can fill them in from your GitHub username.

1. Set `GITHUB_USERNAME` in `.env` (see [Storage]({{ site.baseurl }}{% link configuration/storage.md %})).
2. Leave `avatar_url` and `links.github` empty.

UniSolve then uses `https://github.com/your-username.png` as your picture and `https://github.com/your-username` as your GitHub link.

The order is always:

| Detail | First choice | Then | Last resort |
|--------|--------------|------|-------------|
| Picture | `PROFILE_AVATAR_URL` | `avatar_url` | Your GitHub picture, if `GITHUB_USERNAME` is set |
| GitHub link | `PROFILE_GITHUB_URL` | `links.github` | Your GitHub profile, if `GITHUB_USERNAME` is set |

If there is no picture at all, or the picture link does not load, the dashboard shows your initials instead. If the banner link does not load, the default dark header is shown.

## Seeing your changes

- After editing `profile.json`, save the file and reload the dashboard.
- After editing `.env`, restart UniSolve first (see [Getting started]({{ site.baseurl }}{% link getting-started.md %})), then reload the dashboard.

The dashboard reads your details from the copy saved in your Gist. UniSolve updates that copy only when something changed, so a change can take one extra reload to appear.

## Common problems

| What you see | What to do |
|--------------|------------|
| Initials instead of a picture | The picture link is missing, is not `http(s)`, or does not point straight to an image. Open it in a new browser tab to check. Or set `GITHUB_USERNAME` and leave the picture empty. |
| A link icon is missing | The link does not start with `http://` or `https://`. Fix it in `profile.json`. |
| The "Joined" tile is missing | `joined_year` is empty, is not a plain number (write `2024`, not `"2024"`), or is in the future. |
| The whole profile is missing | `profile.json` may not be valid JSON, for example a missing comma or quote. UniSolve ignores a damaged file instead of stopping. Paste the file into a JSON checker to find the mistake. |
| Old details still showing | Reload once or twice. If you changed `.env`, make sure you restarted UniSolve. |
