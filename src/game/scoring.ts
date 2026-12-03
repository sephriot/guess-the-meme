import {
  BLUR_END_PX,
  BLUR_START_PX,
  MAX_ROUND_SCORE,
  ROUND_MS,
} from '../config';

function clampElapsed(tMs: number): number {
  if (!Number.isFinite(tMs) || tMs <= 0) {
    return 0;
  }

  return Math.min(tMs, ROUND_MS);
}

export function scoreForTime(tMs: number): number {
  const elapsed = clampElapsed(tMs);

  if (elapsed >= ROUND_MS) {
    return 0;
  }

  const remaining = 1 - elapsed / ROUND_MS;
  return Math.round(MAX_ROUND_SCORE * remaining ** 1.25);
}

export function blurForTime(tMs: number): number {
  const elapsed = clampElapsed(tMs);
  const blur = BLUR_START_PX * (1 - elapsed / ROUND_MS);

  return Math.max(BLUR_END_PX, Math.min(BLUR_START_PX, blur));
}

export function applyStreakBonus(score: number, streak: number): number {
  if (!Number.isFinite(score) || score <= 0) {
    return 0;
  }

  if (streak >= 3) {
    return Math.ceil(score * 1.1);
  }

  return score;
}
