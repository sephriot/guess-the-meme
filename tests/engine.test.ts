import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROUNDS_PER_GAME } from '../src/config';
import { createGameEngine, GameEngine } from '../src/game/engine';
import { createRng } from '../src/game/rng';
import type { Meme } from '../src/types';

function makeMeme(index: number): Meme {
  return {
    id: `meme-${index}`,
    name: `Meme ${index}`,
    aliases: [],
    tags: ['reaction', index % 2 === 0 ? 'animal' : 'people'],
    difficulty: index % 3 === 0 ? 'easy' : index % 3 === 1 ? 'medium' : 'hard',
    sfw: true,
    media: { provider: 'giphy', giphyId: `giphy-${index}` },
  };
}

const memes = Array.from({ length: 16 }, (_, index) => makeMeme(index));

function newEngine(): GameEngine {
  return createGameEngine(createRng(123));
}

function wrongOptionId(engine: GameEngine): string {
  const round = engine.currentRound;
  if (round === null) {
    throw new Error('expected an active round');
  }

  const wrong = round.options.find((meme) => meme.id !== round.meme.id);
  if (wrong === undefined) {
    throw new Error('expected a wrong option');
  }

  return wrong.id;
}

describe('GameEngine', () => {
  it('starts idle and enters playing with 12 unique rounds and 4 options each', () => {
    const engine = newEngine();
    expect(engine.state).toBe('idle');

    engine.startGame(memes, 0);

    expect(engine.state).toBe('playing');
    expect(engine.rounds).toHaveLength(ROUNDS_PER_GAME);
    expect(new Set(engine.rounds.map((round) => round.meme.id)).size).toBe(
      ROUNDS_PER_GAME,
    );
    expect(
      engine.rounds.every(
        (round) =>
          round.options.length === 4 &&
          round.options.some((option) => option.id === round.meme.id) &&
          new Set(round.options.map((option) => option.id)).size === 4,
      ),
    ).toBe(true);
  });

  it('scores a correct answer based on the injected clock', () => {
    const engine = newEngine();
    engine.startGame(memes, 0);
    const round = engine.currentRound;

    if (round === null) {
      throw new Error('expected an active round');
    }

    engine.answer(round.meme.id, 2_500);

    expect(engine.state).toBe('reveal');
    expect(engine.currentRound?.correct).toBe(true);
    expect(engine.currentRound?.timedOut).toBe(false);
    expect(engine.currentRound?.score).toBe(698);
    expect(engine.totalScore).toBe(698);
    expect(engine.correctCount).toBe(1);
  });

  it('awards zero for a wrong answer and locks the round', () => {
    const engine = newEngine();
    engine.startGame(memes, 0);
    const round = engine.currentRound;

    if (round === null) {
      throw new Error('expected an active round');
    }

    engine.answer(wrongOptionId(engine), 1_000);

    expect(engine.state).toBe('reveal');
    expect(engine.currentRound?.correct).toBe(false);
    expect(engine.currentRound?.timedOut).toBe(false);
    expect(engine.currentRound?.score).toBe(0);
    expect(engine.totalScore).toBe(0);

    engine.answer(round.meme.id, 1_000);

    expect(engine.currentRound?.correct).toBe(false);
    expect(engine.currentRound?.selectedOptionId).not.toBe(round.meme.id);
    expect(engine.totalScore).toBe(0);
  });

  it('awards zero and locks the round on timeout', () => {
    const engine = newEngine();
    engine.startGame(memes, 0);

    engine.tick(9_999);
    expect(engine.state).toBe('playing');

    engine.tick(10_000);

    expect(engine.state).toBe('reveal');
    expect(engine.currentRound?.correct).toBe(false);
    expect(engine.currentRound?.timedOut).toBe(true);
    expect(engine.currentRound?.score).toBe(0);
    expect(engine.totalScore).toBe(0);

    engine.answer(engine.currentRound?.meme.id ?? '', 10_000);
    expect(engine.currentRound?.timedOut).toBe(true);
    expect(engine.totalScore).toBe(0);
  });

  it('ignores a second answer in the same round', () => {
    const engine = newEngine();
    engine.startGame(memes, 0);
    const round = engine.currentRound;

    if (round === null) {
      throw new Error('expected an active round');
    }

    engine.answer(round.meme.id, 0);
    const scoreAfterFirstAnswer = engine.totalScore;

    engine.answer(wrongOptionId(engine), 0);

    expect(engine.currentRound?.correct).toBe(true);
    expect(engine.currentRound?.selectedOptionId).toBe(round.meme.id);
    expect(engine.currentRound?.score).toBe(scoreAfterFirstAnswer);
    expect(engine.totalScore).toBe(scoreAfterFirstAnswer);
  });

  it('applies the 1.1x streak bonus from the third consecutive hit onward', () => {
    const engine = newEngine();
    engine.startGame(memes, 0);

    const scores: number[] = [];

    for (let index = 0; index < 4; index += 1) {
      const round = engine.currentRound;

      if (round === null) {
        throw new Error('expected an active round');
      }

      engine.answer(round.meme.id, 0);
      scores.push(engine.currentRound?.score ?? -1);
      engine.nextRound(0);
    }

    expect(scores).toEqual([1_000, 1_000, 1_100, 1_100]);
    expect(engine.totalScore).toBe(4_200);
    expect(engine.streak).toBe(4);
    expect(engine.bestStreak).toBe(4);
  });

  it('breaks the streak on a wrong answer', () => {
    const engine = newEngine();
    engine.startGame(memes, 0);

    for (let index = 0; index < 2; index += 1) {
      const round = engine.currentRound;
      if (round === null) {
        throw new Error('expected an active round');
      }
      engine.answer(round.meme.id, 0);
      engine.nextRound(0);
    }

    expect(engine.streak).toBe(2);

    engine.answer(wrongOptionId(engine), 0);
    expect(engine.streak).toBe(0);

    engine.nextRound(0);
    const nextRound = engine.currentRound;
    if (nextRound === null) {
      throw new Error('expected an active round');
    }

    engine.answer(nextRound.meme.id, 0);
    expect(engine.currentRound?.score).toBe(1_000);
    expect(engine.streak).toBe(1);
  });

  it('breaks the streak on a timeout', () => {
    const engine = newEngine();
    engine.startGame(memes, 0);

    const firstRound = engine.currentRound;
    if (firstRound === null) {
      throw new Error('expected an active round');
    }
    engine.answer(firstRound.meme.id, 0);
    engine.nextRound(0);

    const secondRound = engine.currentRound;
    if (secondRound === null) {
      throw new Error('expected an active round');
    }
    engine.answer(secondRound.meme.id, 0);
    engine.nextRound(0);

    expect(engine.streak).toBe(2);

    engine.tick(10_000);
    expect(engine.streak).toBe(0);
    expect(engine.currentRound?.timedOut).toBe(true);
  });

  it('reaches finished after 12 rounds and totals add up', () => {
    const engine = newEngine();
    engine.startGame(memes, 0);

    for (let index = 0; index < ROUNDS_PER_GAME; index += 1) {
      const round = engine.currentRound;

      if (round === null) {
        throw new Error('expected an active round');
      }

      engine.answer(round.meme.id, 0);
      expect(engine.state).toBe('reveal');
      engine.nextRound(0);
    }

    expect(engine.state).toBe('finished');
    expect(engine.finished).toBe(true);
    expect(engine.correctCount).toBe(ROUNDS_PER_GAME);
    expect(engine.roundIndex).toBe(ROUNDS_PER_GAME - 1);
    expect(engine.totalScore).toBe(
      engine.rounds.reduce((sum, round) => sum + round.score, 0),
    );
  });

  it('does not start until at least 12 unique memes are available', () => {
    const engine = newEngine();

    expect(() => engine.startGame(memes.slice(0, 11), 0)).toThrow(/at least 12/i);
    expect(engine.state).toBe('idle');
  });
});

describe('DOM-free engine modules', () => {
  const files = ['config.ts', 'game/scoring.ts', 'game/engine.ts'];

  it.each(files)('%s does not use the DOM or Date.now()', (file) => {
    const source = readFileSync(
      new URL(`../src/${file}`, import.meta.url),
      'utf8',
    );

    expect(source).not.toMatch(/\b(document|window|localStorage|HTMLElement)\b/);
    expect(source).not.toMatch(/Date\.now\s*\(/);
  });
});
