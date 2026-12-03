import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMemeById, loadMemes, memes } from '../src/data/loadMemes';

function makeMeme(overrides: Record<string, unknown> = {}) {
  return {
    id: 'this-is-fine',
    name: 'This Is Fine',
    aliases: ['Dog in a Burning House'],
    tags: ['reaction', 'comic'],
    difficulty: 'easy',
    sfw: true,
    media: { provider: 'giphy', giphyId: 'abc123' },
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('loadMemes', () => {
  it('loads valid memes from the database shape', () => {
    const result = loadMemes({
      version: 1,
      memes: [makeMeme(), makeMeme({ id: 'doge', name: 'Doge' })],
    });

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      id: 'this-is-fine',
      name: 'This Is Fine',
      sfw: true,
    });
    expect(result[1]).toMatchObject({ id: 'doge', name: 'Doge' });
  });

  it('loads the curated memes.json without crashing', () => {
    expect(memes.length).toBeGreaterThan(0);
    expect(memes.every((meme) => meme.sfw)).toBe(true);
    expect(memes.every((meme) => meme.name.trim().length > 0)).toBe(true);
  });

  it('throws on duplicate ids', () => {
    expect(() =>
      loadMemes({
        version: 1,
        memes: [makeMeme(), makeMeme({ name: 'Another Name' })],
      }),
    ).toThrow(/duplicate meme id/i);
  });

  it('skips nameless entries with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = loadMemes({
      version: 1,
      memes: [makeMeme({ name: '' }), makeMeme({ id: 'doge', name: 'Doge' })],
    });

    expect(result.map((meme) => meme.id)).toEqual(['doge']);
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls.flat().join(' ')).toMatch(/missing name/i);
  });

  it('rejects non-SFW entries', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = loadMemes({
      version: 1,
      memes: [
        makeMeme({ sfw: false }),
        makeMeme({ id: 'doge', name: 'Doge', sfw: false }),
        makeMeme({ id: 'grumpy-cat', name: 'Grumpy Cat' }),
      ],
    });

    expect(result.map((meme) => meme.id)).toEqual(['grumpy-cat']);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls.flat().join(' ')).toMatch(/not sfw/i);
  });

  it('rejects entries with invalid media', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = loadMemes({
      version: 1,
      memes: [
        makeMeme({ media: { provider: 'unknown' } }),
        makeMeme({ id: 'doge', name: 'Doge' }),
      ],
    });

    expect(result.map((meme) => meme.id)).toEqual(['doge']);
    expect(warn).toHaveBeenCalled();
  });
});

describe('getMemeById', () => {
  it('returns a meme from the curated database', () => {
    expect(getMemeById('this-is-fine')?.name).toBe('This Is Fine');
  });

  it('returns undefined for an unknown id', () => {
    expect(getMemeById('not-a-real-meme')).toBeUndefined();
  });
});
