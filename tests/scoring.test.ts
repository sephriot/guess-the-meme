import { describe, expect, it } from 'vitest';
import { BLUR_START_PX, MAX_ROUND_SCORE, ROUND_MS } from '../src/config';
import {
  applyStreakBonus,
  blurForTime,
  scoreForTime,
} from '../src/game/scoring';

describe('scoreForTime', () => {
  it('awards the maximum score at the start of the round', () => {
    expect(scoreForTime(0)).toBe(MAX_ROUND_SCORE);
  });

  it.each([
    [2_500, 698],
    [5_000, 420],
    [7_500, 177],
    [9_000, 56],
  ])('scores %i ms as %i', (elapsedMs, expected) => {
    expect(scoreForTime(elapsedMs)).toBe(expected);
  });

  it('awards zero at and after the timeout', () => {
    expect(scoreForTime(ROUND_MS)).toBe(0);
    expect(scoreForTime(ROUND_MS + 1)).toBe(0);
    expect(scoreForTime(60_000)).toBe(0);
  });

  it('treats negative or invalid times as the start of the round', () => {
    expect(scoreForTime(-500)).toBe(MAX_ROUND_SCORE);
    expect(scoreForTime(Number.NaN)).toBe(MAX_ROUND_SCORE);
  });
});

describe('blurForTime', () => {
  it('starts at the configured maximum blur', () => {
    expect(blurForTime(0)).toBe(BLUR_START_PX);
  });

  it('decreases linearly to zero', () => {
    expect(blurForTime(ROUND_MS / 2)).toBe(BLUR_START_PX / 2);
    expect(blurForTime(ROUND_MS)).toBe(0);
    expect(blurForTime(ROUND_MS * 2)).toBe(0);
  });
});

describe('applyStreakBonus', () => {
  it('leaves scores below a three-hit streak unchanged', () => {
    expect(applyStreakBonus(1_000, 0)).toBe(1_000);
    expect(applyStreakBonus(1_000, 1)).toBe(1_000);
    expect(applyStreakBonus(1_000, 2)).toBe(1_000);
  });

  it('multiplies by 1.1 and rounds up from the third hit onward', () => {
    expect(applyStreakBonus(1_000, 3)).toBe(1_100);
    expect(applyStreakBonus(1_000, 4)).toBe(1_100);
    expect(applyStreakBonus(56, 3)).toBe(62);
    expect(applyStreakBonus(57, 3)).toBe(63);
  });

  it('keeps a zero score at zero', () => {
    expect(applyStreakBonus(0, 5)).toBe(0);
  });
});
