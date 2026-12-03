import { describe, expect, it, vi } from 'vitest';
import type {
  ErrorMessage,
  LobbyMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { Room } from '../src/room';
import { RESUME_TOKEN_TTL_MS } from '../src/room/resume';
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

/** The Hibernation API removes a closed socket before its close handler runs. */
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

describe('Room resume tokens', () => {
  it('restores the same seat, nickname, and ready flag after a disconnect', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets, ['Ada', 'Bea']);
    const adaWelcome = firstWelcome(ada);

    await send(room, ada, { type: 'ready' });
    await disconnect(room, sockets, ada);

    const resumed = fakeSocket();
    sockets.push(resumed);
    await hello(room, resumed, 'Someone Else', 'join', adaWelcome.resumeToken);

    const resumedWelcome = firstWelcome(resumed);
    expect(resumedWelcome.playerId).toBe(adaWelcome.playerId);
    expect(resumedWelcome.role).toBe('seated');
    expect(resumedWelcome.resumeToken).not.toBe(adaWelcome.resumeToken);
    expect(
      resumedWelcome.snapshot.members
        .map((member) => member.nickname)
        .sort(),
    ).toEqual(['Ada', 'Bea']);

    const lobby = latestLobby(resumed);
    expect(lobby?.seatedPlayerIds.slice().sort()).toEqual(
      [adaWelcome.playerId, firstWelcome(bea).playerId].sort(),
    );
    expect(
      lobby?.members.find(
        (member) => member.playerId === adaWelcome.playerId,
      )?.ready,
    ).toBe(true);
  });

  it('does not let a resumed player count as a ninth seated player', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const nicknames = Array.from(
      { length: 8 },
      (_, index) => `Player ${index + 1}`,
    );
    const players = await joinPlayers(room, sockets, nicknames);
    const last = players.at(-1) as FakeSocket;
    const lastWelcome = firstWelcome(last);

    await disconnect(room, sockets, last);

    const ninth = fakeSocket();
    sockets.push(ninth);
    await hello(room, ninth, 'Ninth', 'join');

    expect(firstWelcome(ninth)).toBeUndefined();
    expect(messagesOfType<ErrorMessage>(ninth, 'error')).toEqual([
      {
        type: 'error',
        code: 'room-full',
        message: 'This room is full.',
      },
    ]);

    const resumed = fakeSocket();
    sockets.push(resumed);
    await hello(room, resumed, 'Player 8', 'join', lastWelcome.resumeToken);

    const resumedWelcome = firstWelcome(resumed);
    expect(resumedWelcome.playerId).toBe(lastWelcome.playerId);
    expect(resumedWelcome.snapshot.members).toHaveLength(8);

    const lobby = latestLobby(resumed);
    expect(lobby?.seatedPlayerIds).toHaveLength(8);
    expect(
      lobby?.seatedPlayerIds.filter(
        (playerId) => playerId === lastWelcome.playerId,
      ),
    ).toEqual([lastWelcome.playerId]);
  });

  it('treats leave then join with the old token as a new seat', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets, ['Ada', 'Bea']);
    const adaWelcome = firstWelcome(ada);

    await send(room, ada, { type: 'leave' });
    expect(ada.closed).toEqual({ code: 1000, reason: 'Left the room' });

    await disconnect(room, sockets, ada);

    const replacement = fakeSocket();
    sockets.push(replacement);
    await hello(room, replacement, 'Ada Again', 'join', adaWelcome.resumeToken);

    const replacementWelcome = firstWelcome(replacement);
    expect(replacementWelcome.playerId).not.toBe(adaWelcome.playerId);
    expect(replacementWelcome.snapshot.members).toHaveLength(2);

    const lobby = latestLobby(replacement);
    expect(lobby?.seatedPlayerIds).toContain(replacementWelcome.playerId);
    expect(lobby?.seatedPlayerIds).toContain(firstWelcome(bea).playerId);
    expect(lobby?.seatedPlayerIds).not.toContain(adaWelcome.playerId);
  });

  it('treats a forged token as a normal join when a seat is free', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada] = await joinPlayers(room, sockets, ['Ada']);
    const adaWelcome = firstWelcome(ada);

    const mallory = fakeSocket();
    sockets.push(mallory);
    await hello(room, mallory, 'Mallory', 'join', 'forged-token');

    const malloryWelcome = firstWelcome(mallory);
    expect(malloryWelcome.playerId).not.toBe(adaWelcome.playerId);
    expect(
      malloryWelcome.snapshot.members
        .map((member) => member.nickname)
        .sort(),
    ).toEqual(['Ada', 'Mallory']);
    expect(
      malloryWelcome.snapshot.members.find(
        (member) => member.playerId === malloryWelcome.playerId,
      )?.ready,
    ).toBe(false);
  });

  it('rejects a forged token instead of stealing a seat in a full room', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const nicknames = Array.from(
      { length: 8 },
      (_, index) => `Player ${index + 1}`,
    );
    await joinPlayers(room, sockets, nicknames);

    const mallory = fakeSocket();
    sockets.push(mallory);
    await hello(room, mallory, 'Mallory', 'join', 'forged-token');

    expect(firstWelcome(mallory)).toBeUndefined();
    expect(messagesOfType<ErrorMessage>(mallory, 'error')).toEqual([
      {
        type: 'error',
        code: 'room-full',
        message: 'This room is full.',
      },
    ]);
  });

  it('treats an expired token as a new join', async () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const { ctx, sockets, waitReady } = fakeContext();
      const room = new Room(ctx);
      await waitReady();

      const [ada, bea] = await joinPlayers(room, sockets, ['Ada', 'Bea']);
      const adaWelcome = firstWelcome(ada);

      await disconnect(room, sockets, ada);
      vi.setSystemTime(Date.now() + RESUME_TOKEN_TTL_MS + 1);

      const comeback = fakeSocket();
      sockets.push(comeback);
      await hello(room, comeback, 'New Ada', 'join', adaWelcome.resumeToken);

      const comebackWelcome = firstWelcome(comeback);
      expect(comebackWelcome.playerId).not.toBe(adaWelcome.playerId);
      expect(
        comebackWelcome.snapshot.members
          .map((member) => member.nickname)
          .sort(),
      ).toEqual(['Bea', 'New Ada']);
      expect(firstWelcome(bea).playerId).not.toBe(comebackWelcome.playerId);
    } finally {
      vi.useRealTimers();
    }
  });

  it('restores a ticket after the Durable Object is recreated', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets, ['Ada', 'Bea']);
    const adaWelcome = firstWelcome(ada);
    await send(room, ada, { type: 'ready' });

    // Hibernation drops the in-memory instance but keeps storage and sockets.
    const revived = new Room(ctx);
    await waitReady();

    await disconnect(revived, sockets, ada);

    const resumed = fakeSocket();
    sockets.push(resumed);
    await hello(revived, resumed, 'Ada', 'join', adaWelcome.resumeToken);

    const resumedWelcome = firstWelcome(resumed);
    expect(resumedWelcome.playerId).toBe(adaWelcome.playerId);
    expect(
      resumedWelcome.snapshot.members.find(
        (member) => member.playerId === adaWelcome.playerId,
      )?.ready,
    ).toBe(true);
    expect(firstWelcome(bea).playerId).not.toBe(resumedWelcome.playerId);
  });
});
