import { memes } from '../../src/data/loadMemes';
import type {
  ErrorCode,
  HelloMessage,
  PlayerRole,
  RunPlan,
  RunPlanMessage,
  RunStartedMessage,
  ServerMessage,
  WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { decodeClientMessage } from './room/messages';
import { normalizeRoomName } from './room/name';
import { canChangeReady, shouldStartRun } from './room/ready';
import { buildRunPlan } from './room/runPlan';
import {
  findResumeTicket,
  pruneResumeTickets,
  reservedSeatCount,
  updateResumeTicket,
  withResumeTicket,
  withoutResumeTicket,
  type ResumeIdentity,
} from './room/resume';
import {
  buildLobbyMessage,
  buildRoomSnapshot,
  decideCreate,
  decideJoin,
  normalizeNickname,
  roomPhase,
  type RoomMember,
  type RoomState,
  type ResumeTicket,
} from './room/state';

const ROOM_STATE_KEY = 'room';
const ROOM_PATH_PATTERN = /^\/room\/([^/]+)\/?$/;

const CLOSE_ROOM_EXISTS = 4001;
const CLOSE_ROOM_NOT_FOUND = 4002;
const CLOSE_ROOM_FULL = 4003;
const CLOSE_INVALID_NAME = 4400;

/** A fresh seed per run; rematches draw a new one just like a new room. */
function newRunSeed(): number {
  const words = new Uint32Array(1);
  crypto.getRandomValues(words);
  return words[0];
}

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
      await this.invalidateResumeToken(attachment.playerId);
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

    const now = Date.now();

    if (this.state !== null) {
      this.state = pruneResumeTickets(this.state, now);
    }

    const resumeToken =
      typeof message.resumeToken === 'string' ? message.resumeToken : '';

    if (resumeToken.length > 0 && this.state !== null) {
      const ticket = findResumeTicket(this.state, resumeToken, now);

      if (ticket !== null) {
        await this.resumePlayer(ws, attachment, ticket);
        return;
      }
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
        now,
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
      const identity = this.newPlayer(nickname, now);
      this.attachPlayer(ws, attachment, identity);

      // Store the room and its first ticket together so a resumed connection
      // never sees a half-created room.
      const token = await this.issueResumeToken(identity, now);
      this.sendWelcome(
        ws,
        identity.playerId,
        identity.role,
        decision.state.roomName,
        token,
      );
      this.broadcastLobby();
      return;
    }

    const connectedIds = new Set(members.map((member) => member.playerId));
    const reservedSeats = reservedSeatCount(this.state, now, connectedIds);
    const decision = decideJoin(
      this.state,
      connections,
      members,
      reservedSeats,
    );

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

    const identity = this.newPlayer(nickname, now);
    this.attachPlayer(ws, attachment, identity);
    const token = await this.issueResumeToken(identity, now);
    this.sendWelcome(
      ws,
      identity.playerId,
      identity.role,
      decision.state.roomName,
      token,
    );
    this.broadcastLobby();
  }

  /**
   * A valid token restores the player identity instead of taking a new seat.
   * The socket attachment is refreshed from the persisted ticket, and the token
   * rotates so an old value cannot be replayed.
   */
  private async resumePlayer(
    ws: WebSocket,
    attachment: SocketAttachment,
    ticket: ResumeTicket,
  ): Promise<void> {
    if (this.state === null) {
      return;
    }

    // A flaky network can leave the old socket visible for a moment. The new
    // connection wins the seat, and the stale socket stops counting as a player.
    const stale = this.ctx
      .getWebSockets()
      .find(
        (socket) =>
          socket !== ws &&
          isJoined(socketAttachment(socket)) &&
          socketAttachment(socket)?.playerId === ticket.playerId,
      );

    if (stale !== undefined) {
      try {
        stale.serializeAttachment({
          roomName: attachment.roomName,
          role: 'seated',
          ready: false,
        } satisfies SocketAttachment);
        stale.close(4009, 'Resumed elsewhere');
      } catch {
        // The old socket may already be closing; the new one still resumes.
      }
    }

    const now = Date.now();
    const identity: ResumeIdentity = {
      playerId: ticket.playerId,
      nickname: ticket.nickname,
      role: ticket.role,
      ready: ticket.ready,
      joinedAt: ticket.joinedAt,
    };

    this.attachPlayer(ws, attachment, identity);
    const token = await this.issueResumeToken(identity, now);
    this.sendWelcome(
      ws,
      identity.playerId,
      identity.role,
      this.state.roomName,
      token,
    );
    this.broadcastLobby();
    await this.maybeStartRun();
  }

  private newPlayer(nickname: string, now: number): ResumeIdentity {
    return {
      playerId: crypto.randomUUID(),
      nickname,
      role: 'seated',
      ready: false,
      joinedAt: now,
    };
  }

  private attachPlayer(
    ws: WebSocket,
    attachment: SocketAttachment,
    identity: ResumeIdentity,
  ): void {
    ws.serializeAttachment({
      ...attachment,
      playerId: identity.playerId,
      nickname: identity.nickname,
      role: identity.role,
      ready: identity.ready,
      joinedAt: identity.joinedAt,
    } satisfies SocketAttachment);
  }

  /** Persist a token before telling the client it exists. */
  private async issueResumeToken(
    identity: ResumeIdentity,
    now: number,
  ): Promise<string> {
    const token = crypto.randomUUID();

    if (this.state !== null) {
      this.state = withResumeTicket(this.state, identity, token, now);
      await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    }

    return token;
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

    const nextState = updateResumeTicket(
      this.state,
      attachment.playerId,
      { ready },
      Date.now(),
    );
    if (nextState !== this.state) {
      this.state = nextState;
      await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    }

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
    const plan = buildRunPlan(newRunSeed(), memes);

    this.state = { ...this.state, runStartedAt: startedAt, runPlan: plan };
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    this.broadcastRunPlan(plan);
    this.broadcastRunStarted(startedAt);
  }

  private broadcastRunPlan(plan: RunPlan): void {
    const message: RunPlanMessage = { type: 'run-plan', plan };
    this.sendToJoined(JSON.stringify(message));
  }

  private broadcastRunStarted(startedAt: number): void {
    const message: RunStartedMessage = { type: 'run-started', startedAt };
    this.sendToJoined(JSON.stringify(message));
  }

  /** One encoded frame is reused so every subscriber gets the same bytes. */
  private sendToJoined(encoded: string): void {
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
    resumeToken: string,
  ): void {
    const welcome: WelcomeMessage = {
      type: 'welcome',
      playerId,
      role,
      resumeToken,
      snapshot: buildRoomSnapshot(
        roomName,
        this.currentMembers(),
        Date.now(),
        roomPhase(this.state),
      ),
    };

    ws.send(JSON.stringify(welcome));

    // A subscriber that reconnects after the start still gets the stored plan
    // before any round work arrives.
    if (this.state?.runPlan !== undefined) {
      const message: RunPlanMessage = {
        type: 'run-plan',
        plan: this.state.runPlan,
      };
      ws.send(JSON.stringify(message));
    }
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

  /**
   * A network drop keeps the ticket so the seat can be resumed. An explicit
   * leave removes it so the seat is free immediately.
   */
  private async invalidateResumeToken(playerId: string): Promise<void> {
    if (this.state === null) {
      return;
    }

    const nextState = withoutResumeTicket(this.state, playerId);
    if (nextState !== this.state) {
      this.state = nextState;
      await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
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
