/**
 * Shared messages between the static client and the room Worker.
 * The server is authoritative: clients send actions and render snapshots.
 */

export type ClientIntent = 'create' | 'join';

/**
 * The exact English copy shown whenever a free-plan guard refuses a new room
 * or a new join. Shared so the Worker and the static site cannot drift.
 */
export const MULTIPLAYER_BUSY_MESSAGE =
  'Multiplayer is busy right now. Try again later, or play solo.';

export type PlayerRole = 'seated' | 'spectator';

export type RoomPhase = 'lobby' | 'loading' | 'round' | 'reveal' | 'results';

export interface HelloMessage {
  type: 'hello';
  nickname: string;
  intent: ClientIntent;
  resumeToken?: string;
}

export interface ReadyMessage {
  type: 'ready';
}

export interface UnreadyMessage {
  type: 'unready';
}

export interface ClipReadyMessage {
  type: 'clip-ready';
  roundIndex: number;
}

export interface ClipFailedMessage {
  type: 'clip-failed';
  roundIndex: number;
}

export interface AnswerMessage {
  type: 'answer';
  optionId: string;
}

export interface LeaveMessage {
  type: 'leave';
}

export type ClientMessage =
  | HelloMessage
  | ReadyMessage
  | UnreadyMessage
  | ClipReadyMessage
  | ClipFailedMessage
  | AnswerMessage
  | LeaveMessage;

export interface LobbyMember {
  playerId: string;
  nickname: string;
  role: PlayerRole;
  ready: boolean;
  connected: boolean;
  /** Stable player color from the room palette, as a CSS hex value. */
  color?: string;
}

export interface LeaderboardEntry {
  playerId: string;
  nickname: string;
  score: number;
  correctCount: number;
  joinedAt: number;
  /** Stable player color from the room palette, as a CSS hex value. */
  color?: string;
}

export interface RoundOption {
  id: string;
  name: string;
}

export interface RunPlanRound {
  memeId: string;
  options: RoundOption[];
}

/**
 * The server's one official plan for a run. `seed` is an unsigned 32-bit
 * decimal string; the same seed and catalog reproduce these rounds and option
 * order. Clients prefetch from it and never select or reshuffle on their own.
 */
export interface RunPlan {
  seed: string;
  rounds: RunPlanRound[];
}

/** A marker for one accepted answer on the current round's timer bar. */
export interface RoundAnswerDot {
  playerId: string;
  elapsedMs: number;
  correct: boolean;
}

export interface RoomSnapshot {
  roomName: string;
  phase: RoomPhase;
  serverTime: number;
  roundIndex: number;
  members: LobbyMember[];
  leaderboard: LeaderboardEntry[];
  /**
   * Every accepted answer in the current round, so a reconnecting or late
   * client can draw the dots without one extra message per answer.
   */
  answerDots?: RoundAnswerDot[];
}

export interface WelcomeMessage {
  type: 'welcome';
  playerId: string;
  role: PlayerRole;
  resumeToken: string;
  snapshot: RoomSnapshot;
}

export interface LobbyMessage {
  type: 'lobby';
  roomName: string;
  seatedPlayerIds: string[];
  spectatorPlayerIds: string[];
  members: LobbyMember[];
}

export interface RunPlanMessage {
  type: 'run-plan';
  plan: RunPlan;
}

/**
 * Emitted the moment the last seated player becomes ready. The server sends
 * the matching `run-plan` first so every client can prefetch the same clips.
 */
export interface RunStartedMessage {
  type: 'run-started';
  startedAt: number;
}

export interface RoundWaitMessage {
  type: 'round-wait';
  roundIndex: number;
  waitingPlayerIds: string[];
}

export interface RoundStartMessage {
  type: 'round-start';
  roundIndex: number;
  roundStartedAt: number;
}

export interface PlayerRoundResult {
  playerId: string;
  optionId: string | null;
  correct: boolean;
  score: number;
  elapsedMs: number;
}

export interface RoundRevealMessage {
  type: 'round-reveal';
  roundIndex: number;
  correctOptionId: string;
  firstCorrectPlayerId: string | null;
  results: PlayerRoundResult[];
  leaderboard: LeaderboardEntry[];
}

/**
 * One accepted answer. It deliberately carries no option id: only the answer
 * time and whether it was correct are shared with the room.
 */
export interface AnswerDotMessage {
  type: 'answer-dot';
  roundIndex: number;
  playerId: string;
  elapsedMs: number;
  correct: boolean;
}

export interface RunEndMessage {
  type: 'run-end';
  leaderboard: LeaderboardEntry[];
  lobby: RoomSnapshot;
}

export type ErrorCode =
  | 'bad-message'
  | 'invalid-name'
  | 'invalid-nickname'
  | 'room-exists'
  | 'room-not-found'
  | 'room-full'
  | 'quota-exhausted';

export interface ErrorMessage {
  type: 'error';
  code: ErrorCode;
  message: string;
}

export interface StateMessage {
  type: 'state';
  snapshot: RoomSnapshot;
}

export type ServerMessage =
  | WelcomeMessage
  | LobbyMessage
  | RunPlanMessage
  | RunStartedMessage
  | RoundWaitMessage
  | RoundStartMessage
  | RoundRevealMessage
  | AnswerDotMessage
  | RunEndMessage
  | ErrorMessage
  | StateMessage;
