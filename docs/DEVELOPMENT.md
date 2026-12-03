# Development

Technical details for running, building, and deploying Guess the Meme. For the game itself see [README](../README.md); for product specs see [ROADMAP](../ROADMAP.md).

## Requirements

- Node.js 20+ and npm.
- A Giphy API key for local play. Get one at [developers.giphy.com](https://developers.giphy.com/).

## Local development

```bash
# 1. Install dependencies
npm install

# 2. Create .env.local in the repo root (never commit it) and add:
#    VITE_GIPHY_API_KEY=your_key_here

# 3. Run the game locally
npm run dev

# 4. Run the logic tests
npm test

# 5. Produce a production build in dist/
npm run build

# 6. Preview the production build locally
npm run preview
```

`.env`, `.env.*`, and `*.local` are gitignored, so `.env.local` stays on your machine. The key is read only from `import.meta.env.VITE_GIPHY_API_KEY`; there is no hardcoded fallback. A missing key produces a readable error state in the UI, not a build failure.

## Giphy API key

Giphy requires API and media requests from the **browser**, so the key is inlined into the client JavaScript at build time. **The key is public after the build by design:** anyone can inspect it in the deployed bundle. The Actions secret only keeps it out of git and CI logs; it cannot keep the key secret from players.

| Environment | Where the key lives |
|---|---|
| Local | `.env.local` → `VITE_GIPHY_API_KEY` |
| GitHub Pages build | repository Actions secret named `VITE_GIPHY_API_KEY`, passed as an env var to `npm run build` |

Do not echo the key in CI logs or issue comments, and never commit `.env*` files. If the key or the network is unavailable, the round screen shows an English error card instead of crashing, and the player can continue without a clip for zero points.

## Media

We do **not** commit GIF files, MP4s, or any other media from Giphy (or similar APIs) to this repo. The repo holds a curated `data/memes.json` (English names, tags, Giphy IDs). The browser fetches the MP4 from Giphy at play time and shows the required “Powered by GIPHY” attribution. Media is never downloaded, cached, or bundled into the Pages artifact.

Know Your Meme is never scraped; a manual `kymUrl` link in the data file is fine.

## Deployment

The site is served from **GitHub Pages** through GitHub Actions. The workflow lives at [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml). On pushes to `main` it installs dependencies, runs `npm test`, builds the site with `npm run build`, uploads `dist/` as the Pages artifact, and deploys it to Pages. The build receives `VITE_GIPHY_API_KEY` from the repository Actions secret of the same name; the secret is never echoed, printed, or dumped in the logs.
