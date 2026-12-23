---
title: Configuration
nav_order: 3
has_children: true
permalink: /configuration/
---

# Configuration

All of UniSolve's settings live in one file called `.env` in the project folder. You created it in [Getting started]({{ site.baseurl }}{% link getting-started.md %}) by copying `.env.example`.

This section explains what to put in it.

1. TOC
{:toc}

## How `.env` works

Each line is a setting, written as `NAME=value`, with no spaces around the `=`:

```
CODEFORCES_USERNAME=tourist
GITHUB_TOKEN=ghp_abc123...
```

- **A blank value turns the setting off.** `CODEFORCES_USERNAME=` means Codeforces is not connected.
- **Lines starting with `#` are comments.** They are ignored. Remove the `#` to turn a commented line on.
- **Restart after editing.** Stop UniSolve with `Ctrl + C` and run it again so the changes are picked up.
- **Never share this file.** It can hold passwords and tokens. It is already excluded from Git, so it will not be uploaded by accident.

## Two things to set up

**1. Storage (required).** UniSolve saves your collected stats so the dashboard loads fast. It stores them in a GitHub Gist that belongs to your GitHub account. You need to create a token so it can do this. Start with [Storage]({{ site.baseurl }}{% link configuration/storage.md %}).

**2. Platforms (pick the ones you use).** Each platform you want on the dashboard needs a username, and some need a password or token as well.

## Which platforms are supported

| Platform | What you need | Difficulty |
|----------|---------------|------------|
| [Codeforces]({{ site.baseurl }}{% link configuration/codeforces.md %}) | Username | Easy |
| [CodeChef]({{ site.baseurl }}{% link configuration/codechef.md %}) | Username | Easy |
| [DMOJ]({{ site.baseurl }}{% link configuration/dmoj.md %}) | Username | Easy |
| [LeetCode]({{ site.baseurl }}{% link configuration/leetcode.md %}) | Username. A password or browser cookies give you the full history. | Medium |
| [GeeksforGeeks]({{ site.baseurl }}{% link configuration/geeksforgeeks.md %}) | Username and password (or browser cookie) | Easy |
| [CSES]({{ site.baseurl }}{% link configuration/cses.md %}) | Username and password | Easy |
| [NeetCode]({{ site.baseurl }}{% link configuration/neetcode.md %}) | A token copied from your browser | Harder |
| [Naukri Code360]({{ site.baseurl }}{% link configuration/code360.md %}) | Two cookies copied from your browser | Harder |

{: .note }
HackerRank is not supported yet. The backend recognises a `HACKERRANK_USERNAME` setting, but it is not in `.env.example`, and setting it has no effect: nothing is collected and no tab appears.

A platform is **on** when you fill in its setting, and **off** when it is blank. You can connect all of them or just one.

## What gets combined

On the **Unified** tab, the dashboard adds up numbers across all the platforms you connected. A problem solved on two sites counts twice. Contest ratings are never added together, because each site uses a different scale, so they stay listed per platform.

Each platform also has its own tab with only its numbers.

Each platform has its own page in this section. Start with [Storage]({{ site.baseurl }}{% link configuration/storage.md %}), then connect the platforms you use. If something goes wrong, see [Troubleshooting]({{ site.baseurl }}{% link troubleshooting.md %}). To see what is saved and shared, see [Privacy and FAQ]({{ site.baseurl }}{% link privacy-and-faq.md %}).
