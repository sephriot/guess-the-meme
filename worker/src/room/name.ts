const ROOM_NAME_PATTERN = /^[a-z0-9-]{3,24}$/;

export function isValidRoomName(value: string): boolean {
  return ROOM_NAME_PATTERN.test(value);
}

/**
 * Room names are the join key. Trim, lower-case, and collapse inner
 * whitespace into one hyphen before the name is used anywhere. The result
 * must be 3-24 characters of a-z, 0-9, and hyphen; anything else is invalid.
 */
export function normalizeRoomName(raw: string): string | null {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, '-');
  return isValidRoomName(normalized) ? normalized : null;
}
