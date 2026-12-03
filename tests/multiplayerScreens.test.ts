import { describe, expect, it } from 'vitest';
import {
  applyServerMessage,
  createMultiplayerState,
  type MultiplayerState,
} from '../src/multiplayer/client';
import { MULTIPLAYER_BUSY_MESSAGE } from '../src/multiplayer/protocol';
import { renderMultiplayerScreen } from '../src/multiplayer/screens';
import { renderStartScreen } from '../src/ui/screens';

const alice = {
  playerId: 'player-a',
  nickname: 'Alice',
  role: 'seated' as const,
  ready: true,
  connected: true,
};

const bob = {
  playerId: 'player-b',
  nickname: 'Bob',
  role: 'seated' as const,
  ready: false,
  connected: true,
};

function lobbyState(): MultiplayerState {
  return applyServerMessage(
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
}

describe('start screen multiplayer entry', () => {
  it('keeps solo play as the primary action', () => {
    const html = renderStartScreen();

    expect(html).toContain('data-action="play"');
    expect(html).toContain('data-action="open-multiplayer"');
    expect(html).toContain('Play with friends');
    expect(html.indexOf('data-action="play"')).toBeLessThan(
      html.indexOf('data-action="open-multiplayer"'),
    );
  });
});

describe('multiplayer form screen', () => {
  it('asks for a nickname and a room name with create and join modes', () => {
    const html = renderMultiplayerScreen(
      createMultiplayerState({ roomInput: 'movie-night' }),
    );

    expect(html).toContain('name="nickname"');
    expect(html).toContain('name="room"');
    expect(html).toContain('data-action="select-create"');
    expect(html).toContain('data-action="select-join"');
    expect(html).toContain('data-action="play-solo"');
    expect(html).toContain('value="movie-night"');
    expect(html).toContain(
      'Create a room and share its name or link with friends',
    );
  });

  it('shows the invalid room name error in English', () => {
    const state = createMultiplayerState({
      nickname: 'Alice',
      roomInput: 'no',
    });
    const html = renderMultiplayerScreen({
      ...state,
      formError: 'Invalid room name (3–24 letters, numbers, or dashes).',
    });

    expect(html).toContain(
      'Invalid room name (3–24 letters, numbers, or dashes).',
    );
  });
});

describe('lobby screen', () => {
  it('shows the room name, members, ready states, and a ready toggle', () => {
    const html = renderMultiplayerScreen(lobbyState());

    expect(html).toContain('movie-night');
    expect(html).toContain('data-action="copy-room"');
    expect(html).toContain('Alice');
    expect(html).toContain('Bob');
    expect(html).toContain('Ready');
    expect(html).toContain('Not ready');
    expect(html).toContain('data-action="toggle-ready"');
    expect(html).toContain('aria-pressed="true"');
  });

  it('explains how to invite and that the game starts when everyone is ready', () => {
    const html = renderMultiplayerScreen(lobbyState());

    expect(html).toContain(
      'Invite friends with the room name or share this page link.',
    );
    expect(html).toContain(
      'The game starts when everyone is ready (at least two players).',
    );
    expect(html).not.toContain('data-action="start');
    expect(html).not.toMatch(/>\s*Start[^<]*</);
  });

  it('shows copy feedback after the room name is copied', () => {
    const html = renderMultiplayerScreen(lobbyState(), {
      copyStatus: 'Copied!',
    });

    expect(html).toContain('Copied!');
  });
});

describe('multiplayer status screens', () => {
  it('shows the run-started stub', () => {
    const started = applyServerMessage(lobbyState(), {
      type: 'run-started',
      startedAt: 2_000,
    });
    const html = renderMultiplayerScreen(started);

    expect(html).toContain('Run started!');
    expect(html).toContain('data-action="play-solo"');
  });

  it('shows the server error and keeps a solo escape hatch', () => {
    const errorState = applyServerMessage(lobbyState(), {
      type: 'error',
      code: 'room-exists',
      message: 'A room with that name already exists.',
    });
    const html = renderMultiplayerScreen(errorState);

    expect(html).toContain('Room already exists');
    expect(html).toContain('Pick another name, or join the existing room.');
    expect(html).toContain('data-action="play-solo"');
  });

  it('shows a clear error for an unknown room name', () => {
    const errorState = applyServerMessage(lobbyState(), {
      type: 'error',
      code: 'room-not-found',
      message: 'No active room with that name.',
    });
    const html = renderMultiplayerScreen(errorState);

    expect(html).toContain('Room not found');
    expect(html).toContain(
      'Check the name, or ask your friend to create the room.',
    );
    expect(html).toContain('data-action="play-solo"');
  });

  it('shows an unreachable message with Play solo', () => {
    const offline = applyServerMessage(lobbyState(), {
      type: 'run-started',
      startedAt: 2_000,
    });
    const html = renderMultiplayerScreen({
      ...offline,
      view: 'offline',
    });

    expect(html).toContain("Can't reach the room server");
    expect(html).toContain('Play solo');
    expect(html).toContain('data-action="retry-connection"');
  });

  it('escapes nicknames and room names', () => {
    const state = lobbyState();
    const html = renderMultiplayerScreen({
      ...state,
      roomName: '<script>alert(1)</script>',
      members: [{ ...alice, nickname: '<b>Alice</b>' }],
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<b>Alice</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('multiplayer busy state', () => {
  it('shows the exact busy copy and keeps a working path back to solo', () => {
    const busy = applyServerMessage(lobbyState(), {
      type: 'error',
      code: 'quota-exhausted',
      message: 'The free daily limit is exhausted.',
    });
    const html = renderMultiplayerScreen(busy);

    expect(html).toContain('Multiplayer is busy');
    expect(html).toContain(MULTIPLAYER_BUSY_MESSAGE);
    expect(html).toContain('data-busy="true"');
    expect(html).toContain('data-action="retry-connection"');
    expect(html).toContain('data-action="play-solo"');
    expect(html).not.toContain('data-action="back-to-form"');
  });

  it('uses the same busy copy for a create or join failure', () => {
    const busy = applyServerMessage(
      createMultiplayerState({ nickname: 'Alice', roomInput: 'movie-night' }),
      {
        type: 'error',
        code: 'quota-exhausted',
        message: 'The free daily limit is exhausted.',
      },
    );
    const html = renderMultiplayerScreen(busy);

    expect(html).toContain(MULTIPLAYER_BUSY_MESSAGE);
    expect(html).toContain('data-action="play-solo"');
  });
});
