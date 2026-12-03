import { describe, expect, it } from 'vitest';
import {
  MULTIPLAYER_BUSY_MESSAGE,
  type ErrorMessage,
  type RoundStartMessage,
  type RunStartedMessage,
  type WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { Room, type RoomEnv } from '../src/room';
import { MAX_LIVE_ROOMS } from '../src/room/guardrails';
import type { RoomState } from '../src/room/state';

interface FakeSocket {
  attachment: Record<string, unknown> | null;
  sent: string[];
  closed: { code: number; reason: string } | null;
  deserializeAttachment(): unknown;
  serializeAttachment(value: unknown): void;
  send(data: string): void;
  close(code: number, reason: string): void;
}

function fakeSocket(roomName = 'friday-night'): FakeSocket {
  const socket: FakeSocket = {
    attachment: { roomName },
    sent: [],
    closed: null,
    deserializeAttachment: () => socket.attachment,
    serializeAttachment: (value) => {
      socket.attachment = value as Record<string, unknown>;
    },
    send: (data) => {
      socket.sent.push(data);
    },
    close: (code, reason) => {
      socket.closed = { code, reason };
    },
  };

  return socket;
}

function fakeContext() {
  let stored: RoomState | null = null;
  let ready: Promise<void> = Promise.resolve();
  const sockets: FakeSocket[] = [];

  const ctx = {
    storage: {
      get: async () => stored,
      put: async (_key: string, value: RoomState) => {
        stored = value;
      },
      deleteAll: async () => {
        stored = null;
      },
      setAlarm: async () => {},
      deleteAlarm: async () => {},
    },
    blockConcurrencyWhile: (callback: () => Promise<void>) => {
      ready = callback();
      return ready;
    },
    getWebSockets: () => sockets as unknown as WebSocket[],
    acceptWebSocket: () => {},
  };

  return {
    ctx: ctx as unknown as DurableObjectState,
    sockets,
    waitReady: () => ready,
    getStored: () => stored,
  };
}

interface RegistryCall {
  mode: 'create' | 'join';
  roomName: string;
}

function fakeRegistry() {
  const state = { liveRooms: 0, failOnGuard: false };
  const guardCalls: RegistryCall[] = [];

  function reply(body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  function readBody(init?: RequestInit): Record<string, unknown> {
    return JSON.parse(String(init?.body)) as Record<string, unknown>;
  }

  const namespace = {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (
        input: string | Request,
        init?: RequestInit,
      ): Promise<Response> => {
        const url = new URL(typeof input === 'string' ? input : input.url);

        if (url.pathname === '/guard') {
          const body = readBody(init);
          guardCalls.push({
            mode: body.mode as 'create' | 'join',
            roomName: String(body.roomName),
          });

          if (state.failOnGuard) {
            throw new Error('Durable Object daily request limit exceeded');
          }

          if (state.liveRooms >= MAX_LIVE_ROOMS) {
            return reply({ allowed: false, reason: 'room-cap' });
          }

          if (body.mode === 'create') {
            state.liveRooms += 1;
          }

          return reply({ allowed: true });
        }

        if (url.pathname === '/release') {
          state.liveRooms = Math.max(0, state.liveRooms - 1);
          return reply({ ok: true });
        }

        return reply({ error: 'Not found.' });
      },
    }),
  } as unknown as DurableObjectNamespace;

  return {
    env: { REGISTRY: namespace } satisfies RoomEnv,
    state,
    guardCalls,
  };
}

function messagesOfType<T>(socket: FakeSocket, type: string): T[] {
  return socket.sent
    .map((raw) => JSON.parse(raw) as { type: string })
    .filter((message) => message.type === type) as T[];
}

async function send(
  room: Room,
  socket: FakeSocket,
  message: Record<string, unknown>,
): Promise<void> {
  await room.webSocketMessage(
    socket as unknown as WebSocket,
    JSON.stringify(message),
  );
}

async function hello(
  room: Room,
  socket: FakeSocket,
  nickname: string,
  intent: 'create' | 'join',
): Promise<void> {
  await send(room, socket, { type: 'hello', nickname, intent });
}

async function startRun(
  room: Room,
  sockets: FakeSocket[],
): Promise<[FakeSocket, FakeSocket]> {
  const ada = fakeSocket();
  const bea = fakeSocket();
  sockets.push(ada, bea);
  await hello(room, ada, 'Ada', 'create');
  await hello(room, bea, 'Bea', 'join');
  await send(room, ada, { type: 'ready' });
  await send(room, bea, { type: 'ready' });

  return [ada, bea];
}

describe('Room free-plan guardrails', () => {
  it('refuses a new room at the cap with the busy message', async () => {
    const registry = fakeRegistry();
    registry.state.liveRooms = MAX_LIVE_ROOMS;

    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx, registry.env);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, 'Ada', 'create');

    expect(messagesOfType<WelcomeMessage>(ada, 'welcome')).toHaveLength(0);
    expect(messagesOfType<ErrorMessage>(ada, 'error')).toEqual([
      {
        type: 'error',
        code: 'quota-exhausted',
        message: MULTIPLAYER_BUSY_MESSAGE,
      },
    ]);
    expect(ada.closed).toEqual({ code: 4004, reason: 'quota-exhausted' });
  });

  it('refuses a new join at the cap with the same busy message', async () => {
    const registry = fakeRegistry();
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx, registry.env);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, 'Ada', 'create');
    expect(messagesOfType<WelcomeMessage>(ada, 'welcome')).toHaveLength(1);

    registry.state.liveRooms = MAX_LIVE_ROOMS;

    const bea = fakeSocket();
    sockets.push(bea);
    await hello(room, bea, 'Bea', 'join');

    expect(messagesOfType<WelcomeMessage>(bea, 'welcome')).toHaveLength(0);
    expect(messagesOfType<ErrorMessage>(bea, 'error')).toEqual([
      {
        type: 'error',
        code: 'quota-exhausted',
        message: MULTIPLAYER_BUSY_MESSAGE,
      },
    ]);
  });

  it('turns a simulated quota failure on create into the same busy path', async () => {
    const registry = fakeRegistry();
    registry.state.failOnGuard = true;

    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx, registry.env);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, 'Ada', 'create');

    expect(messagesOfType<WelcomeMessage>(ada, 'welcome')).toHaveLength(0);
    expect(messagesOfType<ErrorMessage>(ada, 'error')).toEqual([
      {
        type: 'error',
        code: 'quota-exhausted',
        message: MULTIPLAYER_BUSY_MESSAGE,
      },
    ]);
    expect(ada.closed).toEqual({ code: 4004, reason: 'quota-exhausted' });
  });

  it('does not cancel an in-progress room when the cap is reached', async () => {
    const registry = fakeRegistry();
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx, registry.env);
    await waitReady();

    const [ada, bea] = await startRun(room, sockets);
    expect(messagesOfType<RunStartedMessage>(ada, 'run-started')).toHaveLength(
      1,
    );
    expect(messagesOfType<RunStartedMessage>(bea, 'run-started')).toHaveLength(
      1,
    );

    const guardCallsBefore = registry.guardCalls.length;
    registry.state.liveRooms = MAX_LIVE_ROOMS;

    await send(room, ada, { type: 'clip-ready', roundIndex: 0 });
    await send(room, bea, { type: 'clip-ready', roundIndex: 0 });

    expect(messagesOfType<RoundStartMessage>(ada, 'round-start')).toHaveLength(
      1,
    );
    expect(messagesOfType<RoundStartMessage>(bea, 'round-start')).toHaveLength(
      1,
    );
    expect(registry.guardCalls).toHaveLength(guardCallsBefore);
  });

  it('releases the room slot when the last connection closes', async () => {
    const registry = fakeRegistry();
    const { ctx, sockets, waitReady, getStored } = fakeContext();
    const room = new Room(ctx, registry.env);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, 'Ada', 'create');
    expect(registry.state.liveRooms).toBe(1);

    sockets.splice(sockets.indexOf(ada), 1);
    await room.webSocketClose(ada as unknown as WebSocket, 1000, 'Left', true);

    expect(getStored()).toBeNull();
    expect(registry.state.liveRooms).toBe(0);
  });
});
