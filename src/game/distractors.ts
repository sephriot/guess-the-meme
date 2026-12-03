import type { Meme } from '../types';
import type { Rng } from './rng';
import { shuffle } from './rng';

export type OptionTuple = [Meme, Meme, Meme, Meme];

export function normalizeName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameKeys(meme: Meme): string[] {
  return [meme.name, ...meme.aliases].map(normalizeName).filter(Boolean);
}

function uniqueById(memes: readonly Meme[]): Meme[] {
  const seen = new Set<string>();
  const result: Meme[] = [];

  for (const meme of memes) {
    if (!seen.has(meme.id)) {
      seen.add(meme.id);
      result.push(meme);
    }
  }

  return result;
}

export function pickOptions(
  correct: Meme,
  allMemes: readonly Meme[],
  rng: Rng,
): OptionTuple {
  const pool = uniqueById(allMemes);

  if (pool.length < 4) {
    throw new Error(
      `[distractors] Need at least 4 memes to pick options, received ${pool.length}.`,
    );
  }

  const correctInPool = pool.find((meme) => meme.id === correct.id) ?? correct;
  const usedNames = new Set(nameKeys(correctInPool));
  const candidates = pool.filter((meme) => meme.id !== correctInPool.id);

  const selected: Meme[] = [];

  const canUse = (meme: Meme): boolean => {
    if (selected.some((picked) => picked.id === meme.id)) {
      return false;
    }

    return nameKeys(meme).every((key) => !usedNames.has(key));
  };

  const take = (meme: Meme): void => {
    selected.push(meme);
    for (const key of nameKeys(meme)) {
      usedNames.add(key);
    }
  };

  const decoyIds = correctInPool.decoys ?? [];

  for (const decoyId of decoyIds) {
    if (selected.length === 3) {
      break;
    }

    const decoy = candidates.find((meme) => meme.id === decoyId);
    if (decoy && canUse(decoy)) {
      take(decoy);
    }
  }

  const correctTags = new Set(correctInPool.tags);

  const byTag = shuffle(
    candidates.filter(
      (meme) => meme.tags.some((tag) => correctTags.has(tag)) && canUse(meme),
    ),
    rng,
  );

  const byDifficulty = shuffle(
    candidates.filter(
      (meme) => meme.difficulty === correctInPool.difficulty && canUse(meme),
    ),
    rng,
  );

  const remaining = shuffle(candidates.filter(canUse), rng);

  for (const group of [byTag, byDifficulty, remaining]) {
    for (const meme of group) {
      if (selected.length === 3) {
        break;
      }

      if (canUse(meme)) {
        take(meme);
      }
    }

    if (selected.length === 3) {
      break;
    }
  }

  if (selected.length !== 3) {
    throw new Error(
      `[distractors] Not enough unique memes to build options for "${correctInPool.id}".`,
    );
  }

  return shuffle([correctInPool, ...selected], rng) as OptionTuple;
}
