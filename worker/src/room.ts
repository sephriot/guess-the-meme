import type {
  ErrorCode,
  HelloMessage,
  LobbyMember,
  ServerMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { decodeClientMessage } from './room/messages';
import { normalizeRoomName } from './room/name';
import {
  decideCreate,
  decideJoin,
  type RoomState,
} from './room/state';

const ROOM_STATE_KEY = 'room';
const ROOM_PATH_PATTERN = /^\/room\/([^/]+)\/?$/;

const CLOSE_ROOM_EXISTS = 4001;
const CLOSE_ROOM_NOT_FOUND = 4002;
const CLOSE_INVALID_NAME = 4400;

interface SocketAttachment {
  roomName: string;
  playerId?: string;
  nickname?: string;
  joinedAt?: number;
}

function messageText(message: string | ArrayBuffer): string {
  return typeof message === 'string'
    ? message
    : new TextDecoder().decode(message);
}

function roomNameFromUrl(rawUrl: string): string | null {
  const match = ROOM_PATH_PATTERN.exec(new URL(rawUrl).pathname);
  if (match === null) {
    return null;
  }

  try {
    return normalizeRoomName(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

function socketAttachment(ws: WebSocket): SocketAttachment | null {
  const value = ws.deserializeAttachment() as Partial<SocketAttachment> | null;
  return typeof value?.roomName === 'string'
    ? (value as SocketAttachment)
    : null;
}

function isJoined(
  attachment: SocketAttachment | null,
): attachment is SocketAttachment & { playerId: string } {
  return typeof attachment?.playerId === 'string';
}

function sendError(
  ws: WebSocket,
  code: ErrorCode,
  message: string,
  closeCode?: number,
): void {
  const error: ServerMessage = { type: 'error', code, message };
  ws.send(JSON.stringify(error));

  if (closeCode !== undefined) {
    ws.close(closeCode, code);
  }
}

/**
 * One Durable Object per normalized room name. The socket is opened first and
 * the first `hello` message decides whether this connection creates the room
 * or joins one that is already active.
 */
export class Room implements DurableObject {
  private state: RoomState | null = null;

  constructor(private readonly ctx: DurableObjectState) {
    this.ctx.blockConcurrencyWhile(async () => {
      this.state =
        (await this.ctx.storage.get<RoomState>(ROOM_STATE_KEY)) ?? null;
    });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const roomName = roomNameFromUrl(request.url);
    if (roomName === null) {
      return new Response('Invalid room name', { status: 400 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ roomName } satisfies SocketAttachment);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const decoded = decodeClientMessage(messageText(message));

    if (decoded === null) {
      sendError(
        ws,
        'bad-message',
        'Expected a JSON message with a known type.',
      );
      return;
    }

    const attachment = socketAttachment(ws);

    if (decoded.type === 'hello') {
      if (isJoined(attachment)) {
        sendError(ws, 'bad-message', 'This player has already joined.');
        return;
      }

      await this.handleHello(ws, decoded, attachment);
      return;
    }

    if (!isJoined(attachment)) {
      sendError(ws, 'bad-message', 'Send a hello message before anything else.');
      return;
    }

    if (decoded.type === 'leave') {
      ws.close(1000, 'Left the room');
    }
  }

  async webSocketClose(
    ws: WebSocket,
    _code: number,
    _reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    await this.releaseSocket(ws);
  }

  async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    ws.close(1011, 'WebSocket error');
    await this.releaseSocket(ws);
  }

  private async handleHello(
    ws: WebSocket,
    message: HelloMessage,
    attachment: SocketAttachment | null,
  ): Promise<void> {
    if (attachment === null) {
      sendError(ws, 'invalid-name', 'Invalid room name.', CLOSE_INVALID_NAME);
      return;
    }

    if (message.intent !== 'create' && message.intent !== 'join') {
      sendError(ws, 'bad-message', 'Hello must say create or join.');
      return;
    }

    const connections = this.joinedConnectionCount(ws);

    if (message.intent === 'create') {
      const decision = decideCreate(
        this.state,
        connections,
        attachment.roomName,
        Date.now(),
      );

      if (!decision.ok) {
        sendError(
          ws,
          'room-exists',
          'A room with that name already exists.',
          CLOSE_ROOM_EXISTS,
        );
        return;
      }

      this.state = decision.state;
      const playerId = this.attachPlayer(ws, attachment, message);

      // Store the room before answering so a fast follow-up create sees it.
      await this.ctx.storage.put(ROOM_STATE_KEY, decision.state);
      this.sendWelcome(ws, playerId, decision.state.roomName);
      return;
    }

    const decision = decideJoin(this.state, connections);

    if (!decision.ok) {
      sendError(
        ws,
        'room-not-found',
        'No active room with that name.',
        CLOSE_ROOM_NOT_FOUND,
      );
      return;
    }

    const playerId = this.attachPlayer(ws, attachment, message);
    this.sendWelcome(ws, playerId, decision.state.roomName);
  }

  private attachPlayer(
    ws: WebSocket,
    attachment: SocketAttachment,
    message: HelloMessage,
  ): string {
    const playerId = crypto.randomUUID();
    const nickname =
      typeof message.nickname === 'string' ? message.nickname : '';

    ws.serializeAttachment({
      ...attachment,
      playerId,
      nickname,
      joinedAt: Date.now(),
    } satisfies SocketAttachment);

    return playerId;
  }

  private joinedConnectionCount(except: WebSocket): number {
    return this.ctx.getWebSockets().reduce((count, socket) => {
      if (socket === except || !isJoined(socketAttachment(socket))) {
        return count;
      }

      return count + 1;
    }, 0);
  }

  private sendWelcome(
    ws: WebSocket,
    playerId: string,
    roomName: string,
  ): void {
    const members = this.ctx
      .getWebSockets()
      .map(socketAttachment)
      .filter(isJoined)
      .map(
        (attachment): LobbyMember => ({
          playerId: attachment.playerId,
          nickname: attachment.nickname ?? '',
          role: 'seated',
          ready: false,
          connected: true,
        }),
      );

    const welcome: WelcomeMessage = {
      type: 'welcome',
      playerId,
      role: 'seated',
      resumeToken: crypto.randomUUID(),
      snapshot: {
        roomName,
        phase: 'lobby',
        serverTime: Date.now(),
        roundIndex: 0,
        members,
        leaderboard: [],
      },
    };

    ws.send(JSON.stringify(welcome));
  }

  private async releaseSocket(ws: WebSocket): Promise<void> {
    if (!isJoined(socketAttachment(ws))) {
      return;
    }

    if (this.joinedConnectionCount(ws) > 0 || this.state === null) {
      return;
    }

    this.state = null;
    await this.ctx.storage.deleteAll();
  }
}
