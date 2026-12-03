import { ROUND_MS } from '../../../src/config';
import type {
  LeaderboardEntry,
  PlayerRoundResult,
  RoundRevealMessage,
  RunPlan,
} from '../../../src/multiplayer/protocol';
import type { RoomMember } from './state';

/** How long the room waits for seated clip signals before starting anyway. */
export const CLIP_WAIT_TIMEOUT_MS = 5_000;

/** The short pause after a reveal, matching solo play before the next round. */
export const REVEAL_PAUSE_MS = 1_500;

export type RoomRoundPhase = 'waiting' | 'playing' | 'reveal';

/** One accepted answer, stamped with the server's receive time. */
export interface RoundAnswer {
  optionId: string;
  receivedAt: number;
  elapsedMs: number;
}

/**
 * The persisted state of the current round. The server owns the phase, the
 * official start time, and every answer; clients only mirror these messages.
 */
export interface RoomRoundState {
  index: number;
  phase: RoomRoundPhase;
  /** Seated players present when the clip wait began, in join order. */
  participantIds: string[];
  /** Players who sent clip-ready or clip-failed for this round. */
  clipReadyPlayerIds: string[];
  /** Official start time, set only when the round phase becomes playing. */
  startedAt?: number;
  /** When the lockstep end happened, used for a later reveal reconnect. */
  endedAt?: number;
  /** Accepted answers by player id. A key can appear at most once. */
  answers?: Record<string, RoundAnswer>;
}

export type AnswerDecision =
  | { status: 'accepted'; round: RoomRoundState }
  | { status: 'ignored'; round: RoomRoundState }
  | { status: 'late'; round: RoomRoundState };

/** Connected seated players in join order. Spectators never answer or load. */
export function connectedSeatedIds(
  members: readonly RoomMember[],
): string[] {
  return members
    .filter((member) => member.role === 'seated' && member.connected)
    .map((member) => member.playerId);
}

/** Open a fresh round in its load-wait phase. */
export function createClipWaitRound(
  index: number,
  members: readonly RoomMember[],
): RoomRoundState {
  return {
    index,
    phase: 'waiting',
    participantIds: connectedSeatedIds(members),
    clipReadyPlayerIds: [],
  };
}

/** Seated players who still need to report a clip outcome. */
export function waitingSeatedPlayerIds(
  round: RoomRoundState,
  members: readonly RoomMember[],
): string[] {
  const ready = new Set(round.clipReadyPlayerIds);

  return connectedSeatedIds(members).filter((playerId) => !ready.has(playerId));
}

/**
 * The load wait is over when every connected seated player reported either
 * ready or failed. A missing report from a player who already dropped does not
 * hold the room.
 */
export function isClipWaitComplete(
  round: RoomRoundState,
  members: readonly RoomMember[],
): boolean {
  if (round.phase !== 'waiting') {
    return false;
  }

  const ready = new Set(round.clipReadyPlayerIds);

  return connectedSeatedIds(members).every((playerId) => ready.has(playerId));
}

/** Record a clip-ready or clip-failed signal. Repeated signals are harmless. */
export function markClipReady(
  round: RoomRoundState,
  playerId: string,
): RoomRoundState {
  if (
    round.phase !== 'waiting' ||
    round.clipReadyPlayerIds.includes(playerId)
  ) {
    return round;
  }

  return {
    ...round,
    clipReadyPlayerIds: [...round.clipReadyPlayerIds, playerId],
  };
}

/** Start the official clock for the waiting round. */
export function startPlayingRound(
  round: RoomRoundState,
  startedAt: number,
): RoomRoundState {
  if (round.phase !== 'waiting') {
    return round;
  }

  return {
    ...round,
    phase: 'playing',
    startedAt,
    answers: {},
  };
}

/**
 * Accept at most one answer from a seated player. The elapsed time is always
 * derived from the server's official start time; a client cannot report it.
 * An answer that arrives after the limit is late and does not score.
 */
export function recordAnswer(
  round: RoomRoundState,
  playerId: string,
  optionId: string,
  now: number,
): AnswerDecision {
  if (round.phase !== 'playing' || round.startedAt === undefined) {
    return { status: 'ignored', round };
  }

  if (round.answers?.[playerId] !== undefined) {
    return { status: 'ignored', round };
  }

  const elapsedMs = Math.max(0, now - round.startedAt);

  if (elapsedMs >= ROUND_MS) {
    return { status: 'late', round };
  }

  return {
    status: 'accepted',
    round: {
      ...round,
      answers: {
        ...round.answers,
        [playerId]: {
          optionId,
          receivedAt: now,
          elapsedMs: Math.min(elapsedMs, ROUND_MS),
        },
      },
    },
  };
}

/** The official round deadline, owned by the server's clock. */
export function roundDeadline(round: RoomRoundState): number | null {
  return round.startedAt === undefined ? null : round.startedAt + ROUND_MS;
}

/**
 * Lockstep ends as soon as every currently connected seated player has an
 * answer. A disconnected seat stops counting, so it cannot stall the room.
 */
export function hasEveryConnectedSeatAnswered(
  round: RoomRoundState,
  members: readonly RoomMember[],
): boolean {
  if (round.phase !== 'playing') {
    return false;
  }

  const connected = connectedSeatedIds(members);

  return (
    connected.length > 0 &&
    connected.every((playerId) => round.answers?.[playerId] !== undefined)
  );
}

function roundPlayerIds(round: RoomRoundState): string[] {
  const ids = [...round.participantIds];

  for (const playerId of Object.keys(round.answers ?? {})) {
    if (!ids.includes(playerId)) {
      ids.push(playerId);
    }
  }

  return ids;
}

/**
 * Build the one reveal every client receives after the lockstep end. Scoring
 * and the cumulative leaderboard belong to a later ticket, so every result
 * carries zero points for now.
 */
export function buildRoundReveal(
  plan: RunPlan,
  round: RoomRoundState,
): RoundRevealMessage {
  const correctOptionId = plan.rounds[round.index]?.memeId ?? '';
  const playerIds = roundPlayerIds(round);
  const answers = round.answers ?? {};

  const results: PlayerRoundResult[] = playerIds.map((playerId) => {
    const answer = answers[playerId];
    const optionId = answer?.optionId ?? null;

    return {
      playerId,
      optionId,
      correct: optionId !== null && optionId === correctOptionId,
      score: 0,
      elapsedMs: answer?.elapsedMs ?? ROUND_MS,
    };
  });

  const firstCorrectPlayerId =
    playerIds
      .filter((playerId) => {
        const answer = answers[playerId];
        return answer !== undefined && answer.optionId === correctOptionId;
      })
      .sort((left, right) => {
        const leftAnswer = answers[left];
        const rightAnswer = answers[right];

        return (
          leftAnswer.receivedAt - rightAnswer.receivedAt ||
          playerIds.indexOf(left) - playerIds.indexOf(right)
        );
      })[0] ?? null;

  const leaderboard: LeaderboardEntry[] = [];

  return {
    type: 'round-reveal',
    roundIndex: round.index,
    correctOptionId,
    firstCorrectPlayerId,
    results,
    leaderboard,
  };
}
