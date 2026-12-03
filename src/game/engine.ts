import { ROUNDS_PER_GAME, ROUND_MS } from '../config';
import type { Meme } from '../types';
import { pickOptions, type OptionTuple } from './distractors';
import { shuffle, type Rng } from './rng';
import { applyStreakBonus, scoreForTime } from './scoring';

export type GameState = 'idle' | 'playing' | 'reveal' | 'finished';

export interface RoundState {
  meme: Meme;
  options: OptionTuple;
  startedAt: number | null;
  endedAt: number | null;
  selectedOptionId: string | null;
  correct: boolean | null;
  timedOut: boolean;
  score: number;
  elapsedMs: number;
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

export class GameEngine {
  state: GameState = 'idle';

  rounds: RoundState[] = [];

  currentRoundIndex = 0;

  totalScore = 0;

  streak = 0;

  bestStreak = 0;

  correctCount = 0;

  private readonly rng: Rng;

  private lastNowMs = 0;

  constructor(rng: Rng = Math.random) {
    this.rng = rng;
  }

  get currentRound(): RoundState | null {
    return this.rounds[this.currentRoundIndex] ?? null;
  }

  get round(): RoundState | null {
    return this.currentRound;
  }

  get roundIndex(): number {
    return this.currentRoundIndex;
  }

  get roundNumber(): number {
    return this.rounds.length === 0 ? 0 : this.currentRoundIndex + 1;
  }

  get score(): number {
    return this.totalScore;
  }

  get finished(): boolean {
    return this.state === 'finished';
  }

  startGame(memes: readonly Meme[], nowMs?: number): void {
    const pool = uniqueById(memes);

    if (pool.length < ROUNDS_PER_GAME) {
      throw new Error(
        `[engine] Need at least ${ROUNDS_PER_GAME} unique memes to start, received ${pool.length}.`,
      );
    }

    const selected = shuffle(pool, this.rng).slice(0, ROUNDS_PER_GAME);

    this.rounds = selected.map((meme) => ({
      meme,
      options: pickOptions(meme, pool, this.rng),
      startedAt: null,
      endedAt: null,
      selectedOptionId: null,
      correct: null,
      timedOut: false,
      score: 0,
      elapsedMs: 0,
    }));

    this.state = 'playing';
    this.currentRoundIndex = 0;
    this.totalScore = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.correctCount = 0;
    this.lastNowMs = nowMs ?? 0;

    const firstRound = this.currentRound;
    if (firstRound !== null && nowMs !== undefined) {
      firstRound.startedAt = nowMs;
    }
  }

  tick(nowMs: number): void {
    if (!Number.isFinite(nowMs)) {
      return;
    }

    this.lastNowMs = nowMs;

    if (this.state !== 'playing') {
      return;
    }

    const round = this.currentRound;

    if (round === null) {
      return;
    }

    if (round.startedAt === null) {
      round.startedAt = nowMs;
      round.elapsedMs = 0;
      return;
    }

    const elapsed = Math.max(0, nowMs - round.startedAt);
    round.elapsedMs = Math.min(elapsed, ROUND_MS);

    if (elapsed >= ROUND_MS) {
      this.resolveRound(null, ROUND_MS, true, nowMs);
    }
  }

  answer(optionId: string, nowMs?: number): void {
    if (this.state !== 'playing') {
      return;
    }

    if (nowMs !== undefined) {
      this.tick(nowMs);

      if (this.state !== 'playing') {
        return;
      }
    }

    const round = this.currentRound;

    if (round === null) {
      return;
    }

    if (round.startedAt === null) {
      round.startedAt = nowMs ?? this.lastNowMs;
    }

    const elapsed = Math.max(0, this.lastNowMs - round.startedAt);

    if (elapsed >= ROUND_MS) {
      this.resolveRound(null, ROUND_MS, true, this.lastNowMs);
      return;
    }

    this.resolveRound(optionId, elapsed, false, this.lastNowMs);
  }

  nextRound(nowMs?: number): void {
    if (this.state !== 'reveal') {
      return;
    }

    if (this.currentRoundIndex >= this.rounds.length - 1) {
      this.state = 'finished';
      return;
    }

    this.currentRoundIndex += 1;
    this.state = 'playing';
    this.lastNowMs = nowMs ?? 0;

    const round = this.currentRound;

    if (round !== null && nowMs !== undefined) {
      round.startedAt = nowMs;
    }
  }

  private resolveRound(
    selectedOptionId: string | null,
    elapsedMs: number,
    timedOut: boolean,
    endedAt: number,
  ): void {
    const round = this.currentRound;

    if (round === null || this.state !== 'playing') {
      return;
    }

    const correct = selectedOptionId !== null && selectedOptionId === round.meme.id;

    round.selectedOptionId = selectedOptionId;
    round.correct = correct;
    round.timedOut = timedOut;
    round.endedAt = endedAt;
    round.elapsedMs = Math.max(0, Math.min(elapsedMs, ROUND_MS));

    if (correct) {
      this.streak += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.correctCount += 1;

      const baseScore = scoreForTime(round.elapsedMs);
      round.score = applyStreakBonus(baseScore, this.streak);
      this.totalScore += round.score;
    } else {
      this.streak = 0;
      round.score = 0;
    }

    this.state = 'reveal';
  }
}

export function createGameEngine(rng: Rng = Math.random): GameEngine {
  return new GameEngine(rng);
}

export function createEngine(rng: Rng = Math.random): GameEngine {
  return new GameEngine(rng);
}

export default GameEngine;
