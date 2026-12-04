# Development

Technical details for running, building, and deploying Guess the Meme. For the game itself see [README](../README.md); for the product roadmap see [ROADMAP](../ROADMAP.md); for content rules see [CONTENT](../CONTENT.md).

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

## Translations

The English source strings live in [`src/i18n/en.ts`](../src/i18n/en.ts). The Polish, Spanish, French and Italian tables next to it are typed as `Messages`, so a missing or extra key fails `npm run build`. Add a user-visible string to every table and render it with `t('key', { name: value })`. `tests/i18n.test.ts` checks key parity, empty strings, placeholders, and the English default.

English is the default for every first visit; the game never reads the browser language. The chosen locale is stored in `localStorage` under `guess-the-meme.locale`, and `<html lang>` follows the choice. To add a language, create its table, add the code to `LOCALES` and `LOCALE_NAMES`, and register the table in `src/i18n/index.ts`. Meme names are not translated.

Multiplayer copy uses the same tables. The client maps every server `ErrorCode` and its own connection failures to message keys and resolves them with `t()` at render time, so it never shows the server's `message` text.

## Room server

Multiplayer rooms use a separate Cloudflare Worker in [`worker/`](../worker). It runs on the Workers Free plan with SQLite-backed Durable Objects, one object per normalized room name. Solo play never imports or calls this package.

### Run the Worker locally

```bash
# Install the Worker's own dependencies
npm --prefix worker install

# Start the local Worker on http://localhost:8787 (GET /health, WebSocket /room/:name)
npm --prefix worker run dev
```

Local Durable Object state lives in `worker/.wrangler/`, which is gitignored; delete that folder for a clean slate. Local dev does not need a Cloudflare login or any secret.

In a second terminal, point the static site at the local Worker:

```bash
VITE_MP_SERVER_URL=http://localhost:8787 npm run dev
```

`src/multiplayer/config.ts` reads `VITE_MP_SERVER_URL` when set and otherwise uses the deployed Worker at `https://guess-the-meme-rooms.sephriot.workers.dev`. You can put the same variable in `.env.local` (never commit it). A missing or unreachable room server never affects solo play. Open `http://localhost:5173/?room=movie-night` to test the invite-link prefill.

### Worker checks

```bash
# Logic tests and type checks
npm --prefix worker test
npm --prefix worker run typecheck

# Check that the Worker bundles for deploy
cd worker && npx wrangler deploy --dry-run
```

The Worker is deployed separately from the static site; a Worker failure never blocks the Pages deploy.

### Free-plan guardrails

The room server is built to stay on the Workers Free plan forever. It uses only SQLite-backed Durable Objects and has no paid plan, billing, or upgrade path. The numbers below were rechecked against the official Cloudflare documentation while implementing the guardrails (Workers limits and Durable Objects pricing, late 2026):

| Free-plan limit | Value | Reset |
|---|---|---|
| Worker requests | 100,000 / day | 00:00 UTC |
| Durable Object requests | 100,000 / day | 00:00 UTC |
| Durable Object duration | 13,000 GB-s / day | 00:00 UTC |
| SQLite row reads | 5 million / day | 00:00 UTC |
| SQLite row writes | 100,000 / day | 00:00 UTC |
| SQLite stored data | 5 GB total | — |

Incoming WebSocket messages count as Durable Object requests at a 20:1 ratio; outgoing messages are free. Hibernation and alarm-based timers keep duration use low. Each accepted answer adds exactly one `answer-dot` broadcast to the room; there are no heartbeats or per-tick messages.

The code enforces these conservative guardrails:

- **Live-room cap: 20.** A single SQLite-backed `RoomRegistry` Durable Object keeps one small lease per live room. When 20 rooms are live, new rooms are refused; joining a room that is already live still works. Each room releases its lease when its last connection closes or when the abandoned-room alarm deletes it. Leases older than 2 hours are pruned so a crashed room cannot pin a slot forever.
- **Daily soft budget: 30,000 guarded create/join attempts.** Each attempt costs roughly one Worker request, two Durable Object requests (the room and the registry), and one registry row write. Refusing at 30,000 leaves substantial headroom under the 100,000 Worker-request and Durable Object-request limits, the 100,000 row writes, and the message traffic that follows. The counter rolls over at 00:00 UTC.
- **Fail soft on quota errors.** If a registry check fails, a Durable Object call throws a quota-shaped error, or the Worker cannot verify capacity, the affected create/join is refused rather than retried without a guard. The server sends `quota-exhausted`; both the Worker and the static site use the exact copy “Multiplayer is busy right now. Try again later, or play solo.” The create/join screen offers Try again and Play solo, and solo play never contacts the Worker.
- **In-progress rooms keep playing.** The cap and daily budget are checked only when a connection asks to create or join. Messages, alarms, and rounds already under way continue while the platform still accepts them.

The registry is declared in its own `new_sqlite_classes` migration (`v2`) and bound as `REGISTRY` in `worker/wrangler.toml`. No new secret, payment method, or configuration flag is required.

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

Do not echo the key in CI logs or issue comments, and never commit `.env*` files. If the network is unavailable, the round screen shows a localized error card instead of crashing, and the player can continue without a clip for zero points.

## Media

We do **not** commit GIF files, MP4s, or any other media from Giphy (or similar APIs) to this repo. The repo holds a curated `data/memes.json` (English names, tags, Giphy IDs). The browser requests the direct MP4 from `media.giphy.com` at play time and shows the required “Powered by GIPHY” attribution. Media is never downloaded, cached, or bundled into the Pages artifact.

Know Your Meme is never scraped; a manual `kymUrl` link in the data file is fine.

## Adding a meme

All memes live in [`data/memes.json`](../data/memes.json). To add one:

1. **Pick and check the clip.** Find the meme's Giphy ID and verify it as described in [CONTENT.md](../CONTENT.md#verifying-a-giphy-id): `https://media.giphy.com/media/<giphyId>/giphy.mp4` must return `200 OK` with `Content-Type: video/mp4` and show the right meme. Never invent an ID; a wrong clip is worse than a missing meme.
2. **Add an entry** to the `memes` array, following the existing shape:

   ```json
   {
     "id": "this-is-fine",
     "name": "This Is Fine",
     "aliases": ["Dog in a Burning House"],
     "tags": ["reaction", "comic", "fire"],
     "difficulty": "easy",
     "sfw": true,
     "media": { "provider": "giphy", "giphyId": "QMHoU66sBXqqLqYvGO" },
     "kymUrl": "https://knowyourmeme.com/memes/this-is-fine"
   }
   ```

   - `id` is stable kebab-case and must be unique — never change it after release.
   - `name` is the answer shown on the button; meme names stay in their original form and are never translated.
   - `aliases` and `tags` are optional arrays; tags drive the distractors, so reuse existing tags where possible.
   - `difficulty` is `easy`, `medium`, or `hard`.
   - `sfw` must be `true` — entries without it are rejected by the loader.
   - `media.provider` is `giphy` (or `local` for a Wikimedia fallback), with `giphyId` for Giphy. Do **not** store media URLs or download the clip.
   - `kymUrl` is an optional manual link; never scrape Know Your Meme.
3. **Check content.** Re-read the [SFW rules](../CONTENT.md#sfw-rules): no politics, tragedies, images of children, or other unsafe material.
4. **Run the checks.** `npm test` and `npm run build` must pass. A malformed entry is skipped at load time with a `console.warn`, while a duplicate `id` throws, so run the app and confirm the new meme appears and its clip plays.

Never commit media files or `.env.local`. The repo stores IDs only, and the browser fetches clips from `media.giphy.com` at play time.

## Deployment

### Static site (GitHub Pages)

The site is served from **GitHub Pages** through GitHub Actions. The workflow lives at [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml). On pushes to `main` it installs dependencies, runs `npm test`, builds the site with `npm run build`, uploads `dist/` as the Pages artifact, and deploys it to Pages. Pull requests run the same test and build steps without deploying. The build receives `VITE_GIPHY_API_KEY` from the repository Actions secret of the same name; the secret is never echoed, printed, or dumped in the logs.

### Room server (Cloudflare Worker)

The Worker in [`worker/`](../worker) deploys through its own workflow, [`.github/workflows/worker.yml`](../.github/workflows/worker.yml). A push to `main` runs it only when the change touches `worker/**`, `src/multiplayer/**`, `src/game/**`, `src/config.ts`, `src/types.ts`, `data/**`, or the workflow file. It can also be started manually with **Run workflow**. The Worker workflow is independent of the Pages workflow, so a Worker failure never blocks or breaks the static site deploy.

The workflow installs the Worker package, runs `npm test` and `npm run typecheck` inside `worker/`, then deploys with `cloudflare/wrangler-action@v3` from `worker/` to the existing `workers.dev` subdomain at `https://guess-the-meme-rooms.sephriot.workers.dev`. The final step requests `/health` and fails unless the response contains `"ok":true`, retrying a few times while the deploy propagates.

Two repository Actions secrets are required. Store them in GitHub, never in the repository:

| Secret | Purpose |
|---|---|
| `CLOUDFLARE_API_TOKEN` | API token allowed to deploy the Worker |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account that owns the Worker |

The workflow reads the secrets only in the deploy step and never echoes them. The Worker stays on the Workers Free plan with SQLite-backed Durable Objects; deployment does not enable a paid plan, add a payment method, or create a paid upgrade path. If a free limit is exceeded, requests fail until the quota resets instead of billing.

## Known limits

- **Internet is required.** The static app needs a connection to fetch meme clips from `media.giphy.com`; there is no offline mode.
- **The API key is optional.** Clips load from the public direct MP4 URL, so the game works without a key. A key only enables the optional `api.giphy.com` fallback and is subject to Giphy's rate limits.
- **Clips can disappear.** Giphy may take a meme down; if a clip stops loading, the round shows a localized error card and the game continues. Replace the `giphyId` or remove the entry.
- **Local scores only.** The high score is stored in this browser's `localStorage`; there are no accounts. Multiplayer rooms are temporary and their scores are not saved.

## Definition of Done v1 (release bar)

v1 is done when all of these are true:

- [ ] Public GitHub Pages URL is live.
- [ ] 12 rounds of 10 seconds each.
- [ ] Four answer buttons per round.
- [ ] The meme clip starts blurred and sharpens over time.
- [ ] Score depends on how fast the answer is given.
- [ ] The UI is available in five languages with English as the default; meme names stay in their original form.
- [ ] End screen with total score and hit count.
- [ ] Local high score is saved.
- [ ] “Powered by GIPHY” attribution is shown.
- [ ] At least 80 SFW memes in the catalog.
- [ ] Logic tests (`npm test`) are green.
