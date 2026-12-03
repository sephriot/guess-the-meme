import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUND_MS } from '../../src/config';
import type {
  PlayerRoundResult,
  RoundRevealMessage,
  RoundStartMessage,
  RoundWaitMessage,
  RunPlanMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { Room } from '../src/room';
import {
  CLIP_WAIT_TIMEOUT_MS,
  REVEAL_PAUSE_MS,
} from '../src/room/round';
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

async function joinPlayers(
  room: Room,
  sockets: FakeSocket[],
): Promise<[FakeSocket, FakeSocket]> {
  const ada = fakeSocket();
  const bea = fakeSocket();
  sockets.push(ada, bea);

  await hello(room, ada, 'Ada', 'create');
  await hello(room, bea, 'Bea', 'join');

  return [ada, bea];
}

/** Readies both players, then waits for both clip signals, returning round 0. */
async function startFirstRound(
  room: Room,
  sockets: FakeSocket[],
): Promise<{
  ada: FakeSocket;
  bea: FakeSocket;
  adaId: string;
  beaId: string;
  start: RoundStartMessage;
}> {
  const [ada, bea] = await joinPlayers(room, sockets);

  await send(room, ada, { type: 'ready' });
  await send(room, bea, { type: 'ready' });

  await send(room, ada, { type: 'clip-ready', roundIndex: 0 });
  await send(room, bea, { type: 'clip-ready', roundIndex: 0 });

  const start = latestOfType<RoundStartMessage>(ada, 'round-start');
  expect(start).toBeDefined();

  return {
    ada,
    bea,
    adaId: messagesOfType<WelcomeMessage>(ada, 'welcome')[0].playerId,
    beaId: messagesOfType<WelcomeMessage>(bea, 'welcome')[0].playerId,
    start: start as RoundStartMessage,
  };
}

function planOf(socket: FakeSocket) {
  return messagesOfType<RunPlanMessage>(socket, 'run-plan')[0].plan;
}

function resultFor(
  reveal: RoundRevealMessage,
  playerId: string,
): PlayerRoundResult {
  const result = reveal.results.find((entry) => entry.playerId === playerId);
  expect(result).toBeDefined();
  return result as PlayerRoundResult;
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

describe('Lockstep rounds and the official clock', () => {
  it('waits for every connected seated player before starting a round', async () => {
    const { ctx, sockets, waitReady, getAlarm } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets);
    await send(room, ada, { type: 'ready' });
    await send(room, bea, { type: 'ready' });

    const wait = latestOfType<RoundWaitMessage>(ada, 'round-wait');
    expect(wait?.roundIndex).toBe(0);
    expect(wait?.waitingPlayerIds).toHaveLength(2);
    expect(messagesOfType(ada, 'round-start')).toHaveLength(0);
    expect(getAlarm()).toBe(BASE_TIME + CLIP_WAIT_TIMEOUT_MS);

    await send(room, ada, { type: 'clip-failed', roundIndex: 0 });
    expect(messagesOfType(ada, 'round-start')).toHaveLength(0);
    expect(latestOfType<RoundWaitMessage>(ada, 'round-wait')?.waitingPlayerIds).toHaveLength(
      1,
    );

    await send(room, bea, { type: 'clip-ready', roundIndex: 0 });

    const start = latestOfType<RoundStartMessage>(bea, 'round-start');
    expect(start).toBeDefined();
    expect(start?.roundIndex).toBe(0);
    expect(start?.roundStartedAt).toBe(BASE_TIME);
    expect(getAlarm()).toBe(BASE_TIME + ROUND_MS);
  });

  it('starts the round when the clip wait times out', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets);
    await send(room, ada, { type: 'ready' });
    await send(room, bea, { type: 'ready' });

    expect(messagesOfType(ada, 'round-start')).toHaveLength(0);

    advance(CLIP_WAIT_TIMEOUT_MS);
    await room.alarm();

    const start = latestOfType<RoundStartMessage>(ada, 'round-start');
    expect(start?.roundIndex).toBe(0);
    expect(messagesOfType(bea, 'round-start')).toHaveLength(1);
  });

  it('keeps a player on round 2 from starting while another plays round 1', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, start } = await startFirstRound(room, sockets);
    const plan = planOf(ada);

    await send(room, ada, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });

    // One player is still on round 1: no reveal and no round 2 yet.
    expect(messagesOfType(ada, 'round-reveal')).toHaveLength(0);
    expect(messagesOfType(ada, 'round-start')).toHaveLength(1);
    expect(
      messagesOfType<RoundWaitMessage>(ada, 'round-wait').some(
        (message) => message.roundIndex === 1,
      ),
    ).toBe(false);

    vi.setSystemTime(start.roundStartedAt + ROUND_MS);
    await room.alarm();

    const reveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');
    expect(reveal?.roundIndex).toBe(0);
    expect(messagesOfType(ada, 'round-start')).toHaveLength(1);

    // Even after the reveal, round 2 waits for the server's reveal pause.
    advance(REVEAL_PAUSE_MS);
    await room.alarm();

    const nextWait = latestOfType<RoundWaitMessage>(ada, 'round-wait');
    expect(nextWait?.roundIndex).toBe(1);
    expect(messagesOfType(bea, 'round-start')).toHaveLength(1);

    await send(room, ada, { type: 'clip-ready', roundIndex: 1 });
    await send(room, bea, { type: 'clip-ready', roundIndex: 1 });

    const roundTwo = latestOfType<RoundStartMessage>(bea, 'round-start');
    expect(roundTwo?.roundIndex).toBe(1);
    expect(messagesOfType(ada, 'round-start')).toHaveLength(2);
  });

  it('ends before the timer when every seated player answered', async () => {
    const { ctx, sockets, waitReady, getAlarm } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, beaId } = await startFirstRound(room, sockets);
    const plan = planOf(ada);

    await send(room, ada, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });
    await send(room, bea, {
      type: 'answer',
      optionId: plan.rounds[0].options[0].id,
    });

    const reveal = latestOfType<RoundRevealMessage>(bea, 'round-reveal');
    expect(reveal).toBeDefined();
    expect(reveal?.roundIndex).toBe(0);
    expect(resultFor(reveal as RoundRevealMessage, adaId).optionId).toBe(
      plan.rounds[0].memeId,
    );
    expect(resultFor(reveal as RoundRevealMessage, beaId).optionId).toBe(
      plan.rounds[0].options[0].id,
    );
    expect(getAlarm()).toBe(BASE_TIME + REVEAL_PAUSE_MS);
  });

  it('ends the round on the official timer when someone does not answer', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, beaId, start } = await startFirstRound(room, sockets);
    const plan = planOf(ada);

    await send(room, ada, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });
    expect(messagesOfType(ada, 'round-reveal')).toHaveLength(0);

    vi.setSystemTime(start.roundStartedAt + ROUND_MS);
    await room.alarm();

    const reveal = latestOfType<RoundRevealMessage>(bea, 'round-reveal');
    expect(reveal).toBeDefined();

    const timedOut = resultFor(reveal as RoundRevealMessage, beaId);
    expect(timedOut.optionId).toBeNull();
    expect(timedOut.correct).toBe(false);
    expect(timedOut.elapsedMs).toBe(ROUND_MS);
  });

  it('ignores a second answer from the same player', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId } = await startFirstRound(room, sockets);
    const plan = planOf(ada);
    const correctId = plan.rounds[0].memeId;
    const wrongId = plan.rounds[0].options.find(
      (option) => option.id !== correctId,
    )?.id;

    expect(wrongId).toBeDefined();

    await send(room, ada, { type: 'answer', optionId: wrongId as string });
    // The later correct answer is not trusted; the first guess stays.
    await send(room, ada, { type: 'answer', optionId: correctId });
    await send(room, bea, { type: 'answer', optionId: correctId });

    const reveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');
    expect(reveal).toBeDefined();
    expect(resultFor(reveal as RoundRevealMessage, adaId).optionId).toBe(
      wrongId,
    );
    expect(resultFor(reveal as RoundRevealMessage, adaId).correct).toBe(false);
  });

  it('does not let a dropped player stall the room past the official timer', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, start } = await startFirstRound(room, sockets);
    expect(messagesOfType(ada, 'round-reveal')).toHaveLength(0);

    // The Hibernation API removes a closed socket before its close handler runs.
    sockets.splice(sockets.indexOf(bea), 1);
    await room.webSocketClose(
      bea as unknown as WebSocket,
      1006,
      'Connection lost',
      false,
    );

    expect(messagesOfType(ada, 'round-reveal')).toHaveLength(0);

    vi.setSystemTime(start.roundStartedAt + ROUND_MS);
    await room.alarm();

    const reveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');
    expect(reveal).toBeDefined();
    expect(reveal?.roundIndex).toBe(0);
  });

  it('ends the round early when a drop leaves every connected seat answered', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea } = await startFirstRound(room, sockets);
    const plan = planOf(ada);

    await send(room, ada, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });

    sockets.splice(sockets.indexOf(bea), 1);
    await room.webSocketClose(
      bea as unknown as WebSocket,
      1006,
      'Connection lost',
      false,
    );

    expect(messagesOfType(ada, 'round-reveal')).toHaveLength(1);
  });
});
