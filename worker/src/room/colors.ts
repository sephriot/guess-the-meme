/**
 * Eight player colors chosen to stay distinguishable for the common forms of
 * color blindness: the Okabe-Ito palette, with black replaced by light grey so
 * every swatch stays visible on the dark room UI.
 *
 * Pure green and pure red are intentionally absent: those are reserved for the
 * correct and wrong outlines drawn around answer dots.
 */
export const PLAYER_COLORS = [
  '#E69F00', // orange
  '#56B4E9', // sky blue
  '#009E73', // bluish green
  '#F0E442', // yellow
  '#0072B2', // blue
  '#D55E00', // vermillion
  '#CC79A7', // reddish purple
  '#E6E6E6', // light grey (Okabe-Ito black is invisible here)
] as const;

export const PLAYER_COLOR_COUNT = PLAYER_COLORS.length;

/** Normalize a stored value to a palette index, or null when it is invalid. */
export function normalizeColorIndex(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < PLAYER_COLOR_COUNT
    ? value
    : null;
}

/**
 * The lowest palette index no current player uses. Once all eight are taken,
 * the palette is reused without error; spectators are allowed to share.
 */
export function assignPlayerColor(used: readonly number[]): number {
  const taken = new Set(
    used
      .map(normalizeColorIndex)
      .filter((index): index is number => index !== null),
  );

  for (let index = 0; index < PLAYER_COLOR_COUNT; index += 1) {
    if (!taken.has(index)) {
      return index;
    }
  }

  return used.length % PLAYER_COLOR_COUNT;
}

/** Resolve a palette index to the CSS color. Invalid values fall back safely. */
export function colorForIndex(index: unknown): string {
  const valid = normalizeColorIndex(index);
  return PLAYER_COLORS[valid === null ? 0 : valid];
}
