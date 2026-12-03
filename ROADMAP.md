# Roadmap: Guess the Meme

**Project:** [sephriot/guess-the-meme](https://github.com/sephriot/guess-the-meme)  
**Document version:** 1.1  
**Date:** December 3, 2026 (Europe/Warsaw)  
**Addressee:** Jakub Wójtowicz (product owner) and OpenCode (implementation with a cheap model)  
**v1 scope:** single-player game, hosted on GitHub Pages, no own backend  
**Out of scope for v1:** multiplayer (planned as v2, no implementation now)

This document is the source of truth for the first tickets. **The game UI, meme names, and button copy are in English.** OpenCode should complete **one ticket at a time**, stay within the ticket's file list, and never commit API keys or media files from Giphy/Klipy/Know Your Meme.

### Product owner decisions (December 3, 2026, Europe/Warsaw)

1. **Language:** the interface and the meme pool are English-only (no second PL set).
2. **Round:** at most **10 seconds** (`ROUND_MS = 10_000`). We are staying with **12 rounds** — with a shorter round, a full game (12 × ~10 s plus short reveals) takes about 3 minutes, which still fits the original 10–15 round range and does not drag.
3. **Content:** hard SFW stays (no politics, tragedies, or images of children).
4. **Giphy key:** provided by the owner. Handling is described in §2.1 — we never commit it to git and never print it in logs.

---

## 1. Repository state (inspection, read-only)

State as of **December 3, 2026, around 10:20 Europe/Warsaw** (repo created: `2026-12-03T09:20:21Z`):

| Field | Value |
|---|---|
| Name | `sephriot/guess-the-meme` (public, not a fork) |
| Default branch | `main` |
| Commits | none (empty repo, `size: 0`) |
| README, license, topics, description, homepage | missing |
| Issues / PRs / discussions | 0, Issues enabled |
| GitHub Pages | `has_pages: false` (not configured) |
| Language / CI / code | missing |

Conclusion: we start from scratch. First the foundations (M0), only then the game engine and UI.

---

## 2. Recommended technical stack (v1)

Goal: the simplest possible front end that a cheap model in OpenCode can assemble reliably, and that can be shipped to GitHub Pages.

| Layer | Choice | Why |
|---|---|---|
| Bundler | **Vite + TypeScript (strict)** | Fast dev server, simple static build, predictable file layout |
| UI | **Vanilla TypeScript + plain CSS** (no React/Vue/Svelte) | Less boilerplate, fewer hydration pitfalls; a cheap model gets lost less often |
| Media | `<video muted loop playsinline autoplay>` tag with the **MP4** rendition from the GIF API (not raw GIF) | Smaller file, better playback control; Giphy itself recommends this |
| Sharpening | CSS `filter: blur(...)` driven from `requestAnimationFrame` | Simple, works on a single video, needs no backend or frame processing |
| Tests | **Vitest** — pure logic only (scoring, round state, distractors) | A cheap model can verify acceptance criteria without a browser |
| Hosting | **GitHub Pages** via **GitHub Actions** (`actions/deploy-pages`) from the `main` branch | Consistent with the "no backend" assumption; we enable Pages in M0 |
| Config | `import.meta.env.VITE_GIPHY_API_KEY` | Key injected at build time (details in §2.1). It will be visible in the bundle — that is how Giphy's official model works (requests **from the browser**) |

We deliberately do **not** take Tailwind, React Query, a router, or CSS-in-JS. Too much surface area for mistakes with a cheap model.

### File layout (target after M4)

```
/
  README.md
  LICENSE                 # MIT, unless Jakub decides otherwise
  package.json
  vite.config.ts
  tsconfig.json
  tsconfig.node.json
  index.html
  .gitignore
  .github/workflows/deploy.yml
  public/
    favicon.svg
    powered-by-giphy.png  # official attribution mark, not our logo
  data/
    memes.json            # hand-curated database (names, tags, media ids)
    memes.schema.json     # optional, for validation in tests
  src/
    main.ts
    styles.css
    config.ts             # rounds, time, blur, scoring — constants
    types.ts
    game/
      engine.ts           # pure state machine, zero DOM
      scoring.ts
      distractors.ts
      rng.ts              # seedable RNG (useful in tests and later in multi)
    data/
      loadMemes.ts
      giphy.ts            # API client only, no saving media to disk
    ui/
      render.ts
      screens.ts          # start, round, summary
      media.ts            # video + blur
  tests/
    scoring.test.ts
    engine.test.ts
    distractors.test.ts
    loadMemes.test.ts
```

`src/game/*` must stay free of DOM. This is a hard requirement for v2 (the same engine in network mode).

### 2.1 Giphy key handling

The key is required to fetch MP4s at runtime. Giphy requires calls **from the client**, so after `vite build` the value ends up in JavaScript on Pages anyway. The goal is not to hide the key from the site's users, but to **not put it into git and not leak it in CI logs**.

| Environment | Where the key is | How it is injected |
|---|---|---|
| Local dev | the **`.env.local`** file (never in the repo) | `VITE_GIPHY_API_KEY=…` — Vite loads it automatically. `.gitignore` must contain `.env`, `.env.local`, `*.local` |
| GitHub Actions / Pages | a **repository secret** named `VITE_GIPHY_API_KEY` | In the deploy workflow: `env: VITE_GIPHY_API_KEY: ${{ secrets.VITE_GIPHY_API_KEY }}` on the `npm run build` step. No `echo` of this variable, no `env` debugging in the logs |
| Application code | only `import.meta.env.VITE_GIPHY_API_KEY` | No fallback with a hardcoded key. A missing key = a readable error state in the UI (ticket M3.3), the build still passes |

Rules for OpenCode and humans:

- We do not commit `.env*`, and we do not paste the key into the README, issues, or comments.
- We do not log the key's value or full Giphy URLs (they often have an `api_key` in the query).
- We do not use the key on the server side or in scripts that save media to disk.


---

## 3. Meme sources — analysis and recommendation

### 3.1 Verdict (what we do)

**We do not copy GIFs into the repository.**

Instead, we keep a **hand-assembled JSON** in the repo (meme name, aliases, tags, optional link to a Know Your Meme entry, **Giphy GIF identifier**). In the browser, during a round, the client fetches media **directly from Giphy** (MP4 rendition), with the required "Powered by GIPHY" attribution.

Why this way, and not "we download a pack of GIFs and drop them into git":

1. **Law and terms of service.** Almost all iconic memes (clips from films, TV series, music videos, images of people) are protected by copyright. Giphy and Klipy **prohibit caching, storing, and building your own media database** from their API. Know Your Meme **prohibits scraping** and does not license images for redistribution. Dropping hundreds of third-party GIFs into a public repo is a real DMCA risk and a ToS violation.
2. **Repo size.** 80–150 animations at 1–5 MB each easily adds up to 200–500 MB. GitHub Pages and a convenient clone do not like that; LFS does not solve licensing either.
3. **Content safety.** Giphy itself justifies the caching ban by noting that content can be taken down. A fresh URL from the API is always safer.
4. **Giphy compliance.** Official best practices: API and media requests **from the client only**, no proxy, no stripping URL parameters, no mixing a results grid with another provider.

The "download GIFs at build time and put them into the Pages artifact" variant is **equally forbidden** as committing the files (it is still storage / caching).

### 3.2 Sources — overview

| Source | What it offers | License / ToS | Automation | Verdict |
|---|---|---|---|---|
| **Giphy API** | Search for and fetch a GIF/MP4 by ID; names/titles are sometimes sloppy | Free (beta key: 100 calls/h; production upon application). **No caching/storing/proxying**. "Powered by GIPHY" required. A key in the front end is **intended** (requests from the browser) | Easy; for the game, **Get GIF by ID** is better than live Search (more stable material) | **Main runtime media source** |
| **Tenor API** | Historically the same as Giphy | The API **was shut down on June 30, 2026**. New keys not accepted since January 13, 2026. The tenor.com site works, but that is not a license to host files | Outdated | **Not used** |
| **Klipy API** | Tenor's successor (GIF/sticker/meme API). Discord and others are migrating here | ToS dated June 23, 2026: attribution, **ban on caching and building your own database**, no mixing results with other providers, no proxying without consent | Easy, similar to Tenor | **Plan B** if the Giphy key were a problem. We do not mix both in one round |
| **Know Your Meme** | The best catalog of **names** and meme histories | No public API. Literally Media ToS: no bots/scraping, no downloading and publicly displaying their materials beyond ordinary browsing. **Linking** to an entry is allowed | Scraping = ToS violation | **Manual `kymUrl` link in JSON only**. Zero scraper, zero copied text/images |
| **Imgflip API** (`GET /get_memes`) | A list of ~100 popular **templates** (mostly static image macros: Drake, Distracted Boyfriend, etc.) + image URL | ToS: using the content requires the owner's consent or a legal basis; hotlinking requires a linkback. Templates are also usually someone else's frames | Easy, no key for the top list | **Inspiration for the name list**, not a source of files and not a base for GIFs. We do not commit their images |
| **Wikimedia Commons** | Individual GIFs/images with a clear license (CC0, CC BY, CC BY-SA, PD) | Redistribution is legal **as long as the license and attribution are preserved**. Few iconic, "guessable" meme GIFs | API is easy, but the pool quality for the game is poor | **Small fallback set / tests / offline mode** (a few files, with attribution in JSON) |
| **Library of Congress / Meme Generator dataset** | ~57k metadata records for image macros (base name + archive URL) | Metadata for research; **images are not free for arbitrary use** — LoC explicitly says to check rights | Medium | **We do not commit images**. The name list can serve as inspiration, not as a 1:1 import |
| **Hugging Face / Kaggle / loose datasets** (`not-lain/meme-dataset`, ReactionGIF, Reddit scripts, etc.) | Images + sometimes names | Often **no license**, or the license covers the dataset, not the rights to the memes themselves. Many are Reddit/KYM dumps | Easy to download, legally risky | **We do not commit**. You can manually look at names during curation |
| **Reddit** | Fresh memes, sometimes GIFs | ToS and API heavily restrict bulk downloading and redistribution. GIFs often come from Giphy anyway | Fragile, against ToS for bulk dumps | **Not as a source of files** |

### 3.3 Recommended curation process (a human + a small script, not OpenCode "blind")

1. Manually list **80–120** widely recognizable memes (v1: mostly international classics + — if Jakub confirms — a separate PL pool). To start, **20** seeds in the repo are enough (ticket M1).
2. For each entry, pick **one specific Giphy ID** (manually, in the Giphy dashboard/search), and do not leave a loose typical "live search" query as the only source — Search can be unstable and may return the wrong clip.
3. Fill in `tags`, `aliases` (e.g. "This Is Fine" / "Dog in a Burning House"), and optionally `kymUrl`.
4. Keep only **SFW** content, with no nudity, hate speech, or memes based on tragedies; the `sfw: true` field in the JSON acts as a hard loader filter.
5. (Optional) 3–5 files from Wikimedia Commons in `public/fallback/`, solely for when the API key is missing in dev and for CI tests — with license and attribution fields.

A helper script (outside the app, run locally by a human) may **suggest** Giphy IDs by name, but the result must still pass a manual review. The script does not save media files.

### 3.4 Distractors (wrong answers)

We do not draw from the entire language vocabulary. The answer pool is **only names from our database**.

Algorithm (simple, testable):

1. Take the correct meme's tags (`reaction`, `animal`, `tv`, `format`, …).
2. Candidates: other memes sharing **at least one tag**, excluding aliases and names very similar to the correct answer (normalization: lowercase, no punctuation).
3. If there are not enough candidates, draw from the same `difficulty`, then any remaining ones.
4. Shuffle 1 correct + 3 wrong (Fisher–Yates, with the RNG passed in from the engine).
5. For harder cases, you can manually add a `decoys: string[]` array (ids of confusing memes, e.g. "Distracted Boyfriend" vs "Right Girlfriend").

This way, a cheap model does not have to guess meme semantics.

---

## 4. Meme database format

`data/memes.json`:

```json
{
  "version": 1,
  "memes": [
    {
      "id": "this-is-fine",
      "name": "This Is Fine",
      "aliases": ["Dog in a Burning House", "This is Fine Dog"],
      "tags": ["reaction", "comic", "fire"],
      "difficulty": "easy",
      "sfw": true,
      "media": {
        "provider": "giphy",
        "giphyId": "TO_BE_FILLED"
      },
      "kymUrl": "https://knowyourmeme.com/memes/this-is-fine",
      "decoys": ["elmo-fire", "everything-is-fine"]
    }
  ]
}
```

Rules:

- `id` — stable kebab-case, never changed after launch (v2 will send it over the network).
- `name` — the text on the button.
- `difficulty`: `easy` | `medium` | `hard`.
- `media.provider`: in v1 only `"giphy"` or `"local"` (Wikimedia fallback).
- No Giphy media URLs in the JSON (they expire; the ToS says not to cache URLs). Always resolve through the API.
- The loader rejects entries without `sfw: true`, without `name`, or without valid `media`.

---

## 5. Proposed scoring and round flow

Constants in `src/config.ts` (easy to change after a playtest):

- `ROUNDS_PER_GAME = 12`
- `ROUND_MS = 10_000` (PO decision: max 10 s per round)
- `BLUR_START_PX = 40`
- `BLUR_END_PX = 0`
- `MAX_ROUND_SCORE = 1000`

Linear sharpening over time: `blur(t) = BLUR_START_PX * (1 - t / ROUND_MS)`.

Score for a correct answer at time `t` (0 = round start):

```
score = round( MAX_ROUND_SCORE * (1 - t / ROUND_MS)^1.25 )
```

The exponent 1.25 slightly rewards fast guessing, but does not zero out the round right before the end. Example at **10 s** and max 1000:

- 0.0 s → 1000
- 2.5 s → 698
- 5.0 s → 420
- 7.5 s → 177
- 9.0 s → 56
- timeout (10 s) or a wrong answer → **0** (one chance, like in Who Wants to Be a Millionaire)
- after an answer or a timeout: stop the timer, the blur drops to 0, we show the correct name, then a **Next** button (UI copy in English)

Streak bonus (simple): after 3 correct in a row, `score *= 1.1` (rounded up), with a "streak!" message. The streak breaks on a mistake or a timeout.

End screen: total, number of hits, best round score, record in `localStorage` (`gtm:highscore:v1`). A **Play again** button.

Draw 12 unique memes from the pool at the start of the game (if the database has fewer than 12, repeat only after exhausting it — in v1 we aim for ≥ 20 seeds, then ≥ 80).

---

## 6. Milestones and tickets for OpenCode

Ticket convention: small, self-contained, with a file list and measurable criteria. The model must not refactor neighboring modules "while it is at it". After every ticket: `npm test` green and `npm run build` passing.

### M0 — Foundations of an empty repo

Goal: the repo can be cloned, an empty Vite app can be started, and "Hello" can be published to Pages.

#### Ticket M0.1 — License and README

- **Files:** `LICENSE`, `README.md`, `.gitignore`
- **Scope:** MIT (if not already present). **Extend the existing** `README.md` (it is already in English — do not overwrite it from scratch and do not delete `AGENTS.md` or `ROADMAP.md`). After the scaffold, add the scripts: how to run it, that the UI is in English, that media comes from Giphy and we do not commit GIFs, and how to set up `.env.local`.
- **Acceptance:** the repo is no longer "bare"; `.gitignore` is typical for Node (including `node_modules`, `dist`, `.env`, `*.local`).
- **Out of scope:** application code, GitHub Actions.

#### Ticket M0.2 — Vite + TypeScript scaffold

- **Files:** `package.json`, `vite.config.ts` (`base: '/guess-the-meme/'` — the repo name for project Pages), `tsconfig*.json`, `index.html`, `src/main.ts`, `src/styles.css`
- **Scripts:** `dev`, `build`, `preview`, `test`
- **Acceptance:** `npm install && npm run dev` shows the page "Guess the Meme — coming soon"; `npm run build` produces `dist/`. TypeScript `strict: true`.
- **Out of scope:** game logic, deploy.

#### Ticket M0.3 — Tests and deploy to GitHub Pages

- **Files:** `vitest.config.ts` (or a block in Vite), `tests/smoke.test.ts`, `.github/workflows/deploy.yml`
- **Scope:** one trivial test so the pipeline has `npm test`; workflow: `pull_request` → install, test, build; `push` to `main` → deploy to GitHub Pages. No secrets are required yet for a green build (the Giphy key comes later; the site must build without it anyway).
- **Acceptance:** the workflow is described in the README; in the instructions for Jakub: Settings → Pages → Source: GitHub Actions. `has_pages` is `false` today — we enable it manually / on the first successful deploy.
- **Additional scope (workflow):** on `npm run build` in deploy, set `env.VITE_GIPHY_API_KEY: ${{ secrets.VITE_GIPHY_API_KEY }}`. Do not echo the secret. The repository secret of that name is set up separately (not in code). A build without the secret (e.g. a PR from a fork) must still pass.
- **Out of scope:** custom domain.

### M1 — Data and pure logic (still no round UI)

#### Ticket M1.1 — Types and `memes.json` (20 seeds)

- **Files:** `src/types.ts`, `data/memes.json`, `tests/fixtures/memes.sample.json` if needed
- **Scope:** a `Meme` type consistent with §4; 20 SFW, recognizable memes with `name`, `aliases`, `tags`, `difficulty` filled in. The `media.giphyId` field may be `"TODO"` only if ticket M3 has not landed yet — better to put real IDs right away if curation is done in time. No scraping KYM.
- **Acceptance:** the JSON parses; all `id`s are unique; all `sfw: true`; at least 4 different tags in the pool (so distractors have something to choose from).
- **Out of scope:** runtime loading, API.

#### Ticket M1.2 — Database loader

- **Files:** `src/data/loadMemes.ts`, `tests/loadMemes.test.ts`
- **Scope:** JSON import, manual validation (no heavy Zod, unless it is already in the dependencies — **we are not adding it**), rejection of odd entries, a `getMemeById` function.
- **Acceptance:** tests: happy path, duplicate `id` throws, an entry without a name is skipped with a warning, non-SFW is rejected.

#### Ticket M1.3 — Distractors

- **Files:** `src/game/rng.ts`, `src/game/distractors.ts`, `tests/distractors.test.ts`
- **Scope:** the algorithm from §3.4; `pickOptions(correct, allMemes, rng) → [Meme, Meme, Meme, Meme]` (1 correct + 3 others, the correct one at a random position).
- **Acceptance:** tests with a fixed seed are deterministic; there is never a duplicate name/alias; with a pool of 4 memes it returns all 4; with a pool < 4 it throws a readable error.

#### Ticket M1.4 — Scoring and state machine

- **Files:** `src/config.ts`, `src/game/scoring.ts`, `src/game/engine.ts`, `tests/scoring.test.ts`, `tests/engine.test.ts`
- **Scope:** pure functions: `scoreForTime(tMs)`, `blurForTime(tMs)`, `applyStreakBonus`. Engine: states `idle | playing | reveal | finished`; commands `startGame(memes)`, `tick(nowMs)`, `answer(optionId)`, `nextRound`. After `startGame` it picks `ROUNDS_PER_GAME` unique memes and computes the options from distractors for each round. The clock is based on the passed-in `nowMs` (no `Date.now()` inside the logic — easy testing and later sync in v2).
- **Acceptance:** tests cover: max points at t=0, 0 after a timeout and after a wrong answer, blocking a second answer in the same round, transition to `finished` after N rounds, the total adds up, streak ×1.1 after 3 hits.
- **Out of scope:** DOM, Giphy.

### M2 — Single-player screens (with media placeholders)

#### Ticket M2.1 — UI skeleton and screen navigation

- **Files:** `src/ui/screens.ts`, `src/ui/render.ts`, `src/styles.css`, `src/main.ts`
- **Scope:** three screens in English: Start (title **Guess the Meme**, short rules, **Play** button), Round (placeholders), End (score, **Play again**). The UI state subscribes to the engine. Aesthetics: dark background, a large area for the meme, 2×2 readable buttons, no framework.
- **Acceptance:** clicking **Play** enters a round; after manually triggering the end of the game, the total is visible; **Play again** resets the engine. All visible copy is in English. It works at 360 px and 1200 px widths.
- **Out of scope:** real video, blur, Giphy.

#### Ticket M2.2 — Round: 4 answers, timer, partial score

- **Files:** the same UI + CSS
- **Scope:** wire up `tick` (rAF in `main.ts`, not in `engine.ts`); time bar (10 s); 4 buttons with `name`; after an answer/timeout the `reveal` state (highlight correct/wrong, points earned, **Next** button). The record in `localStorage` on the end screen.
- **Acceptance:** a full 12 rounds can be played on placeholders; a wrong answer gives 0 and blocks the remaining buttons; refreshing the page does not break starting a new game; keys 1–4 select options.
- **Out of scope:** media API.

### M3 — Media and sharpening

#### Ticket M3.1 — Giphy client

- **Files:** `src/data/giphy.ts`, `tests/giphy.test.ts` (mock `fetch`)
- **Scope:** `fetchGifMp4Url(giphyId, apiKey)` → the URL of the `mp4` rendition (prefer `images.fixed_height.mp4` or `downsized_small`, per the docs). Do not store responses in `localStorage`. Do not mutate URL query strings. Handling 401/429/missing ID: throws a typed error.
- **Acceptance:** tests with a mock; a missing key returns a readable error (the UI shows it in M3.3). No saving files.

#### Ticket M3.2 — Player + blur animation

- **Files:** `src/ui/media.ts`, `src/styles.css`
- **Scope:** `<video>` with `blur` driven by `blurForTime`. The round timer starts only after `loadeddata` (or after a 3 s fallback, so it does not hang forever). On `reveal`, blur = 0. Preloading the next round can wait until M4.
- **Acceptance:** in dev with a key in `.env.local`, a clip can be seen sharpening; there is no need for a "pause the video to make it easier" option (motion is part of the clue). Reduced motion: shorten the round / reduce the blur range (`prefers-reduced-motion`).

#### Ticket M3.3 — Attribution, errors, key, fallback

- **Files:** `public/powered-by-giphy.png` (official Giphy asset), round UI, `README.md`
- **Scope:** a visible "Powered by GIPHY" on the round screen. Missing key or network error: a card with a message and the option to move on (0 pts) or use `media.provider === "local"` if the entry has a fallback. README: how to get a key at [developers.giphy.com](https://developers.giphy.com/), the `VITE_GIPHY_API_KEY` entry in `.env.local` and in GitHub Actions **variable/secret** (deliberately public after the build). We do not commit `.env.local`.
- **Acceptance:** the game does not crash without a key; attribution is present; the README does not promise that the key stays secret.

### M4 — v1 quality (a playable product)

#### Ticket M4.1 — Preload, loading states, minor UX

- **Files:** UI + `giphy.ts`
- **Scope:** prefetch the next round's MP4 in the background; skeleton/spinner; block double-clicking "Next"; focus states; button contrast; favicon.
- **Acceptance:** a manual checklist in the PR: start → 12 rounds → end on desktop and a narrow viewport, with no console errors on the happy path.

#### Ticket M4.2 — Expand the database to ≥ 80 entries

- **Files:** `data/memes.json`
- **Scope:** manual curation of **English** meme names (this is a ticket for a human / PM + the model as an ID assistant, not "scrape KYM"). Every entry has a real `giphyId` verified by playing it back. Balance of tags and difficulty. SFW only.
- **Acceptance:** the loader accepts all of it; 12 rounds can be played without a repeat; the list of IDs in the PR for a quick review.

#### Ticket M4.3 — Final README and content policy

- **Files:** `README.md`, a short `CONTENT.md`
- **Scope:** how to add a meme (step by step), the SFW rule, "do not commit media from the API", how Pages works, known limitations (internet + key required, memes may disappear from Giphy).
- **Acceptance:** a new person with a Giphy key can launch the game based solely on the README.

**Definition of Done v1:** a public GitHub Pages URL, **12 rounds of 10 s**, 4 answers, a sharpening clip, time-dependent scoring (§5), an English UI, an end screen, a local record, Giphy attribution, a database of ≥ 80 SFW entries, green logic tests.

---

## 7. v2 — Multiplayer (not implemented now)

### 7.1 Can this be done "on GitHub Pages alone"?

**Partly yes, but not magically.** Pages serves only static files. A shared session needs either **P2P (WebRTC)** with lightweight signaling or an **external realtime service**. You still do not need your own heavy backend.

Requirements from the product description: a room identifier, several players in one session, whoever guesses first wins the round, and a score comparison at the end.

### 7.2 Options

| Approach | How it works | Pros | Cons | Fits Pages? |
|---|---|---|---|---|
| **Trystero (WebRTC P2P)** | A room by name/code, signaling through public relays (e.g. Nostr) or Firebase/Supabase; state and RPC between browsers. Role plugin: **the host is the judge** | Closest to "no backend"; the same Pages deploy; room + host authority + late joiners | NAT/firewall (sometimes TURN is needed); if the host dies, the session suffers; cheating can be limited (host-judge) but not as on a server; public relays are a dependency | **Yes — v2.0 recommendation** |
| **PeerJS** | Connections by peer ID | Simpler 1:1 | Weaker room/state model than Trystero; their cloud broker is an extra dependency | Possible, but worse than Trystero |
| **Firebase / Supabase Realtime** | A room code in RTDB/postgres, the server is the judge | More stable "first wins", player presence, less NAT pain | It is backend-as-a-service (account, free limits, data policy); a bit more work | Yes (the front end is still on Pages) |
| **Cloudflare Durable Objects / PartyKit** | A room = a DO, authoritative state | The cleanest judge model, scales rooms well | It is a backend (Workers); goes beyond "Pages only", although it is cheap and elegant | Front end on Pages, room logic on CF |

### 7.3 Recommendation

1. **v1 architecture, already now:** a clean `engine.ts` + a clock on an injected `nowMs` + stable meme `id`s. This is the only decision that must be made today.
2. **v2.0 (the first multiplayer version):** **Trystero** on the same GitHub Pages. The host creates a 4–6 character room code. The host runs the same state machine as in single-player and broadcasts: the round's meme id, the four option ids, `startAt`, `roundMs`. Clients render an identical blur relative to `startAt` (wall clock; a possible NTP-lite offset correction at start). The first correct answer **accepted by the host** wins the round (the others get 0 or a consolation — to be decided in v2 tickets). A scoreboard at the end. Room password optional.
3. **v2.1 (if P2P turns out to be unstable or larger rooms appear):** move the judge to **Supabase or a Cloudflare Durable Object**, without touching the UI. That is why the engine must stay pure.

What not to do: do not mix Giphy Search with other providers; do not build your own Node on Pages; do not keep answers in untrusted shared state that any peer can overwrite (in Trystero, use roles / host-only writes).

Estimated v2 ticket breakdown (for later): lobby + room code; round state sync; "first correct" lock; host disconnect/reconnect; scoreboard; a 4-player playtest across different networks.

---

## 8. Product owner decisions (closed on December 3, 2026)

| Topic | Decision |
|---|---|
| UI language and meme pool | **English** only |
| Giphy key | Provided. It goes into the Actions secret `VITE_GIPHY_API_KEY` and locally into `.env.local` (§2.1). After the build it is visible in the JS — this is intended |
| Content | Hard **SFW** (no politics, tragedies, images of children) |
| Game pace | **12 rounds**, each at most **10 s**; the scoring formula is unchanged, recalculated for 10 s (see §5) |

There are no open questions blocking the start of M0. If the Giphy key were rate-limited or the application rejected, the plan B is Klipy (the same integration model, a different provider).

---

## 9. How to work with OpenCode

- One ticket at a time, in order M0 → M4.
- Do not add a framework, a backend, or dependencies "just in case".
- Do not scrape Know Your Meme, Reddit, or Imgflip; do not commit GIFs from the API.
- Do not push secrets. `.env.local` stays local.
- Every PR: `npm test` and `npm run build`.
- When a ticket requires content curation (M1.1, M4.2), the model must **not invent** Giphy IDs — an empty `TODO` is better than a wrong clip.

The roadmap, README, and `AGENTS.md` land in the repo together with the M0–M4 issues. OpenCode starts from M0.1 (without deleting these files). After the first successful workflow, Jakub must set Source: **GitHub Actions** in Settings → Pages.
