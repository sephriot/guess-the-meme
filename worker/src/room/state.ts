import type {
  LobbyMember,
  LobbyMessage,
  PlayerRole,
  RoomPhase,
  RoomSnapshot,
} from '../../../src/multiplayer/protocol';

/** A room never seats more than this many players. */
export const MAX_SEATED_PLAYERS = 8;

/** A run needs at least this many seated players before anyone can start. */
export const MIN_SEATED_PLAYERS = 2;

/** Nicknames are display labels, trimmed to this length before joining. */
export const NICKNAME_MAX_LENGTH = 20;

/**
 * The persisted part of a room. Members live on their own WebSockets (see
 * `SocketAttachment` in `room.ts`) so the Hibernation API can restore them
 * without rewriting room storage on every connection.
 */
export interface RoomState {
  roomName: string;
  createdAt: number;
  /** Set once the all-ready start rule fires; ready messages are ignored after. */
  runStartedAt?: number;
}

/** A player currently connected to the room, before it becomes a wire message. */
export interface RoomMember {
  playerId: string;
  nickname: string;
  role: PlayerRole;
  ready: boolean;
  connected: boolean;
}

export type RoomDecision =
  | { ok: true; state: RoomState }
  | { ok: false; code: 'room-exists' | 'room-not-found' };

export type SeatDecision =
  | { ok: true }
  | { ok: false; code: 'room-full' };

export type JoinDecision =
  | { ok: true; state: RoomState }
  | { ok: false; code: 'room-not-found' | 'room-full' };

/**
 * Nicknames are display names, not account identifiers: trim them, require
 * 1-20 characters, and otherwise leave the text alone (no filtering).
 */
export function normalizeNickname(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  return trimmed.length >= 1 && trimmed.length <= NICKNAME_MAX_LENGTH
    ? trimmed
    : null;
}

export function seatedMembers(members: readonly RoomMember[]): RoomMember[] {
  return members.filter((member) => member.role === 'seated');
}

export function seatedCount(members: readonly RoomMember[]): number {
  return seatedMembers(members).length;
}

export function isRoomFull(members: readonly RoomMember[]): boolean {
  return seatedCount(members) >= MAX_SEATED_PLAYERS;
}

/** The next seated join is allowed only while a free seat remains. */
export function decideSeat(members: readonly RoomMember[]): SeatDecision {
  return isRoomFull(members)
    ? { ok: false, code: 'room-full' }
    : { ok: true };
}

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
 * Join succeeds only on an active room with a free seat. A stored room with no
 * connections is treated as missing, which keeps "a room never exists without
 * a player".
 */
export function decideJoin(
  state: RoomState | null,
  connections: number,
  members: readonly RoomMember[] = [],
): JoinDecision {
  if (state === null || connections < 1) {
    return { ok: false, code: 'room-not-found' };
  }

  const seat = decideSeat(members);
  if (!seat.ok) {
    return seat;
  }

  return { ok: true, state };
}

export function toLobbyMember(member: RoomMember): LobbyMember {
  return {
    playerId: member.playerId,
    nickname: member.nickname,
    role: member.role,
    ready: member.ready,
    connected: member.connected,
  };
}

/** The lobby payload every membership change broadcasts. */
export function buildLobbyMessage(
  roomName: string,
  members: readonly RoomMember[],
): LobbyMessage {
  return {
    type: 'lobby',
    roomName,
    seatedPlayerIds: members
      .filter((member) => member.role === 'seated')
      .map((member) => member.playerId),
    spectatorPlayerIds: members
      .filter((member) => member.role === 'spectator')
      .map((member) => member.playerId),
    members: members.map(toLobbyMember),
  };
}

/** A started room moves to the load phase until the run plan exists (MP2). */
export function roomPhase(state: RoomState | null): RoomPhase {
  return state?.runStartedAt === undefined ? 'lobby' : 'loading';
}

/** The snapshot carried by `welcome` and used by later reconnect paths. */
export function buildRoomSnapshot(
  roomName: string,
  members: readonly RoomMember[],
  serverTime: number,
  phase: RoomPhase = 'lobby',
): RoomSnapshot {
  return {
    roomName,
    phase,
    serverTime,
    roundIndex: 0,
    members: members.map(toLobbyMember),
    leaderboard: [],
  };
}
