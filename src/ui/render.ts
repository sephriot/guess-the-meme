import type { GameEngine } from '../game/engine';
import type { Meme } from '../types';
import { renderScreen, type GameSnapshot } from './screens';

export type GameListener = (snapshot: GameSnapshot) => void;

export interface MountGameOptions {
  root: HTMLElement;
  engine: GameEngine;
  memes: readonly Meme[];
  now?: () => number;
}

export interface GameHandle {
  subscribe(listener: GameListener): () => void;
  destroy(): void;
}

function snapshotOf(engine: GameEngine): GameSnapshot {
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

  constructor(
    private readonly engine: GameEngine,
    private readonly memes: readonly Meme[],
    private readonly now: () => number,
  ) {}

  get snapshot(): GameSnapshot {
    return snapshotOf(this.engine);
  }

  subscribe(listener: GameListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);

    return () => {
      this.listeners.delete(listener);
    };
  }

  play(): void {
    this.engine.startGame(this.memes, this.now());
    this.emit();
  }

  answer(optionId: string): void {
    this.engine.answer(optionId, this.now());
    this.emit();
  }

  next(): void {
    this.engine.nextRound(this.now());
    this.emit();
  }

  private emit(): void {
    const snapshot = this.snapshot;

    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export function mountGame({
  root,
  engine,
  memes,
  now = () => performance.now(),
}: MountGameOptions): GameHandle {
  const store = new GameStore(engine, memes, now);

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
      case 'next':
        store.next();
        break;
      default:
        break;
    }
  };

  const unsubscribe = store.subscribe((snapshot) => {
    root.innerHTML = renderScreen(snapshot);
  });

  root.addEventListener('click', handleClick);

  return {
    subscribe: (listener) => store.subscribe(listener),
    destroy: () => {
      unsubscribe();
      root.removeEventListener('click', handleClick);
      root.innerHTML = '';
    },
  };
}
