import { describe, expect, it } from 'vitest';
import {
  DAILY_GUARD_OPERATION_SOFT_LIMIT,
  MAX_LIVE_ROOMS,
  ROOM_GUARD_LEASE_MS,
  decideGuard,
  emptyGuardState,
  isQuotaError,
  liveRoomCount,
  normalizeGuardState,
  releaseGuard,
  utcDayKey,
  type GuardState,
} from '../src/room/guardrails';

const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);

function fillRooms(now = NOW): GuardState {
  let state = emptyGuardState(now);

  for (let index = 0; index < MAX_LIVE_ROOMS; index += 1) {
    const decision = decideGuard(state, 'create', `room-${index}`, now);
    expect(decision.allowed).toBe(true);
    state = decision.state;
  }

  return state;
}

describe('room and join guard decisions', () => {
  it('allows rooms up to the cap, then refuses creates and joins', () => {
    const state = fillRooms();

    expect(liveRoomCount(state)).toBe(MAX_LIVE_ROOMS);

    expect(decideGuard(state, 'create', 'one-more', NOW)).toMatchObject({
      allowed: false,
      reason: 'room-cap',
    });
    expect(decideGuard(state, 'join', 'room-0', NOW)).toMatchObject({
      allowed: false,
      reason: 'room-cap',
    });
  });

  it('frees a slot when a room is released', () => {
    const atCap = fillRooms();
    const released = releaseGuard(atCap, 'room-0');

    expect(liveRoomCount(released)).toBe(MAX_LIVE_ROOMS - 1);
    expect(decideGuard(released, 'create', 'one-more', NOW).allowed).toBe(true);
  });

  it('refuses new create and join work once the daily soft budget is spent', () => {
    const state: GuardState = {
      ...emptyGuardState(NOW),
      operations: DAILY_GUARD_OPERATION_SOFT_LIMIT,
    };

    expect(decideGuard(state, 'create', 'new-room', NOW)).toMatchObject({
      allowed: false,
      reason: 'daily-budget',
    });
    expect(decideGuard(state, 'join', 'existing-room', NOW)).toMatchObject({
      allowed: false,
      reason: 'daily-budget',
    });
  });

  it('resets the daily budget and prunes stale leases at 00:00 UTC', () => {
    const stale: GuardState = {
      day: '2026-12-02',
      operations: 12,
      rooms: {
        'old-room': NOW - ROOM_GUARD_LEASE_MS - 1,
        'fresh-room': NOW - 1_000,
      },
    };

    const normalized = normalizeGuardState(stale, NOW);

    expect(normalized.day).toBe(utcDayKey(NOW));
    expect(normalized.operations).toBe(0);
    expect(normalized.rooms['old-room']).toBeUndefined();
    expect(normalized.rooms['fresh-room']).toBe(NOW - 1_000);

    expect(decideGuard(stale, 'create', 'after-reset', NOW)).toMatchObject({
      allowed: true,
      state: { operations: 1 },
    });
  });
});

describe('quota error detection', () => {
  it('recognizes common free-plan quota failures', () => {
    expect(isQuotaError(new Error('Daily request limit exceeded'))).toBe(true);
    expect(isQuotaError('Error 1027: Worker exceeded its daily limit')).toBe(
      true,
    );
    expect(isQuotaError({ code: 'quota_exceeded' })).toBe(true);
    expect(isQuotaError({ message: 'Too many requests' })).toBe(true);
  });

  it('does not treat ordinary failures as quota errors', () => {
    expect(isQuotaError(new Error('Socket closed'))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
    expect(isQuotaError(undefined)).toBe(false);
  });
});
