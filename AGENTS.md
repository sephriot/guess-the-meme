# Agent conventions (OpenCode and others)

You are implementing **Guess the Meme** from the GitHub issues, following [`ROADMAP.md`](./ROADMAP.md). All documentation and all game UI, button labels, and meme names are in English.

## How to pick work

1. Take **one** open issue at a time, in order: M0.1 → M0.2 → … → M4.3.
2. Stay inside the file list in that issue. Do not refactor neighbors “while you are here.”
3. Do not close an issue until its acceptance criteria are met and `npm test` plus `npm run build` pass (once those scripts exist).
4. Never delete or overwrite `ROADMAP.md` or this file. Keep `README.md` extremely short (abstract, how the game works, live link, license, links to docs); put every technical detail (setup, API key, tests, build, deploy) in `docs/DEVELOPMENT.md`.

## Product constraints (do not change without a new issue)

- Single-player only in v1. No backend, no multiplayer, no extra framework (no React/Vue/Svelte, no Tailwind).
- Stack: Vite + TypeScript (`strict`), vanilla TS + plain CSS, Vitest for pure logic.
- `ROUNDS_PER_GAME = 12`, `ROUND_MS = 10_000`, scoring and blur as in `ROADMAP.md` §5.
- `src/game/*` must stay DOM-free (inject `nowMs`; do not call `Date.now()` inside the engine).
- English UI only. SFW memes only (`sfw: true` required in the loader).
- Prefer `<video>` + Giphy MP4 and CSS `filter: blur(...)`, not raw GIF files.

## Secrets and media (hard rules)

- The Giphy key is read only from `import.meta.env.VITE_GIPHY_API_KEY`.
- Local dev: `.env.local` (gitignored). CI: repository secret `VITE_GIPHY_API_KEY` passed into the build step.
- **Never** commit `.env*`, hardcode the key, print it, or log full Giphy URLs (they may contain `api_key`).
- **Never** download, cache, or commit Giphy/Klipy/Know Your Meme/Imgflip/Reddit media into the repo or the Pages artifact.
- **Never** scrape Know Your Meme. A manual `kymUrl` link in JSON is fine.

## Data

- Curated file: `data/memes.json`, schema in `ROADMAP.md` §4.
- Do not invent Giphy IDs. If an ID is unknown, leave a `TODO` and say so in the PR. A wrong clip is worse than a placeholder.
- Distractors are other names from our database (tag overlap), never free-typed lookalikes.

## Language (hard rule)

- **All repository content must be English** — docs, code comments, test names, UI strings, commit messages, pull requests, and GitHub issues.
- Do not add Polish (or any other language) text. Proper names such as Jakub Wójtowicz may keep their original spelling.

## Git

- Small, focused commits. Do not force-push `main`.
- Do not add dependencies “just in case.”
- Pull requests (or commits, if you were asked to land on `main`) must include the issue ID, e.g. `M0.2 scaffold Vite + TypeScript (#2)`.
