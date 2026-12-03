import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUND_MS, ROUNDS_PER_GAME } from '../../src/config';
import type {
  RunEndMessage,
  RunPlanMessage,
  RunStartedMessage,
} from '../../src/multiplayer/protocol';
import { Room } from '../src/room';
import { REVEAL_PAUSE_MS } from '../src/room/round';
import type { RoomState } from '../src/room/state';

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

function advance(ms: number): void {
  vi.setSystemTime(Date.now() + ms);
}

async function joinPlayers(
  room: Room,
  sockets: FakeSocket[],
): Promise<[FakeSocket, FakeSocket]> {
  const ada = fakeSocket();
  const bea = fakeSocket();
  sockets.push(ada, bea);

  await send(room, ada, { type: 'hello', nickname: 'Ada', intent: 'create' });
  await send(room, bea, { type: 'hello', nickname: 'Bea', intent: 'join' });

  return [ada, bea];
}

/** Play a full run through the official timers, without submitting answers. */
async function playFirstRun(
  room: Room,
  ada: FakeSocket,
  bea: FakeSocket,
): Promise<void> {
  await send(room, ada, { type: 'ready' });
  await send(room, bea, { type: 'ready' });
  await send(room, ada, { type: 'clip-ready', roundIndex: 0 });
  await send(room, bea, { type: 'clip-ready', roundIndex: 0 });

  for (let index = 0; index < ROUNDS_PER_GAME; index += 1) {
    advance(ROUND_MS);
    await room.alarm();

    advance(REVEAL_PAUSE_MS);
    await room.alarm();

    if (index < ROUNDS_PER_GAME - 1) {
      await send(room, ada, { type: 'clip-ready', roundIndex: index + 1 });
      await send(room, bea, { type: 'clip-ready', roundIndex: index + 1 });
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(BASE_TIME);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Room rematch', () => {
  it('resets ready flags and starts a second run with a different seed', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets);
    await playFirstRun(room, ada, bea);

    const runEnd = latestOfType<RunEndMessage>(ada, 'run-end');
    expect(runEnd).toBeDefined();
    expect(runEnd?.lobby.phase).toBe('results');
    expect(runEnd?.lobby.members.map((member) => member.ready)).toEqual([
      false,
      false,
    ]);

    const firstPlan = messagesOfType<RunPlanMessage>(ada, 'run-plan')[0].plan;
    expect(messagesOfType<RunPlanMessage>(ada, 'run-plan')).toHaveLength(1);

    // One ready player is not enough: the rematch waits for every seated
    // player, exactly like the first start.
    await send(room, ada, { type: 'ready' });
    expect(messagesOfType<RunPlanMessage>(ada, 'run-plan')).toHaveLength(1);

    await send(room, ada, { type: 'unready' });
    await send(room, bea, { type: 'ready' });
    expect(messagesOfType<RunPlanMessage>(ada, 'run-plan')).toHaveLength(1);

    await send(room, ada, { type: 'ready' });

    const plans = messagesOfType<RunPlanMessage>(ada, 'run-plan');
    expect(plans).toHaveLength(2);
    expect(plans[1].plan.seed).not.toBe(firstPlan.seed);
    expect(plans[1].plan.rounds).toHaveLength(ROUNDS_PER_GAME);
    expect(messagesOfType<RunStartedMessage>(ada, 'run-started')).toHaveLength(
      2,
    );
    expect(messagesOfType<RunStartedMessage>(bea, 'run-started')).toHaveLength(
      2,
    );
  });
});
