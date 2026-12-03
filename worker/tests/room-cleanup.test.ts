import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  RoundStartMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { Room } from '../src/room';
import { CLIP_WAIT_TIMEOUT_MS } from '../src/room/round';
import { ROOM_ABANDONED_TIMEOUT_MS, type RoomState } from '../src/room/state';

const BASE_TIME = Date.UTC(2026, 0, 1, 12, 0, 0);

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
  let alarmAt: number | null = null;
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
      setAlarm: async (at: number) => {
        alarmAt = at;
      },
      getAlarm: async () => alarmAt,
      deleteAlarm: async () => {
        alarmAt = null;
      },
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
    getAlarm: () => alarmAt,
  };
}

function messagesOfType<T>(socket: FakeSocket, type: string): T[] {
  return socket.sent
    .map((raw) => JSON.parse(raw) as { type: string })
    .filter((message) => message.type === type) as T[];
}

function latestOfType<T>(socket: FakeSocket, type: string): T | undefined {
  return messagesOfType<T>(socket, type).at(-1);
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

function advance(ms: number): void {
  vi.setSystemTime(Date.now() + ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(BASE_TIME);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Room deletion when everyone leaves', () => {
  it('clears storage and alarms on the last close, then frees the name', async () => {
    const { ctx, sockets, waitReady, getStored, getAlarm } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, 'Ada', 'create');

    expect(getStored()).not.toBeNull();
    expect(getAlarm()).toBe(BASE_TIME + ROOM_ABANDONED_TIMEOUT_MS);

    sockets.splice(sockets.indexOf(ada), 1);
    await room.webSocketClose(ada as unknown as WebSocket, 1000, 'Left', true);

    expect(getStored()).toBeNull();
    expect(getAlarm()).toBeNull();

    const again = fakeSocket();
    sockets.push(again);
    await hello(room, again, 'Bea', 'create');

    expect(messagesOfType<WelcomeMessage>(again, 'welcome')).toHaveLength(1);
    expect(getStored()?.roomName).toBe('friday-night');
  });

  it('keeps the room while another joined connection remains', async () => {
    const { ctx, sockets, waitReady, getStored } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const ada = fakeSocket();
    const bea = fakeSocket();
    sockets.push(ada, bea);
    await hello(room, ada, 'Ada', 'create');
    await hello(room, bea, 'Bea', 'join');

    sockets.splice(sockets.indexOf(bea), 1);
    await room.webSocketClose(bea as unknown as WebSocket, 1000, 'Left', true);

    expect(getStored()).not.toBeNull();
  });
});

describe('Abandoned-room cleanup alarm', () => {
  it('deletes state and closes sockets after a silent timeout', async () => {
    const { ctx, sockets, waitReady, getStored, getAlarm } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, 'Ada', 'create');

    advance(ROOM_ABANDONED_TIMEOUT_MS - 1);
    await room.alarm();

    expect(getStored()).not.toBeNull();
    expect(getAlarm()).toBe(BASE_TIME + ROOM_ABANDONED_TIMEOUT_MS);

    advance(2);
    await room.alarm();

    expect(getStored()).toBeNull();
    expect(getAlarm()).toBeNull();
    expect(ada.closed).toEqual({ code: 4008, reason: 'Room abandoned' });
  });

  it('restarts the deadline after activity', async () => {
    const { ctx, sockets, waitReady, getStored } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, 'Ada', 'create');

    advance(20 * 60 * 1000);
    await send(room, ada, { type: 'ready' });
    advance(20 * 60 * 1000);
    await room.alarm();

    expect(getStored()).not.toBeNull();

    advance(10 * 60 * 1000 + 1);
    await room.alarm();

    expect(getStored()).toBeNull();
  });

  it('still starts the round when the clip wait times out', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const ada = fakeSocket();
    const bea = fakeSocket();
    sockets.push(ada, bea);
    await hello(room, ada, 'Ada', 'create');
    await hello(room, bea, 'Bea', 'join');
    await send(room, ada, { type: 'ready' });
    await send(room, bea, { type: 'ready' });

    advance(CLIP_WAIT_TIMEOUT_MS);
    await room.alarm();

    expect(latestOfType<RoundStartMessage>(ada, 'round-start')).toEqual({
      type: 'round-start',
      roundIndex: 0,
      roundStartedAt: BASE_TIME + CLIP_WAIT_TIMEOUT_MS,
    });
  });
});
