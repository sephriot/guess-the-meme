import type {
  LeaderboardEntry,
  LobbyMember,
  LobbyMessage,
  PlayerRole,
  RoomPhase,
  RoundAnswerDot,
  RunPlan,
  RoomSnapshot,
} from '../../../src/multiplayer/protocol';
import { colorForIndex } from './colors';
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

/** A room with no client activity for this long is abandoned and deleted. */
export const ROOM_ABANDONED_TIMEOUT_MS = 30 * 60 * 1000;

/** A light per-socket budget for joins and answers. */
export const SOCKET_ACTION_WINDOW_MS = 1_000;
export const SOCKET_ACTION_LIMIT = 8;

export type RoomCleanupAction = 'keep' | 'delete';

/** A rolling, per-socket allowance for actions that should not be spammed. */
export interface SocketActionWindow {
  startedAt: number;
  count: number;
}

export interface SocketActionDecision {
  allowed: boolean;
  window: SocketActionWindow;
}

/** A short-lived claim on a player identity, including their seat and ready flag. */
export interface ResumeTicket {
  token: string;
  playerId: string;
  nickname: string;
  role: PlayerRole;
  ready: boolean;
  joinedAt: number;
  expiresAt: number;
  /** Stable palette index, kept across a reconnect. */
  color?: number;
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
  /** Last client activity, used by the abandoned-room cleanup alarm. */
  lastActivityAt?: number;
  /** Absolute end of the current clip-load wait, so it never slides. */
  clipWaitDeadline?: number;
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
  /** Stable palette index for this player. */
  color?: number;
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
  const lobbyMember: LobbyMember = {
    playerId: member.playerId,
    nickname: member.nickname,
    role: member.role,
    ready: member.ready,
    connected: member.connected,
  };

  if (member.color !== undefined) {
    lobbyMember.color = colorForIndex(member.color);
  }

  return lobbyMember;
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

/** Creation counts as the first activity, so every room has a cleanup clock. */
export function lastActivityAt(state: RoomState): number {
  return state.lastActivityAt ?? state.createdAt;
}

/** When an otherwise silent room should be deleted. */
export function roomCleanupDeadline(state: RoomState): number {
  return lastActivityAt(state) + ROOM_ABANDONED_TIMEOUT_MS;
}

/** True once the room has gone a full abandoned-room timeout without activity. */
export function isRoomAbandoned(state: RoomState, now: number): boolean {
  return now >= roomCleanupDeadline(state);
}

/** Record client activity without touching any other room field. */
export function touchRoom(state: RoomState, now: number): RoomState {
  return state.lastActivityAt === now ? state : { ...state, lastActivityAt: now };
}

/**
 * A room exists only while at least one joined connection remains. The last
 * close therefore reports "delete" so its name and storage are freed at once.
 */
export function decideCloseCleanup(
  remainingConnections: number,
): RoomCleanupAction {
  return remainingConnections > 0 ? 'keep' : 'delete';
}

/** The cleanup alarm reports "delete" only after a silent timeout. */
export function decideAbandonedCleanup(
  state: RoomState,
  now: number,
): RoomCleanupAction {
  return isRoomAbandoned(state, now) ? 'delete' : 'keep';
}

/**
 * Spend one action from the socket's rolling window. A stale window starts
 * over; an exhausted one rejects the action without extending itself.
 */
export function takeSocketAction(
  window: SocketActionWindow | undefined,
  now: number,
): SocketActionDecision {
  if (
    window === undefined ||
    now < window.startedAt ||
    now - window.startedAt >= SOCKET_ACTION_WINDOW_MS
  ) {
    return { allowed: true, window: { startedAt: now, count: 1 } };
  }

  if (window.count >= SOCKET_ACTION_LIMIT) {
    return { allowed: false, window };
  }

  return { allowed: true, window: { ...window, count: window.count + 1 } };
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
  answerDots: RoundAnswerDot[] = [],
): RoomSnapshot {
  return {
    roomName,
    phase,
    serverTime,
    roundIndex,
    members: members.map(toLobbyMember),
    leaderboard: leaderboard.map((entry) => ({ ...entry })),
    answerDots: answerDots.map((dot) => ({ ...dot })),
  };
}
