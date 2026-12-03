import type {
  LeaderboardEntry,
  LobbyMember,
  LobbyMessage,
  PlayerRole,
  RoomPhase,
  RunPlan,
  RoomSnapshot,
} from '../../../src/multiplayer/protocol';
import type { RoomRoundState } from './round';
import type { ScoreTable } from './scoring';

/** A room never seats more than this many players. */
export const MAX_SEATED_PLAYERS = 8;

/** A room never accepts more than this many spectators at once. */
export const MAX_SPECTATORS = 8;

/** A run needs at least this many seated players before anyone can start. */
export const MIN_SEATED_PLAYERS = 2;

/** Nicknames are display labels, trimmed to this length before joining. */
export const NICKNAME_MAX_LENGTH = 20;

/** A short-lived claim on a player identity, including their seat and ready flag. */
export interface ResumeTicket {
  token: string;
  playerId: string;
  nickname: string;
  role: PlayerRole;
  ready: boolean;
  joinedAt: number;
  expiresAt: number;
  /** Set when the socket went away, so a long absence can cost the seat. */
  disconnectedAt?: number;
}

/**
 * The persisted part of a room. Members live on their own WebSockets (see
 * `SocketAttachment` in `room.ts`) so the Hibernation API can restore them
 * without rewriting room storage on every connection. Resume tickets are kept
 * in storage so a dropped player can reclaim a seat after hibernation too.
 */
export interface RoomState {
  roomName: string;
  createdAt: number;
  /** Set once the all-ready start rule fires; ready messages are ignored after. */
  runStartedAt?: number;
  /** The one official plan for the run, built by the server at start time. */
  runPlan?: RunPlan;
  /** The persisted lockstep round, including the official clock and answers. */
  round?: RoomRoundState;
  /** Cumulative run totals by player id; created when the run starts. */
  scores?: ScoreTable;
  /** Set once the final reveal has been sent. */
  runEndedAt?: number;
  /** Short-lived tokens that keep seats reserved across a disconnect. */
  resumeTickets?: ResumeTicket[];
}

/** A player currently connected to the room, before it becomes a wire message. */
export interface RoomMember {
  playerId: string;
  nickname: string;
  role: PlayerRole;
  ready: boolean;
  connected: boolean;
  /** Server join time, used for leaderboard and first-correct tie-breaks. */
  joinedAt?: number;
}

export type RoomDecision =
  | { ok: true; state: RoomState }
  | { ok: false; code: 'room-exists' | 'room-not-found' };

export type SeatDecision =
  | { ok: true }
  | { ok: false; code: 'room-full' };

export type JoinRoleDecision =
  | { ok: true; role: PlayerRole }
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

export function isRoomFull(
  members: readonly RoomMember[],
  reservedSeats = 0,
): boolean {
  return seatedCount(members) + reservedSeats >= MAX_SEATED_PLAYERS;
}

/** The next seated join is allowed only while a free seat remains. */
export function decideSeat(
  members: readonly RoomMember[],
  reservedSeats = 0,
): SeatDecision {
  return isRoomFull(members, reservedSeats)
    ? { ok: false, code: 'room-full' }
    : { ok: true };
}

export function spectatorCount(members: readonly RoomMember[]): number {
  return members.filter((member) => member.role === 'spectator').length;
}

/**
 * Before a run, a join takes a free seat. Once the run has started, a new
 * arrival may only watch, up to the spectator cap. A finished run reopens the
 * lobby, so a rematch join takes a seat again.
 */
export function decideJoinRole(
  state: RoomState | null,
  members: readonly RoomMember[],
  reservedSeats = 0,
  reservedSpectators = 0,
): JoinRoleDecision {
  if (runIsInProgress(state)) {
    return spectatorCount(members) + reservedSpectators >= MAX_SPECTATORS
      ? { ok: false, code: 'room-full' }
      : { ok: true, role: 'spectator' };
  }

  return isRoomFull(members, reservedSeats)
    ? { ok: false, code: 'room-full' }
    : { ok: true, role: 'seated' };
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
 * a player". `reservedSeats` counts disconnected players still holding a
 * short-lived resume token, so they are not accidentally given away.
 */
export function decideJoin(
  state: RoomState | null,
  connections: number,
  members: readonly RoomMember[] = [],
  reservedSeats = 0,
): JoinDecision {
  if (state === null || connections < 1) {
    return { ok: false, code: 'room-not-found' };
  }

  const seat = decideSeat(members, reservedSeats);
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

/** True while a run is under way; ready changes are ignored during this time. */
export function runIsInProgress(state: RoomState | null): boolean {
  return state?.runStartedAt !== undefined && state.runEndedAt === undefined;
}

/** A finished run leaves the room in a lobby-like rematch state. */
export function isRematchLobby(state: RoomState | null): boolean {
  return state?.runEndedAt !== undefined;
}

/**
 * Ready flags belong to one run. A rematch needs a fresh confirmation from
 * every seated player, so clear the persisted flags when the run ends.
 */
export function clearReadyFlags(state: RoomState): RoomState {
  const tickets = state.resumeTickets;

  if (tickets === undefined || tickets.every((ticket) => !ticket.ready)) {
    return state;
  }

  return {
    ...state,
    resumeTickets: tickets.map((ticket) =>
      ticket.ready ? { ...ticket, ready: false } : ticket,
    ),
  };
}

/** The snapshot phase follows the server-owned run and round state. */
export function roomPhase(state: RoomState | null): RoomPhase {
  if (state === null || state.runStartedAt === undefined) {
    return 'lobby';
  }

  if (isRematchLobby(state)) {
    return 'results';
  }

  if (state.round === undefined) {
    return 'loading';
  }

  switch (state.round.phase) {
    case 'waiting':
      return 'loading';
    case 'playing':
      return 'round';
    case 'reveal':
      return 'reveal';
  }
}

/** The snapshot carried by `welcome` and used by later reconnect paths. */
export function buildRoomSnapshot(
  roomName: string,
  members: readonly RoomMember[],
  serverTime: number,
  phase: RoomPhase = 'lobby',
  roundIndex = 0,
  leaderboard: LeaderboardEntry[] = [],
): RoomSnapshot {
  return {
    roomName,
    phase,
    serverTime,
    roundIndex,
    members: members.map(toLobbyMember),
    leaderboard: leaderboard.map((entry) => ({ ...entry })),
  };
}
