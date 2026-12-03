import { describe, expect, it } from 'vitest';
import { canChangeReady, shouldStartRun } from '../src/room/ready';
import {
  MIN_SEATED_PLAYERS,
  roomPhase,
  type RoomMember,
  type RoomState,
} from '../src/room/state';

function member(
  index: number,
  overrides: Partial<RoomMember> = {},
): RoomMember {
  return {
    playerId: `player-${index}`,
    nickname: `Player ${index}`,
    role: 'seated',
    ready: false,
    connected: true,
    ...overrides,
  };
}

describe('shouldStartRun', () => {
  it('needs at least two seated players, even when everyone is ready', () => {
    expect(MIN_SEATED_PLAYERS).toBe(2);
    expect(shouldStartRun([])).toBe(false);
    expect(shouldStartRun([member(1, { ready: true })])).toBe(false);
  });

  it('waits until every seated player is ready', () => {
    expect(
      shouldStartRun([member(1, { ready: true }), member(2)]),
    ).toBe(false);
    expect(
      shouldStartRun([member(1), member(2, { ready: true })]),
    ).toBe(false);
    expect(
      shouldStartRun([
        member(1, { ready: true }),
        member(2, { ready: true }),
      ]),
    ).toBe(true);
  });

  it('ignores spectators, including a ready spectator', () => {
    expect(
      shouldStartRun([
        member(1, { ready: true }),
        member(2, { role: 'spectator', ready: true }),
      ]),
    ).toBe(false);

    expect(
      shouldStartRun([
        member(1, { ready: true }),
        member(2, { ready: true }),
        member(3, { role: 'spectator', ready: false }),
      ]),
    ).toBe(true);
  });
});

describe('canChangeReady', () => {
  it('allows seated players only', () => {
    expect(canChangeReady(member(1))).toBe(true);
    expect(canChangeReady(member(1, { role: 'spectator' }))).toBe(false);
  });
});

describe('roomPhase', () => {
  const lobby: RoomState = { roomName: 'friday-night', createdAt: 1 };

  it('stays in the lobby before the run starts', () => {
    expect(roomPhase(lobby)).toBe('lobby');
    expect(roomPhase(null)).toBe('lobby');
  });

  it('moves to the load phase once the run has started', () => {
    expect(roomPhase({ ...lobby, runStartedAt: 2 })).toBe('loading');
  });
});
