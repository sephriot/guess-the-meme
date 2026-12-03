import { ROUND_MS } from '../../../src/config';
import { scoreForTime } from '../../../src/game/scoring';
import type {
  LeaderboardEntry,
  PlayerRole,
  PlayerRoundResult,
  RoundRevealMessage,
  RunPlan,
} from '../../../src/multiplayer/protocol';
import { colorForIndex } from './colors';
import type { RoomRoundState } from './round';

/** Cumulative run totals keyed by player id, with the public leaderboard shape. */
export type ScoreTable = Record<string, LeaderboardEntry>;

/** The member fields the score table needs when a run starts. */
export interface ScoreMember {
  playerId: string;
  nickname: string;
  role: PlayerRole;
  joinedAt?: number;
  color?: number;
}

/**
 * Start every seated player at zero. Spectators are deliberately excluded:
 * they watch the same run but never earn or submit a score.
 */
export function createScoreTable(
  members: readonly ScoreMember[],
): ScoreTable {
  const scores: ScoreTable = {};

  for (const member of members) {
    if (member.role !== 'seated') {
      continue;
    }

    scores[member.playerId] = {
      playerId: member.playerId,
      nickname: member.nickname,
      score: 0,
      correctCount: 0,
      joinedAt: member.joinedAt ?? 0,
      ...(member.color === undefined
        ? {}
        : { color: colorForIndex(member.color) }),
    };
  }

  return scores;
}

/** The official answer for a round comes from the server's plan. */
function correctOptionId(plan: RunPlan, round: RoomRoundState): string {
  return plan.rounds[round.index]?.memeId ?? '';
}

/** Every player the round reports on, in join order, including a timeout. */
function roundPlayerIds(
  round: RoomRoundState,
  scores: ScoreTable,
): string[] {
  const ids = [...round.participantIds];

  for (const playerId of Object.keys(scores)) {
    if (!ids.includes(playerId)) {
      ids.push(playerId);
    }
  }

  return ids;
}

/**
 * Read the round once, without changing cumulative totals: this is the same
 * view used for the reveal and for applying points, so both always agree.
 */
function roundResults(
  plan: RunPlan,
  round: RoomRoundState,
  scores: ScoreTable,
): PlayerRoundResult[] {
  const answerId = correctOptionId(plan, round);
  const answers = round.answers ?? {};

  return roundPlayerIds(round, scores).map((playerId) => {
    const answer = answers[playerId];
    const optionId = answer?.optionId ?? null;
    const correct = optionId !== null && optionId === answerId;
    const roundScore =
      correct && answer !== undefined
        ? scoreForTime(answer.elapsedMs)
        : 0;

    return {
      playerId,
      optionId,
      correct,
      score: roundScore,
      elapsedMs: answer?.elapsedMs ?? ROUND_MS,
    };
  });
}

/**
 * "First correct" breaks a tie by the earlier server receive time, then by the
 * earlier join time. A spectator can never be in `scores`, so cannot win.
 */
function firstCorrectPlayerId(
  plan: RunPlan,
  round: RoomRoundState,
  scores: ScoreTable,
): string | null {
  const answerId = correctOptionId(plan, round);
  const answers = round.answers ?? {};
  const ids = roundPlayerIds(round, scores);
  let winner: string | null = null;

  for (const playerId of ids) {
    const answer = answers[playerId];

    if (answer === undefined || answer.optionId !== answerId) {
      continue;
    }

    if (winner === null) {
      winner = playerId;
      continue;
    }

    const current = answers[winner];
    const currentJoinedAt = scores[winner]?.joinedAt ?? 0;
    const playerJoinedAt = scores[playerId]?.joinedAt ?? 0;

    if (
      answer.receivedAt < current.receivedAt ||
      (answer.receivedAt === current.receivedAt &&
        (playerJoinedAt < currentJoinedAt ||
          (playerJoinedAt === currentJoinedAt &&
            playerId.localeCompare(winner) < 0)))
    ) {
      winner = playerId;
    }
  }

  return winner;
}

/**
 * Add this round's points to the cumulative table. Only an existing seated
 * score can grow, which keeps spectators and unknown ids out of the run.
 */
export function scoreRound(
  plan: RunPlan,
  round: RoomRoundState,
  scores: ScoreTable,
): ScoreTable {
  const answerId = correctOptionId(plan, round);
  const answers = round.answers ?? {};
  const next: ScoreTable = {};

  for (const entry of Object.values(scores)) {
    next[entry.playerId] = { ...entry };
  }

  for (const result of roundResults(plan, round, scores)) {
    const entry = next[result.playerId];
    const answer = answers[result.playerId];

    if (
      entry === undefined ||
      answer === undefined ||
      answer.optionId !== answerId
    ) {
      continue;
    }

    next[result.playerId] = {
      ...entry,
      score: entry.score + scoreForTime(answer.elapsedMs),
      correctCount: entry.correctCount + 1,
    };
  }

  return next;
}

/**
 * The live table order: higher total, then more correct answers, then earlier
 * join. The player id is only a final deterministic fallback for exact ties.
 */
export function buildLeaderboard(scores: ScoreTable): LeaderboardEntry[] {
  return Object.values(scores)
    .map((entry) => ({ ...entry }))
    .sort(
      (left, right) =>
        right.score - left.score ||
        right.correctCount - left.correctCount ||
        left.joinedAt - right.joinedAt ||
        left.playerId.localeCompare(right.playerId),
    );
}

/**
 * Build the one reveal every client receives. `scores` must already include
 * this round's points, so the table is cumulative while each result keeps the
 * points earned only in this round.
 */
export function buildRoundReveal(
  plan: RunPlan,
  round: RoomRoundState,
  scores: ScoreTable = {},
): RoundRevealMessage {
  return {
    type: 'round-reveal',
    roundIndex: round.index,
    correctOptionId: correctOptionId(plan, round),
    firstCorrectPlayerId: firstCorrectPlayerId(plan, round, scores),
    results: roundResults(plan, round, scores),
    leaderboard: buildLeaderboard(scores),
  };
}
