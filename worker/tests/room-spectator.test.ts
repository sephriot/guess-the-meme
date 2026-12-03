import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUND_MS, ROUNDS_PER_GAME } from '../../src/config';
import type {
  ErrorMessage,
  LobbyMessage,
  RoundRevealMessage,
  RoundStartMessage,
  RunEndMessage,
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
  start: RoundStartMessage;
  plan: RunPlanMessage['plan'];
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
    adaId: firstWelcome(ada).playerId,
    beaId: firstWelcome(bea).playerId,
    start: start as RoundStartMessage,
    plan: messagesOfType<RunPlanMessage>(ada, 'run-plan')[0].plan,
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

describe('Room spectators', () => {
  it('welcomes a mid-run join as a spectator who cannot answer', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea, adaId, beaId, start, plan } = await startFirstRound(
      room,
      sockets,
    );
    const cyd = await joinSpectator(room, sockets, 'Cyd');
    const cydWelcome = firstWelcome(cyd);

    expect(cydWelcome.role).toBe('spectator');
    expect(cydWelcome.snapshot.phase).toBe('round');
    expect(
      cydWelcome.snapshot.members.find(
        (member) => member.playerId === cydWelcome.playerId,
      )?.role,
    ).toBe('spectator');

    const spectatorPlan = messagesOfType<RunPlanMessage>(cyd, 'run-plan');
    expect(spectatorPlan).toHaveLength(1);
    expect(spectatorPlan[0].plan).toEqual(plan);
    expect(
      latestOfType<RoundStartMessage>(cyd, 'round-start')?.roundStartedAt,
    ).toBe(start.roundStartedAt);

    const correctId = plan.rounds[0].memeId;
    await send(room, cyd, { type: 'answer', optionId: correctId });

    // A spectator's answer neither scores nor ends the lockstep round.
    expect(messagesOfType(ada, 'round-reveal')).toHaveLength(0);

    await send(room, ada, { type: 'answer', optionId: correctId });
    expect(messagesOfType(ada, 'round-reveal')).toHaveLength(0);

    await send(room, bea, {
      type: 'answer',
      optionId: plan.rounds[0].options[0].id,
    });

    const reveal = latestOfType<RoundRevealMessage>(ada, 'round-reveal');
    expect(reveal).toBeDefined();
    expect(reveal?.results.map((result) => result.playerId).sort()).toEqual(
      [adaId, beaId].sort(),
    );
    expect(
      reveal?.results.some(
        (result) => result.playerId === cydWelcome.playerId,
      ),
    ).toBe(false);
    expect(
      reveal?.leaderboard.map((entry) => entry.playerId).sort(),
    ).toEqual([adaId, beaId].sort());
    expect(latestOfType<RoundRevealMessage>(cyd, 'round-reveal')).toBeDefined();
  });

  it('lets a mid-run arrival watch even when all eight seats are taken', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const players: FakeSocket[] = [];

    for (let index = 1; index <= 8; index += 1) {
      const socket = fakeSocket();
      sockets.push(socket);
      await hello(
        room,
        socket,
        `Player ${index}`,
        index === 1 ? 'create' : 'join',
      );
      players.push(socket);
    }

    for (const player of players) {
      await send(room, player, { type: 'ready' });
    }

    for (const player of players) {
      await send(room, player, { type: 'clip-ready', roundIndex: 0 });
    }

    expect(
      messagesOfType<RoundStartMessage>(players[0], 'round-start'),
    ).toHaveLength(1);

    const late = await joinSpectator(room, sockets, 'Late');
    const welcome = firstWelcome(late);

    expect(welcome.role).toBe('spectator');
    const lobby = latestOfType<LobbyMessage>(players[0], 'lobby');
    expect(lobby?.seatedPlayerIds).toHaveLength(8);
    expect(lobby?.spectatorPlayerIds).toEqual([welcome.playerId]);
  });

  it('caps a room at eight spectators', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada } = await startFirstRound(room, sockets);

    for (let index = 1; index <= 8; index += 1) {
      const spectator = await joinSpectator(room, sockets, `Fan ${index}`);
      expect(firstWelcome(spectator).role).toBe('spectator');
    }

    const ninth = fakeSocket();
    sockets.push(ninth);
    await hello(room, ninth, 'Fan 9', 'join');

    expect(messagesOfType<WelcomeMessage>(ninth, 'welcome')).toHaveLength(0);
    expect(messagesOfType<ErrorMessage>(ninth, 'error')).toEqual([
      {
        type: 'error',
        code: 'room-full',
        message: 'This room is full.',
      },
    ]);
    expect(ninth.closed).toEqual({ code: 4003, reason: 'room-full' });

    const lobby = latestOfType<LobbyMessage>(ada, 'lobby');
    expect(lobby?.seatedPlayerIds).toHaveLength(2);
    expect(lobby?.spectatorPlayerIds).toHaveLength(8);
  });

  it('keeps the seat when a player reconnects within one round', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada } = await startFirstRound(room, sockets);
    const adaWelcome = firstWelcome(ada);

    await disconnect(room, sockets, ada);
    advance(ROUND_MS - 1);

    const resumed = fakeSocket();
    sockets.push(resumed);
    await hello(room, resumed, 'Ada', 'join', adaWelcome.resumeToken);

    const welcome = firstWelcome(resumed);
    expect(welcome.playerId).toBe(adaWelcome.playerId);
    expect(welcome.role).toBe('seated');
  });

  it('only lets a seated player rejoin as a spectator after a long absence', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada } = await startFirstRound(room, sockets);
    const adaWelcome = firstWelcome(ada);

    await disconnect(room, sockets, ada);
    advance(ROUND_MS + 1);

    const resumed = fakeSocket();
    sockets.push(resumed);
    await hello(room, resumed, 'Ada', 'join', adaWelcome.resumeToken);

    const welcome = firstWelcome(resumed);
    expect(welcome.playerId).toBe(adaWelcome.playerId);
    expect(welcome.role).toBe('spectator');

    const lobby = latestOfType<LobbyMessage>(resumed, 'lobby');
    expect(lobby?.spectatorPlayerIds).toContain(adaWelcome.playerId);
    expect(lobby?.seatedPlayerIds).not.toContain(adaWelcome.playerId);
  });

  it('sends the shared run messages to a spectator through run-end', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const { ada, bea } = await startFirstRound(room, sockets);
    const cyd = await joinSpectator(room, sockets, 'Cyd');

    expect(messagesOfType<RunPlanMessage>(cyd, 'run-plan')).toHaveLength(1);
    expect(messagesOfType<RoundStartMessage>(cyd, 'round-start')).toHaveLength(
      1,
    );

    for (let index = 0; index < ROUNDS_PER_GAME; index += 1) {
      advance(ROUND_MS);
      await room.alarm();

      advance(REVEAL_PAUSE_MS);
      await room.alarm();

      if (index < ROUNDS_PER_GAME - 1) {
        await send(room, ada, {
          type: 'clip-ready',
          roundIndex: index + 1,
        });
        await send(room, bea, {
          type: 'clip-ready',
          roundIndex: index + 1,
        });
      }
    }

    expect(
      messagesOfType<RoundRevealMessage>(cyd, 'round-reveal'),
    ).toHaveLength(ROUNDS_PER_GAME);
    expect(messagesOfType<RunEndMessage>(cyd, 'run-end')).toHaveLength(1);
  });
});
