# Guess the Meme

A single-player web game: a meme clip starts heavily blurred and sharpens over **10 seconds**. Choose one of **four** answers before it becomes obvious. Faster guesses score more. After **12 rounds**, you see your total.

This repository is hosted on **GitHub Pages**. There is no app backend in v1. Multiplayer is planned later (see `ROADMAP.md`).

## Status

The product roadmap and coding-agent conventions are in the repo; the game itself is not implemented yet. Work is split into GitHub issues labelled `M0`–`M4`. Start at **M0.1**.

## How the game works

- Each round shows one meme clip that starts blurred and sharpens linearly over 10 seconds.
- You get one guess from four English meme names. A correct answer scores based on how fast you picked it; a wrong answer or timeout scores zero.
- Correct answers in a row build a streak bonus. After 12 rounds the game shows your total, hits, best round, and a local high score.
- The meme pool and all UI copy are **English**. Content is strictly **SFW**.

## How the memes work

We do **not** commit GIF files, MP4s, or any other media from Giphy (or similar APIs) to this repo. The repo holds a curated `data/memes.json` (English names, tags, Giphy IDs). The browser fetches the MP4 from Giphy at play time and shows the required “Powered by GIPHY” attribution.

Media is resolved from Giphy at runtime and is never downloaded, cached, or bundled into the Pages artifact. Know Your Meme is never scraped; a manual `kymUrl` link in the data file is fine.

## Requirements

- Node.js 20+ and npm.
- A Giphy API key for local play. Get one at [developers.giphy.com](https://developers.giphy.com/).

## Local development

The Vite scaffold lands in ticket **M0.2**. Once it is in place:

```bash
# 1. Install dependencies
npm install

# 2. Create .env.local in the repo root (never commit it) and add:
#    VITE_GIPHY_API_KEY=your_key_here
#    Use an editor or your shell; do not paste the key into issues or chat.

# 3. Run the game locally
npm run dev

# 4. Run the logic tests
npm test

# 5. Produce a production build in dist/
npm run build

# 6. Preview the production build locally
npm run preview
```

`.env`, `.env.*`, and `*.local` are gitignored, so `.env.local` stays on your machine. The key is read only from `import.meta.env.VITE_GIPHY_API_KEY`; there is no hardcoded fallback. Missing key means a readable error state in the UI, not a build failure.

## Giphy API key

Giphy requires API and media requests from the **browser**, so the key is inlined into the client JavaScript at build time. **The key is public after the build by design:** anyone can inspect it in the deployed bundle. The Actions secret only keeps it out of git and CI logs; it cannot keep the key secret from players. We still never commit it:

| Environment | Where the key lives |
|---|---|
| Local | `.env.local` → `VITE_GIPHY_API_KEY` |
| GitHub Pages build | repository Actions secret named `VITE_GIPHY_API_KEY`, passed as an env var to `npm run build` |

Do not echo the key in CI logs or issue comments. Do not commit `.env*` files. If the key or the network is unavailable, the round screen shows an English error card instead of crashing, and the player can continue without a clip for zero points.

## Deployment

The site is served from **GitHub Pages** through GitHub Actions. The workflow lives at [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml):

- **Pull requests:** installs dependencies with `npm ci`, runs `npm test`, then `npm run build`.
- **Push to `main`:** does the same, uploads `dist/` as the Pages artifact, and deploys it with `actions/deploy-pages`.

The build step receives `VITE_GIPHY_API_KEY` from the repository Actions secret of the same name. The secret is never echoed, printed, or dumped in the logs. Builds without it — for example, pull requests from forks — still succeed; only media loading at runtime is affected.

### Enable GitHub Pages

After the first successful workflow run, the repository owner must enable Pages once:

1. Open **Settings → Pages**.
2. Set **Source** to **GitHub Actions**.
3. Re-run the workflow (or push to `main`) to publish the site.

No custom domain is configured in v1.

## Docs

- [`ROADMAP.md`](./ROADMAP.md) — product roadmap, data format, scoring, and ticket specs (Polish).
- [`AGENTS.md`](./AGENTS.md) — conventions for OpenCode and other coding agents.

## License

Released under the [MIT License](./LICENSE).
