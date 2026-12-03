import { describe, expect, it } from 'vitest';
import { RemoteRunAdapter } from '../src/multiplayer/run';
import type { RunPlan } from '../src/multiplayer/protocol';
import type { Meme } from '../src/types';
import {
  remoteGameSnapshot,
  renderMultiplayerRoundScreen,
  renderMultiplayerRoundWait,
  renderMultiplayerRunComplete,
} from '../src/ui/multiplayerRound';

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
  seed: '999',
  rounds: [
    {
      memeId: 'meme-0',
      options: [
        { id: 'meme-1', name: 'Meme 1' },
        { id: 'meme-0', name: 'Meme 0' },
        { id: 'meme-2', name: 'Meme 2' },
        { id: 'meme-3', name: 'Meme 3' },
      ],
    },
  ],
};

function adapter(playerId = 'player-a'): RemoteRunAdapter {
  return new RemoteRunAdapter({
    plan,
    memes,
    localPlayerId: playerId,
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

function reveal(remote: RemoteRunAdapter, correct: boolean): void {
  remote.applyRoundReveal({
    type: 'round-reveal',
    roundIndex: 0,
    correctOptionId: 'meme-0',
    firstCorrectPlayerId: correct ? 'player-a' : null,
    results: [
      {
        playerId: 'player-a',
        optionId: correct ? 'meme-0' : 'meme-1',
        correct,
        score: correct ? 750 : 0,
        elapsedMs: 2_500,
      },
    ],
    leaderboard: [],
  });
}

describe('multiplayer round screen', () => {
  it('keeps the load wait off the playable round screen', () => {
    const remote = adapter();
    const html = renderMultiplayerRoundWait(remote.view(0), null);

    expect(html).toContain('Round 1 is loading');
    expect(html).toContain('data-action="play-solo"');
    expect(html).not.toContain('class="answers"');
    expect(html).not.toContain('data-action="answer"');
  });

  it('renders the official option order from the run plan', () => {
    const remote = adapter();
    const html = renderMultiplayerRoundScreen(remote.view(0), {
      mediaError: null,
      canAnswer: true,
      spectator: false,
    });
    const names = [...html.matchAll(/class="answer__name">([^<]+)</g)].map(
      (match) => match[1],
    );

    expect(names).toEqual(['Meme 1', 'Meme 0', 'Meme 2', 'Meme 3']);
    expect(html).toContain('Waiting for players…');
    expect(html).toContain('disabled');
  });

  it('reuses the solo stage and keeps answers locked after a guess', () => {
    const remote = adapter();
    start(remote);

    const before = renderMultiplayerRoundScreen(remote.view(1_000), {
      mediaError: null,
      canAnswer: true,
      spectator: false,
    });

    expect(before).toContain('Time left');
    expect(before).not.toContain('data-action="next"');

    remote.answer('meme-0');

    const after = renderMultiplayerRoundScreen(remote.view(2_000), {
      mediaError: null,
      canAnswer: true,
      spectator: false,
    });

    expect(after).toContain('Locked in');
    expect(after).toContain('data-media-stage');
    expect(after).toContain('class="answers"');
    expect(after.match(/disabled/g)).toHaveLength(4);
    expect(after).not.toContain('data-action="next"');
    expect(after).not.toContain('data-action="skip');
  });

  it('puts the official reveal overlay inside the meme stage', () => {
    const remote = adapter();
    start(remote);
    remote.answer('meme-0');
    reveal(remote, true);

    const html = renderMultiplayerRoundScreen(remote.view(2_500), {
      mediaError: null,
      canAnswer: true,
      spectator: false,
    });
    const stageIndex = html.indexOf('data-media-stage');
    const overlayIndex = html.indexOf('class="reveal-overlay');

    expect(stageIndex).toBeGreaterThan(-1);
    expect(overlayIndex).toBeGreaterThan(stageIndex);
    expect(html).toContain('Correct! +750 points');
    expect(html).toContain('The answer was <strong>Meme 0</strong>.');
    expect(html).toContain('The room starts the following round automatically.');
    expect(html).not.toContain('data-action="advance"');
    expect(html).not.toContain('data-action="next"');
    expect(html).not.toMatch(/>\s*(Skip|Next)[^<]*</i);
  });

  it('shows cumulative totals and the first correct in the reveal overlay', () => {
    const remote = adapter();
    start(remote);
    remote.answer('meme-0');
    remote.applyRoundReveal({
      type: 'round-reveal',
      roundIndex: 0,
      correctOptionId: 'meme-0',
      firstCorrectPlayerId: 'player-a',
      results: [
        {
          playerId: 'player-a',
          optionId: 'meme-0',
          correct: true,
          score: 750,
          elapsedMs: 2_500,
        },
      ],
      leaderboard: [
        {
          playerId: 'player-a',
          nickname: 'Ada',
          score: 750,
          correctCount: 1,
          joinedAt: 1,
        },
        {
          playerId: 'player-b',
          nickname: 'Bea',
          score: 500,
          correctCount: 1,
          joinedAt: 2,
        },
      ],
    });

    const html = renderMultiplayerRoundScreen(remote.view(2_500), {
      mediaError: null,
      canAnswer: true,
      spectator: false,
      localPlayerId: 'player-a',
    });
    const stageIndex = html.indexOf('data-media-stage');
    const tableIndex = html.indexOf('data-leaderboard');
    const answersIndex = html.indexOf('class="answers"');

    expect(tableIndex).toBeGreaterThan(stageIndex);
    expect(tableIndex).toBeLessThan(answersIndex);
    expect(html).toContain('First correct: <strong>Ada</strong>');
    expect(html).toContain('data-leaderboard');
    expect(html).toContain('Leaderboard');
    expect(html.match(/<li class="mp-table__row/g)).toHaveLength(2);
    expect(html.indexOf('Ada')).toBeLessThan(html.indexOf('Bea'));
    expect(html).toContain('750');
    expect(html).toContain('500');
    expect(html).toContain('mp-table__row--you');
    expect(html).not.toMatch(/>\s*(Skip|Next)[^<]*</i);
  });

  it('shows the clip to a spectator with every answer locked', () => {
    const remote = adapter('spectator-a');
    start(remote);

    const html = renderMultiplayerRoundScreen(remote.view(2_000), {
      mediaError: null,
      canAnswer: false,
      spectator: true,
    });

    expect(html).toContain('data-media-stage');
    expect(html).toContain('class="answers"');
    expect(html.match(/disabled/g)).toHaveLength(4);
    expect(html).toContain('Time left');
    expect(html).toContain('role="status"');
    expect(html).toContain('Watching');
    expect(html).toContain('You can join the next game.');
  });

  it('keeps the watching badge out of a seated player\'s round', () => {
    const remote = adapter();
    start(remote);

    const playing = renderMultiplayerRoundScreen(remote.view(2_000), {
      mediaError: null,
      canAnswer: true,
      spectator: false,
    });
    expect(playing).not.toContain('mp-watch');
    expect(playing).not.toContain('You can join the next game.');

    remote.answer('meme-0');
    reveal(remote, true);

    const revealed = renderMultiplayerRoundScreen(remote.view(2_500), {
      mediaError: null,
      canAnswer: true,
      spectator: false,
    });
    expect(revealed).not.toContain('mp-watch');
    expect(revealed).not.toContain('You can join the next game.');
  });

  it('shows the table to a spectator without giving them a result', () => {
    const remote = adapter('spectator-a');
    start(remote);
    remote.applyRoundReveal({
      type: 'round-reveal',
      roundIndex: 0,
      correctOptionId: 'meme-0',
      firstCorrectPlayerId: 'player-a',
      results: [],
      leaderboard: [
        {
          playerId: 'player-a',
          nickname: 'Ada',
          score: 750,
          correctCount: 1,
          joinedAt: 1,
        },
      ],
    });

    const html = renderMultiplayerRoundScreen(remote.view(2_500), {
      mediaError: null,
      canAnswer: false,
      spectator: true,
    });

    expect(html).toContain('Round over');
    expect(html).toContain('data-leaderboard');
    expect(html).toContain('Ada');
    expect(html.match(/disabled/g)).toHaveLength(4);
    expect(html).toContain('Watching');
    expect(html).toContain('You can join the next game.');
  });

  it('does not claim a right or wrong answer for a spectator', () => {
    const remote = adapter('spectator-a');
    start(remote);
    reveal(remote, false);

    const html = renderMultiplayerRoundScreen(remote.view(2_500), {
      mediaError: null,
      canAnswer: false,
      spectator: true,
    });

    expect(html).toContain('Round over');
    expect(html).toContain('The answer was <strong>Meme 0</strong>.');
  });

  it('maps official reveal data into the shared snapshot', () => {
    const remote = adapter();
    start(remote);
    reveal(remote, true);

    const snapshot = remoteGameSnapshot(remote.view(2_500), null);

    expect(snapshot.state).toBe('reveal');
    expect(snapshot.round?.correct).toBe(true);
    expect(snapshot.round?.score).toBe(750);
    expect(snapshot.roundNumber).toBe(1);
  });

  it('renders a simple completed-run screen without a leaderboard table', () => {
    const remote = adapter();
    start(remote);
    remote.applyRunEnd({
      type: 'run-end',
      leaderboard: [],
      lobby: {
        roomName: 'movie-night',
        phase: 'results',
        serverTime: 9_000,
        roundIndex: 0,
        members: [],
        leaderboard: [],
      },
    });

    const html = renderMultiplayerRunComplete(remote.view(9_000));

    expect(html).toContain('Run complete');
    expect(html).toContain('The round is finished.');
    expect(html).toContain('data-action="play-solo"');
    expect(html).not.toContain('data-leaderboard');
  });

  it('renders the final ranking from the server leaderboard', () => {
    const remote = adapter();
    start(remote);
    remote.applyRunEnd({
      type: 'run-end',
      leaderboard: [
        {
          playerId: 'player-a',
          nickname: 'Ada',
          score: 1_500,
          correctCount: 2,
          joinedAt: 1,
        },
        {
          playerId: 'player-b',
          nickname: 'Bea',
          score: 750,
          correctCount: 1,
          joinedAt: 2,
        },
      ],
      lobby: {
        roomName: 'movie-night',
        phase: 'results',
        serverTime: 9_000,
        roundIndex: 11,
        members: [],
        leaderboard: [],
      },
    });

    const html = renderMultiplayerRunComplete(remote.view(9_000), {
      localPlayerId: 'player-a',
    });

    expect(html).toContain('Final results');
    expect(html).toContain('Run complete');
    expect(html).toContain('The round is finished.');
    expect(html).toContain('Final ranking');
    expect(html).toContain('data-leaderboard');
    expect(html.match(/<li class="mp-table__row/g)).toHaveLength(2);
    expect(html.indexOf('Ada')).toBeLessThan(html.indexOf('Bea'));
    expect(html).toContain('1,500');
    expect(html).toContain('750');
    expect(html).toContain('mp-table__row--you');
    expect(html).not.toMatch(/>\s*(Skip|Next)[^<]*</i);
  });

  it('offers ready-up on the results screen for a seated player', () => {
    const remote = adapter();
    start(remote);
    remote.applyRunEnd({
      type: 'run-end',
      leaderboard: [
        {
          playerId: 'player-a',
          nickname: 'Ada',
          score: 1_500,
          correctCount: 2,
          joinedAt: 1,
        },
        {
          playerId: 'player-b',
          nickname: 'Bea',
          score: 750,
          correctCount: 1,
          joinedAt: 2,
        },
      ],
      lobby: {
        roomName: 'movie-night',
        phase: 'results',
        serverTime: 9_000,
        roundIndex: 11,
        members: [
          {
            playerId: 'player-a',
            nickname: 'Ada',
            role: 'seated',
            ready: false,
            connected: true,
          },
          {
            playerId: 'player-b',
            nickname: 'Bea',
            role: 'seated',
            ready: true,
            connected: true,
          },
        ],
        leaderboard: [],
      },
    });

    const html = renderMultiplayerRunComplete(remote.view(9_000), {
      localPlayerId: 'player-a',
      localRole: 'seated',
      members: [
        {
          playerId: 'player-a',
          nickname: 'Ada',
          role: 'seated',
          ready: false,
          connected: true,
        },
        {
          playerId: 'player-b',
          nickname: 'Bea',
          role: 'seated',
          ready: true,
          connected: true,
        },
      ],
    });

    expect(html).toContain('data-action="toggle-ready"');
    expect(html).toContain("I'm ready");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('1 of 2 ready. Waiting for Ada.');
    expect(html).toContain('data-action="play-solo"');
    expect(html).not.toMatch(/>\s*Start[^<]*</);
  });

  it('shows the ready state and keeps spectators out of ready-up', () => {
    const members = [
      {
        playerId: 'player-a',
        nickname: 'Ada',
        role: 'seated' as const,
        ready: true,
        connected: true,
      },
      {
        playerId: 'player-b',
        nickname: 'Bea',
        role: 'seated' as const,
        ready: true,
        connected: true,
      },
    ];
    const remote = adapter();
    start(remote);
    remote.applyRunEnd({
      type: 'run-end',
      leaderboard: [],
      lobby: {
        roomName: 'movie-night',
        phase: 'results',
        serverTime: 9_000,
        roundIndex: 11,
        members,
        leaderboard: [],
      },
    });

    const ready = renderMultiplayerRunComplete(remote.view(9_000), {
      localPlayerId: 'player-a',
      localRole: 'seated',
      members,
    });
    expect(ready).toContain('Everyone is ready. Starting a fresh run…');
    expect(ready).toContain('aria-pressed="true"');

    const spectator = renderMultiplayerRunComplete(remote.view(9_000), {
      localPlayerId: 'player-c',
      localRole: 'spectator',
      members: [
        ...members,
        {
          playerId: 'player-c',
          nickname: 'Cyd',
          role: 'spectator',
          ready: false,
          connected: true,
        },
      ],
    });
    expect(spectator).toContain(
      'You are watching. Seated players can ready up for a rematch.',
    );
    expect(spectator).not.toContain('data-action="toggle-ready"');
  });
});
