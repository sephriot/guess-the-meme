import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUNDS_PER_GAME } from '../../src/config';
import { scoreForTime } from '../../src/game/scoring';
import type {
  PlayerRoundResult,
  RoundRevealMessage,
  RoundStartMessage,
  RunEndMessage,
  RunPlan,
  RunPlanMessage,
  WelcomeMessage,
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
    plan: messagesOfType<RunPlanMessage>(ada, 'run-plan')[0].plan,
    start: start as RoundStartMessage,
  };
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

describe('Room scoring and cumulative leaderboard', () => {
  it('scores both correct answers and marks the faster player first', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, beaId, plan } = await startFirstRound(
      room,
      sockets,
    );

    advance(1_000);
    await send(room, ada, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });

    // The reveal waits for the second seated player.
    expect(messagesOfType(ada, 'round-reveal')).toHaveLength(0);

    advance(2_000);
    await send(room, bea, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });

    const reveal = latestOfType<RoundRevealMessage>(bea, 'round-reveal');
    expect(reveal).toBeDefined();

    const adaResult = resultFor(reveal as RoundRevealMessage, adaId);
    const beaResult = resultFor(reveal as RoundRevealMessage, beaId);

    expect(adaResult.score).toBe(scoreForTime(1_000));
    expect(beaResult.score).toBe(scoreForTime(3_000));
    expect(adaResult.score).toBeGreaterThan(beaResult.score);
    expect(reveal?.firstCorrectPlayerId).toBe(adaId);
    expect(reveal?.leaderboard.map((entry) => entry.playerId)).toEqual([
      adaId,
      beaId,
    ]);
    expect(reveal?.leaderboard.map((entry) => entry.score)).toEqual([
      scoreForTime(1_000),
      scoreForTime(3_000),
    ]);
    expect(reveal?.leaderboard.map((entry) => entry.correctCount)).toEqual([
      1, 1,
    ]);
  });

  it('gives a wrong answer zero points', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, plan } = await startFirstRound(room, sockets);
    const wrongId = plan.rounds[0].options.find(
      (option) => option.id !== plan.rounds[0].memeId,
    )?.id;

    expect(wrongId).toBeDefined();

    advance(1_000);
    await send(room, ada, { type: 'answer', optionId: wrongId as string });
    advance(2_000);
    await send(room, bea, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });

    const reveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');
    const adaResult = resultFor(reveal as RoundRevealMessage, adaId);

    expect(adaResult.correct).toBe(false);
    expect(adaResult.score).toBe(0);
    expect(reveal?.firstCorrectPlayerId).not.toBe(adaId);
    expect(
      reveal?.leaderboard.find((entry) => entry.playerId === adaId)?.score,
    ).toBe(0);
  });

  it('does not score an invalid option id', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, plan } = await startFirstRound(room, sockets);

    advance(1_000);
    await send(room, ada, { type: 'answer', optionId: 'not-an-option' });
    advance(1_000);
    await send(room, bea, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });

    const reveal = latestOfType<RoundRevealMessage>(bea, 'round-reveal');
    const adaResult = resultFor(reveal as RoundRevealMessage, adaId);

    expect(adaResult.optionId).toBe('not-an-option');
    expect(adaResult.correct).toBe(false);
    expect(adaResult.score).toBe(0);
  });

  it('ignores a spectator answer and keeps them off the table', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, beaId, plan } = await startFirstRound(
      room,
      sockets,
    );
    const spectator = fakeSocket();
    spectator.attachment = {
      roomName: 'friday-night',
      playerId: 'spectator-1',
      nickname: 'Sam',
      role: 'spectator',
      ready: false,
      joinedAt: BASE_TIME + 1,
    };
    sockets.push(spectator);

    advance(500);
    await send(room, spectator, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });
    advance(500);
    await send(room, ada, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });
    advance(1_000);
    await send(room, bea, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });

    const reveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');

    expect(reveal?.firstCorrectPlayerId).toBe(adaId);
    expect(reveal?.leaderboard.map((entry) => entry.playerId)).toEqual([
      adaId,
      beaId,
    ]);
    expect(
      reveal?.results.some((entry) => entry.playerId === 'spectator-1'),
    ).toBe(false);
  });

  it('cannot change a score with a second guess', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, plan } = await startFirstRound(room, sockets);
    const correctId = plan.rounds[0].memeId;
    const wrongId = plan.rounds[0].options.find(
      (option) => option.id !== correctId,
    )?.id;

    expect(wrongId).toBeDefined();

    advance(500);
    await send(room, ada, { type: 'answer', optionId: wrongId as string });
    advance(500);
    await send(room, ada, { type: 'answer', optionId: correctId });
    advance(1_000);
    await send(room, bea, { type: 'answer', optionId: correctId });

    const reveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');
    const adaResult = resultFor(reveal as RoundRevealMessage, adaId);

    expect(adaResult.optionId).toBe(wrongId);
    expect(adaResult.correct).toBe(false);
    expect(adaResult.score).toBe(0);
    expect(reveal?.firstCorrectPlayerId).not.toBe(adaId);
  });

  it('breaks a same-time tie by the earlier join', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, 'Ada', 'create');

    advance(100);
    const bea = fakeSocket();
    sockets.push(bea);
    await hello(room, bea, 'Bea', 'join');

    await send(room, ada, { type: 'ready' });
    await send(room, bea, { type: 'ready' });
    await send(room, ada, { type: 'clip-ready', roundIndex: 0 });
    await send(room, bea, { type: 'clip-ready', roundIndex: 0 });

    const adaId = messagesOfType<WelcomeMessage>(ada, 'welcome')[0].playerId;
    const beaId = messagesOfType<WelcomeMessage>(bea, 'welcome')[0].playerId;
    const plan = messagesOfType<RunPlanMessage>(ada, 'run-plan')[0].plan;

    advance(1_000);
    await send(room, bea, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });
    await send(room, ada, {
      type: 'answer',
      optionId: plan.rounds[0].memeId,
    });

    const reveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');

    expect(reveal?.firstCorrectPlayerId).toBe(adaId);
    expect(reveal?.leaderboard.map((entry) => entry.playerId)).toEqual([
      adaId,
      beaId,
    ]);
  });

  it('accumulates totals across rounds and ends with the final table', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, beaId, plan } = await startFirstRound(
      room,
      sockets,
    );
    let lastReveal: RoundRevealMessage | undefined;

    for (let index = 0; index < ROUNDS_PER_GAME; index += 1) {
      if (index > 0) {
        advance(REVEAL_PAUSE_MS);
        await room.alarm();
        await send(room, ada, { type: 'clip-ready', roundIndex: index });
        await send(room, bea, { type: 'clip-ready', roundIndex: index });
      }

      advance(1_000);
      await send(room, ada, {
        type: 'answer',
        optionId: plan.rounds[index].memeId,
      });
      advance(1_000);
      await send(room, bea, {
        type: 'answer',
        optionId: plan.rounds[index].memeId,
      });

      lastReveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');
      expect(lastReveal?.roundIndex).toBe(index);

      const adaTotal = (index + 1) * scoreForTime(1_000);
      const beaTotal = (index + 1) * scoreForTime(2_000);

      expect(
        lastReveal?.leaderboard.find((entry) => entry.playerId === adaId),
      ).toMatchObject({
        score: adaTotal,
        correctCount: index + 1,
      });
      expect(
        lastReveal?.leaderboard.find((entry) => entry.playerId === beaId),
      ).toMatchObject({
        score: beaTotal,
        correctCount: index + 1,
      });
    }

    advance(REVEAL_PAUSE_MS);
    await room.alarm();

    const runEnd = latestOfType<RunEndMessage>(ada, 'run-end');
    expect(runEnd).toBeDefined();
    expect(runEnd?.leaderboard).toEqual(lastReveal?.leaderboard);
    expect(runEnd?.lobby.leaderboard).toEqual(lastReveal?.leaderboard);
    expect(runEnd?.leaderboard.map((entry) => entry.playerId)).toEqual([
      adaId,
      beaId,
    ]);
  });
});
