import { describe, expect, it } from 'vitest';
import {
  assignPlayerColor,
  colorForIndex,
  normalizeColorIndex,
  PLAYER_COLOR_COUNT,
  PLAYER_COLORS,
} from '../src/room/colors';

describe('player colors', () => {
  it('exposes exactly eight distinct palette colors', () => {
    expect(PLAYER_COLORS).toHaveLength(8);
    expect(new Set(PLAYER_COLORS).size).toBe(8);

    for (const color of PLAYER_COLORS) {
      expect(color).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('assigns the lowest free color to the first eight players', () => {
    const used: number[] = [];

    for (let index = 0; index < PLAYER_COLOR_COUNT; index += 1) {
      const color = assignPlayerColor(used);
      expect(color).toBe(index);
      expect(used).not.toContain(color);
      used.push(color);
    }
  });

  it('reuses a color without error once all eight are taken', () => {
    const used = Array.from({ length: PLAYER_COLOR_COUNT }, (_, i) => i);
    const reused = assignPlayerColor(used);

    expect(normalizeColorIndex(reused)).toBe(reused);
    expect(used).toContain(reused);
  });

  it('frees a color as soon as it disappears from the used list', () => {
    const used = [0, 1, 2];

    expect(assignPlayerColor(used)).toBe(3);
    expect(assignPlayerColor(used.filter((index) => index !== 1))).toBe(1);
  });

  it('falls back safely for unknown stored values', () => {
    expect(normalizeColorIndex(-1)).toBeNull();
    expect(normalizeColorIndex(8)).toBeNull();
    expect(normalizeColorIndex('1')).toBeNull();
    expect(colorForIndex(undefined)).toBe(PLAYER_COLORS[0]);
    expect(colorForIndex(3)).toBe(PLAYER_COLORS[3]);
  });
});
