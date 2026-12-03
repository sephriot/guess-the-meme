import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RemoteRunAdapter } from '../src/multiplayer/run';
import type {
  RoundRevealMessage,
  RunPlan,
} from '../src/multiplayer/protocol';
import type { Meme } from '../src/types';

const SERVER_OFFSET = 250;
const ROUND_STARTED_AT = 10_000;

function makeMeme(index: number, name = `Meme ${index}`): Meme {
  return {
    id: `meme-${index}`,
    name,
    aliases: [],
    tags: ['reaction'],
    difficulty: 'easy',
    sfw: true,
    media: { provider: 'giphy', giphyId: `giphy-${index}` },
  };
}

const memes = Array.from({ length: 8 }, (_, index) => makeMeme(index));

function officialPlan(): RunPlan {
  return {
    seed: '12345',
    rounds: [
      {
        memeId: 'meme-0',
        options: [
          { id: 'meme-3', name: 'Meme 3' },
          { id: 'meme-0', name: 'Meme 0' },
          { id: 'meme-1', name: 'Meme 1' },
          { id: 'meme-2', name: 'Meme 2' },
        ],
      },
      {
        memeId: 'meme-1',
        options: [
          { id: 'meme-1', name: 'Meme 1' },
          { id: 'meme-4', name: 'Meme 4' },
          { id: 'meme-5', name: 'Meme 5' },
          { id: 'meme-6', name: 'Meme 6' },
        ],
      },
    ],
  };
}

function newAdapter(localPlayerId = 'player-a'): RemoteRunAdapter {
  return new RemoteRunAdapter({
    plan: officialPlan(),
    memes,
    localPlayerId,
    serverOffsetMs: SERVER_OFFSET,
  });
}

function startRound(
  adapter: RemoteRunAdapter,
  roundIndex = 0,
  roundStartedAt = ROUND_STARTED_AT,
): void {
  adapter.applyRoundStart({
    type: 'round-start',
    roundIndex,
    roundStartedAt,
  });
}

function revealRound(
  adapter: RemoteRunAdapter,
  roundIndex: number,
  correctOptionId: string,
  optionId: string | null,
): void {
  const reveal: RoundRevealMessage = {
    type: 'round-reveal',
    roundIndex,
    correctOptionId,
    firstCorrectPlayerId: optionId === correctOptionId ? 'player-a' : null,
    results: [
      {
        playerId: 'player-a',
        optionId,
        correct: optionId === correctOptionId,
        score: optionId === correctOptionId ? 700 : 0,
        elapsedMs: optionId === null ? 10_000 : 2_500,
      },
      {
        playerId: 'player-b',
        optionId: null,
        correct: false,
        score: 0,
        elapsedMs: 10_000,
      },
    ],
    leaderboard: [],
  };

  adapter.applyRoundReveal(reveal);
}

describe('remote run adapter', () => {
  it('renders the server plan exactly, including option order', () => {
    const adapter = newAdapter();
    const view = adapter.view(0);

    expect(view.phase).toBe('waiting');
    expect(view.totalRounds).toBe(2);
    expect(view.round?.meme.id).toBe('meme-0');
    expect(view.round?.meme.name).toBe('Meme 0');
    expect(view.round?.options.map((option) => option.name)).toEqual([
      'Meme 3',
      'Meme 0',
      'Meme 1',
      'Meme 2',
    ]);
    expect(view.round?.elapsedMs).toBe(0);
    expect(view.round?.selectedOptionId).toBeNull();
  });

  it('gives two clients the same names from the same official plan', () => {
    const left = newAdapter('player-a');
    const right = newAdapter('player-b');
    const leftView = left.view(0);
    const rightView = right.view(0);

    expect(leftView.round?.meme.name).toBe(rightView.round?.meme.name);
    expect(leftView.round?.options.map((option) => option.name)).toEqual(
      rightView.round?.options.map((option) => option.name),
    );
  });

  it('shows the official plan names even if the local catalog differs', () => {
    const official: RunPlan = {
      seed: '7',
      rounds: [
        {
          memeId: 'meme-0',
          options: [
            { id: 'meme-0', name: 'Official Correct' },
            { id: 'meme-1', name: 'Official One' },
            { id: 'meme-2', name: 'Official Two' },
            { id: 'meme-3', name: 'Official Three' },
          ],
        },
      ],
    };
    const adapter = new RemoteRunAdapter({
      plan: official,
      memes,
      localPlayerId: 'player-a',
      serverOffsetMs: 0,
    });

    const view = adapter.view(0);

    expect(view.round?.meme.name).toBe('Official Correct');
    expect(view.round?.options.map((option) => option.name)).toEqual([
      'Official Correct',
      'Official One',
      'Official Two',
      'Official Three',
    ]);
  });

  it('uses server-aligned time for the blur and countdown', () => {
    const adapter = newAdapter();
    startRound(adapter);

    // clientNow + serverOffset = serverNow = roundStartedAt + 2.5 seconds
    const clientNow = ROUND_STARTED_AT + 2_500 - SERVER_OFFSET;
    const view = adapter.view(clientNow);

    expect(view.serverNow).toBe(ROUND_STARTED_AT + 2_500);
    expect(view.round?.startedAt).toBe(ROUND_STARTED_AT);
    expect(view.round?.elapsedMs).toBe(2_500);
    expect(view.round?.remainingMs).toBe(7_500);
  });

  it('clamps the countdown to the official round length', () => {
    const adapter = newAdapter();
    startRound(adapter);

    const view = adapter.view(ROUND_STARTED_AT + 15_000 - SERVER_OFFSET);

    expect(view.round?.elapsedMs).toBe(10_000);
    expect(view.round?.remainingMs).toBe(0);
    expect(view.phase).toBe('playing');
  });

  it('sends only the chosen option id and never advances locally', () => {
    const adapter = newAdapter();
    startRound(adapter);

    const message = adapter.answer('meme-0');

    expect(message).toEqual({ type: 'answer', optionId: 'meme-0' });
    expect(Object.keys(message ?? {})).toEqual(['type', 'optionId']);
    expect(adapter.answer('meme-1')).toBeNull();

    const view = adapter.view(ROUND_STARTED_AT + 1_000 - SERVER_OFFSET);
    expect(view.phase).toBe('playing');
    expect(view.roundIndex).toBe(0);
    expect(view.round?.selectedOptionId).toBe('meme-0');
    expect(view.round?.result).toBeNull();
  });

  it('waits for the official reveal before showing a result', () => {
    const adapter = newAdapter();
    startRound(adapter);
    adapter.answer('meme-0');

    expect(adapter.view(ROUND_STARTED_AT).round?.result).toBeNull();

    revealRound(adapter, 0, 'meme-0', 'meme-0');

    const view = adapter.view(ROUND_STARTED_AT + 2_500 - SERVER_OFFSET);
    expect(view.phase).toBe('reveal');
    expect(view.round?.result?.correct).toBe(true);
    expect(view.round?.result?.optionId).toBe('meme-0');
    expect(view.round?.elapsedMs).toBe(2_500);
  });

  it('only shows the next official round after the server opens it', () => {
    const adapter = newAdapter();
    startRound(adapter);
    adapter.answer('meme-0');
    revealRound(adapter, 0, 'meme-0', 'meme-0');

    // Time passing on the client cannot move the room forward.
    expect(adapter.view(ROUND_STARTED_AT + 60_000).phase).toBe('reveal');
    expect(adapter.view(ROUND_STARTED_AT + 60_000).roundIndex).toBe(0);

    adapter.applyRoundWait({
      type: 'round-wait',
      roundIndex: 1,
      waitingPlayerIds: ['player-a', 'player-b'],
    });

    const waiting = adapter.view(ROUND_STARTED_AT + 60_000);
    expect(waiting.phase).toBe('waiting');
    expect(waiting.roundIndex).toBe(1);
    expect(waiting.round?.meme.id).toBe('meme-1');
    expect(waiting.round?.selectedOptionId).toBeNull();

    startRound(adapter, 1, ROUND_STARTED_AT + 61_000);

    const playing = adapter.view(ROUND_STARTED_AT + 62_000 - SERVER_OFFSET);
    expect(playing.phase).toBe('playing');
    expect(playing.roundIndex).toBe(1);
    expect(playing.round?.elapsedMs).toBe(1_000);
  });

  it('ignores stale round messages and duplicate starts', () => {
    const adapter = newAdapter();
    startRound(adapter);
    adapter.answer('meme-0');

    // A repeated start for the same round keeps the submitted guess.
    startRound(adapter);
    expect(adapter.view(0).round?.selectedOptionId).toBe('meme-0');

    // A stale wait cannot rewind a round that is already playing.
    adapter.applyRoundWait({
      type: 'round-wait',
      roundIndex: 0,
      waitingPlayerIds: ['player-a'],
    });
    expect(adapter.view(0).phase).toBe('playing');

    // A stale start for an older round is ignored.
    startRound(adapter, 0);
    expect(adapter.view(0).roundIndex).toBe(0);
  });

  it('marks the run finished only when the server says so', () => {
    const adapter = newAdapter();
    startRound(adapter);
    adapter.answer('meme-0');
    revealRound(adapter, 0, 'meme-0', 'meme-0');

    adapter.applyRunEnd({
      type: 'run-end',
      leaderboard: [],
      lobby: {
        roomName: 'movie-night',
        phase: 'results',
        serverTime: 20_000,
        roundIndex: 1,
        members: [],
        leaderboard: [],
      },
    });

    const view = adapter.view(20_000);
    expect(view.phase).toBe('finished');
    expect(view.round).toBeNull();
  });
});

describe('DOM-free remote run module', () => {
  it('does not use the DOM or Date.now()', () => {
    const source = readFileSync(
      new URL('../src/multiplayer/run.ts', import.meta.url),
      'utf8',
    );

    expect(source).not.toMatch(/\b(document|window|localStorage|HTMLElement)\b/);
    expect(source).not.toMatch(/Date\.now\s*\(/);
  });
});
