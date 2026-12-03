import { describe, expect, it } from 'vitest';
import { normalizeName, pickOptions } from '../src/game/distractors';
import { createRng } from '../src/game/rng';
import type { Meme, MemeDifficulty } from '../src/types';

function makeMeme(
  id: string,
  overrides: Partial<Omit<Meme, 'id'>> = {},
): Meme {
  return {
    id,
    name: id,
    aliases: [],
    tags: [],
    difficulty: 'easy' as MemeDifficulty,
    sfw: true,
    media: { provider: 'giphy', giphyId: `giphy-${id}` },
    ...overrides,
  };
}

function nameSet(memes: readonly Meme[]): string[] {
  return memes.flatMap((meme) => [meme.name, ...meme.aliases].map(normalizeName));
}

describe('pickOptions', () => {
  it('is deterministic for a fixed seed', () => {
    const all = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => makeMeme(id));
    const first = pickOptions(all[0], all, createRng(42)).map((meme) => meme.id);
    const second = pickOptions(all[0], all, createRng(42)).map((meme) => meme.id);

    expect(first).toEqual(second);
  });

  it('returns the correct answer plus three distractors', () => {
    const all = ['a', 'b', 'c', 'd', 'e'].map((id) => makeMeme(id));
    const options = pickOptions(all[0], all, createRng(7));

    expect(options).toHaveLength(4);
    expect(options.some((meme) => meme.id === 'a')).toBe(true);
    expect(new Set(options.map((meme) => meme.id)).size).toBe(4);
  });

  it('returns all four memes when the pool has exactly four', () => {
    const all = ['a', 'b', 'c', 'd'].map((id) => makeMeme(id));
    const options = pickOptions(all[0], all, createRng(3));

    expect(options.map((meme) => meme.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('throws a clear error when the pool has fewer than four', () => {
    const all = ['a', 'b', 'c'].map((id) => makeMeme(id));

    expect(() => pickOptions(all[0], all, createRng(1))).toThrow(/at least 4/i);
  });

  it('never repeats a name or alias among the options', () => {
    const correct = makeMeme('correct', {
      name: 'This Is Fine',
      aliases: ['Dog in a Burning House'],
    });
    const all = [
      correct,
      makeMeme('alias-of-correct', {
        name: 'dog in a burning-house!',
        aliases: ['Not Allowed'],
      }),
      makeMeme('shared-a', { name: 'Shared A', aliases: ['Same Alias'] }),
      makeMeme('shared-b', { name: 'Shared B', aliases: ['Same Alias'] }),
      makeMeme('other-1', { name: 'Other One' }),
      makeMeme('other-2', { name: 'Other Two' }),
    ];

    const options = pickOptions(correct, all, createRng(11));
    const names = nameSet(options);

    expect(options.some((meme) => meme.id === 'alias-of-correct')).toBe(false);
    expect(new Set(names).size).toBe(names.length);
  });

  it('prefers memes that share at least one tag', () => {
    const correct = makeMeme('correct', { tags: ['reaction'] });
    const tagged = [
      makeMeme('tag-1', { tags: ['reaction'] }),
      makeMeme('tag-2', { tags: ['reaction', 'people'] }),
      makeMeme('tag-3', { tags: ['reaction'] }),
    ];
    const untagged = [
      makeMeme('other-1', { tags: ['music'] }),
      makeMeme('other-2', { tags: ['music'] }),
      makeMeme('other-3', { tags: ['music'] }),
    ];

    const options = pickOptions(
      correct,
      [correct, ...tagged, ...untagged],
      createRng(5),
    );
    const ids = options.map((meme) => meme.id);

    expect(ids.sort()).toEqual(['correct', 'tag-1', 'tag-2', 'tag-3']);
  });

  it('falls back to the same difficulty when no tags overlap', () => {
    const correct = makeMeme('correct', {
      tags: ['unique'],
      difficulty: 'medium',
    });
    const sameDifficulty = [
      makeMeme('difficulty-1', { tags: ['music'], difficulty: 'medium' }),
      makeMeme('difficulty-2', { tags: ['music'], difficulty: 'medium' }),
      makeMeme('difficulty-3', { tags: ['music'], difficulty: 'medium' }),
    ];
    const otherDifficulty = [
      makeMeme('easy-1', { tags: ['music'], difficulty: 'easy' }),
      makeMeme('hard-1', { tags: ['music'], difficulty: 'hard' }),
      makeMeme('hard-2', { tags: ['music'], difficulty: 'hard' }),
    ];

    const options = pickOptions(
      correct,
      [correct, ...sameDifficulty, ...otherDifficulty],
      createRng(6),
    );
    const ids = options.map((meme) => meme.id);

    expect(ids.sort()).toEqual([
      'correct',
      'difficulty-1',
      'difficulty-2',
      'difficulty-3',
    ]);
  });

  it('honors optional decoy ids when they exist in the pool', () => {
    const correct = makeMeme('correct', {
      tags: ['reaction'],
      decoys: ['decoy-1', 'decoy-2', 'missing-decoy'],
    });
    const all = [
      correct,
      makeMeme('decoy-1', { tags: ['music'] }),
      makeMeme('decoy-2', { tags: ['music'] }),
      makeMeme('tag-1', { tags: ['reaction'] }),
      makeMeme('tag-2', { tags: ['reaction'] }),
      makeMeme('tag-3', { tags: ['reaction'] }),
    ];

    const options = pickOptions(correct, all, createRng(9));
    const ids = options.map((meme) => meme.id);

    expect(ids).toContain('decoy-1');
    expect(ids).toContain('decoy-2');
  });

  it('places the correct answer at different positions for different seeds', () => {
    const all = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => makeMeme(id));
    const positions = new Set<number>();

    for (let seed = 0; seed < 20; seed += 1) {
      const options = pickOptions(all[0], all, createRng(seed));
      positions.add(options.findIndex((meme) => meme.id === 'a'));
    }

    expect(positions.size).toBeGreaterThan(1);
  });
});
