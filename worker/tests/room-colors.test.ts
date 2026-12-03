import { describe, expect, it } from 'vitest';
import type {
  LobbyMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { Room } from '../src/room';
import { PLAYER_COLORS } from '../src/room/colors';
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

function firstWelcome(socket: FakeSocket): WelcomeMessage {
  return messagesOfType<WelcomeMessage>(socket, 'welcome')[0];
}

function ownColor(welcome: WelcomeMessage): string | undefined {
  return welcome.snapshot.members.find(
    (member) => member.playerId === welcome.playerId,
  )?.color;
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
  count: number,
): Promise<FakeSocket[]> {
  const players: FakeSocket[] = [];

  for (let index = 1; index <= count; index += 1) {
    const socket = fakeSocket();
    sockets.push(socket);
    await hello(room, socket, `Player ${index}`, index === 1 ? 'create' : 'join');
    players.push(socket);
  }

  return players;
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

describe('Room player colors', () => {
  it('gives eight joins eight distinct palette colors', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const players = await joinPlayers(room, sockets, 8);
    const colors = players.map((player) => ownColor(firstWelcome(player)));

    expect(new Set(colors).size).toBe(8);
    expect(colors.every((color) => PLAYER_COLORS.includes(color as never))).toBe(
      true,
    );
  });

  it('reuses a palette color for a ninth spectator without error', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const players = await joinPlayers(room, sockets, 8);
    const seatedColors = players.map((player) => ownColor(firstWelcome(player)));

    for (const player of players) {
      await send(room, player, { type: 'ready' });
    }

    for (const player of players) {
      await send(room, player, { type: 'clip-ready', roundIndex: 0 });
    }

    const ninth = fakeSocket();
    sockets.push(ninth);
    await hello(room, ninth, 'Ninth', 'join');

    const welcome = firstWelcome(ninth);
    expect(welcome.role).toBe('spectator');
    expect(seatedColors).toContain(ownColor(welcome));
    expect(messagesOfType(ninth, 'error')).toHaveLength(0);
  });

  it('keeps a resumed player on their original color', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets, 2);
    const adaWelcome = firstWelcome(ada);
    const adaColor = ownColor(adaWelcome);
    expect(adaColor).not.toBe(ownColor(firstWelcome(bea)));

    await disconnect(room, sockets, ada);

    const resumed = fakeSocket();
    sockets.push(resumed);
    await hello(room, resumed, 'Ada', 'join', adaWelcome.resumeToken);

    const resumedWelcome = firstWelcome(resumed);
    expect(resumedWelcome.playerId).toBe(adaWelcome.playerId);
    expect(ownColor(resumedWelcome)).toBe(adaColor);
  });

  it('frees a color only when its player leaves for good', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets, 2);
    const adaWelcome = firstWelcome(ada);
    const adaColor = ownColor(adaWelcome);
    expect(adaColor).toBe(PLAYER_COLORS[0]);

    await send(room, ada, { type: 'leave' });
    await disconnect(room, sockets, ada);

    expect(
      messagesOfType<LobbyMessage>(bea, 'lobby').at(-1)?.members,
    ).toHaveLength(1);

    const cyd = fakeSocket();
    sockets.push(cyd);
    await hello(room, cyd, 'Cyd', 'join');

    expect(ownColor(firstWelcome(cyd))).toBe(adaColor);
  });

  it('puts colors on lobby members and leaderboard entries', async () => {
    const { ctx, sockets, waitReady } = fakeContext();
    const room = new Room(ctx);
    await waitReady();

    const [ada, bea] = await joinPlayers(room, sockets, 2);
    const adaLobby = messagesOfType<LobbyMessage>(ada, 'lobby').at(-1);
    const ownColors = [ownColor(firstWelcome(ada)), ownColor(firstWelcome(bea))];

    expect(
      adaLobby?.members
        .map((member) => member.color)
        .sort(),
    ).toEqual(ownColors.sort());

    await send(room, ada, { type: 'ready' });
    await send(room, bea, { type: 'ready' });
    await send(room, ada, { type: 'clip-ready', roundIndex: 0 });
    await send(room, bea, { type: 'clip-ready', roundIndex: 0 });

    await send(room, ada, { type: 'answer', optionId: 'wrong-option' });
    await send(room, bea, { type: 'answer', optionId: 'wrong-option' });

    const reveal = messagesOfType<{
      type: 'round-reveal';
      leaderboard: Array<{ playerId: string; color?: string }>;
    }>(ada, 'round-reveal').at(-1);

    expect(reveal?.leaderboard.map((entry) => entry.color).sort()).toEqual(
      [PLAYER_COLORS[0], PLAYER_COLORS[1]].sort(),
    );
  });
});
