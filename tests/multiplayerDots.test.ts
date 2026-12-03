import { describe, expect, it } from 'vitest';
import { RemoteRunAdapter } from '../src/multiplayer/run';
import type { LobbyMember, RunPlan } from '../src/multiplayer/protocol';
import type { Meme } from '../src/types';
import {
  dotLeftPercent,
  remoteGameSnapshot,
  renderMultiplayerRoundScreen,
} from '../src/ui/multiplayerRound';
import { renderRoundScreen } from '../src/ui/screens';

const memes: Meme[] = Array.from({ length: 5 }, (_, index) => ({
  id: `meme-${index}`,
  name: `Meme ${index}`,
  aliases: [],
  tags: ['reaction'],
  difficulty: 'easy',
  sfw: true,
  media: { provider: 'giphy', giphyId: `giphy-${index}` },
}));

const plan: RunPlan = {
  seed: '37',
  rounds: [
    {
      memeId: 'meme-0',
      options: [
        { id: 'meme-0', name: 'Meme 0' },
        { id: 'meme-1', name: 'Meme 1' },
        { id: 'meme-2', name: 'Meme 2' },
        { id: 'meme-3', name: 'Meme 3' },
      ],
    },
    {
      memeId: 'meme-1',
      options: [
        { id: 'meme-1', name: 'Meme 1' },
        { id: 'meme-2', name: 'Meme 2' },
        { id: 'meme-3', name: 'Meme 3' },
        { id: 'meme-4', name: 'Meme 4' },
      ],
    },
  ],
};

const members: LobbyMember[] = [
  {
    playerId: 'player-a',
    nickname: 'Ada',
    role: 'seated',
    ready: true,
    connected: true,
    color: '#E69F00',
  },
  {
    playerId: 'player-b',
    nickname: 'Bea',
    role: 'seated',
    ready: true,
    connected: true,
    color: '#56B4E9',
  },
];

function adapter(): RemoteRunAdapter {
  return new RemoteRunAdapter({
    plan,
    memes,
    localPlayerId: 'player-a',
    serverOffsetMs: 0,
  });
}

function start(remote: RemoteRunAdapter): void {
  remote.applyRoundStart({
    type: 'round-start',
    roundIndex: 0,
    roundStartedAt: 1_000,
  });
}

function render(remote: RemoteRunAdapter): string {
  return renderMultiplayerRoundScreen(remote.view(2_000), {
    mediaError: null,
    canAnswer: true,
    spectator: false,
    localPlayerId: 'player-a',
    members,
  });
}

describe('answer dots', () => {
  it('positions dots by elapsed time with player colors and answer outlines', () => {
    const remote = adapter();
    start(remote);

    remote.applyAnswerDot({
      type: 'answer-dot',
      roundIndex: 0,
      playerId: 'player-a',
      elapsedMs: 2_500,
      correct: true,
    });
    remote.applyAnswerDot({
      type: 'answer-dot',
      roundIndex: 0,
      playerId: 'player-b',
      elapsedMs: 5_000,
      correct: false,
    });

    const html = render(remote);

    expect(html).toContain('data-timer-dots');
    expect(html).toContain('left: 75%');
    expect(html).toContain('left: 50%');
    expect(html).toContain('--dot-color: #E69F00');
    expect(html).toContain('--dot-color: #56B4E9');
    expect(html).toContain('timer-dot--correct');
    expect(html).toContain('timer-dot--wrong');
    expect(html).toContain('timer-dot--local');
    expect(html.match(/timer-dot--local/g)).toHaveLength(1);
    expect(html).toContain('Ada answered correctly');
    expect(html).toContain('Bea answered incorrectly');
  });

  it('clamps a dot to the timer bar instead of overflowing it', () => {
    const remote = adapter();
    start(remote);

    remote.applyAnswerDot({
      type: 'answer-dot',
      roundIndex: 0,
      playerId: 'player-a',
      elapsedMs: 99_000,
      correct: true,
    });

    expect(render(remote)).toContain('left: 0%');
  });

  it('maps elapsed time onto the shrinking edge of the timer fill', () => {
    expect(dotLeftPercent(0)).toBe(100);
    expect(dotLeftPercent(2_500)).toBe(75);
    expect(dotLeftPercent(5_000)).toBe(50);
    expect(dotLeftPercent(10_000)).toBe(0);
    expect(dotLeftPercent(12_500)).toBe(0);
  });

  it('clears the dots when the next round starts', () => {
    const remote = adapter();
    start(remote);
    remote.applyAnswerDot({
      type: 'answer-dot',
      roundIndex: 0,
      playerId: 'player-a',
      elapsedMs: 2_500,
      correct: true,
    });

    expect(render(remote)).toContain('timer-dot');

    remote.applyRoundWait({
      type: 'round-wait',
      roundIndex: 1,
      waitingPlayerIds: ['player-a', 'player-b'],
    });

    const waiting = render(remote);
    expect(remote.view(2_000).answerDots).toEqual([]);
    expect(waiting).not.toContain('class="timer-dot');

    remote.applyRoundStart({
      type: 'round-start',
      roundIndex: 1,
      roundStartedAt: 10_000,
    });

    expect(render(remote)).not.toContain('class="timer-dot');
  });

  it('starts from the snapshot dots after a reconnect', () => {
    const remote = new RemoteRunAdapter({
      plan,
      memes,
      localPlayerId: 'player-a',
      serverOffsetMs: 0,
      initialRoundIndex: 0,
      initialAnswerDots: [
        { playerId: 'player-a', elapsedMs: 2_500, correct: true },
      ],
    });

    remote.applyRoundStart({
      type: 'round-start',
      roundIndex: 0,
      roundStartedAt: 1_000,
    });

    const html = render(remote);
    expect(remote.view(2_000).answerDots).toEqual([
      { playerId: 'player-a', elapsedMs: 2_500, correct: true },
    ]);
    expect(html).toContain('left: 75%');
    expect(html).toContain('timer-dot--correct');
  });

  it('keeps the solo timer free of a dot track', () => {
    const remote = adapter();
    start(remote);

    expect(render(remote)).toContain('timer-block--dots');

    const solo = renderRoundScreen(remoteGameSnapshot(remote.view(2_000), null));
    expect(solo).not.toContain('timer-dot');
    expect(solo).not.toContain('timer-block--dots');
  });
});
