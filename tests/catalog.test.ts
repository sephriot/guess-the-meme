import { describe, expect, it } from 'vitest';
import { memes } from '../src/data/loadMemes';
import { GameEngine } from '../src/game/engine';

describe('catalog', () => {
  it('has at least 80 unique SFW memes', () => {
    expect(memes.length).toBeGreaterThanOrEqual(80);
    expect(new Set(memes.map((m) => m.id)).size).toBe(memes.length);
    expect(new Set(memes.map((m) => m.media.giphyId)).size).toBe(memes.length);
    expect(memes.every((m) => m.sfw)).toBe(true);
  });

  it('plays a 12-round game without repeating a meme', () => {
    const engine = new GameEngine();
    engine.startGame(memes, 0);
    const ids = engine.rounds.map((r) => r.meme.id);
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
  });
});
