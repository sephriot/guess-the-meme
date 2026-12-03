import { ROUNDS_PER_GAME } from '../../../src/config';
import { GameEngine } from '../../../src/game/engine';
import { createRng } from '../../../src/game/rng';
import type { RunPlan } from '../../../src/multiplayer/protocol';
import type { Meme } from '../../../src/types';

const MAX_UINT32 = 0xffff_ffff;

/**
 * Seeds are stored as unsigned 32-bit decimal strings so a plan can name the
 * exact generator state it came from. The same seed and meme catalog always
 * produce the same rounds and the same option order.
 */
export function normalizeRunSeed(seed: string | number): number {
  const value = typeof seed === 'string' ? Number(seed) : seed;

  if (
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_UINT32 ||
    (typeof seed === 'string' && !/^\d+$/.test(seed))
  ) {
    throw new Error(`[run-plan] Seed must be an unsigned 32-bit integer.`);
  }

  return value;
}

/**
 * Builds the one official plan for a run. It delegates the solo selection and
 * distractor rules to the existing engine, so the server never forks them:
 * twelve unique memes and three distractors plus the correct name per round.
 */
export function buildRunPlan(
  seed: string | number,
  memes: readonly Meme[],
): RunPlan {
  const normalizedSeed = normalizeRunSeed(seed);
  const engine = new GameEngine(createRng(normalizedSeed));

  engine.startGame(memes);

  if (engine.rounds.length !== ROUNDS_PER_GAME) {
    throw new Error(
      `[run-plan] Expected ${ROUNDS_PER_GAME} rounds, received ${engine.rounds.length}.`,
    );
  }

  return {
    seed: String(normalizedSeed),
    rounds: engine.rounds.map((round) => ({
      memeId: round.meme.id,
      options: round.options.map((option) => ({
        id: option.id,
        name: option.name,
      })),
    })),
  };
}
