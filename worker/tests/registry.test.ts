import { describe, expect, it } from 'vitest';
import type { GuardState } from '../src/room/guardrails';
import { MAX_LIVE_ROOMS } from '../src/room/guardrails';
import { RoomRegistry } from '../src/registry';

interface GuardReply {
  allowed?: boolean;
  reason?: string;
}

function fakeContext() {
  let stored: GuardState | null = null;
  let ready: Promise<void> = Promise.resolve();

  const ctx = {
    storage: {
      get: async () => stored,
      put: async (_key: string, value: GuardState) => {
        stored = value;
      },
    },
    blockConcurrencyWhile: (callback: () => Promise<void>) => {
      ready = callback();
      return ready;
    },
  };

  return {
    ctx: ctx as unknown as DurableObjectState,
    waitReady: () => ready,
    getStored: () => stored,
  };
}

function request(path: string, method = 'GET', body?: unknown): Request {
  return new Request(`https://room-registry${path}`, {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });
}

async function guard(
  registry: RoomRegistry,
  mode: 'create' | 'join',
  roomName: string,
): Promise<GuardReply> {
  const response = await registry.fetch(
    request('/guard', 'POST', { mode, roomName }),
  );

  return (await response.json()) as GuardReply;
}

async function release(
  registry: RoomRegistry,
  roomName: string,
): Promise<void> {
  await registry.fetch(request('/release', 'POST', { roomName }));
}

describe('RoomRegistry', () => {
  it('counts live rooms, refuses the cap, and frees a released slot', async () => {
    const { ctx, waitReady, getStored } = fakeContext();
    const registry = new RoomRegistry(ctx);
    await waitReady();

    for (let index = 0; index < MAX_LIVE_ROOMS; index += 1) {
      await expect(guard(registry, 'create', `room-${index}`)).resolves.toEqual({
        allowed: true,
      });
    }

    expect(getStored()?.rooms).toHaveProperty('room-0');
    await expect(guard(registry, 'create', 'one-more')).resolves.toEqual({
      allowed: false,
      reason: 'room-cap',
    });
    await expect(guard(registry, 'join', 'room-0')).resolves.toEqual({
      allowed: false,
      reason: 'room-cap',
    });

    await release(registry, 'room-0');
    await expect(guard(registry, 'create', 'one-more')).resolves.toEqual({
      allowed: true,
    });
  });

  it('reports its counters through the status endpoint', async () => {
    const { ctx, waitReady } = fakeContext();
    const registry = new RoomRegistry(ctx);
    await waitReady();

    await guard(registry, 'create', 'friday-night');

    const response = await registry.fetch(request('/status'));
    const body = (await response.json()) as {
      liveRooms: number;
      operations: number;
      maxLiveRooms: number;
    };

    expect(body.liveRooms).toBe(1);
    expect(body.operations).toBe(1);
    expect(body.maxLiveRooms).toBe(MAX_LIVE_ROOMS);
  });

  it('rejects malformed guard and release requests', async () => {
    const { ctx, waitReady } = fakeContext();
    const registry = new RoomRegistry(ctx);
    await waitReady();

    const invalidGuard = await registry.fetch(
      request('/guard', 'POST', { mode: 'other', roomName: 'friday-night' }),
    );
    const invalidRelease = await registry.fetch(
      request('/release', 'POST', { roomName: '' }),
    );

    expect(invalidGuard.status).toBe(400);
    expect(invalidRelease.status).toBe(400);
  });
});
