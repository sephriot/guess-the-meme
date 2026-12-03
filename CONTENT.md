# Content policy

Guess the Meme ships only safe-for-work (SFW) meme clips. Every entry in `data/memes.json` must have `"sfw": true`; the loader drops any entry without it.

## SFW rules

- No nudity, sexual content, or suggestive clips.
- No graphic violence, gore, or hate symbols.
- No politics, political figures, or political campaigns.
- No tragedies or clips that make light of real suffering, disasters, or death.
- No images of children.
- The clip must clearly match the English `name` and `aliases` we give it.

When in doubt, leave the meme out. A borderline or wrong clip is worse than a missing one.

## Media and secrets

- **Never commit media files** (GIF, MP4, WebM, images) downloaded from Giphy or any other provider. The repo stores Giphy IDs only; the browser fetches the clip at play time with the “Powered by GIPHY” attribution.
- **Never commit `.env.local`** or any `.env*` file, and never put the Giphy key in JSON, docs, issues, or logs.
- Never scrape Know Your Meme. A manual `kymUrl` link in the data file is fine.

## Verifying a Giphy ID

Before adding a `giphyId`:

1. Open `https://media.giphy.com/media/<giphyId>/giphy.mp4` in a browser.
2. The response must be `200 OK` with `Content-Type: video/mp4`, and the clip must play.
3. Watch the whole clip: it must be the intended meme and pass every SFW rule above.
4. If it 404s, shows a different meme, or is borderline, do not add it — find the correct ID or leave the meme out.

Put only the ID in `data/memes.json`. Do not paste the media URL into the repo.
