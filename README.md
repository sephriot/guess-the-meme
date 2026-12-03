# Guess the Meme

A single-player web game: a meme clip starts heavily blurred and sharpens over **10 seconds**. Choose one of **four** answers before it becomes obvious. Faster guesses score more. After **12 rounds**, you see your total.

This repository is hosted on **GitHub Pages**. There is no app backend in v1. Multiplayer is planned later (see `ROADMAP.md`).

## Status

The product roadmap and coding-agent conventions are in the repo; the game itself is not implemented yet. Work is split into GitHub issues labelled `M0`–`M4`. Start at **M0.1**.

## How the memes work

We do **not** commit GIF files from Giphy (or similar APIs). The repo holds a curated `data/memes.json` (English names, tags, Giphy IDs). The browser fetches the MP4 from Giphy at play time and shows the required “Powered by GIPHY” attribution.

The meme pool and all UI copy are **English**. Content is **SFW**.

## Local development (after the Vite scaffold lands)

```bash
cp .env.example .env.local   # or create .env.local by hand
# put VITE_GIPHY_API_KEY=… in .env.local — never commit this file
npm install
npm test
npm run dev
```

`.env`, `.env.local`, and `*.local` must stay gitignored.

## Giphy API key

Giphy requires API and media requests from the **browser**, so the key is inlined into the client bundle at build time. That is expected. We still keep it out of git:

| Environment | Where the key lives |
|---|---|
| Local | `.env.local` → `VITE_GIPHY_API_KEY` |
| GitHub Pages build | repository Actions secret named `VITE_GIPHY_API_KEY`, passed as an env var to `npm run build` |

Do not echo the key in CI logs or issue comments.

## Docs

- [`ROADMAP.md`](./ROADMAP.md) — product roadmap, data format, scoring, and ticket specs (Polish).
- [`AGENTS.md`](./AGENTS.md) — conventions for OpenCode and other coding agents.

## License

MIT (to be added in ticket M0.1 if it is not already present).
