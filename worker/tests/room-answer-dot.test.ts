import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUND_MS } from '../../src/config';
import type {
  AnswerDotMessage,
  RunPlan,
  RunPlanMessage,
  RoundStartMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { Room } from '../src/room';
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

function firstWelcome(socket: FakeSocket): WelcomeMessage {
  return messagesOfType<WelcomeMessage>(socket, 'welcome')[0];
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
  resumeToken?: string,
): Promise<void> {
  await send(room, socket, {
    type: 'hello',
    nickname,
    intent,
    ...(resumeToken === undefined ? {} : { resumeToken }),
  });
}

async function joinSpectator(
  room: Room,
  sockets: FakeSocket[],
  nickname: string,
): Promise<FakeSocket> {
  const socket = fakeSocket();
  sockets.push(socket);
  await hello(room, socket, nickname, 'join');
  return socket;
}

async function startFirstRound(
  room: Room,
  sockets: FakeSocket[],
): Promise<{
  ada: FakeSocket;
  bea: FakeSocket;
  adaId: string;
  beaId: string;
  plan: RunPlan;
  start: RoundStartMessage;
}> {
  const ada = fakeSocket();
  const bea = fakeSocket();
  sockets.push(ada, bea);

  await hello(room, ada, 'Ada', 'create');
  await hello(room, bea, 'Bea', 'join');

  await send(room, ada, { type: 'ready' });
  await send(room, bea, { type: 'ready' });
  await send(room, ada, { type: 'clip-ready', roundIndex: 0 });
  await send(room, bea, { type: 'clip-ready', roundIndex: 0 });

  const start = latestOfType<RoundStartMessage>(ada, 'round-start');
  expect(start).toBeDefined();

  return {
    ada,
    bea,
    adaId: firstWelcome(ada).playerId,
    beaId: firstWelcome(bea).playerId,
    plan: messagesOfType<RunPlanMessage>(ada, 'run-plan')[0].plan,
    start: start as RoundStartMessage,
  };
}

async function disconnect(
  room: Room,
  sockets: FakeSocket[],
  socket: FakeSocket,
): Promise<void> {
  sockets.splice(sockets.indexOf(socket), 1);
  await room.webSocketClose(
    socket as unknown as WebSocket,
    1006,
    'Connection lost',
    false,
  );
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

describe('Answer dots', () => {
  it('broadcasts one option-free dot per accepted answer to everyone', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, plan } = await startFirstRound(room, sockets);
    const cyd = await joinSpectator(room, sockets, 'Cyd');
    const correctId = plan.rounds[0].memeId;

    advance(1_000);
    await send(room, ada, { type: 'answer', optionId: correctId });

    for (const socket of [ada, bea, cyd]) {
      const dots = messagesOfType<AnswerDotMessage>(socket, 'answer-dot');
      expect(dots).toHaveLength(1);
      expect(dots[0]).toEqual({
        type: 'answer-dot',
        roundIndex: 0,
        playerId: adaId,
        elapsedMs: 1_000,
        correct: true,
      });
    }

    const raw = ada.sent.find((frame) => frame.includes('"answer-dot"')) ?? '';
    expect(raw).not.toContain('optionId');
    expect(raw).not.toContain(correctId);

    // A second guess, a spectator answer, and an answer after the reveal are
    // all ignored and must not create another dot.
    await send(room, ada, {
      type: 'answer',
      optionId: plan.rounds[0].options[0].id,
    });
    await send(room, cyd, { type: 'answer', optionId: correctId });

    advance(ROUND_MS);
    await room.alarm();

    await send(room, bea, { type: 'answer', optionId: correctId });

    for (const socket of [ada, bea, cyd]) {
      expect(messagesOfType(socket, 'answer-dot')).toHaveLength(1);
    }
  });

  it('marks a wrong answer as incorrect without exposing the pick', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, beaId, plan } = await startFirstRound(room, sockets);
    const wrongId = plan.rounds[0].options.find(
      (option) => option.id !== plan.rounds[0].memeId,
    )?.id;

    expect(wrongId).toBeDefined();

    advance(1_500);
    await send(room, bea, { type: 'answer', optionId: wrongId as string });

    const dot = latestOfType<AnswerDotMessage>(ada, 'answer-dot');
    expect(dot).toEqual({
      type: 'answer-dot',
      roundIndex: 0,
      playerId: beaId,
      elapsedMs: 1_500,
      correct: false,
    });

    const raw = bea.sent.find((frame) => frame.includes('"answer-dot"')) ?? '';
    expect(raw).not.toContain('optionId');
    expect(raw).not.toContain(wrongId as string);
  });

  it('gives a late joiner and a reconnecting player the current dots in the snapshot', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, plan } = await startFirstRound(room, sockets);

    advance(2_000);
    await send(room, ada, { type: 'answer', optionId: plan.rounds[0].memeId });

    const cyd = await joinSpectator(room, sockets, 'Cyd');
    expect(firstWelcome(cyd).snapshot.answerDots).toEqual([
      { playerId: adaId, elapsedMs: 2_000, correct: true },
    ]);

    const adaWelcome = firstWelcome(ada);
    await disconnect(room, sockets, ada);

    const resumed = fakeSocket();
    sockets.push(resumed);
    await hello(room, resumed, 'Ada', 'join', adaWelcome.resumeToken);

    expect(firstWelcome(resumed).snapshot.answerDots).toEqual([
      { playerId: adaId, elapsedMs: 2_000, correct: true },
    ]);

    // The round itself is still running for the other connected seat.
    expect(messagesOfType(bea, 'round-reveal')).toHaveLength(0);
  });
});
