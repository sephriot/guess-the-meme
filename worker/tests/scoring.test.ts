import { describe, expect, it } from 'vitest';
import { ROUND_MS } from '../../src/config';
import { scoreForTime } from '../../src/game/scoring';
import type { RunPlan } from '../../src/multiplayer/protocol';
import type { RoomRoundState, RoundAnswer } from '../src/room/round';
import {
  buildLeaderboard,
  buildRoundReveal,
  createScoreTable,
  scoreRound,
  type ScoreTable,
} from '../src/room/scoring';

const plan: RunPlan = {
  seed: '42',
  rounds: [
    {
      memeId: 'correct-0',
      options: [
        { id: 'correct-0', name: 'Correct zero' },
        { id: 'wrong-0', name: 'Wrong zero' },
      ],
    },
    {
      memeId: 'correct-1',
      options: [
        { id: 'correct-1', name: 'Correct one' },
        { id: 'wrong-1', name: 'Wrong one' },
      ],
    },
  ],
};

function table(): ScoreTable {
  return createScoreTable([
    { playerId: 'ada', nickname: 'Ada', role: 'seated', joinedAt: 100 },
    { playerId: 'bea', nickname: 'Bea', role: 'seated', joinedAt: 200 },
  ]);
}

function answer(optionId: string, elapsedMs: number, receivedAt: number): RoundAnswer {
  return { optionId, elapsedMs, receivedAt };
}

function playingRound(
  index: number,
  answers: Record<string, RoundAnswer>,
  participantIds = ['ada', 'bea'],
): RoomRoundState {
  return {
    index,
    phase: 'playing',
    participantIds,
    clipReadyPlayerIds: participantIds,
    startedAt: 0,
    answers,
  };
}

describe('multiplayer scoring', () => {
  it('scores every correct answer, with the faster one scoring more and first', () => {
    const round = playingRound(0, {
      ada: answer('correct-0', 1_000, 1_000),
      bea: answer('correct-0', 3_000, 3_000),
    });
    const scores = scoreRound(plan, round, table());
    const reveal = buildRoundReveal(plan, round, scores);

    expect(scores.ada.score).toBe(scoreForTime(1_000));
    expect(scores.bea.score).toBe(scoreForTime(3_000));
    expect(scores.ada.score).toBeGreaterThan(scores.bea.score);
    expect(scores.ada.score).toBeGreaterThan(0);
    expect(scores.bea.score).toBeGreaterThan(0);
    expect(reveal.firstCorrectPlayerId).toBe('ada');
    expect(reveal.results.map((result) => result.correct)).toEqual([
      true,
      true,
    ]);
    expect(reveal.leaderboard.map((entry) => entry.playerId)).toEqual([
      'ada',
      'bea',
    ]);
    expect(reveal.leaderboard.map((entry) => entry.correctCount)).toEqual([
      1, 1,
    ]);
  });

  it('gives zero to a wrong answer and to a timeout', () => {
    const round = playingRound(0, {
      ada: answer('wrong-0', 2_000, 2_000),
    });
    const scores = scoreRound(plan, round, table());
    const reveal = buildRoundReveal(plan, round, scores);
    const ada = reveal.results.find((result) => result.playerId === 'ada');
    const bea = reveal.results.find((result) => result.playerId === 'bea');

    expect(ada).toMatchObject({
      optionId: 'wrong-0',
      correct: false,
      score: 0,
    });
    expect(bea).toMatchObject({
      optionId: null,
      correct: false,
      score: 0,
      elapsedMs: ROUND_MS,
    });
    expect(reveal.firstCorrectPlayerId).toBeNull();
    expect(scores.ada.score).toBe(0);
    expect(scores.ada.correctCount).toBe(0);
    expect(scores.bea.score).toBe(0);
  });

  it('accumulates totals across rounds', () => {
    const firstRound = playingRound(0, {
      ada: answer('correct-0', 1_000, 1_000),
      bea: answer('wrong-0', 2_000, 2_000),
    });
    const afterFirst = scoreRound(plan, firstRound, table());
    const secondRound = playingRound(1, {
      ada: answer('wrong-1', 1_000, 3_000),
      bea: answer('correct-1', 2_000, 4_000),
    });
    const afterSecond = scoreRound(plan, secondRound, afterFirst);
    const reveal = buildRoundReveal(plan, secondRound, afterSecond);

    expect(afterSecond.ada.score).toBe(scoreForTime(1_000));
    expect(afterSecond.bea.score).toBe(scoreForTime(2_000));
    expect(afterSecond.ada.correctCount).toBe(1);
    expect(afterSecond.bea.correctCount).toBe(1);
    expect(reveal.leaderboard.map((entry) => entry.score)).toEqual([
      afterSecond.ada.score,
      afterSecond.bea.score,
    ]);
    expect(reveal.results.map((result) => result.score)).toEqual([
      0,
      scoreForTime(2_000),
    ]);
  });

  it('breaks first-correct ties by earlier receive time, then earlier join', () => {
    const joinedFirstWins = playingRound(
      0,
      {
        ada: answer('correct-0', 1_000, 1_000),
        bea: answer('correct-0', 1_000, 1_000),
      },
      ['bea', 'ada'],
    );
    expect(
      buildRoundReveal(plan, joinedFirstWins, table()).firstCorrectPlayerId,
    ).toBe('ada');

    const receivedFirstWins = playingRound(0, {
      ada: answer('correct-0', 2_000, 2_000),
      bea: answer('correct-0', 1_000, 1_000),
    });
    expect(
      buildRoundReveal(plan, receivedFirstWins, table()).firstCorrectPlayerId,
    ).toBe('bea');
  });

  it('ranks the table by total, then correct answers, then earlier join', () => {
    const scores: ScoreTable = {
      ada: {
        playerId: 'ada',
        nickname: 'Ada',
        score: 300,
        correctCount: 1,
        joinedAt: 100,
      },
      bea: {
        playerId: 'bea',
        nickname: 'Bea',
        score: 300,
        correctCount: 2,
        joinedAt: 300,
      },
      cal: {
        playerId: 'cal',
        nickname: 'Cal',
        score: 300,
        correctCount: 1,
        joinedAt: 50,
      },
      dee: {
        playerId: 'dee',
        nickname: 'Dee',
        score: 200,
        correctCount: 9,
        joinedAt: 1,
      },
    };

    expect(buildLeaderboard(scores).map((entry) => entry.playerId)).toEqual([
      'bea',
      'cal',
      'ada',
      'dee',
    ]);
  });

  it('starts seated players at zero and leaves spectators out', () => {
    const scores = createScoreTable([
      { playerId: 'ada', nickname: 'Ada', role: 'seated', joinedAt: 100 },
      { playerId: 'sam', nickname: 'Sam', role: 'spectator', joinedAt: 200 },
    ]);

    expect(Object.keys(scores)).toEqual(['ada']);
    expect(scores.ada).toEqual({
      playerId: 'ada',
      nickname: 'Ada',
      score: 0,
      correctCount: 0,
      joinedAt: 100,
    });
  });

  it('keeps the leaderboard payload to the compact table fields', () => {
    const round = playingRound(0, {
      ada: answer('correct-0', 1_000, 1_000),
      bea: answer('correct-0', 3_000, 3_000),
    });
    const reveal = buildRoundReveal(
      plan,
      round,
      scoreRound(plan, round, table()),
    );

    expect(Object.keys(reveal.leaderboard[0]).sort()).toEqual([
      'correctCount',
      'joinedAt',
      'nickname',
      'playerId',
      'score',
    ]);
  });
});
