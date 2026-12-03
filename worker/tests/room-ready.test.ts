import { describe, expect, it } from 'vitest';
import type {
  LobbyMessage,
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

function messagesOfType<T>(socket: FakeSocket, type: string): T[] {
  return socket.sent
    .map((raw) => JSON.parse(raw) as { type: string })
    .filter((message) => message.type === type) as T[];
}

function latestLobby(socket: FakeSocket): LobbyMessage | undefined {
  return messagesOfType<LobbyMessage>(socket, 'lobby').at(-1);
}

function starts(socket: FakeSocket): RunStartedMessage[] {
  return messagesOfType<RunStartedMessage>(socket, 'run-started');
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

async function joinRoom(
  room: Room,
  sockets: FakeSocket[],
  nicknames: readonly string[],
): Promise<FakeSocket[]> {
  const players: FakeSocket[] = [];

  for (const [index, nickname] of nicknames.entries()) {
    const socket = fakeSocket();
    sockets.push(socket);
    await hello(room, socket, nickname, index === 0 ? 'create' : 'join');
    players.push(socket);
  }

  return players;
}

describe('Room ready and auto-start', () => {
  it('keeps a lone ready player waiting', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada] = await joinRoom(room, sockets, ['Ada']);
    await send(room, ada, { type: 'ready' });

    expect(starts(ada)).toHaveLength(0);
    expect(latestLobby(ada)?.members[0].ready).toBe(true);
  });

  it('starts for everyone exactly when the second player readies', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinRoom(room, sockets, ['Ada', 'Bea']);

    await send(room, ada, { type: 'ready' });
    expect(starts(ada)).toHaveLength(0);
    expect(starts(bea)).toHaveLength(0);

    await send(room, bea, { type: 'ready' });

    const adaStart = starts(ada);
    const beaStart = starts(bea);
    expect(adaStart).toHaveLength(1);
    expect(beaStart).toHaveLength(1);
    expect(beaStart[0].startedAt).toBe(adaStart[0].startedAt);
  });

  it('delays the start when a player unreadies before the last ready', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinRoom(room, sockets, ['Ada', 'Bea']);

    await send(room, ada, { type: 'ready' });
    await send(room, ada, { type: 'unready' });

    expect(latestLobby(ada)?.members[0].ready).toBe(false);
    expect(starts(ada)).toHaveLength(0);

    await send(room, bea, { type: 'ready' });
    expect(starts(ada)).toHaveLength(0);
    expect(starts(bea)).toHaveLength(0);

    await send(room, ada, { type: 'ready' });
    expect(starts(ada)).toHaveLength(1);
    expect(starts(bea)).toHaveLength(1);
  });

  it('starts a three-player lobby only when all three are ready', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea, cyd] = await joinRoom(room, sockets, [
      'Ada',
      'Bea',
      'Cyd',
    ]);

    await send(room, ada, { type: 'ready' });
    await send(room, cyd, { type: 'ready' });
    await send(room, cyd, { type: 'unready' });

    const cydId = messagesOfType<WelcomeMessage>(cyd, 'welcome')[0].playerId;
    expect(
      latestLobby(ada)?.members.find((member) => member.playerId === cydId)
        ?.ready,
    ).toBe(false);
    expect(starts(ada)).toHaveLength(0);

    await send(room, bea, { type: 'ready' });
    expect(starts(ada)).toHaveLength(0);
    expect(starts(bea)).toHaveLength(0);
    expect(starts(cyd)).toHaveLength(0);

    await send(room, cyd, { type: 'ready' });

    expect(starts(ada)).toHaveLength(1);
    expect(starts(bea)).toHaveLength(1);
    expect(starts(cyd)).toHaveLength(1);
    expect(starts(cyd)[0].startedAt).toBe(starts(ada)[0].startedAt);
  });

  it('ignores ready and unready after the run has started', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinRoom(room, sockets, ['Ada', 'Bea']);

    await send(room, ada, { type: 'ready' });
    await send(room, bea, { type: 'ready' });

    const lobbyCount = messagesOfType<LobbyMessage>(ada, 'lobby').length;
    const startCount = starts(ada).length;

    await send(room, ada, { type: 'unready' });
    await send(room, bea, { type: 'unready' });
    await send(room, ada, { type: 'ready' });

    expect(messagesOfType<LobbyMessage>(ada, 'lobby')).toHaveLength(lobbyCount);
    expect(starts(ada)).toHaveLength(startCount);
    expect(latestLobby(ada)?.members.every((member) => member.ready)).toBe(true);
  });

  it('does not let a ready spectator satisfy the start rule', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinRoom(room, sockets, ['Ada', 'Bea']);
    const beaWelcome = messagesOfType<WelcomeMessage>(bea, 'welcome')[0];

    bea.serializeAttachment({
      ...(bea.attachment as Record<string, unknown>),
      role: 'spectator',
    });
    await send(room, bea, { type: 'ready' });
    await send(room, ada, { type: 'ready' });

    expect(starts(ada)).toHaveLength(0);
    const spectator = latestLobby(ada)?.members.find(
      (member) => member.playerId === beaWelcome.playerId,
    );
    expect(spectator?.ready).toBe(false);
  });

  it('starts when a non-ready player leaves and everyone left is ready', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea, cyd] = await joinRoom(room, sockets, [
      'Ada',
      'Bea',
      'Cyd',
    ]);

    await send(room, ada, { type: 'ready' });
    await send(room, bea, { type: 'ready' });
    expect(starts(ada)).toHaveLength(0);

    // The Hibernation API removes a closed socket before the close handler runs.
    sockets.splice(sockets.indexOf(cyd), 1);
    await room.webSocketClose(cyd as unknown as WebSocket, 1000, 'Left', true);

    expect(starts(ada)).toHaveLength(1);
    expect(starts(bea)).toHaveLength(1);
  });
});
