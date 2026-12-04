import { t, type MessageKey } from '../i18n';
import {
  type ClientIntent,
  type ClientMessage,
  type ErrorCode,
  type LobbyMember,
  type PlayerRole,
  type RoomSnapshot,
  type ServerMessage,
} from './protocol';

/**
 * The multiplayer client keeps all of its view state in this plain object.
 * Reducers in this module are pure, so the lobby rules can be tested without
 * a browser or a network connection.
 */
export type MultiplayerView =
  | 'form'
  | 'connecting'
  | 'lobby'
  | 'run-started'
  | 'error'
  | 'offline';

export interface MultiplayerState {
  view: MultiplayerView;
  intent: ClientIntent;
  nickname: string;
  roomInput: string;
  roomName: string;
  playerId: string | null;
  role: PlayerRole | null;
  resumeToken: string | null;
  members: LobbyMember[];
  seatedPlayerIds: string[];
  spectatorPlayerIds: string[];
  startedAt: number | null;
  errorCode: ErrorCode | null;
  formErrorKey: MessageKey | null;
}

export interface MultiplayerPrefill {
  intent?: ClientIntent;
  nickname?: string;
  roomInput?: string;
}

export interface FormValidation {
  ok: boolean;
  nickname: string;
  roomName: string;
  formErrorKey: MessageKey | null;
}

export interface ConnectDecision {
  ok: boolean;
  state: MultiplayerState;
}

const ROOM_NAME_PATTERN = /^[a-z0-9-]{3,24}$/;

const SERVER_MESSAGE_TYPES = new Set([
  'welcome',
  'lobby',
  'run-plan',
  'run-started',
  'round-wait',
  'round-start',
  'round-reveal',
  'answer-dot',
  'run-end',
  'error',
  'state',
]);

export const NICKNAME_MIN_LENGTH = 1;
export const NICKNAME_MAX_LENGTH = 20;
export const ROOM_NAME_MIN_LENGTH = 3;
export const ROOM_NAME_MAX_LENGTH = 24;

/**
 * Room names are normalized exactly like the room server does: trim,
 * lower-case, collapse inner whitespace to one hyphen, then validate.
 * The Worker cannot be imported by the static site, so the rule is repeated
 * here and covered by the client tests.
 */
export function normalizeRoomName(raw: string): string | null {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, '-');

  return ROOM_NAME_PATTERN.test(normalized) ? normalized : null;
}

export function normalizeNickname(raw: string): string | null {
  const trimmed = raw.trim();

  return trimmed.length >= NICKNAME_MIN_LENGTH &&
    trimmed.length <= NICKNAME_MAX_LENGTH
    ? trimmed
    : null;
}

export function invalidRoomNameKey(): MessageKey {
  return 'mp.form.roomError';
}

export function invalidRoomNameCopy(): string {
  return t(invalidRoomNameKey());
}

const ERROR_KEYS: Record<ErrorCode, MessageKey> = {
  'room-exists': 'mp.error.roomExists',
  'room-not-found': 'mp.error.roomNotFound',
  'room-full': 'mp.error.roomFull',
  'invalid-name': 'mp.error.invalidName',
  'invalid-nickname': 'mp.error.invalidNickname',
  'quota-exhausted': 'mp.error.quotaExhausted',
  'bad-message': 'mp.error.badMessage',
};

/** Every server error code maps to a translation key, never to server text. */
export function errorKey(code: ErrorCode | null): MessageKey {
  return code === null
    ? 'mp.error.badMessage'
    : (ERROR_KEYS[code] ?? 'mp.error.badMessage');
}

/** The error card heading, resolved at render time so it follows the locale. */
export function errorTitleKey(code: ErrorCode | null): MessageKey {
  switch (code) {
    case 'room-not-found':
      return 'mp.error.roomNotFoundTitle';
    case 'room-exists':
      return 'mp.error.roomExistsTitle';
    case 'room-full':
      return 'mp.error.roomFullTitle';
    case 'quota-exhausted':
      return 'mp.error.busyTitle';
    default:
      return 'mp.error.connectTitle';
  }
}

/** English-or-current-locale copy for callers that need a string now. */
export function errorCopy(code: ErrorCode): string {
  return t(errorKey(code));
}

export function createMultiplayerState(
  prefill: MultiplayerPrefill = {},
): MultiplayerState {
  const roomInput = prefill.roomInput ?? '';
  const intent =
    prefill.intent ?? (roomInput.trim().length > 0 ? 'join' : 'create');

  return {
    view: 'form',
    intent,
    nickname: prefill.nickname ?? '',
    roomInput,
    roomName: '',
    playerId: null,
    role: null,
    resumeToken: null,
    members: [],
    seatedPlayerIds: [],
    spectatorPlayerIds: [],
    startedAt: null,
    errorCode: null,
    formErrorKey: null,
  };
}

export function validateForm(state: MultiplayerState): FormValidation {
  const nickname = normalizeNickname(state.nickname);

  if (nickname === null) {
    return {
      ok: false,
      nickname: '',
      roomName: '',
      formErrorKey: 'mp.form.nicknameError',
    };
  }

  const roomName = normalizeRoomName(state.roomInput);

  if (roomName === null) {
    return {
      ok: false,
      nickname,
      roomName: '',
      formErrorKey: invalidRoomNameKey(),
    };
  }

  return { ok: true, nickname, roomName, formErrorKey: null };
}

/**
 * Validate the typed form and move to the connecting view. A failed decision
 * stays on the form so the typed values are not lost.
 */
export function beginConnecting(state: MultiplayerState): ConnectDecision {
  const validation = validateForm(state);

  if (!validation.ok) {
    return {
      ok: false,
      state: {
        ...state,
        view: 'form',
        nickname: validation.nickname || state.nickname,
        formErrorKey: validation.formErrorKey,
      },
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      view: 'connecting',
      nickname: validation.nickname,
      roomName: validation.roomName,
      errorCode: null,
      formErrorKey: null,
    },
  };
}

export function applyServerMessage(
  state: MultiplayerState,
  message: ServerMessage,
): MultiplayerState {
  switch (message.type) {
    case 'welcome':
      return applyWelcome(state, message);
    case 'lobby':
      return {
        ...state,
        view: state.view === 'run-started' ? 'run-started' : 'lobby',
        roomName: message.roomName,
        members: message.members,
        seatedPlayerIds: message.seatedPlayerIds,
        spectatorPlayerIds: message.spectatorPlayerIds,
        errorCode: null,
        formErrorKey: null,
      };
    case 'run-started':
      return {
        ...state,
        view: 'run-started',
        startedAt: message.startedAt,
        errorCode: null,
        formErrorKey: null,
      };
    case 'run-end':
      // The final table stays on screen, while the lobby snapshot opens the
      // rematch ready-up with every ready flag reset by the server.
      return applySnapshot(state, message.lobby, state.startedAt);
    case 'state':
      return applySnapshot(state, message.snapshot, state.startedAt);
    case 'error':
      return {
        ...state,
        view: 'error',
        errorCode: message.code,
        formErrorKey: null,
      };
    default:
      // Round messages belong to later multiplayer tickets. Keep the lobby
      // intact until those views exist.
      return state;
  }
}

function applyWelcome(
  state: MultiplayerState,
  message: Extract<ServerMessage, { type: 'welcome' }>,
): MultiplayerState {
  return {
    ...applySnapshot(state, message.snapshot, null),
    view: message.snapshot.phase === 'lobby' ? 'lobby' : 'run-started',
    playerId: message.playerId,
    role: message.role,
    resumeToken: message.resumeToken,
  };
}

function applySnapshot(
  state: MultiplayerState,
  snapshot: RoomSnapshot,
  startedAt: number | null,
): MultiplayerState {
  return {
    ...state,
    roomName: snapshot.roomName,
    members: snapshot.members,
    seatedPlayerIds: memberIds(snapshot.members, 'seated'),
    spectatorPlayerIds: memberIds(snapshot.members, 'spectator'),
    startedAt,
  };
}

function memberIds(
  members: readonly LobbyMember[],
  role: PlayerRole,
): string[] {
  return members
    .filter((member) => member.role === role)
    .map((member) => member.playerId);
}

/** A dropped or refused connection always keeps the escape hatch to solo. */
export function applyConnectionLost(
  state: MultiplayerState,
): MultiplayerState {
  if (state.view === 'form') {
    return state;
  }

  return {
    ...state,
    view: 'offline',
    errorCode: null,
    formErrorKey: null,
  };
}

export function backToForm(state: MultiplayerState): MultiplayerState {
  return {
    ...state,
    view: 'form',
    roomInput: state.roomName || state.roomInput,
    roomName: '',
    playerId: null,
    role: null,
    resumeToken: null,
    members: [],
    seatedPlayerIds: [],
    spectatorPlayerIds: [],
    startedAt: null,
    errorCode: null,
    formErrorKey: null,
  };
}

export function localMember(
  state: MultiplayerState,
): LobbyMember | undefined {
  if (state.playerId === null) {
    return undefined;
  }

  return state.members.find((member) => member.playerId === state.playerId);
}

export function readyToggleMessage(
  state: MultiplayerState,
): ClientMessage | null {
  if (
    (state.view !== 'lobby' && state.view !== 'run-started') ||
    state.role !== 'seated' ||
    state.playerId === null
  ) {
    return null;
  }

  const me = localMember(state);

  if (me === undefined) {
    return null;
  }

  return me.ready ? { type: 'unready' } : { type: 'ready' };
}

export function lobbyStatusKey(state: MultiplayerState): MessageKey {
  const seated = state.seatedPlayerIds.length;

  if (seated < 2) {
    return 'mp.status.waitingForPlayer';
  }

  const seatedMembers = state.members.filter(
    (member) => member.role === 'seated',
  );

  if (seatedMembers.every((member) => member.ready)) {
    return 'mp.status.starting';
  }

  return 'mp.status.waitingForReady';
}

/** Resolved at render time so the line follows a language change. */
export function lobbyStatusCopy(state: MultiplayerState): string {
  return t(lobbyStatusKey(state));
}

/** The room server hands out one normalized URL path per room. */
export function roomSocketUrl(serverUrl: string, roomName: string): string {
  return `${serverUrl.replace(/\/+$/, '')}/room/${encodeURIComponent(roomName)}`;
}

/** Parse one text frame from the room server, ignoring malformed payloads. */
export function parseServerMessage(raw: string): ServerMessage | null {
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const type = (value as { type?: unknown }).type;

  if (typeof type !== 'string' || !SERVER_MESSAGE_TYPES.has(type)) {
    return null;
  }

  return value as ServerMessage;
}

export interface RoomConnectionOptions {
  serverUrl: string;
  roomName: string;
  nickname: string;
  intent: ClientIntent;
  resumeToken?: string;
  onMessage(message: ServerMessage): void;
  onUnreachable(): void;
  socketFactory?(url: string): WebSocket;
  timeoutMs?: number;
}

/**
 * One WebSocket per player. The socket only exists after the player submits
 * the create/join form, so the solo path never contacts the room server.
 */
export class RoomConnection {
  private readonly socket: WebSocket;

  private readonly onMessage: (message: ServerMessage) => void;

  private readonly onUnreachable: () => void;

  private intentionalClose = false;

  private serverError = false;

  private welcomed = false;

  private failed = false;

  private timeout: ReturnType<typeof setTimeout> | null = null;

  constructor(options: RoomConnectionOptions) {
    this.onMessage = options.onMessage;
    this.onUnreachable = options.onUnreachable;

    const factory =
      options.socketFactory ?? ((url: string) => new WebSocket(url));

    this.socket = factory(roomSocketUrl(options.serverUrl, options.roomName));

    this.socket.addEventListener('open', () => {
      this.send({
        type: 'hello',
        nickname: options.nickname,
        intent: options.intent,
        ...(options.resumeToken === undefined
          ? {}
          : { resumeToken: options.resumeToken }),
      });
    });

    this.socket.addEventListener('message', (event) => {
      this.clearTimeout();

      if (typeof event.data !== 'string') {
        return;
      }

      const message = parseServerMessage(event.data);

      if (message === null) {
        return;
      }

      if (message.type === 'welcome') {
        this.welcomed = true;
      }

      if (message.type === 'error') {
        this.serverError = true;
      }

      this.onMessage(message);
    });

    this.socket.addEventListener('error', () => {
      // Browsers usually follow an error with a close event. Report the
      // unreachable state now so the player does not sit on "Connecting…".
      if (!this.welcomed) {
        this.fail();
      }
    });

    this.socket.addEventListener('close', () => {
      this.clearTimeout();

      if (this.intentionalClose || this.serverError || this.failed) {
        return;
      }

      this.fail();
    });

    const timeoutMs = options.timeoutMs ?? 8_000;

    this.timeout = setTimeout(() => {
      if (this.welcomed) {
        return;
      }

      this.intentionalClose = true;

      try {
        this.socket.close();
      } catch {
        // The socket may already be closed; the state still becomes offline.
      }

      this.fail();
    }, timeoutMs);
  }

  setReady(ready: boolean): boolean {
    return this.send(ready ? { type: 'ready' } : { type: 'unready' });
  }

  sendClipReady(roundIndex: number): boolean {
    return this.send({ type: 'clip-ready', roundIndex });
  }

  sendClipFailed(roundIndex: number): boolean {
    return this.send({ type: 'clip-failed', roundIndex });
  }

  /** The only answer payload the server accepts: the chosen option id. */
  sendAnswer(optionId: string): boolean {
    return this.send({ type: 'answer', optionId });
  }

  leave(): void {
    if (this.intentionalClose) {
      return;
    }

    this.send({ type: 'leave' });
    this.intentionalClose = true;
    this.clearTimeout();

    try {
      this.socket.close(1000, 'Left the room');
    } catch {
      // Nothing else to clean up.
    }
  }

  dispose(): void {
    this.intentionalClose = true;
    this.clearTimeout();

    try {
      this.socket.close(1000, 'Left the page');
    } catch {
      // Nothing else to clean up.
    }
  }

  private send(message: ClientMessage): boolean {
    if (this.socket.readyState !== 1) {
      return false;
    }

    try {
      this.socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  private fail(): void {
    if (this.failed) {
      return;
    }

    this.failed = true;
    this.onUnreachable();
  }

  private clearTimeout(): void {
    if (this.timeout !== null) {
      clearTimeout(this.timeout);
      this.timeout = null;
    }
  }
}
