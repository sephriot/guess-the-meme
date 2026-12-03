import { describe, expect, it } from 'vitest';
import { normalizeRoomName } from '../src/room/name';
import {
  decideCreate,
  decideJoin,
  roomIsActive,
  type RoomState,
} from '../src/room/state';

const NOW = 1_700_000_000_000;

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
});
