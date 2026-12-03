import { ROUND_MS } from '../../../src/config';
import type { PlayerRole } from '../../../src/multiplayer/protocol';
import {
  runIsInProgress,
  type RoomState,
  type ResumeTicket,
} from './state';

/**
 * How long a disconnected player keeps their seat while they come back with a
 * resume token. Short enough that an abandoned seat is reusable, long enough to
 * survive a page reload or a flaky connection.
 */
export const RESUME_TOKEN_TTL_MS = 2 * 60 * 1000;

/** The player fields a resume token restores, without the token itself. */
export type ResumeIdentity = Omit<ResumeTicket, 'token' | 'expiresAt'>;

function tickets(state: RoomState | null): ResumeTicket[] {
  return state?.resumeTickets ?? [];
}

/** Drop expired tokens so abandoned seats become reusable. */
export function pruneResumeTickets(state: RoomState, now: number): RoomState {
  const current = tickets(state);
  const active = current.filter((ticket) => ticket.expiresAt > now);

  if (active.length === current.length) {
    return state;
  }

  const next: RoomState = { ...state };
  if (active.length > 0) {
    next.resumeTickets = active;
  } else {
    delete next.resumeTickets;
  }

  return next;
}

/** Find an unexpired ticket. A forged or expired token returns null. */
export function findResumeTicket(
  state: RoomState | null,
  token: string,
  now: number,
): ResumeTicket | null {
  if (token.length === 0) {
    return null;
  }

  return (
    tickets(state).find(
      (ticket) => ticket.token === token && ticket.expiresAt > now,
    ) ?? null
  );
}

/**
 * Seats held by unexpired tickets whose player has no live socket. Connected
 * players already count through their sockets, so they are excluded here.
 */
export function reservedSeatCount(
  state: RoomState | null,
  now: number,
  connectedPlayerIds: ReadonlySet<string>,
): number {
  return tickets(state).filter(
    (ticket) =>
      ticket.expiresAt > now &&
      ticket.role === 'seated' &&
      !connectedPlayerIds.has(ticket.playerId),
  ).length;
}

/** Spectator tokens keep their slot too, so the cap holds across a reload. */
export function reservedSpectatorCount(
  state: RoomState | null,
  now: number,
  connectedPlayerIds: ReadonlySet<string>,
): number {
  return tickets(state).filter(
    (ticket) =>
      ticket.expiresAt > now &&
      ticket.role === 'spectator' &&
      !connectedPlayerIds.has(ticket.playerId),
  ).length;
}

/**
 * Remember when a socket went away. A reconnect after more than one round
 * loses the seat for the rest of the run, so the first disconnect time is kept.
 */
export function markResumeTicketDisconnected(
  state: RoomState,
  playerId: string,
  now: number,
): RoomState {
  const current = tickets(state);
  let changed = false;

  const updated = current.map((ticket) => {
    if (ticket.playerId !== playerId || ticket.disconnectedAt !== undefined) {
      return ticket;
    }

    changed = true;
    return { ...ticket, disconnectedAt: now };
  });

  return changed ? { ...state, resumeTickets: updated } : state;
}

/**
 * A reconnect keeps the seat only if the run has not started or the player was
 * away for no longer than one round. After that they watch the rest of the run.
 */
export function resumeRole(
  ticket: ResumeTicket,
  state: RoomState | null,
  now: number,
): PlayerRole {
  if (ticket.role !== 'seated') {
    return 'spectator';
  }

  if (!runIsInProgress(state) || ticket.disconnectedAt === undefined) {
    return 'seated';
  }

  return now - ticket.disconnectedAt > ROUND_MS ? 'spectator' : 'seated';
}

/**
 * Store a fresh ticket for a player. Any earlier ticket for the same player is
 * replaced, so a resumed player rotates their token and cannot replay the old
 * one.
 */
export function withResumeTicket(
  state: RoomState,
  player: ResumeIdentity,
  token: string,
  now: number,
): RoomState {
  const others = tickets(state).filter(
    (ticket) => ticket.playerId !== player.playerId && ticket.expiresAt > now,
  );

  return {
    ...state,
    resumeTickets: [
      ...others,
      {
        ...player,
        token,
        expiresAt: now + RESUME_TOKEN_TTL_MS,
      },
    ],
  };
}

/** Remove every token for a player, for example after an explicit leave. */
export function withoutResumeTicket(
  state: RoomState,
  playerId: string,
): RoomState {
  const current = tickets(state);
  const remaining = current.filter((ticket) => ticket.playerId !== playerId);

  if (remaining.length === current.length) {
    return state;
  }

  const next: RoomState = { ...state };
  if (remaining.length > 0) {
    next.resumeTickets = remaining;
  } else {
    delete next.resumeTickets;
  }

  return next;
}

/**
 * Keep the persisted ticket in sync with live lobby changes such as ready.
 * Hibernation restores sockets, but the resume path also needs these fields.
 */
export function updateResumeTicket(
  state: RoomState,
  playerId: string,
  update: Partial<Pick<ResumeTicket, 'nickname' | 'ready' | 'role'>>,
  now: number,
): RoomState {
  const current = tickets(state);
  let found = false;

  const active = current
    .filter((ticket) => ticket.expiresAt > now)
    .map((ticket) => {
      if (ticket.playerId !== playerId) {
        return ticket;
      }

      found = true;
      return { ...ticket, ...update };
    });

  if (!found && active.length === current.length) {
    return state;
  }

  const next: RoomState = { ...state };
  if (active.length > 0) {
    next.resumeTickets = active;
  } else {
    delete next.resumeTickets;
  }

  return next;
}
