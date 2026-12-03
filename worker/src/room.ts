import { memes } from '../../src/data/loadMemes';
import {
  MULTIPLAYER_BUSY_MESSAGE,
  type AnswerDotMessage,
  type ErrorCode,
  type HelloMessage,
  type PlayerRole,
  type RoundAnswerDot,
  type RunEndMessage,
  type RunPlan,
  type RunPlanMessage,
  type RunStartedMessage,
  type RoundStartMessage,
  type RoundWaitMessage,
  type ServerMessage,
  type WelcomeMessage,
} from '../../src/multiplayer/protocol';
import { assignPlayerColor } from './room/colors';
import { decodeClientMessage } from './room/messages';
import { REGISTRY_OBJECT_NAME, type GuardMode } from './room/guardrails';
import { normalizeRoomName } from './room/name';
import { canChangeReady, shouldStartRun } from './room/ready';
import {
  CLIP_WAIT_TIMEOUT_MS,
  createClipWaitRound,
  hasEveryConnectedSeatAnswered,
  isClipWaitComplete,
  markClipReady,
  recordAnswer,
  REVEAL_PAUSE_MS,
  roundAnswerDots,
  roundDeadline,
  startPlayingRound,
  waitingSeatedPlayerIds,
  type RoomRoundState,
} from './room/round';
import { buildRunPlan } from './room/runPlan';
import {
  buildLeaderboard,
  buildRoundReveal,
  createScoreTable,
  scoreRound,
} from './room/scoring';
import {
  findResumeTicket,
  markResumeTicketDisconnected,
  pruneResumeTickets,
  reservedSeatCount,
  reservedSpectatorCount,
  resumeRole,
  updateResumeTicket,
  withResumeTicket,
  withoutResumeTicket,
  type ResumeIdentity,
} from './room/resume';
import {
  buildLobbyMessage,
  buildRoomSnapshot,
  clearReadyFlags,
  decideAbandonedCleanup,
  decideCloseCleanup,
  decideCreate,
  decideJoinRole,
  MAX_SPECTATORS,
  normalizeNickname,
  roomCleanupDeadline,
  roomPhase,
  runIsInProgress,
  spectatorCount,
  takeSocketAction,
  touchRoom,
  type RoomMember,
  type RoomState,
  type ResumeTicket,
  type SocketActionWindow,
} from './room/state';

const ROOM_STATE_KEY = 'room';
const ROOM_PATH_PATTERN = /^\/room\/([^/]+)\/?$/;

const CLOSE_ROOM_EXISTS = 4001;
const CLOSE_ROOM_NOT_FOUND = 4002;
const CLOSE_ROOM_FULL = 4003;
const CLOSE_ROOM_BUSY = 4004;
const CLOSE_ROOM_ABANDONED = 4008;
const CLOSE_INVALID_NAME = 4400;

/** Only the registry binding is needed by a room; tests may omit it. */
export interface RoomEnv {
  REGISTRY?: DurableObjectNamespace;
}

/**
 * A fresh seed per run; rematches draw a new one just like a new room. The
 * previous value is skipped so two consecutive runs never share a seed even
 * if the random source repeats it.
 */
function newRunSeed(previousSeed?: string): number {
  const words = new Uint32Array(1);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    crypto.getRandomValues(words);

    if (previousSeed === undefined || String(words[0]) !== previousSeed) {
      return words[0];
    }
  }

  const previousValue = Number(previousSeed);
  return Number.isInteger(previousValue) && previousValue >= 0
    ? (previousValue + 1) >>> 0
    : words[0];
}

interface SocketAttachment {
  roomName: string;
  playerId?: string;
  nickname?: string;
  role?: PlayerRole;
  ready?: boolean;
  joinedAt?: number;
  /** Stable palette index for this player. */
  color?: number;
  /** Rolling budget for joins and answers on this socket. */
  actions?: SocketActionWindow;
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
    joinedAt: attachment.joinedAt ?? 0,
    ...(attachment.color === undefined ? {} : { color: attachment.color }),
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

  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env?: RoomEnv,
  ) {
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

    let attachment = socketAttachment(ws);
    const now = Date.now();

    if (this.state !== null) {
      await this.touchActivity(now);
    }

    if (decoded.type === 'hello') {
      if (isJoined(attachment)) {
        sendError(ws, 'bad-message', 'This player has already joined.');
        return;
      }

      if (!this.allowSocketAction(ws, now)) {
        return;
      }

      attachment = socketAttachment(ws);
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

    if (decoded.type === 'clip-ready' || decoded.type === 'clip-failed') {
      await this.handleClipSignal(ws, decoded.roundIndex, now);
      return;
    }

    if (decoded.type === 'answer') {
      if (!this.allowSocketAction(ws, now)) {
        return;
      }

      await this.handleAnswer(ws, decoded.optionId, now);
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

  /**
   * One alarm owns both the official round clock and the abandoned-room
   * cleanup. Whichever deadline is earlier is scheduled, so hibernation still
   * uses a single wake-up at a time.
   */
  async alarm(): Promise<void> {
    const state = this.state;

    if (state === null) {
      await this.clearAlarm();
      return;
    }

    const now = Date.now();

    if (decideAbandonedCleanup(state, now) === 'delete') {
      await this.expireAbandonedRoom();
      return;
    }

    const round = state.round;

    if (round === undefined || state.runEndedAt !== undefined) {
      await this.scheduleNextAlarm(now);
      return;
    }

    if (round.phase === 'waiting') {
      const deadline = state.clipWaitDeadline ?? now;

      if (now < deadline) {
        await this.scheduleNextAlarm(now);
        return;
      }

      await this.startRound(now);
      return;
    }

    if (round.phase === 'playing') {
      const deadline = roundDeadline(round);

      if (deadline !== null && now < deadline) {
        await this.scheduleNextAlarm(now);
        return;
      }

      await this.endRound(now);
      return;
    }

    const revealAt = (round.endedAt ?? now) + REVEAL_PAUSE_MS;

    if (now < revealAt) {
      await this.scheduleNextAlarm(now);
      return;
    }

    await this.advanceAfterReveal(now);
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

      // A new room takes one live-room slot. At the cap, or when the free
      // quota is close, the player gets the shared busy path instead.
      if (!(await this.guardCreateOrJoin('create', attachment.roomName))) {
        sendError(
          ws,
          'quota-exhausted',
          MULTIPLAYER_BUSY_MESSAGE,
          CLOSE_ROOM_BUSY,
        );
        return;
      }

      this.state = decision.state;
      const identity = this.newPlayer(
        nickname,
        now,
        'seated',
        assignPlayerColor(this.usedColorIndexes()),
      );
      this.attachPlayer(ws, attachment, identity);

      // Store the room and its first ticket together so a resumed connection
      // never sees a half-created room.
      const token = await this.issueResumeToken(identity, now);
      await this.scheduleNextAlarm(now);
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
    const reservedSpectators = reservedSpectatorCount(
      this.state,
      now,
      connectedIds,
    );
    const state = this.state;

    if (state === null || connections < 1) {
      sendError(
        ws,
        'room-not-found',
        'No active room with that name.',
        CLOSE_ROOM_NOT_FOUND,
      );
      return;
    }

    // Existing rooms keep running, but a brand-new join is refused while the
    // registry says the free-plan guardrail is active.
    if (!(await this.guardCreateOrJoin('join', attachment.roomName))) {
      sendError(
        ws,
        'quota-exhausted',
        MULTIPLAYER_BUSY_MESSAGE,
        CLOSE_ROOM_BUSY,
      );
      return;
    }

    const decision = decideJoinRole(
      state,
      members,
      reservedSeats,
      reservedSpectators,
    );

    if (!decision.ok) {
      sendError(ws, 'room-full', 'This room is full.', CLOSE_ROOM_FULL);
      return;
    }

    const identity = this.newPlayer(
      nickname,
      now,
      decision.role,
      assignPlayerColor(this.usedColorIndexes()),
    );
    this.attachPlayer(ws, attachment, identity);
    const roomName = state.roomName;
    const token = await this.issueResumeToken(identity, now);
    this.sendWelcome(
      ws,
      identity.playerId,
      identity.role,
      roomName,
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

    const now = Date.now();
    const role = resumeRole(ticket, this.state, now);

    // A seated player who was away for more than one round comes back as a
    // spectator. If the spectator area is already full, the rejoin is refused.
    if (role === 'spectator' && ticket.role === 'seated') {
      const members = this.currentMembers(ws);
      const connectedIds = new Set(members.map((member) => member.playerId));
      const reservedSpectators = reservedSpectatorCount(
        this.state,
        now,
        connectedIds,
      );

      if (spectatorCount(members) + reservedSpectators >= MAX_SPECTATORS) {
        sendError(ws, 'room-full', 'This room is full.', CLOSE_ROOM_FULL);
        return;
      }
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

    const identity: ResumeIdentity = {
      playerId: ticket.playerId,
      nickname: ticket.nickname,
      role,
      ready: role === 'seated' ? ticket.ready : false,
      joinedAt: ticket.joinedAt,
      color:
        ticket.color ??
        assignPlayerColor(this.usedColorIndexes(ticket.playerId)),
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

  private newPlayer(
    nickname: string,
    now: number,
    role: PlayerRole = 'seated',
    color = 0,
  ): ResumeIdentity {
    return {
      playerId: crypto.randomUUID(),
      nickname,
      role,
      ready: false,
      joinedAt: now,
      color,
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
      color: identity.color,
    } satisfies SocketAttachment);
  }

  /**
   * Colors already held by connected players and by every live resume ticket.
   * A disconnected player keeps their color until the ticket expires or they
   * leave explicitly, so the same seat always comes back to the same color.
   */
  private usedColorIndexes(exceptPlayerId?: string): number[] {
    const indexes: number[] = [];

    for (const member of this.currentMembers()) {
      if (
        member.playerId !== exceptPlayerId &&
        member.color !== undefined
      ) {
        indexes.push(member.color);
      }
    }

    for (const ticket of this.state?.resumeTickets ?? []) {
      if (ticket.playerId !== exceptPlayerId && ticket.color !== undefined) {
        indexes.push(ticket.color);
      }
    }

    return indexes;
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

    // Ready is a lobby action only. A finished run opens a rematch lobby where
    // the same all-ready rule applies; during a run these messages are ignored.
    if (runIsInProgress(this.state)) {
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
    if (this.state === null || runIsInProgress(this.state)) {
      return;
    }

    if (!shouldStartRun(this.currentMembers())) {
      return;
    }

    const startedAt = Date.now();
    const members = this.currentMembers();
    const plan = buildRunPlan(newRunSeed(this.state.runPlan?.seed), memes);
    const nextState: RoomState = {
      ...this.state,
      runStartedAt: startedAt,
      runPlan: plan,
      scores: createScoreTable(members),
    };

    // A rematch reuses the room but not the finished run: the new plan and
    // scores replace the old ones, and the room returns to the loading phase.
    delete nextState.runEndedAt;
    delete nextState.round;
    delete nextState.clipWaitDeadline;

    this.state = nextState;
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    this.broadcastRunPlan(plan);
    this.broadcastRunStarted(startedAt);
    await this.beginRound(0, startedAt);
  }

  /** Open the load wait for one round and schedule its short timeout alarm. */
  private async beginRound(index: number, now: number): Promise<void> {
    if (this.state === null || this.state.runPlan === undefined) {
      return;
    }

    if (index >= this.state.runPlan.rounds.length) {
      await this.endRun(now);
      return;
    }

    const round = createClipWaitRound(index, this.currentMembers());
    this.state = {
      ...this.state,
      round,
      clipWaitDeadline: now + CLIP_WAIT_TIMEOUT_MS,
    };
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    this.broadcastRoundWait(round);
    await this.scheduleNextAlarm(now);
  }

  private broadcastRunPlan(plan: RunPlan): void {
    const message: RunPlanMessage = { type: 'run-plan', plan };
    this.sendToJoined(JSON.stringify(message));
  }

  private broadcastRunStarted(startedAt: number): void {
    const message: RunStartedMessage = { type: 'run-started', startedAt };
    this.sendToJoined(JSON.stringify(message));
  }

  private async handleClipSignal(
    ws: WebSocket,
    roundIndex: number,
    now: number,
  ): Promise<void> {
    const attachment = socketAttachment(ws);
    const state = this.state;

    if (
      !isJoined(attachment) ||
      state === null ||
      state.round === undefined ||
      attachment.role !== 'seated'
    ) {
      return;
    }

    if (
      !Number.isInteger(roundIndex) ||
      state.round.phase !== 'waiting' ||
      state.round.index !== roundIndex
    ) {
      return;
    }

    const round = markClipReady(state.round, attachment.playerId);
    if (round === state.round) {
      return;
    }

    this.state = { ...state, round };
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);

    const waiting = waitingSeatedPlayerIds(round, this.currentMembers());
    this.broadcastRoundWait(round, waiting);

    if (waiting.length === 0) {
      await this.startRound(now);
    }
  }

  /** Start the official clock for all players at the same server time. */
  private async startRound(now: number): Promise<void> {
    const state = this.state;

    if (state === null || state.round === undefined) {
      return;
    }

    const round = startPlayingRound(state.round, now);
    if (round === state.round) {
      return;
    }

    const nextState: RoomState = { ...state, round };
    delete nextState.clipWaitDeadline;
    this.state = nextState;
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    this.broadcastRoundStart(round);
    await this.scheduleNextAlarm(now);
  }

  private async handleAnswer(
    ws: WebSocket,
    optionId: string,
    now: number,
  ): Promise<void> {
    const attachment = socketAttachment(ws);
    const state = this.state;

    if (
      !isJoined(attachment) ||
      state === null ||
      state.round === undefined ||
      attachment.role !== 'seated'
    ) {
      return;
    }

    if (typeof optionId !== 'string' || optionId.length === 0) {
      return;
    }

    const decision = recordAnswer(
      state.round,
      attachment.playerId,
      optionId,
      now,
    );

    if (decision.status === 'ignored') {
      return;
    }

    this.state = { ...state, round: decision.round };
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);

    if (decision.status === 'late') {
      await this.endRound(now);
      return;
    }

    const answer = decision.round.answers?.[attachment.playerId];
    const correctOptionId =
      state.runPlan?.rounds[decision.round.index]?.memeId;

    if (answer !== undefined && correctOptionId !== undefined) {
      this.broadcastAnswerDot({
        type: 'answer-dot',
        roundIndex: decision.round.index,
        playerId: attachment.playerId,
        elapsedMs: answer.elapsedMs,
        correct: answer.optionId === correctOptionId,
      });
    }

    if (
      hasEveryConnectedSeatAnswered(decision.round, this.currentMembers())
    ) {
      await this.endRound(now);
    }
  }

  /** One small broadcast per accepted answer; no option id ever leaves here. */
  private broadcastAnswerDot(message: AnswerDotMessage): void {
    this.sendToJoined(JSON.stringify(message));
  }

  /** The dots that already happened in the current round, for a reconnect. */
  private currentRoundAnswerDots(): RoundAnswerDot[] {
    const state = this.state;
    const round = state?.round;

    if (state === null || round === undefined) {
      return [];
    }

    return roundAnswerDots(
      round,
      state.runPlan?.rounds[round.index]?.memeId ?? '',
    );
  }

  /**
   * The only path to a reveal. It runs when every connected seated player has
   * answered or when the official timer expires, never from a client request.
   */
  private async endRound(now: number): Promise<void> {
    const state = this.state;

    if (
      state === null ||
      state.round === undefined ||
      state.runPlan === undefined ||
      state.round.phase !== 'playing'
    ) {
      return;
    }

    const round: RoomRoundState = {
      ...state.round,
      phase: 'reveal',
      endedAt: now,
    };
    const currentScores =
      state.scores ?? createScoreTable(this.currentMembers());
    const scores = scoreRound(state.runPlan, round, currentScores);

    this.state = { ...state, round, scores };
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    this.sendToJoined(
      JSON.stringify(buildRoundReveal(state.runPlan, round, scores)),
    );
    await this.scheduleNextAlarm(now);
  }

  /** The reveal pause is server-owned too; only its alarm opens the next round. */
  private async advanceAfterReveal(now: number): Promise<void> {
    const state = this.state;

    if (
      state === null ||
      state.round === undefined ||
      state.runPlan === undefined ||
      state.round.phase !== 'reveal'
    ) {
      return;
    }

    const nextIndex = state.round.index + 1;

    if (nextIndex >= state.runPlan.rounds.length) {
      await this.endRun(now);
      return;
    }

    await this.beginRound(nextIndex, now);
  }

  private async endRun(now: number): Promise<void> {
    const state = this.state;

    if (state === null) {
      return;
    }

    // Ready flags are per-run: the results screen becomes a fresh rematch
    // lobby, so every seated player confirms again for the next run.
    this.resetSocketReadyFlags();
    const nextState: RoomState = { ...state, runEndedAt: now };
    delete nextState.clipWaitDeadline;
    this.state = clearReadyFlags(nextState);
    await this.ctx.storage.put(ROOM_STATE_KEY, this.state);

    const leaderboard = buildLeaderboard(this.state.scores ?? {});
    const message: RunEndMessage = {
      type: 'run-end',
      leaderboard,
      lobby: buildRoomSnapshot(
        state.roomName,
        this.currentMembers(),
        now,
        'results',
        state.round?.index ?? 0,
        leaderboard,
      ),
    };

    this.sendToJoined(JSON.stringify(message));
    await this.scheduleNextAlarm(now);
  }

  /** Every live socket starts the rematch lobby unready. */
  private resetSocketReadyFlags(): void {
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socketAttachment(socket);

      if (!isJoined(attachment) || attachment.ready !== true) {
        continue;
      }

      try {
        socket.serializeAttachment({
          ...attachment,
          ready: false,
        } satisfies SocketAttachment);
      } catch {
        // A closing socket does not block the rest of the room.
      }
    }
  }

  private broadcastRoundWait(
    round: RoomRoundState,
    waitingPlayerIds = waitingSeatedPlayerIds(
      round,
      this.currentMembers(),
    ),
  ): void {
    const message: RoundWaitMessage = {
      type: 'round-wait',
      roundIndex: round.index,
      waitingPlayerIds,
    };
    this.sendToJoined(JSON.stringify(message));
  }

  private broadcastRoundStart(round: RoomRoundState): void {
    const message: RoundStartMessage = {
      type: 'round-start',
      roundIndex: round.index,
      roundStartedAt: round.startedAt ?? Date.now(),
    };
    this.sendToJoined(JSON.stringify(message));
  }

  /** The next official round clock event, if the run still needs one. */
  private roundAlarmAt(now: number): number | null {
    const state = this.state;

    if (state === null || state.runEndedAt !== undefined) {
      return null;
    }

    const round = state.round;

    if (round === undefined) {
      return null;
    }

    switch (round.phase) {
      case 'waiting':
        return state.clipWaitDeadline ?? now;
      case 'playing':
        return roundDeadline(round);
      case 'reveal':
        return (round.endedAt ?? now) + REVEAL_PAUSE_MS;
    }
  }

  /**
   * The single Durable Object alarm serves both the round clock and abandoned
   * room cleanup, so always schedule whichever deadline comes first.
   */
  private async scheduleNextAlarm(now: number): Promise<void> {
    const state = this.state;

    if (state === null) {
      await this.clearAlarm();
      return;
    }

    const deadlines = [roomCleanupDeadline(state)];
    const roundAt = this.roundAlarmAt(now);

    if (roundAt !== null) {
      deadlines.push(roundAt);
    }

    await this.scheduleAlarm(Math.min(...deadlines));
  }

  private async scheduleAlarm(at: number): Promise<void> {
    if (typeof this.ctx.storage.setAlarm === 'function') {
      await this.ctx.storage.setAlarm(at);
    }
  }

  private async clearAlarm(): Promise<void> {
    if (typeof this.ctx.storage.deleteAlarm === 'function') {
      await this.ctx.storage.deleteAlarm();
    }
  }

  /** Persist client activity, then push the cleanup deadline forward. */
  private async touchActivity(now: number): Promise<void> {
    if (this.state === null) {
      return;
    }

    const nextState = touchRoom(this.state, now);

    if (nextState !== this.state) {
      this.state = nextState;
      await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
    }

    await this.scheduleNextAlarm(now);
  }

  /** Spend one answer or join from the socket's light rolling budget. */
  private allowSocketAction(ws: WebSocket, now: number): boolean {
    const attachment = socketAttachment(ws);

    if (attachment === null) {
      return true;
    }

    const decision = takeSocketAction(attachment.actions, now);

    if (decision.window !== attachment.actions) {
      ws.serializeAttachment({
        ...attachment,
        actions: decision.window,
      } satisfies SocketAttachment);
    }

    return decision.allowed;
  }

  /**
   * Ask the live-room registry whether this create/join may start. A missing
   * binding means this is a unit-test room with no global cap. A registry
   * error is fail-closed: without a trustworthy count we refuse new rooms and
   * joins rather than risk an uncontrolled free-plan bill.
   */
  private async guardCreateOrJoin(
    mode: GuardMode,
    roomName: string,
  ): Promise<boolean> {
    const registry = this.env?.REGISTRY;

    if (registry === undefined) {
      return true;
    }

    try {
      const id = registry.idFromName(REGISTRY_OBJECT_NAME);
      const response = await registry.get(id).fetch(
        'https://room-registry/guard',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ mode, roomName }),
        },
      );

      if (!response.ok) {
        return false;
      }

      const decision = (await response.json()) as { allowed?: unknown };
      return decision.allowed === true;
    } catch {
      return false;
    }
  }

  /** Free the live-room slot; cleanup must continue even if this fails. */
  private async releaseRoomLease(roomName: string): Promise<void> {
    const registry = this.env?.REGISTRY;

    if (registry === undefined) {
      return;
    }

    try {
      const id = registry.idFromName(REGISTRY_OBJECT_NAME);
      await registry.get(id).fetch('https://room-registry/release', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ roomName }),
      });
    } catch {
      // The registry also prunes stale leases, so a failed release is safe.
    }
  }

  /**
   * Abandoned rooms close every remaining socket and clear all state, so an
   * object whose sockets never closed cleanly cannot keep storage forever.
   */
  private async expireAbandonedRoom(): Promise<void> {
    const roomName = this.state?.roomName;
    this.state = null;

    if (roomName !== undefined) {
      await this.releaseRoomLease(roomName);
    }

    await this.clearAlarm();

    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socketAttachment(socket);

      try {
        if (attachment !== null) {
          socket.serializeAttachment({
            roomName: attachment.roomName,
            role: 'seated',
            ready: false,
          } satisfies SocketAttachment);
        }

        socket.close(CLOSE_ROOM_ABANDONED, 'Room abandoned');
      } catch {
        // A socket that is already closing does not stop the cleanup.
      }
    }

    await this.ctx.storage.deleteAll();
  }

  /** A drop can satisfy the clip wait or the all-answered rule right away. */
  private async maybeAdvanceActiveRound(): Promise<void> {
    const round = this.state?.round;

    if (round === undefined) {
      return;
    }

    const members = this.currentMembers();

    if (isClipWaitComplete(round, members)) {
      await this.startRound(Date.now());
      return;
    }

    if (hasEveryConnectedSeatAnswered(round, members)) {
      await this.endRound(Date.now());
    }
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
        this.state?.round?.index ?? 0,
        buildLeaderboard(this.state?.scores ?? {}),
        this.currentRoundAnswerDots(),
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

    this.sendCurrentRoundState(ws);
  }

  /** A reconnect catches up on the current phase without replaying history. */
  private sendCurrentRoundState(ws: WebSocket): void {
    const state = this.state;
    const round = state?.round;

    if (state === null || round === undefined || state.runEndedAt !== undefined) {
      return;
    }

    if (round.phase === 'waiting') {
      const message: RoundWaitMessage = {
        type: 'round-wait',
        roundIndex: round.index,
        waitingPlayerIds: waitingSeatedPlayerIds(round, this.currentMembers()),
      };
      ws.send(JSON.stringify(message));
      return;
    }

    if (round.phase === 'playing') {
      const message: RoundStartMessage = {
        type: 'round-start',
        roundIndex: round.index,
        roundStartedAt: round.startedAt ?? Date.now(),
      };
      ws.send(JSON.stringify(message));
      return;
    }

    if (state.runPlan !== undefined) {
      ws.send(
        JSON.stringify(
          buildRoundReveal(state.runPlan, round, state.scores ?? {}),
        ),
      );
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
    const attachment = socketAttachment(ws);

    if (!isJoined(attachment)) {
      return;
    }

    const now = Date.now();

    if (this.state !== null) {
      await this.touchActivity(now);
    }

    const stillConnected = this.currentMembers(ws).some(
      (member) => member.playerId === attachment.playerId,
    );

    if (this.state !== null && !stillConnected) {
      const nextState = markResumeTicketDisconnected(
        this.state,
        attachment.playerId,
        now,
      );

      if (nextState !== this.state) {
        this.state = nextState;
        await this.ctx.storage.put(ROOM_STATE_KEY, this.state);
      }
    }

    await this.releaseSocket(ws);
    this.broadcastLobby(ws);
    await this.maybeStartRun();
    await this.maybeAdvanceActiveRound();
  }

  private async releaseSocket(ws: WebSocket): Promise<void> {
    if (!isJoined(socketAttachment(ws))) {
      return;
    }

    const others = this.currentMembers(ws).length;

    if (this.state === null || decideCloseCleanup(others) === 'keep') {
      return;
    }

    const roomName = this.state.roomName;
    this.state = null;
    await this.releaseRoomLease(roomName);
    await this.clearAlarm();
    await this.ctx.storage.deleteAll();
  }
}
