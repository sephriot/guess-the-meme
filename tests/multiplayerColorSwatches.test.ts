import { describe, expect, it } from 'vitest';
import {
  applyServerMessage,
  createMultiplayerState,
} from '../src/multiplayer/client';
import type { LobbyMember, RunPlan } from '../src/multiplayer/protocol';
import { RemoteRunAdapter } from '../src/multiplayer/run';
import { renderMultiplayerScreen } from '../src/multiplayer/screens';
import { renderMultiplayerRunComplete } from '../src/ui/multiplayerRound';
import type { Meme } from '../src/types';

const alice: LobbyMember = {
  playerId: 'player-a',
  nickname: 'Alice',
  role: 'seated',
  ready: true,
  connected: true,
  color: '#E69F00',
};

const bob: LobbyMember = {
  playerId: 'player-b',
  nickname: 'Bob',
  role: 'seated',
  ready: false,
  connected: true,
  color: '#56B4E9',
};

const memes: Meme[] = [
  {
    id: 'meme-0',
    name: 'Meme 0',
    aliases: [],
    tags: ['reaction'],
    difficulty: 'easy',
    sfw: true,
    media: { provider: 'giphy', giphyId: 'giphy-0' },
  },
];

const plan: RunPlan = {
  seed: '1',
  rounds: [
    {
      memeId: 'meme-0',
      options: [{ id: 'meme-0', name: 'Meme 0' }],
    },
  ],
};

describe('color swatches', () => {
  it('shows each lobby member color next to their nickname', () => {
    const state = applyServerMessage(
      createMultiplayerState({ nickname: 'Alice', roomInput: 'movie-night' }),
      {
        type: 'welcome',
        playerId: 'player-a',
        role: 'seated',
        resumeToken: 'token-a',
        snapshot: {
          roomName: 'movie-night',
          phase: 'lobby',
          serverTime: 1_000,
          roundIndex: 0,
          members: [alice, bob],
          leaderboard: [],
        },
      },
    );

    const html = renderMultiplayerScreen(state);

    expect(html.match(/color-swatch/g)).toHaveLength(2);
    expect(html).toContain('--swatch-color: #E69F00');
    expect(html).toContain('--swatch-color: #56B4E9');
    expect(html.indexOf('--swatch-color: #E69F00')).toBeLessThan(
      html.indexOf('Alice'),
    );
    expect(html.indexOf('--swatch-color: #56B4E9')).toBeLessThan(
      html.indexOf('Bob'),
    );
  });

  it('shows the same colors in the final leaderboard', () => {
    const remote = new RemoteRunAdapter({
      plan,
      memes,
      localPlayerId: 'player-a',
      serverOffsetMs: 0,
    });

    remote.applyRunEnd({
      type: 'run-end',
      leaderboard: [
        {
          playerId: 'player-a',
          nickname: 'Alice',
          score: 700,
          correctCount: 1,
          joinedAt: 1,
          color: '#E69F00',
        },
        {
          playerId: 'player-b',
          nickname: 'Bob',
          score: 0,
          correctCount: 0,
          joinedAt: 2,
          color: '#56B4E9',
        },
      ],
      lobby: {
        roomName: 'movie-night',
        phase: 'results',
        serverTime: 9_000,
        roundIndex: 0,
        members: [alice, bob],
        leaderboard: [],
      },
    });

    const html = renderMultiplayerRunComplete(remote.view(9_000), {
      localPlayerId: 'player-a',
    });

    expect(html.match(/color-swatch/g)).toHaveLength(2);
    expect(html).toContain('--swatch-color: #E69F00');
    expect(html).toContain('--swatch-color: #56B4E9');
  });
});
