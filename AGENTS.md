# Agent conventions

You are working on **Guess the Meme**. Follow [`ROADMAP.md`](./ROADMAP.md) for product direction. English is the default and source language of the game; the interface is localized into Polish, Spanish, French and Italian through `src/i18n/`, while meme names stay in their original form. Repository documentation, code and comments are written in English.

## How to pick work

1. Take **one** open issue at a time.
2. Stay inside the file list in that issue. Do not refactor neighbors “while you are here.”
3. Do not close an issue until its acceptance criteria are met and `npm test` plus `npm run build` pass (once those scripts exist).
4. Never delete or overwrite `ROADMAP.md` or this file. Keep `README.md` extremely short (abstract, how the game works, live link, license, links to docs). Put product direction in `ROADMAP.md` and every technical detail (setup, API key, tests, build, deploy) in `docs/DEVELOPMENT.md`.

## Product constraints (do not change without a new issue)

- Single-player stays on the static site, unchanged, and must never depend on the room server. Multiplayer screens live in the same static site; the only backend is the room server in `worker/`, on free plans only (see [docs/MULTIPLAYER.md](./docs/MULTIPLAYER.md)). No extra UI framework.
- A run is 12 rounds of 10 seconds. Scoring, blur, and other constants live in `src/config.ts`.
- `src/game/*` must stay free of the DOM (inject a clock; do not call `Date.now()` inside the engine).
- The default and source language is English. The UI is localized into Polish, Spanish, French and Italian through `src/i18n/`; new user-visible strings must be added to `en.ts` and to every locale table. Safe-for-work memes only (`sfw: true` required in the loader).
- Prefer a video element with a Giphy MP4 and a CSS blur, not raw GIF files.

## Secrets and media (hard rules)

- The Giphy key, if present, is read only from `import.meta.env.VITE_GIPHY_API_KEY`. Playback normally uses a direct media URL and does not need a key.
- Local dev: `.env.local` (gitignored). CI may pass `VITE_GIPHY_API_KEY` into the build as an optional fallback.
- **Never** commit `.env*`, hardcode the key, print it, or log full Giphy URLs (they may contain `api_key`).
- **Never** download, cache, or commit third-party meme media into the repo or the production build.
- **Never** scrape Know Your Meme. A manual `kymUrl` link in the data file is fine.

## Data

- Curated file: `data/memes.json`. The field list is described in [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md).
- Do not invent Giphy IDs. If an ID is unknown, leave a `TODO` and say so in the pull request. A wrong clip is worse than a placeholder.
- Wrong answers are other names from our database (prefer shared tags), never free-typed lookalikes.

## Language (hard rule)

- **Repository documentation, code, comments, tests, commits and issues stay English.**
- The **only** place non-English text is allowed is the translation tables under `src/i18n/`.
- The game's default and source UI language is English. New user-visible strings go into `src/i18n/en.ts` and then into every other locale table.
- Meme names stay English / in their original form in the answer options and reveal. Proper names may keep their original spelling.

## Git

- Small, focused commits. Do not force-push `main`.
- Do not add dependencies “just in case.”
- Pull requests (or commits, if you were asked to land on `main`) must include the issue ID when there is one, for example `Fit the game to one viewport (#16)`.
