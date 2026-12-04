import { describe, expect, it } from 'vitest';
import {
  applyConnectionLost,
  applyServerMessage,
  backToForm,
  beginConnecting,
  createMultiplayerState,
  errorCopy,
  lobbyStatusCopy,
  localMember,
  normalizeNickname,
  normalizeRoomName,
  parseServerMessage,
  readyToggleMessage,
  roomSocketUrl,
  validateForm,
  type MultiplayerState,
} from '../src/multiplayer/client';
import type {
  LobbyMember,
  ServerMessage,
} from '../src/multiplayer/protocol';

const alice: LobbyMember = {
  playerId: 'player-a',
  nickname: 'Alice',
  role: 'seated',
  ready: true,
  connected: true,
};

const bob: LobbyMember = {
  playerId: 'player-b',
  nickname: 'Bob',
  role: 'seated',
  ready: false,
  connected: true,
};

function lobbyState(): MultiplayerState {
  return applyServerMessage(
    createMultiplayerState({ nickname: 'Alice', roomInput: 'Movie Night' }),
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
        members: [alice],
        leaderboard: [],
      },
    },
  );
}

describe('room name and nickname rules', () => {
  it('normalizes names the same way as the room server', () => {
    expect(normalizeRoomName('  Movie Night  ')).toBe('movie-night');
    expect(normalizeRoomName('Game   Room')).toBe('game-room');
    expect(normalizeRoomName('room-42')).toBe('room-42');
  });

  it('rejects names outside 3-24 letters, numbers, or dashes', () => {
    expect(normalizeRoomName('ab')).toBeNull();
    expect(normalizeRoomName('has_underscore')).toBeNull();
    expect(normalizeRoomName('a'.repeat(25))).toBeNull();
    expect(normalizeRoomName('')).toBeNull();
  });

  it('trims nicknames and requires 1-20 characters', () => {
    expect(normalizeNickname('  Alice  ')).toBe('Alice');
    expect(normalizeNickname('   ')).toBeNull();
    expect(normalizeNickname('a'.repeat(21))).toBeNull();
  });
});

describe('form validation', () => {
  it('keeps the form open with a clear room name error', () => {
    const state = createMultiplayerState({
      nickname: 'Alice',
      roomInput: 'no',
    });
    const decision = beginConnecting(state);

    expect(decision.ok).toBe(false);
    expect(decision.state.view).toBe('form');
    expect(decision.state.formErrorKey).toBe('mp.form.roomError');
  });

  it('normalizes the room name and enters the connecting view', () => {
    const state = createMultiplayerState({
      nickname: ' Alice ',
      roomInput: ' Movie Night ',
    });
    const decision = beginConnecting(state);

    expect(decision.ok).toBe(true);
    expect(decision.state.view).toBe('connecting');
    expect(decision.state.nickname).toBe('Alice');
    expect(decision.state.roomName).toBe('movie-night');
  });

  it('reports a nickname error before a room name error', () => {
    const validation = validateForm(
      createMultiplayerState({ nickname: ' ', roomInput: 'no' }),
    );

    expect(validation.ok).toBe(false);
    expect(validation.formErrorKey).toBe('mp.form.nicknameError');
  });
});

describe('server error copy', () => {
  it('uses clear English messages for every room error', () => {
    expect(errorCopy('room-exists')).toBe(
      'That room already exists. Pick another name, or join the existing room.',
    );
    expect(errorCopy('room-not-found')).toBe(
      'Check the name, or ask your friend to create the room.',
    );
    expect(errorCopy('room-full')).toBe('Try another room, or play solo.');
    expect(errorCopy('invalid-name')).toBe(
      'Invalid room name (3–24 letters, numbers, or dashes).',
    );
    expect(errorCopy('quota-exhausted')).toBe(
      'Multiplayer is busy right now. Try again later, or play solo.',
    );
  });
});

describe('lobby state', () => {
  it('prefills join for a shared ?room= value', () => {
    const state = createMultiplayerState({ roomInput: 'movie-night' });

    expect(state.intent).toBe('join');
    expect(state.roomInput).toBe('movie-night');
  });

  it('stores the welcome snapshot and finds the local player', () => {
    const state = lobbyState();

    expect(state.view).toBe('lobby');
    expect(state.roomName).toBe('movie-night');
    expect(state.playerId).toBe('player-a');
    expect(state.resumeToken).toBe('token-a');
    expect(localMember(state)?.nickname).toBe('Alice');
  });

  it('updates ready states from a lobby message', () => {
    const state = applyServerMessage(lobbyState(), {
      type: 'lobby',
      roomName: 'movie-night',
      seatedPlayerIds: ['player-a', 'player-b'],
      spectatorPlayerIds: [],
      members: [alice, { ...bob, ready: true }],
    });

    expect(lobbyStatusCopy(state)).toBe(
      'Everyone is ready. Starting the game…',
    );
  });

  it('sends unready when the local player is already ready', () => {
    expect(readyToggleMessage(lobbyState())).toEqual({ type: 'unready' });
  });

  it('sends ready when the local player is not ready', () => {
    const state = applyServerMessage(lobbyState(), {
      type: 'lobby',
      roomName: 'movie-night',
      seatedPlayerIds: ['player-a'],
      spectatorPlayerIds: [],
      members: [{ ...alice, ready: false }],
    });

    expect(readyToggleMessage(state)).toEqual({ type: 'ready' });
  });

  it('does not ready up spectators', () => {
    const state = {
      ...lobbyState(),
      role: 'spectator' as const,
    };

    expect(readyToggleMessage(state)).toBeNull();
  });

  it('shows the run-started stub when the last ready arrives', () => {
    const state = applyServerMessage(lobbyState(), {
      type: 'run-started',
      startedAt: 2_000,
    });

    expect(state.view).toBe('run-started');
    expect(state.startedAt).toBe(2_000);
  });

  it('keeps the run-started view when a later lobby snapshot arrives', () => {
    const started = applyServerMessage(lobbyState(), {
      type: 'run-started',
      startedAt: 2_000,
    });
    const state = applyServerMessage(started, {
      type: 'lobby',
      roomName: 'movie-night',
      seatedPlayerIds: ['player-a', 'player-b'],
      spectatorPlayerIds: [],
      members: [alice, bob],
    });

    expect(state.view).toBe('run-started');
    expect(state.members).toHaveLength(2);
  });

  it('opens the rematch lobby from run-end and waits for a fresh ready', () => {
    const started = applyServerMessage(lobbyState(), {
      type: 'run-started',
      startedAt: 2_000,
    });
    const state = applyServerMessage(started, {
      type: 'run-end',
      leaderboard: [],
      lobby: {
        roomName: 'movie-night',
        phase: 'results',
        serverTime: 3_000,
        roundIndex: 11,
        members: [
          { ...alice, ready: false },
          { ...bob, ready: false },
        ],
        leaderboard: [],
      },
    });

    expect(state.view).toBe('run-started');
    expect(state.members.map((member) => member.ready)).toEqual([false, false]);
    expect(readyToggleMessage(state)).toEqual({ type: 'ready' });
  });

  it('moves to the error view with mapped English copy', () => {
    const state = applyServerMessage(lobbyState(), {
      type: 'error',
      code: 'room-not-found',
      message: 'No active room with that name.',
    });

    expect(state.view).toBe('error');
    expect(state.errorCode).toBe('room-not-found');
    expect(errorCopy(state.errorCode ?? 'bad-message')).toBe(
      'Check the name, or ask your friend to create the room.',
    );
  });

  it('falls back to the form without losing the room name', () => {
    const state = backToForm(lobbyState());

    expect(state.view).toBe('form');
    expect(state.roomInput).toBe('movie-night');
    expect(state.roomName).toBe('');
    expect(state.members).toHaveLength(0);
  });

  it('reports a lost connection as offline', () => {
    const state = applyConnectionLost(lobbyState());

    expect(state.view).toBe('offline');
  });
});

describe('room socket helpers', () => {
  it('builds the normalized room path', () => {
    expect(roomSocketUrl('https://example.test/', 'movie-night')).toBe(
      'https://example.test/room/movie-night',
    );
  });

  it('parses known server messages and ignores malformed frames', () => {
    const message: ServerMessage = {
      type: 'run-started',
      startedAt: 2_000,
    };

    expect(parseServerMessage(JSON.stringify(message))).toEqual(message);
    expect(parseServerMessage('not json')).toBeNull();
    expect(parseServerMessage(JSON.stringify({ type: 'unknown' }))).toBeNull();
    expect(parseServerMessage(JSON.stringify(null))).toBeNull();
  });
});
