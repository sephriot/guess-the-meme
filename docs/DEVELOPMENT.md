# Development

Technical details for running, building, and deploying Guess the Meme. For the game itself see [README](../README.md); for product specs see [ROADMAP](../ROADMAP.md).

## Requirements

- Node.js 20+ and npm.
- No Giphy API key is required to play. A key is optional and only enables the API fallback described below.

## Local development

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Create .env.local in the repo root (never commit it) and add:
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

`.env`, `.env.*`, and `*.local` are gitignored, so `.env.local` stays on your machine. The key is read only from `import.meta.env.VITE_GIPHY_API_KEY`; there is no hardcoded fallback. The game plays clips without a key, and a missing key does not produce an error on the happy path or break the build.

## Optional Giphy API key (fallback)

Playback does **not** use the Giphy API. For each stored `giphyId` the game builds the public MP4 URL directly:

```
https://media.giphy.com/media/<giphyId>/giphy.mp4
```

That is a plain media request to `media.giphy.com`, so it needs no API key, makes no calls to `api.giphy.com`, and does not consume the beta key's request quota. Prefetching the next round uses the same direct URL to warm the browser cache.

The API is only an optional fallback. If the direct URL fails to load, the game may call `fetchGifMp4Url` **once** for that round, and only when a key is configured. If the direct URL fails and there is no key, the round screen shows the key-missing error card. When the direct URL works, the key is irrelevant.

If a key is configured, it is inlined into the client JavaScript at build time. **The key is public after the build by design:** anyone can inspect it in the deployed bundle. The Actions secret only keeps it out of git and CI logs; it cannot keep the key secret from players.

| Environment | Where the key lives |
|---|---|
| Local (optional) | `.env.local` → `VITE_GIPHY_API_KEY` |
| GitHub Pages build (optional) | repository Actions secret named `VITE_GIPHY_API_KEY`, passed as an env var to `npm run build` |

Do not echo the key in CI logs or issue comments, and never commit `.env*` files. If the network is unavailable, the round screen shows an English error card instead of crashing, and the player can continue without a clip for zero points.

## Media

We do **not** commit GIF files, MP4s, or any other media from Giphy (or similar APIs) to this repo. The repo holds a curated `data/memes.json` (English names, tags, Giphy IDs). The browser requests the direct MP4 from `media.giphy.com` at play time and shows the required “Powered by GIPHY” attribution. Media is never downloaded, cached, or bundled into the Pages artifact.

Know Your Meme is never scraped; a manual `kymUrl` link in the data file is fine.

## Deployment

The site is served from **GitHub Pages** through GitHub Actions. The workflow lives at [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml). On pushes to `main` it installs dependencies, runs `npm test`, builds the site with `npm run build`, uploads `dist/` as the Pages artifact, and deploys it to Pages. The build receives `VITE_GIPHY_API_KEY` from the repository Actions secret of the same name; the secret is never echoed, printed, or dumped in the logs.
