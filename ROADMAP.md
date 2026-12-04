# Roadmap: Guess the Meme

A single-player web game of recognizing memes under time pressure. Each round shows a short clip that starts heavily blurred and gradually sharpens. The player chooses one of four names before the picture becomes obvious. Faster correct answers score more; a miss or a timeout scores nothing. After a short run of rounds, the game shows a total and keeps a local high score.

## Principles

These are the rules for new work. Do not quietly trade them away for a feature.

- The whole game fits on one screen, with no scrolling, on phones as well as larger displays.
- Layout stays stable. Answering must not shrink or jump the page. The clip unblurs in place, the round result appears as an overlay on it, and the next round starts on its own after a short pause.
- The interface is available in English, Polish, Spanish, French and Italian, with English as the default. Meme names stay in their original form.
- Content is family-friendly: no politics, tragedies, or images of children. If a clip is unclear, misleading, or borderline, leave it out rather than force it in.
- Clips are streamed from Giphy at play time and are never stored in this repository. The game shows Giphy attribution. Do not scrape third-party meme encyclopedias or commit downloaded media.
- Game rules — how a run is structured, how time and points work, and how the three wrong answers are chosen — stay independent of the user interface. Later modes, such as playing together, should reuse that core rather than rewrite it.
- Prefer a simple, dependable front end over extra libraries, accounts, or a custom backend.
- **$0 hosting: free tiers only.** Every part of the product, including a later multiplayer mode, must run on free plans with no paid upgrade path. If a free quota is exhausted, the feature pauses or falls back to solo play until the quota resets; it must never start a bill.

## What is in place

The current game is a complete single-player version:

- A start screen, timed rounds with four answers, a clip that sharpens over the round, an end screen, and a high score saved in the browser.
- A curated library of English, safe-for-work memes, large enough for a full run without repeating a clip.
- Wrong answers drawn from the same library, preferring similar themes so the choice feels close rather than random.
- If a clip cannot load, the player can continue the run instead of getting stuck.

## What is next

None of the items below is required to play today. They are the intended direction when we come back to the product.

- Review the meme library for quality: drop weak or misleading clips and replace them with clearer ones.
- Grow the library so repeated play stays fresh, still under the same content rules.
- Small playability improvements from real play (pacing, contrast, loading feel) without changing the one-screen layout.
- Later, optional rooms where several people play the same run and compare scores. That is a product idea only for now, not part of the current game. A written plan is in [docs/MULTIPLAYER.md](./docs/MULTIPLAYER.md).

For how to run the project and add memes, see [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) and [CONTENT.md](./CONTENT.md).
