/**
 * Free-plan guardrails shared by the Worker, the room registry and tests.
 *
 * The official Cloudflare limits were rechecked while implementing this
 * ticket (see docs/DEVELOPMENT.md). The numbers below are deliberately
 * conservative: they leave room for WebSocket messages, alarms and storage
 * writes before any daily Workers Free limit can be reached.
 */

/** How many rooms may be live at once. On the order of twenty per the plan. */
export const MAX_LIVE_ROOMS = 20;

/**
 * A soft daily budget for guarded create/join attempts, reset at 00:00 UTC.
 * Each attempt costs roughly one Worker request, two Durable Object requests
 * and one registry row write, so 30,000 stays well inside the free limits.
 */
export const DAILY_GUARD_OPERATION_SOFT_LIMIT = 30_000;

/** A registry lease older than this is treated as abandoned and pruned. */
export const ROOM_GUARD_LEASE_MS = 2 * 60 * 60 * 1000;

/** The fixed Durable Object name that owns the live-room registry. */
export const REGISTRY_OBJECT_NAME = 'live-rooms';

export type GuardMode = 'create' | 'join';

export type GuardRefusal = 'room-cap' | 'daily-budget';

/** The small persisted counter kept by the registry Durable Object. */
export interface GuardState {
  /** UTC day key, so the daily counter resets at 00:00 UTC. */
  day: string;
  /** Guarded create/join attempts taken today. */
  operations: number;
  /** Live room names mapped to the last time their lease was refreshed. */
  rooms: Record<string, number>;
}

export interface GuardDecision {
  allowed: boolean;
  reason?: GuardRefusal;
  state: GuardState;
}

/** The official free limits reset at midnight UTC, so the day key is UTC too. */
export function utcDayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function emptyGuardState(now: number): GuardState {
  return { day: utcDayKey(now), operations: 0, rooms: {} };
}

/**
 * Roll the counter over at 00:00 UTC and forget room leases that were never
 * released. This keeps a crashed room from pinning a slot forever.
 */
export function normalizeGuardState(
  state: GuardState | null,
  now: number,
): GuardState {
  const base = state ?? emptyGuardState(now);
  const day = utcDayKey(now);
  const rolled: GuardState =
    base.day === day ? base : { ...base, day, operations: 0 };
  const cutoff = now - ROOM_GUARD_LEASE_MS;
  const liveEntries = Object.entries(rolled.rooms).filter(
    ([, since]) => since > cutoff,
  );

  if (liveEntries.length === Object.keys(rolled.rooms).length) {
    return rolled;
  }

  return { ...rolled, rooms: Object.fromEntries(liveEntries) };
}

/** Count the rooms currently holding a registry lease. */
export function liveRoomCount(state: GuardState): number {
  return Object.keys(state.rooms).length;
}

/**
 * Decide whether a new room or a new join may start. Once the room cap or the
 * daily soft budget is reached, both are refused with the same busy path.
 * In-progress room messages never call this, so they keep running.
 */
export function decideGuard(
  state: GuardState,
  mode: GuardMode,
  roomName: string,
  now: number,
): GuardDecision {
  const normalized = normalizeGuardState(state, now);

  if (normalized.operations >= DAILY_GUARD_OPERATION_SOFT_LIMIT) {
    return { allowed: false, reason: 'daily-budget', state: normalized };
  }

  const liveRooms = liveRoomCount(normalized);
  const alreadyRegistered = normalized.rooms[roomName] !== undefined;

  // Only a brand-new room takes a slot. Joining a room that is already live
  // never counts against the cap, so friends can still reach a full server's
  // existing rooms.
  if (mode === 'create' && !alreadyRegistered && liveRooms >= MAX_LIVE_ROOMS) {
    return { allowed: false, reason: 'room-cap', state: normalized };
  }

  const rooms =
    mode === 'create'
      ? { ...normalized.rooms, [roomName]: now }
      : alreadyRegistered
        ? { ...normalized.rooms, [roomName]: now }
        : normalized.rooms;

  return {
    allowed: true,
    state: {
      ...normalized,
      operations: normalized.operations + 1,
      rooms,
    },
  };
}

/** Free a room slot when the last connection leaves or a room is abandoned. */
export function releaseGuard(state: GuardState, roomName: string): GuardState {
  if (state.rooms[roomName] === undefined) {
    return state;
  }

  const rooms = { ...state.rooms };
  delete rooms[roomName];

  return { ...state, rooms };
}

const QUOTA_ERROR_HINTS = [
  'quota',
  'exceeded',
  'too many',
  'daily limit',
  'limit reached',
  'error 1027',
  'out of capacity',
  'storage limit',
];

/**
 * Free-plan quota failures surface as normal exceptions. Treat the common
 * Cloudflare wordings as a quota error so the caller can fail soft with the
 * busy message instead of crashing the request.
 */
export function isQuotaError(error: unknown): boolean {
  const parts: string[] = [];

  if (typeof error === 'string') {
    parts.push(error);
  } else if (error instanceof Error) {
    parts.push(error.name, error.message);
  } else if (typeof error === 'object' && error !== null) {
    const value = error as {
      name?: unknown;
      message?: unknown;
      code?: unknown;
      status?: unknown;
    };

    for (const field of [value.name, value.message, value.code, value.status]) {
      if (typeof field === 'string' || typeof field === 'number') {
        parts.push(String(field));
      }
    }
  }

  const text = parts.join(' ').toLowerCase();

  return QUOTA_ERROR_HINTS.some((hint) => text.includes(hint));
}
