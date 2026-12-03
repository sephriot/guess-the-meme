import { describe, expect, it } from 'vitest';
import { ROUNDS_PER_GAME } from '../../src/config';
import { memes } from '../../src/data/loadMemes';
import type {
  RunPlan,
  RunPlanMessage,
  RunStartedMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { Room } from '../src/room';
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

function rawMessagesOfType(socket: FakeSocket, type: string): string[] {
  return socket.sent.filter((raw) => {
    const message = JSON.parse(raw) as { type?: unknown };
    return message.type === type;
  });
}

function messagesOfType<T>(socket: FakeSocket, type: string): T[] {
  return rawMessagesOfType(socket, type).map(
    (raw) => JSON.parse(raw) as T,
  );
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

describe('Room run plan', () => {
  it('sends byte-for-byte the same plan to every subscriber', async () => {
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

    const adaPlans = rawMessagesOfType(ada, 'run-plan');
    const beaPlans = rawMessagesOfType(bea, 'run-plan');

    expect(adaPlans).toHaveLength(1);
    expect(beaPlans).toHaveLength(1);
    expect(beaPlans[0]).toBe(adaPlans[0]);

    const plan = messagesOfType<RunPlanMessage>(ada, 'run-plan')[0].plan;
    expect(plan.rounds).toHaveLength(ROUNDS_PER_GAME);
    expect(plan.rounds.map((round) => round.memeId)).toHaveLength(
      ROUNDS_PER_GAME,
    );
    expect(new Set(plan.rounds.map((round) => round.memeId)).size).toBe(
      ROUNDS_PER_GAME,
    );

    const adaStarts = messagesOfType<RunStartedMessage>(ada, 'run-started');
    const beaStarts = messagesOfType<RunStartedMessage>(bea, 'run-started');
    expect(adaStarts).toHaveLength(1);
    expect(beaStarts).toHaveLength(1);
    expect(beaStarts[0].startedAt).toBe(adaStarts[0].startedAt);
  });

  it('resends the stored plan to a reconnecting subscriber', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const ada = fakeSocket();
    const bea = fakeSocket();
    sockets.push(ada, bea);

    await hello(room, ada, 'Ada', 'create');
    await hello(room, bea, 'Bea', 'join');

    const adaWelcome = messagesOfType<WelcomeMessage>(ada, 'welcome')[0];
    await send(room, ada, { type: 'ready' });
    await send(room, bea, { type: 'ready' });

    const originalPlan = rawMessagesOfType(ada, 'run-plan')[0];
    expect(originalPlan).toBeDefined();

    // The Hibernation API removes a closed socket before the close handler runs.
    sockets.splice(sockets.indexOf(ada), 1);
    await room.webSocketClose(
      ada as unknown as WebSocket,
      1006,
      'Connection lost',
      false,
    );

    // Hibernation drops the in-memory instance but keeps storage and sockets.
    const revived = new Room(ctx);
    await waitReady();

    const resumed = fakeSocket();
    sockets.push(resumed);
    await hello(revived, resumed, 'Ada', 'join', adaWelcome.resumeToken);

    const resumedPlans = rawMessagesOfType(resumed, 'run-plan');
    expect(resumedPlans).toHaveLength(1);
    expect(resumedPlans[0]).toBe(originalPlan);

    const plan = messagesOfType<RunPlanMessage>(resumed, 'run-plan')[0].plan;
    expect(plan.seed).toBe(
      (JSON.parse(originalPlan) as RunPlanMessage).plan.seed,
    );
    expect(plan.rounds).toEqual(
      (JSON.parse(originalPlan) as RunPlanMessage).plan.rounds,
    );
  });

  it('builds four distinct options with the correct name exactly once', async () => {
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

    const plan: RunPlan = messagesOfType<RunPlanMessage>(
      ada,
      'run-plan',
    )[0].plan;
    const catalog = new Map(memes.map((meme) => [meme.id, meme.name]));

    for (const round of plan.rounds) {
      const ids = round.options.map((option) => option.id);
      const correct = round.options.filter(
        (option) => option.id === round.memeId,
      );

      expect(ids).toHaveLength(4);
      expect(new Set(ids).size).toBe(4);
      expect(correct).toHaveLength(1);
      expect(correct[0].name).toBe(catalog.get(round.memeId));
    }
  });
});
