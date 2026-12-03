/**
 * The persisted part of a room. A room only exists while its state is stored
 * and at least one player is connected; the Durable Object owns the
 * connections and this module owns the create/join decisions.
 */
export interface RoomState {
  roomName: string;
  createdAt: number;
}

export type RoomDecision =
  | { ok: true; state: RoomState }
  | { ok: false; code: 'room-exists' | 'room-not-found' };

/**
 * A room is active only when it has state and at least one connected player.
 * `connections` counts the other players already in this room; the socket
 * asking the question has not joined yet.
 */
export function roomIsActive(
  state: RoomState | null,
  connections: number,
): boolean {
  return state !== null && connections > 0;
}

/**
 * Create succeeds only on a free name. A stored room with no connections is
 * stale and may be replaced, so a closed room always frees its name.
 */
export function decideCreate(
  state: RoomState | null,
  connections: number,
  roomName: string,
  now: number,
): RoomDecision {
  if (state !== null && connections > 0) {
    return { ok: false, code: 'room-exists' };
  }

  return { ok: true, state: { roomName, createdAt: now } };
}

/**
 * Join succeeds only on an active room. A stored room with no connections is
 * treated as missing, which keeps "a room never exists without a player".
 */
export function decideJoin(
  state: RoomState | null,
  connections: number,
): RoomDecision {
  if (state === null || connections < 1) {
    return { ok: false, code: 'room-not-found' };
  }

  return { ok: true, state };
}
