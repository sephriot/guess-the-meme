import { ROUND_MS } from '../config';
import type { Meme } from '../types';
import type {
  AnswerDotMessage,
  AnswerMessage,
  LeaderboardEntry,
  PlayerRoundResult,
  RoundAnswerDot,
  RoundOption,
  RoundRevealMessage,
  RoundStartMessage,
  RoundWaitMessage,
  RunEndMessage,
  RunPlan,
  RunPlanRound,
} from './protocol';

/**
 * A remote run is driven only by server messages. The adapter keeps no local
 * score and never opens the next round; it only mirrors the official plan and
 * official clock so the shared round screen can render them.
 */
export type RemoteRunPhase = 'waiting' | 'playing' | 'reveal' | 'finished';

export interface RemoteRunRound {
  index: number;
  meme: Meme;
  options: Meme[];
  correctOptionId: string;
  /** The official start time, or null while the room is still loading the clip. */
  startedAt: number | null;
  /** Server-time elapsed for blur and the countdown, clamped to the round length. */
  elapsedMs: number;
  remainingMs: number;
  /** The option this client sent. The server remains the judge of correctness. */
  selectedOptionId: string | null;
  /** The official result for this client after a reveal. */
  result: PlayerRoundResult | null;
}

export interface RemoteRunView {
  phase: RemoteRunPhase;
  roundIndex: number;
  totalRounds: number;
  round: RemoteRunRound | null;
  serverNow: number;
  roundStartedAt: number | null;
  leaderboard: LeaderboardEntry[];
  firstCorrectPlayerId: string | null;
  /** Accepted answer markers for the current round only. */
  answerDots: RoundAnswerDot[];
}

export interface RemoteRunOptions {
  plan: RunPlan;
  memes: readonly Meme[];
  localPlayerId: string;
  /** serverTime - clientTime, so clientNowMs + serverOffsetMs is server time. */
  serverOffsetMs: number;
  /** A reconnect can resume in the middle of the run. */
  initialRoundIndex?: number;
  /** Dots already present in the current round when a client reconnects. */
  initialAnswerDots?: readonly RoundAnswerDot[];
}

function clampElapsed(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return 0;
  }

  return Math.min(elapsedMs, ROUND_MS);
}

function clampIndex(index: number, totalRounds: number): number {
  if (!Number.isInteger(index) || index < 0) {
    return 0;
  }

  return Math.min(index, Math.max(0, totalRounds - 1));
}

function fallbackMeme(id: string, name: string): Meme {
  return {
    id,
    name,
    aliases: [],
    tags: [],
    difficulty: 'medium',
    sfw: true,
    media: { provider: 'local' },
  };
}

export class RemoteRunAdapter {
  private readonly plan: RunPlan;

  private readonly catalog: ReadonlyMap<string, Meme>;

  private readonly localPlayerId: string;

  private readonly serverOffsetMs: number;

  private phase: RemoteRunPhase = 'waiting';

  private index = 0;

  private roundStartedAt: number | null = null;

  private selectedOptionId: string | null = null;

  private reveal: RoundRevealMessage | null = null;

  private leaderboard: LeaderboardEntry[] = [];

  private answerDots: RoundAnswerDot[] = [];

  constructor({
    plan,
    memes,
    localPlayerId,
    serverOffsetMs,
    initialRoundIndex = 0,
    initialAnswerDots = [],
  }: RemoteRunOptions) {
    this.plan = plan;
    this.catalog = new Map(memes.map((meme) => [meme.id, meme]));
    this.localPlayerId = localPlayerId;
    this.serverOffsetMs = Number.isFinite(serverOffsetMs) ? serverOffsetMs : 0;
    this.index = clampIndex(initialRoundIndex, plan.rounds.length);
    this.answerDots = initialAnswerDots.map((dot) => ({
      playerId: dot.playerId,
      elapsedMs: clampElapsed(dot.elapsedMs),
      correct: dot.correct === true,
    }));
  }

  get planRounds(): readonly RunPlanRound[] {
    return this.plan.rounds;
  }

  get currentIndex(): number {
    return this.index;
  }

  get currentPhase(): RemoteRunPhase {
    return this.phase;
  }

  /** Align a local clock reading (for example Date.now) to the room server. */
  serverNow(clientNowMs: number): number {
    return Math.round(clientNowMs + this.serverOffsetMs);
  }

  /**
   * The load wait for one official round. Repeated waits for a round that has
   * already started are ignored, so a late duplicate cannot rewind the client.
   */
  applyRoundWait(message: RoundWaitMessage): void {
    if (this.phase === 'finished') {
      return;
    }

    if (message.roundIndex < this.index) {
      return;
    }

    if (message.roundIndex === this.index && this.phase !== 'waiting') {
      return;
    }

    this.phase = 'waiting';
    this.index = clampIndex(message.roundIndex, this.plan.rounds.length);
    this.roundStartedAt = null;
    this.selectedOptionId = null;
    this.reveal = null;
    this.answerDots = [];
  }

  /** The server opens the official clock. The client never starts a round. */
  applyRoundStart(message: RoundStartMessage): void {
    if (this.phase === 'finished') {
      return;
    }

    if (message.roundIndex < this.index) {
      return;
    }

    if (message.roundIndex === this.index && this.phase === 'reveal') {
      return;
    }

    if (message.roundIndex === this.index && this.phase === 'playing') {
      // A reconnect can repeat the same official start. Keep the submitted
      // answer and the dots already rendered for this round.
      this.roundStartedAt = message.roundStartedAt;
      return;
    }

    // A start for a later round always begins with an empty dot track, even if
    // a test or a future server path skips the preceding round-wait message.
    if (message.roundIndex > this.index) {
      this.answerDots = [];
    }

    this.index = clampIndex(message.roundIndex, this.plan.rounds.length);
    this.phase = 'playing';
    this.roundStartedAt = message.roundStartedAt;
    this.selectedOptionId = null;
    this.reveal = null;
  }

  /**
   * Record one accepted answer marker for the current round. Duplicate frames
   * and markers for another round are ignored, so a reconnect cannot double
   * draw a dot or leak a dot into the next round.
   */
  applyAnswerDot(message: AnswerDotMessage): void {
    if (this.phase === 'finished' || message.roundIndex !== this.index) {
      return;
    }

    if (
      typeof message.playerId !== 'string' ||
      message.playerId.length === 0 ||
      this.answerDots.some((dot) => dot.playerId === message.playerId)
    ) {
      return;
    }

    this.answerDots.push({
      playerId: message.playerId,
      elapsedMs: clampElapsed(message.elapsedMs),
      correct: message.correct === true,
    });
  }

  /** Only an official reveal may show the answer and the result overlay. */
  applyRoundReveal(message: RoundRevealMessage): void {
    if (this.phase === 'finished') {
      return;
    }

    if (message.roundIndex < this.index) {
      return;
    }

    this.index = clampIndex(message.roundIndex, this.plan.rounds.length);
    this.phase = 'reveal';
    this.reveal = message;
    this.leaderboard = message.leaderboard;
  }

  applyRunEnd(message: RunEndMessage): void {
    this.phase = 'finished';
    this.leaderboard = message.leaderboard;
    this.reveal = null;
    this.answerDots = [];
  }

  /**
   * Build the action this client is allowed to send. It contains only the
   * chosen option id; the server stamps the time, checks it, and decides when
   * the round ends. Once a guess is sent, later clicks are ignored locally too.
   */
  answer(optionId: string): AnswerMessage | null {
    if (this.phase !== 'playing' || this.selectedOptionId !== null) {
      return null;
    }

    const planRound = this.plan.rounds[this.index];

    if (
      planRound === undefined ||
      !planRound.options.some((option) => option.id === optionId)
    ) {
      return null;
    }

    this.selectedOptionId = optionId;
    return { type: 'answer', optionId };
  }

  /** The official state for the shared round screen at one local clock reading. */
  view(clientNowMs: number): RemoteRunView {
    const serverNow = this.serverNow(clientNowMs);

    if (this.phase === 'finished') {
      return {
        phase: this.phase,
        roundIndex: this.index,
        totalRounds: this.plan.rounds.length,
        round: null,
        serverNow,
        roundStartedAt: this.roundStartedAt,
        leaderboard: [...this.leaderboard],
        firstCorrectPlayerId: null,
        answerDots: [],
      };
    }

    const planRound = this.plan.rounds[this.index];
    const result = this.localResult();
    const startedAt = this.roundStartedAt;

    let elapsedMs = 0;

    if (this.phase === 'playing' && startedAt !== null) {
      elapsedMs = clampElapsed(serverNow - startedAt);
    } else if (this.phase === 'reveal') {
      elapsedMs =
        result !== null
          ? clampElapsed(result.elapsedMs)
          : startedAt === null
            ? ROUND_MS
            : clampElapsed(serverNow - startedAt);
    }

    return {
      phase: this.phase,
      roundIndex: this.index,
      totalRounds: this.plan.rounds.length,
      round:
        planRound === undefined
          ? null
          : this.buildRound(planRound, elapsedMs, result),
      serverNow,
      roundStartedAt: startedAt,
      leaderboard: [...this.leaderboard],
      firstCorrectPlayerId: this.reveal?.firstCorrectPlayerId ?? null,
      answerDots: [...this.answerDots],
    };
  }

  private buildRound(
    planRound: RunPlanRound,
    elapsedMs: number,
    result: PlayerRoundResult | null,
  ): RemoteRunRound {
    const correctOptionId = this.reveal?.correctOptionId ?? planRound.memeId;
    const selectedOptionId =
      result?.optionId ?? this.selectedOptionId ?? null;

    return {
      index: this.index,
      meme: this.resolveMeme(planRound),
      options: planRound.options.map((option) => this.resolveOption(option)),
      correctOptionId,
      startedAt: this.roundStartedAt,
      elapsedMs,
      remainingMs: Math.max(0, ROUND_MS - elapsedMs),
      selectedOptionId,
      result,
    };
  }

  /** The official plan owns the displayed names; the local catalog owns media. */
  private resolveMeme(planRound: RunPlanRound): Meme {
    const known = this.catalog.get(planRound.memeId);
    const name =
      planRound.options.find((option) => option.id === planRound.memeId)?.name ??
      known?.name ??
      planRound.memeId;

    return known === undefined
      ? fallbackMeme(planRound.memeId, name)
      : { ...known, name };
  }

  private resolveOption(option: RoundOption): Meme {
    const known = this.catalog.get(option.id);

    return known === undefined
      ? fallbackMeme(option.id, option.name)
      : { ...known, name: option.name };
  }

  private localResult(): PlayerRoundResult | null {
    if (this.reveal === null) {
      return null;
    }

    return (
      this.reveal.results.find(
        (entry) => entry.playerId === this.localPlayerId,
      ) ?? null
    );
  }
}

export function createRemoteRun(options: RemoteRunOptions): RemoteRunAdapter {
  return new RemoteRunAdapter(options);
}
