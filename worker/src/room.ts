import type {
  ErrorCode,
  HelloMessage,
  PlayerRole,
  RunStartedMessage,
  ServerMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { decodeClientMessage } from './room/messages';
import { normalizeRoomName } from './room/name';
import { canChangeReady, shouldStartRun } from './room/ready';
import {
  buildLobbyMessage,
  buildRoomSnapshot,
  decideCreate,
  decideJoin,
  normalizeNickname,
  roomPhase,
  type RoomMember,
  type RoomState,
} from './room/state';

const ROOM_STATE_KEY = 'room';
const ROOM_PATH_PATTERN = /^\/room\/([^/]+)\/?$/;

const CLOSE_ROOM_EXISTS = 4001;
const CLOSE_ROOM_NOT_FOUND = 4002;
const CLOSE_ROOM_FULL = 4003;
const CLOSE_INVALID_NAME = 4400;

interface SocketAttachment {
  roomName: string;
  playerId?: string;
  nickname?: string;
  role?: PlayerRole;
  ready?: boolean;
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

function memberFromAttachment(
  attachment: SocketAttachment & { playerId: string },
): RoomMember {
  return {
    playerId: attachment.playerId,
    nickname: attachment.nickname ?? '',
    role: attachment.role === 'spectator' ? 'spectator' : 'seated',
    ready: attachment.ready === true,
    connected: true,
  };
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
    server.serializeAttachment({
      roomName,
      role: 'seated',
      ready: false,
    } satisfies SocketAttachment);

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

    if (decoded.type === 'ready' || decoded.type === 'unready') {
      await this.handleReady(ws, decoded.type === 'ready');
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
    await this.handleSocketGone(ws);
  }

  async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    ws.close(1011, 'WebSocket error');
    await this.handleSocketGone(ws);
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

    const nickname = normalizeNickname(message.nickname);
    if (nickname === null) {
      sendError(
        ws,
        'invalid-nickname',
        'Choose a nickname of 1-20 characters.',
      );
      return;
    }

    const members = this.currentMembers(ws);
    const connections = members.length;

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
      const playerId = this.attachPlayer(ws, attachment, nickname);

      // Store the room before answering so a fast follow-up create sees it.
      await this.ctx.storage.put(ROOM_STATE_KEY, decision.state);
      this.sendWelcome(ws, playerId, 'seated', decision.state.roomName);
      this.broadcastLobby();
      return;
    }

    const decision = decideJoin(this.state, connections, members);

    if (!decision.ok) {
      if (decision.code === 'room-full') {
        sendError(ws, 'room-full', 'This room is full.', CLOSE_ROOM_FULL);
        return;
      }

      sendError(
        ws,
        'room-not-found',
        'No active room with that name.',
        CLOSE_ROOM_NOT_FOUND,
      );
      return;
    }

    const playerId = this.attachPlayer(ws, attachment, nickname);
    this.sendWelcome(ws, playerId, 'seated', decision.state.roomName);
    this.broadcastLobby();
  }

  private attachPlayer(
    ws: WebSocket,
    attachment: SocketAttachment,
    nickname: string,
  ): string {
    const playerId = crypto.randomUUID();

    ws.serializeAttachment({
      ...attachment,
      playerId,
      nickname,
      role: 'seated',
      ready: false,
      joinedAt: Date.now(),
    } satisfies SocketAttachment);

    return playerId;
  }

  private async handleReady(ws: WebSocket, ready: boolean): Promise<void> {
    const attachment = socketAttachment(ws);

    if (!isJoined(attachment) || this.state === null) {
      return;
    }

    // Ready is a lobby action only; after the start it is ignored harmlessly.
    if (this.state.runStartedAt !== undefined) {
      return;
    }

    if (!canChangeReady(memberFromAttachment(attachment))) {
      return;
    }

    ws.serializeAttachment({ ...attachment, ready } satisfies SocketAttachment);
    this.broadcastLobby();
    await this.maybeStartRun();
  }

  /**
   * The last ready seated player starts the run for everyone. There is no
   * client start message, so every path that can satisfy the rule calls this.
   */
  private async maybeStartRun(): Promise<void> {
    if (this.state === null || this.state.runStartedAt !== undefined) {
      return;
    }

    if (!shouldStartRun(this.currentMembers())) {
      return;
    }

    const startedAt = Date.now();
    this.state = { ...this.state, runStartedAt: startedAt };
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    this.broadcastRunStarted(startedAt);
  }

  private broadcastRunStarted(startedAt: number): void {
    const message: RunStartedMessage = { type: 'run-started', startedAt };
    const encoded = JSON.stringify(message);

    for (const socket of this.ctx.getWebSockets()) {
      if (!isJoined(socketAttachment(socket))) {
        continue;
      }

      try {
        socket.send(encoded);
      } catch {
        // A socket that is closing must not block the rest of the room.
      }
    }
  }

  private currentMembers(except?: WebSocket): RoomMember[] {
    const attachments = this.ctx
      .getWebSockets()
      .filter((socket) => socket !== except)
      .map(socketAttachment)
      .filter(isJoined);

    attachments.sort(
      (a, b) =>
        (a.joinedAt ?? 0) - (b.joinedAt ?? 0) ||
        a.playerId.localeCompare(b.playerId),
    );

    return attachments.map(memberFromAttachment);
  }

  private sendWelcome(
    ws: WebSocket,
    playerId: string,
    role: PlayerRole,
    roomName: string,
  ): void {
    const welcome: WelcomeMessage = {
      type: 'welcome',
      playerId,
      role,
      resumeToken: crypto.randomUUID(),
      snapshot: buildRoomSnapshot(
        roomName,
        this.currentMembers(),
        Date.now(),
        roomPhase(this.state),
      ),
    };

    ws.send(JSON.stringify(welcome));
  }

  private broadcastLobby(except?: WebSocket): void {
    if (this.state === null) {
      return;
    }

    const message = JSON.stringify(
      buildLobbyMessage(this.state.roomName, this.currentMembers(except)),
    );

    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except || !isJoined(socketAttachment(socket))) {
        continue;
      }

      try {
        socket.send(message);
      } catch {
        // A socket that is closing must not block the rest of the lobby.
      }
    }
  }

  private async handleSocketGone(ws: WebSocket): Promise<void> {
    if (!isJoined(socketAttachment(ws))) {
      return;
    }

    await this.releaseSocket(ws);
    this.broadcastLobby(ws);
    await this.maybeStartRun();
  }

  private async releaseSocket(ws: WebSocket): Promise<void> {
    if (!isJoined(socketAttachment(ws))) {
      return;
    }

    const others = this.currentMembers(ws).length;
    if (others > 0 || this.state === null) {
      return;
    }

    this.state = null;
    await this.ctx.storage.deleteAll();
  }
}
