import { ROUND_MS } from '../config';
import { clearGifMp4Prefetch, prefetchGifMp4Url } from '../data/giphy';
import type { GameEngine, GameState } from '../game/engine';
import type { Meme } from '../types';
import {
  createMediaError,
  createMemeMediaPlayer,
  MEDIA_SKIP_OPTION_ID,
  releaseMp4Preload,
  warmMp4Cache,
  type MediaErrorInfo,
  type MemeMediaPlayer,
} from './media';
import { renderScreen, type GameSnapshot } from './screens';

export type GameListener = (snapshot: GameSnapshot) => void;

export interface MountGameOptions {
  root: HTMLElement;
  engine: GameEngine;
  memes: readonly Meme[];
  now?: () => number;
  storage?: Storage | null;
}

export interface GameHandle {
  subscribe(listener: GameListener): () => void;
  tick(nowMs: number): void;
  refresh(): void;
  destroy(): void;
}

type EngineSnapshot = Omit<
  GameSnapshot,
  'highScore' | 'isNewHighScore' | 'mediaError'
>;

const HIGH_SCORE_KEY = 'gtm:highscore:v1';

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) {
    return storage;
  }

  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readHighScore(storage: Storage | null): number {
  if (storage === null) {
    return 0;
  }

  try {
    const raw = storage.getItem(HIGH_SCORE_KEY);

    if (raw === null) {
      return 0;
    }

    const parsed = Number.parseInt(raw, 10);

    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeHighScore(storage: Storage | null, score: number): void {
  if (storage === null) {
    return;
  }

  try {
    storage.setItem(HIGH_SCORE_KEY, String(score));
  } catch {
    return;
  }
}

function snapshotOf(engine: GameEngine): EngineSnapshot {
  return {
    state: engine.state,
    round: engine.currentRound,
    roundNumber: engine.roundNumber,
    totalRounds: engine.rounds.length,
    totalScore: engine.totalScore,
    correctCount: engine.correctCount,
  };
}

class GameStore {
  private readonly listeners = new Set<GameListener>();

  private highScore: number;

  private isNewHighScore = false;

  private finishHandled = false;

  private awaitingMedia = false;

  private nextLocked = false;

  private mediaError: MediaErrorInfo | null = null;

  constructor(
    private readonly engine: GameEngine,
    private readonly memes: readonly Meme[],
    private readonly now: () => number,
    private readonly storage: Storage | null,
  ) {
    this.highScore = readHighScore(storage);
  }

  get snapshot(): GameSnapshot {
    return {
      ...snapshotOf(this.engine),
      highScore: this.highScore,
      isNewHighScore: this.isNewHighScore,
      mediaError: this.mediaError,
    };
  }

  subscribe(listener: GameListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);

    return () => {
      this.listeners.delete(listener);
    };
  }

  play(): void {
    this.isNewHighScore = false;
    this.finishHandled = false;
    this.nextLocked = false;
    this.mediaError = null;
    clearGifMp4Prefetch();
    releaseMp4Preload();
    this.engine.startGame(this.memes);
    this.awaitingMedia = true;
    this.emit();
  }

  answer(optionId: string): void {
    if (this.awaitingMedia) {
      return;
    }

    this.engine.answer(optionId, this.now());
    this.emit();
  }

  next(): boolean {
    if (this.nextLocked || this.engine.state !== 'reveal') {
      return false;
    }

    this.nextLocked = true;
    this.mediaError = null;
    this.engine.nextRound();
    const state = this.engine.state as GameState;
    this.awaitingMedia = state === 'playing';

    if (state === 'playing') {
      this.nextLocked = false;
    }

    this.emit();
    return true;
  }

  tick(nowMs: number): void {
    if (this.engine.state !== 'playing' || this.awaitingMedia) {
      return;
    }

    this.engine.tick(nowMs);
    this.emit();
  }

  markMediaReady(nowMs: number): void {
    if (!this.awaitingMedia) {
      return;
    }

    this.awaitingMedia = false;

    if (this.engine.state === 'playing') {
      this.engine.tick(nowMs);
      this.emit();
    }
  }

  reportMediaError(error: MediaErrorInfo): void {
    if (this.engine.state !== 'playing') {
      return;
    }

    this.mediaError = error;
    this.emit();
  }

  retryMedia(): void {
    if (this.engine.state !== 'playing' || this.mediaError === null) {
      return;
    }

    this.mediaError = null;
    this.emit();
  }

  skipMedia(nowMs: number): void {
    if (this.engine.state !== 'playing') {
      return;
    }

    this.awaitingMedia = false;
    this.engine.answer(MEDIA_SKIP_OPTION_ID, nowMs);
    this.emit();
  }

  private emit(): void {
    if (this.engine.state === 'finished' && !this.finishHandled) {
      this.finishHandled = true;
      const score = this.engine.totalScore;

      if (score > this.highScore) {
        this.highScore = score;
        this.isNewHighScore = score > 0;
        writeHighScore(this.storage, this.highScore);
      }
    }

    if (this.engine.state !== 'finished') {
      this.finishHandled = false;
    }

    const snapshot = this.snapshot;

    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

const REVEAL_ADVANCE_MS = 1500;

export function mountGame({
  root,
  engine,
  memes,
  now = () => performance.now(),
  storage,
}: MountGameOptions): GameHandle {
  const store = new GameStore(engine, memes, now, resolveStorage(storage));
  let revealStartedAt: number | null = null;

  const maybeAutoAdvance = (nowMs: number): void => {
    const snapshot = store.snapshot;

    if (snapshot.state !== 'reveal') {
      revealStartedAt = null;
      return;
    }

    if (revealStartedAt === null) {
      revealStartedAt = nowMs;
      return;
    }

    if (nowMs - revealStartedAt >= REVEAL_ADVANCE_MS) {
      revealStartedAt = null;
      store.next();
    }
  };

  const updateTimer = (snapshot: GameSnapshot): void => {
    const timer = root.querySelector<HTMLElement>('[data-timer]');
    const fill = root.querySelector<HTMLElement>('[data-timer-fill]');
    const text = root.querySelector<HTMLElement>('[data-timer-text]');
    const round = snapshot.round;

    if (timer === null || fill === null || text === null || round === null) {
      return;
    }

    const elapsed = Math.min(Math.max(round.elapsedMs, 0), ROUND_MS);
    const remaining = Math.max(0, ROUND_MS - elapsed);
    const percent = (remaining / ROUND_MS) * 100;

    fill.style.width = `${percent}%`;
    timer.setAttribute('aria-valuenow', String(Math.round(percent)));
    text.textContent = `${(remaining / 1000).toFixed(1)}s`;
  };

  const media: MemeMediaPlayer = createMemeMediaPlayer();

  const handleClick = (event: MouseEvent): void => {
    const target = event.target;

    if (!(target instanceof Element)) {
      return;
    }

    const button = target.closest<HTMLButtonElement>('[data-action]');

    if (button === null || !root.contains(button)) {
      return;
    }

    switch (button.dataset.action) {
      case 'play':
      case 'play-again':
        store.play();
        break;
      case 'answer': {
        const optionId = button.dataset.optionId;

        if (optionId !== undefined) {
          store.answer(optionId);
        }
        break;
      }
      case 'advance':
      case 'next':
        revealStartedAt = null;
        store.next();
        break;
      case 'use-media-fallback':
        store.retryMedia();

        if (!media.useFallback()) {
          store.reportMediaError(createMediaError('MISSING_MEDIA'));
        }
        break;
      case 'skip-media':
        store.skipMedia(now());
        break;
      default:
        break;
    }
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;

    if (
      (target instanceof Element &&
        target.closest('[data-language-switcher]') !== null) ||
      document.querySelector('[data-language-switcher][data-open="true"]') !== null
    ) {
      return;
    }

    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const snapshot = store.snapshot;

    if (snapshot.state === 'reveal') {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        const target = event.target;

        if (
          target instanceof HTMLButtonElement &&
          target.dataset.action === 'next'
        ) {
          return;
        }

        event.preventDefault();
        revealStartedAt = null;
        store.next();
      }

      return;
    }

    const optionIndex = Number.parseInt(event.key, 10) - 1;

    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
      return;
    }

    if (snapshot.state !== 'playing' || snapshot.round === null) {
      return;
    }

    const option = snapshot.round.options[optionIndex];

    if (option === undefined) {
      return;
    }

    event.preventDefault();
    store.answer(option.id);
  };

  const prefetchNextRound = (snapshot: GameSnapshot): void => {
    if (snapshot.state !== 'playing' && snapshot.state !== 'reveal') {
      return;
    }

    const next = engine.rounds[engine.currentRoundIndex + 1];
    const giphyId = next?.meme.media.giphyId;

    if (
      next?.meme.media.provider !== 'giphy' ||
      typeof giphyId !== 'string' ||
      giphyId.trim().length === 0
    ) {
      return;
    }

    void prefetchGifMp4Url(giphyId).then((url) => {
      if (url !== null) {
        warmMp4Cache(url);
      }
    });
  };

  const syncMedia = (snapshot: GameSnapshot): void => {
    const round = snapshot.round;
    const isRound = snapshot.state === 'playing' || snapshot.state === 'reveal';
    const stage = root.querySelector<HTMLElement>('[data-media-stage]');

    if (!isRound || round === null || stage === null) {
      media.unmount();
      return;
    }

    media.mount({
      container: stage,
      meme: round.meme,
      onReady: () => store.markMediaReady(now()),
      onError: (error) => store.reportMediaError(error),
    });

    if (snapshot.state === 'reveal') {
      media.reveal();
    } else {
      media.setElapsed(round.elapsedMs);
    }

    prefetchNextRound(snapshot);
  };

  let renderedKey: string | null = null;

  const renderSnapshot = (snapshot: GameSnapshot): void => {
    const mediaKey =
      snapshot.mediaError === null
        ? 'media-ok'
        : `media-error:${snapshot.mediaError.code}:${snapshot.mediaError.fallbackAvailable ? 'fallback' : 'no-fallback'}`;
    const key = `${snapshot.state}:${snapshot.roundNumber}:${snapshot.totalRounds}:${mediaKey}`;

    if (key === renderedKey) {
      updateTimer(snapshot);
      syncMedia(snapshot);
      return;
    }

    renderedKey = key;
    root.innerHTML = renderScreen(snapshot);
    updateTimer(snapshot);
    syncMedia(snapshot);
  };

  const unsubscribe = store.subscribe(renderSnapshot);

  root.addEventListener('click', handleClick);
  window.addEventListener('keydown', handleKeyDown);

  return {
    subscribe: (listener) => store.subscribe(listener),
    tick: (nowMs) => {
      store.tick(nowMs);
      maybeAutoAdvance(nowMs);
    },
    refresh: () => {
      renderedKey = null;
      renderSnapshot(store.snapshot);
    },
    destroy: () => {
      unsubscribe();
      root.removeEventListener('click', handleClick);
      window.removeEventListener('keydown', handleKeyDown);
      media.unmount();
      root.innerHTML = '';
    },
  };
}
