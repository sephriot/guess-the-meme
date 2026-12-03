import { describe, expect, it } from 'vitest';
import { normalizeRoomName } from '../src/room/name';
import {
  buildLobbyMessage,
  buildRoomSnapshot,
  clearReadyFlags,
  decideAbandonedCleanup,
  decideCloseCleanup,
  decideCreate,
  decideJoin,
  isRematchLobby,
  isRoomAbandoned,
  isRoomFull,
  MAX_SEATED_PLAYERS,
  normalizeNickname,
  roomCleanupDeadline,
  roomIsActive,
  roomPhase,
  ROOM_ABANDONED_TIMEOUT_MS,
  runIsInProgress,
  seatedCount,
  SOCKET_ACTION_LIMIT,
  SOCKET_ACTION_WINDOW_MS,
  takeSocketAction,
  touchRoom,
  type RoomMember,
  type RoomState,
  type ResumeTicket,
} from '../src/room/state';

const NOW = 1_700_000_000_000;

function member(index: number, nickname = `Player ${index}`): RoomMember {
  return {
    playerId: `player-${index}`,
    nickname,
    role: 'seated',
    ready: false,
    connected: true,
  };
}

function createFreeRoom(roomName: string): RoomState {
  const decision = decideCreate(null, 0, roomName, NOW);
  if (!decision.ok) {
    throw new Error(`Expected create to succeed, got ${decision.code}`);
  }

  return decision.state;
}

describe('room create and join decisions', () => {
  it('creates a room on a free name', () => {
    expect(decideCreate(null, 0, 'friday-night', NOW)).toEqual({
      ok: true,
      state: { roomName: 'friday-night', createdAt: NOW },
    });
  });

  it('fails the second create while the room is active', () => {
    const state = createFreeRoom('friday-night');

    expect(decideCreate(state, 1, 'friday-night', NOW + 1)).toEqual({
      ok: false,
      code: 'room-exists',
    });
  });

  it('fails a create with different case and spacing on the same room', () => {
    const first = normalizeRoomName('  Friday  Night ');
    const second = normalizeRoomName(' friday night ');

    expect(first).toBe('friday-night');
    expect(second).toBe(first);

    const state = createFreeRoom(first as string);

    expect(decideCreate(state, 1, second as string, NOW + 1)).toEqual({
      ok: false,
      code: 'room-exists',
    });
  });

  it('fails to join a name that has no active room', () => {
    expect(decideJoin(null, 0)).toEqual({
      ok: false,
      code: 'room-not-found',
    });
  });

  it('does not treat stored state without connections as an active room', () => {
    const state: RoomState = { roomName: 'friday-night', createdAt: NOW };

    expect(roomIsActive(state, 0)).toBe(false);
    expect(decideJoin(state, 0)).toEqual({
      ok: false,
      code: 'room-not-found',
    });
  });

  it('joins a room after it was created', () => {
    const state = createFreeRoom('friday-night');

    expect(decideJoin(state, 1)).toEqual({ ok: true, state });
  });

  it('lets a closed room name be created again', () => {
    const stale: RoomState = { roomName: 'friday-night', createdAt: NOW };
    const decision = decideCreate(stale, 0, 'friday-night', NOW + 10);

    expect(decision).toEqual({
      ok: true,
      state: { roomName: 'friday-night', createdAt: NOW + 10 },
    });
  });

  it('reports delete when the last connection closes', () => {
    const stale = createFreeRoom('friday-night');

    expect(decideCloseCleanup(1)).toBe('keep');
    expect(decideCloseCleanup(0)).toBe('delete');
    expect(decideCreate(stale, 0, 'friday-night', NOW + 10)).toEqual({
      ok: true,
      state: { roomName: 'friday-night', createdAt: NOW + 10 },
    });
  });
});

describe('abandoned room cleanup', () => {
  it('deletes only after a full silent timeout', () => {
    const state = createFreeRoom('friday-night');

    expect(roomCleanupDeadline(state)).toBe(NOW + ROOM_ABANDONED_TIMEOUT_MS);
    expect(isRoomAbandoned(state, NOW + ROOM_ABANDONED_TIMEOUT_MS - 1)).toBe(
      false,
    );
    expect(decideAbandonedCleanup(state, NOW + ROOM_ABANDONED_TIMEOUT_MS)).toBe(
      'delete',
    );
  });

  it('restarts the deadline when activity is recorded', () => {
    const state = createFreeRoom('friday-night');
    const later = NOW + 10 * 60 * 1000;
    const touched = touchRoom(state, later);

    expect(touched.lastActivityAt).toBe(later);
    expect(roomCleanupDeadline(touched)).toBe(
      later + ROOM_ABANDONED_TIMEOUT_MS,
    );
    expect(isRoomAbandoned(touched, NOW + ROOM_ABANDONED_TIMEOUT_MS)).toBe(
      false,
    );
    expect(decideAbandonedCleanup(touched, later + ROOM_ABANDONED_TIMEOUT_MS)).toBe(
      'delete',
    );
  });
});

describe('socket action rate limit', () => {
  it('allows a light burst, rejects the next action, then resets', () => {
    let decision = takeSocketAction(undefined, NOW);

    expect(decision.allowed).toBe(true);

    for (let count = 1; count < SOCKET_ACTION_LIMIT; count += 1) {
      decision = takeSocketAction(decision.window, NOW);
      expect(decision.allowed).toBe(true);
    }

    expect(decision.window.count).toBe(SOCKET_ACTION_LIMIT);
    expect(takeSocketAction(decision.window, NOW).allowed).toBe(false);
    expect(
      takeSocketAction(decision.window, NOW + SOCKET_ACTION_WINDOW_MS).allowed,
    ).toBe(true);
  });
});

describe('normalizeNickname', () => {
  it('trims a nickname without changing its text', () => {
    expect(normalizeNickname('  Ada  ')).toBe('Ada');
    expect(normalizeNickname('  Player One  ')).toBe('Player One');
  });

  it('accepts 1 to 20 characters and rejects everything else', () => {
    expect(normalizeNickname('A')).toBe('A');
    expect(normalizeNickname('a'.repeat(20))).toBe('a'.repeat(20));
    expect(normalizeNickname('a'.repeat(21))).toBeNull();
    expect(normalizeNickname('   ')).toBeNull();
    expect(normalizeNickname('')).toBeNull();
    expect(normalizeNickname(42)).toBeNull();
    expect(normalizeNickname(undefined)).toBeNull();
  });

  it('does not filter nicknames', () => {
    expect(normalizeNickname('<b>Ada</b>')).toBe('<b>Ada</b>');
  });
});

describe('lobby membership', () => {
  it('shows two joined players in the lobby snapshot', () => {
    const state = createFreeRoom('friday-night');
    const members: RoomMember[] = [];

    expect(decideJoin(state, 1, members)).toEqual({ ok: true, state });
    members.push(member(1, 'Ada'));

    expect(decideJoin(state, 2, members)).toEqual({ ok: true, state });
    members.push(member(2, 'Bea'));

    const lobby = buildLobbyMessage('friday-night', members);

    expect(lobby.roomName).toBe('friday-night');
    expect(lobby.seatedPlayerIds).toEqual(['player-1', 'player-2']);
    expect(lobby.spectatorPlayerIds).toEqual([]);
    expect(lobby.members).toEqual([
      {
        playerId: 'player-1',
        nickname: 'Ada',
        role: 'seated',
        ready: false,
        connected: true,
      },
      {
        playerId: 'player-2',
        nickname: 'Bea',
        role: 'seated',
        ready: false,
        connected: true,
      },
    ]);

    const snapshot = buildRoomSnapshot('friday-night', members, NOW);
    expect(snapshot.phase).toBe('lobby');
    expect(snapshot.serverTime).toBe(NOW);
    expect(snapshot.members.map((entry) => entry.nickname)).toEqual([
      'Ada',
      'Bea',
    ]);
  });

  it('seats eight players and rejects the ninth join', () => {
    const state = createFreeRoom('friday-night');
    const members: RoomMember[] = [];

    for (let index = 1; index <= MAX_SEATED_PLAYERS; index += 1) {
      expect(decideJoin(state, index, members)).toEqual({ ok: true, state });
      members.push(member(index));
    }

    expect(seatedCount(members)).toBe(MAX_SEATED_PLAYERS);
    expect(isRoomFull(members)).toBe(true);
    expect(decideJoin(state, MAX_SEATED_PLAYERS + 1, members)).toEqual({
      ok: false,
      code: 'room-full',
    });
  });
});

describe('rematch lobby', () => {
  function ticket(index: number, ready: boolean): ResumeTicket {
    return {
      token: `token-${index}`,
      playerId: `player-${index}`,
      nickname: `Player ${index}`,
      role: 'seated',
      ready,
      joinedAt: NOW + index,
      expiresAt: NOW + 60_000,
    };
  }

  it('tracks an active run and the finished rematch lobby', () => {
    const state: RoomState = { roomName: 'friday-night', createdAt: NOW };

    expect(runIsInProgress(state)).toBe(false);
    expect(isRematchLobby(state)).toBe(false);
    expect(roomPhase(state)).toBe('lobby');

    const running: RoomState = { ...state, runStartedAt: NOW + 1 };
    expect(runIsInProgress(running)).toBe(true);
    expect(isRematchLobby(running)).toBe(false);
    expect(roomPhase(running)).toBe('loading');

    const finished: RoomState = { ...running, runEndedAt: NOW + 2 };
    expect(runIsInProgress(finished)).toBe(false);
    expect(isRematchLobby(finished)).toBe(true);
    expect(roomPhase(finished)).toBe('results');
  });

  it('clears every persisted ready flag without touching other fields', () => {
    const state: RoomState = {
      roomName: 'friday-night',
      createdAt: NOW,
      runStartedAt: NOW + 1,
      runEndedAt: NOW + 2,
      resumeTickets: [ticket(1, true), ticket(2, true), ticket(3, false)],
    };
    const cleared = clearReadyFlags(state);

    expect(cleared).not.toBe(state);
    expect(cleared.resumeTickets?.map((entry) => entry.ready)).toEqual([
      false,
      false,
      false,
    ]);
    expect(cleared.resumeTickets?.[0].token).toBe('token-1');
    expect(cleared.roomName).toBe('friday-night');
    expect(cleared.runEndedAt).toBe(NOW + 2);
  });

  it('leaves a state without ready tickets untouched', () => {
    const state: RoomState = {
      roomName: 'friday-night',
      createdAt: NOW,
      resumeTickets: [ticket(1, false)],
    };

    expect(clearReadyFlags(state)).toBe(state);
    expect(clearReadyFlags({ roomName: 'friday-night', createdAt: NOW })).toEqual(
      { roomName: 'friday-night', createdAt: NOW },
    );
  });
});
