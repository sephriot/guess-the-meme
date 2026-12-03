import { describe, expect, it } from 'vitest';
import type {
  ErrorMessage,
  LobbyMessage,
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

async function hello(
  room: Room,
  socket: FakeSocket,
  nickname: string,
  intent: 'create' | 'join',
): Promise<void> {
  await room.webSocketMessage(
    socket as unknown as WebSocket,
    JSON.stringify({ type: 'hello', nickname, intent }),
  );
}

describe('Room lobby', () => {
  it('welcomes two players and broadcasts both in the lobby', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const ada = fakeSocket();
    sockets.push(ada);
    await hello(room, ada, '  Ada  ', 'create');

    const adaWelcome = messagesOfType<WelcomeMessage>(ada, 'welcome')[0];
    expect(adaWelcome.playerId).toBeTruthy();
    expect(adaWelcome.role).toBe('seated');
    expect(adaWelcome.snapshot.phase).toBe('lobby');
    expect(adaWelcome.snapshot.members).toHaveLength(1);
    expect(adaWelcome.snapshot.members[0].nickname).toBe('Ada');

    const bea = fakeSocket();
    sockets.push(bea);
    await hello(room, bea, 'Bea', 'join');

    const beaWelcome = messagesOfType<WelcomeMessage>(bea, 'welcome')[0];
    expect(beaWelcome.snapshot.members.map((member) => member.nickname)).toEqual(
      ['Ada', 'Bea'],
    );

    const adaLobby = messagesOfType<LobbyMessage>(ada, 'lobby').at(-1);
    const beaLobby = messagesOfType<LobbyMessage>(bea, 'lobby').at(-1);

    expect(adaLobby?.roomName).toBe('friday-night');
    expect(adaLobby?.seatedPlayerIds).toHaveLength(2);
    expect(adaLobby?.members.map((member) => member.nickname)).toEqual([
      'Ada',
      'Bea',
    ]);
    expect(adaLobby?.members.every((member) => member.ready === false)).toBe(
      true,
    );
    expect(beaLobby?.members.map((member) => member.role)).toEqual([
      'seated',
      'seated',
    ]);

    // The Hibernation API removes a closed socket before the close handler runs;
    // the remaining player still receives an updated lobby.
    sockets.splice(sockets.indexOf(bea), 1);
    await room.webSocketClose(bea as unknown as WebSocket, 1000, 'Left', true);

    const afterLeave = messagesOfType<LobbyMessage>(ada, 'lobby').at(-1);
    expect(afterLeave?.members.map((member) => member.nickname)).toEqual([
      'Ada',
    ]);
    expect(afterLeave?.seatedPlayerIds).toHaveLength(1);
  });

  it('rejects the ninth seated join with room-full', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const first = fakeSocket();
    sockets.push(first);
    await hello(room, first, 'Player 1', 'create');

    for (let index = 2; index <= 8; index += 1) {
      const socket = fakeSocket();
      sockets.push(socket);
      await hello(room, socket, `Player ${index}`, 'join');
      expect(messagesOfType<WelcomeMessage>(socket, 'welcome')).toHaveLength(1);
    }

    const ninth = fakeSocket();
    sockets.push(ninth);
    await hello(room, ninth, 'Player 9', 'join');

    expect(messagesOfType<WelcomeMessage>(ninth, 'welcome')).toHaveLength(0);
    expect(messagesOfType<ErrorMessage>(ninth, 'error')).toEqual([
      {
        type: 'error',
        code: 'room-full',
        message: 'This room is full.',
      },
    ]);
    expect(ninth.closed).toEqual({ code: 4003, reason: 'room-full' });

    const lastLobby = messagesOfType<LobbyMessage>(first, 'lobby').at(-1);
    expect(lastLobby?.seatedPlayerIds).toHaveLength(8);
  });

  it('rejects a nickname outside 1-20 characters', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const socket = fakeSocket();
    sockets.push(socket);

    await hello(room, socket, '   ', 'create');
    expect(messagesOfType<ErrorMessage>(socket, 'error')).toEqual([
      {
        type: 'error',
        code: 'invalid-nickname',
        message: 'Choose a nickname of 1-20 characters.',
      },
    ]);
    expect(messagesOfType<WelcomeMessage>(socket, 'welcome')).toHaveLength(0);
    expect(socket.closed).toBeNull();

    await hello(room, socket, 'a'.repeat(21), 'create');
    expect(messagesOfType<ErrorMessage>(socket, 'error')).toHaveLength(2);
  });
});
