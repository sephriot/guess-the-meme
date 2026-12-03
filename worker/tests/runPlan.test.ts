import { describe, expect, it } from 'vitest';
import { ROUNDS_PER_GAME } from '../../src/config';
import { memes } from '../../src/data/loadMemes';
import { GameEngine } from '../../src/game/engine';
import { createRng } from '../../src/game/rng';
import type { RunPlan } from '../../src/multiplayer/protocol';
import {
  buildRunPlan,
  normalizeRunSeed,
} from '../src/room/runPlan';

const FIXED_SEED = 1_234_567_890;

function officialIds(plan: RunPlan): string[][] {
  return plan.rounds.map((round) => round.options.map((option) => option.id));
}

describe('run plan builder', () => {
  it('builds twelve rounds with unique memes in the official catalog', () => {
    const plan = buildRunPlan(FIXED_SEED, memes);
    const memeIds = plan.rounds.map((round) => round.memeId);
    const catalog = new Map(memes.map((meme) => [meme.id, meme]));

    expect(plan.seed).toBe(String(FIXED_SEED));
    expect(plan.rounds).toHaveLength(ROUNDS_PER_GAME);
    expect(new Set(memeIds).size).toBe(ROUNDS_PER_GAME);
    expect(memeIds.every((id) => catalog.get(id)?.sfw === true)).toBe(true);
  });

  it('reproduces the same meme ids and option order from a fixed seed', () => {
    const first = buildRunPlan(FIXED_SEED, memes);
    const second = buildRunPlan(String(FIXED_SEED), memes);

    expect(second).toEqual(first);
    expect(officialIds(second)).toEqual(officialIds(first));

    // The plan is exactly what the existing solo generator produces.
    const solo = new GameEngine(createRng(FIXED_SEED));
    solo.startGame(memes);

    expect(first.rounds.map((round) => round.memeId)).toEqual(
      solo.rounds.map((round) => round.meme.id),
    );
    expect(officialIds(first)).toEqual(
      solo.rounds.map((round) => round.options.map((option) => option.id)),
    );
  });

  it('includes the correct name exactly once among four options', () => {
    const plan = buildRunPlan(FIXED_SEED, memes);
    const catalog = new Map(memes.map((meme) => [meme.id, meme.name]));

    for (const round of plan.rounds) {
      const ids = round.options.map((option) => option.id);
      const correct = round.options.filter(
        (option) => option.id === round.memeId,
      );

      expect(round.options).toHaveLength(4);
      expect(new Set(ids).size).toBe(4);
      expect(correct).toHaveLength(1);
      expect(correct[0].name).toBe(catalog.get(round.memeId));
      expect(
        round.options.every((option) => catalog.has(option.id)),
      ).toBe(true);
    }
  });

  it('rejects seeds outside the unsigned 32-bit range', () => {
    expect(normalizeRunSeed(0)).toBe(0);
    expect(normalizeRunSeed('4294967295')).toBe(0xffff_ffff);
    expect(() => normalizeRunSeed(-1)).toThrow(/seed/i);
    expect(() => normalizeRunSeed(4_294_967_296)).toThrow(/seed/i);
    expect(() => normalizeRunSeed('1.5')).toThrow(/seed/i);
  });
});
