const ROOM_NAME_PATTERN = /^[a-z0-9-]{3,24}$/;

/**
 * Room names are the join key. Trim, lower-case, and collapse inner
 * whitespace into one hyphen before the name is used anywhere.
 */
export function normalizeRoomName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '-');
}

export function isValidRoomName(value: string): boolean {
  return ROOM_NAME_PATTERN.test(value);
}
