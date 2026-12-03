import { ROUNDS_PER_GAME, ROUND_MS } from '../config';
import type { GameState, RoundState } from '../game/engine';
import {
  MEDIA_SKIP_OPTION_ID,
  type MediaErrorInfo,
} from './media';

export interface GameSnapshot {
  state: GameState;
  round: RoundState | null;
  roundNumber: number;
  totalRounds: number;
  totalScore: number;
  correctCount: number;
  highScore: number;
  isNewHighScore: boolean;
  mediaError: MediaErrorInfo | null;
}

/**
 * The solo screen is the default. Multiplayer reuses the same markup and only
 * changes the reveal hint, the timer label, and whether answers are interactive.
 */
export interface RoundScreenOptions {
  mode?: 'solo' | 'multiplayer';
  answersDisabled?: boolean;
  timerLabel?: string;
  spectator?: boolean;
  /** Extra reveal content, already escaped, for the multiplayer leaderboard. */
  revealDetails?: string;
  /**
   * Answer-dot markup for the current round. `undefined` keeps the solo timer
   * untouched; an empty string still reserves the multiplayer dot track so the
   * first answer cannot change the layout.
   */
  timerDots?: string;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function formatScore(score: number): string {
  return score.toLocaleString('en-US');
}

function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL;

  return `${base.endsWith('/') ? base : `${base}/`}${path}`;
}

function renderMediaErrorCard(error: MediaErrorInfo, interactive: boolean): string {
  const fallbackButton = error.fallbackAvailable
    ? '<button type="button" class="button button--secondary" data-action="use-media-fallback">Use fallback clip</button>'
    : '';
  const hint = error.fallbackAvailable
    ? 'Use the fallback clip, or continue without a clip. Continuing scores 0 points for this round.'
    : 'You can continue without a clip. This round scores 0 points.';

  return `
    <div class="media-error" role="status">
      <p class="media-error__title">${escapeHtml(error.title)}</p>
      <p class="media-error__message">${escapeHtml(error.message)}</p>
      ${
        interactive
          ? `
            <p class="media-error__hint">${hint}</p>
            <div class="media-error__actions">
              ${fallbackButton}
              <button type="button" class="button button--primary" data-action="skip-media">Continue without clip</button>
            </div>
          `
          : ''
      }
    </div>
  `;
}

export function renderStartScreen(): string {
  const seconds = Math.round(ROUND_MS / 1000);

  return `
    <main class="screen screen--start">
      <section class="panel panel--start">
        <p class="eyebrow">A quick meme quiz</p>
        <h1 class="title">Guess the Meme</h1>
        <p class="lead">
          A meme clip starts blurred and sharpens over ${seconds} seconds.
          Pick the right name before the time runs out.
        </p>
        <ul class="rules">
          <li><strong>${ROUNDS_PER_GAME} rounds</strong> with four answers each.</li>
          <li><strong>Answer fast</strong> to score more points.</li>
          <li><strong>One guess</strong> per round.</li>
        </ul>
        <div class="start-actions">
          <button type="button" class="button button--primary" data-action="play">Play</button>
          <button type="button" class="button button--secondary" data-action="open-multiplayer">Play with friends</button>
        </div>
      </section>
    </main>
  `;
}

export function renderRoundScreen(
  snapshot: GameSnapshot,
  screenOptions: RoundScreenOptions = {},
): string {
  const round = snapshot.round;

  if (round === null) {
    return renderStartScreen();
  }

  const totalRounds = snapshot.totalRounds || ROUNDS_PER_GAME;
  const roundNumber = snapshot.roundNumber || 1;
  const isReveal = snapshot.state === 'reveal';
  const isMultiplayer = screenOptions.mode === 'multiplayer';
  const isSpectator = isMultiplayer && screenOptions.spectator === true;
  const answersDisabled = isReveal || screenOptions.answersDisabled === true;
  const timerLabel = screenOptions.timerLabel ?? 'Time left';

  const elapsedMs = Math.min(Math.max(round.elapsedMs, 0), ROUND_MS);
  const remainingMs = Math.max(0, ROUND_MS - elapsedMs);
  const remainingPercent = (remainingMs / ROUND_MS) * 100;
  const remainingSeconds = (remainingMs / 1000).toFixed(1);
  const showDotTrack = screenOptions.timerDots !== undefined;

  const options = round.options
    .map((option, index) => {
      const selected = round.selectedOptionId === option.id;
      const isCorrectOption = option.id === round.meme.id;
      const pressed = selected ? ' aria-pressed="true"' : '';

      let modifier = '';
      if (isReveal && isCorrectOption) {
        modifier = ' answer--correct';
      } else if (isReveal && selected) {
        modifier = ' answer--wrong';
      }

      return `
        <button
          type="button"
          class="answer${modifier}"
          data-action="answer"
          data-option-id="${escapeHtml(option.id)}"
          ${answersDisabled ? 'disabled' : ''}${pressed}
        >
          <span class="answer__index">${index + 1}</span>
          <span class="answer__name">${escapeHtml(option.name)}</span>
        </button>
      `;
    })
    .join('');

  const mediaError = snapshot.mediaError;
  const mediaSkipped = round.selectedOptionId === MEDIA_SKIP_OPTION_ID;
  const stageContent =
    mediaError !== null
      ? renderMediaErrorCard(mediaError, !isReveal && !isMultiplayer)
      : `
        <div class="media-loading" data-media-loading role="status" aria-live="polite">
          <span class="media-loading__spinner" aria-hidden="true"></span>
          <span class="media-loading__text">Loading clip…</span>
          <span class="media-skeleton" aria-hidden="true">
            <span class="media-skeleton__bar media-skeleton__bar--wide"></span>
            <span class="media-skeleton__bar media-skeleton__bar--medium"></span>
            <span class="media-skeleton__bar media-skeleton__bar--short"></span>
          </span>
        </div>
      `;

  let revealOverlay = '';

  if (isReveal) {
    let headline: string;

    if (isSpectator) {
      headline = 'Round over';
    } else if (round.correct) {
      headline = `Correct! +${formatScore(round.score)} points`;
    } else if (mediaSkipped) {
      headline = 'Clip unavailable. +0 points';
    } else if (isMultiplayer && round.timedOut) {
      headline = "Time's up! +0 points";
    } else if (isMultiplayer) {
      headline = 'Not quite. +0 points';
    } else if (round.timedOut) {
      headline = "Time's up! +0 points";
    } else {
      headline = 'Not quite. +0 points';
    }

    const overlayAction = isMultiplayer ? '' : ' data-action="advance"';
    const overlayModifier = isMultiplayer ? ' reveal-overlay--static' : '';
    const hint = isMultiplayer
      ? 'The room starts the following round automatically.'
      : 'Tap the clip or press Enter to continue';
    const revealDetails = screenOptions.revealDetails ?? '';
    const cardModifier =
      isSpectator
        ? ''
        : round.correct
          ? ' reveal-overlay__card--correct'
          : ' reveal-overlay__card--wrong';

    revealOverlay = `
      <div class="reveal-overlay${overlayModifier}"${overlayAction} aria-live="polite">
        <div class="reveal-overlay__card${cardModifier}">
          <p class="reveal-overlay__headline">${headline}</p>
          <p class="reveal-overlay__answer">The answer was <strong>${escapeHtml(round.meme.name)}</strong>.</p>${revealDetails}
          <p class="reveal-overlay__hint">${hint}</p>
        </div>
      </div>
    `;
  }

  const watchingNote = isSpectator
    ? `
      <p class="mp-watch" role="status">
        <span class="mp-watch__badge">Watching</span>
        <span class="mp-watch__note">You can join the next game.</span>
      </p>
    `
    : '';

  return `
    <main class="screen screen--round">
      <header class="round-header">
        <span class="eyebrow">Guess the Meme</span>
        <span class="round-header__count">Round ${roundNumber} of ${totalRounds}</span>
      </header>
      ${watchingNote}
      <section class="timer-block${showDotTrack ? ' timer-block--dots' : ''}" aria-label="Round timer">
        <div
          class="timer${showDotTrack ? ' timer--dots' : ''}"
          role="progressbar"
          aria-label="Time remaining"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow="${Math.round(remainingPercent)}"
          data-timer
        >
          <div class="timer__fill" data-timer-fill style="width: ${remainingPercent.toFixed(2)}%"></div>
          ${showDotTrack ? `<div class="timer__dots" data-timer-dots>${screenOptions.timerDots}</div>` : ''}
        </div>
        <div class="timer__meta">
          <span aria-live="polite">${escapeHtml(timerLabel)}</span>
          <span class="timer__value" data-timer-text>${remainingSeconds}s</span>
        </div>
      </section>
      <section class="meme-stage" aria-label="Meme clip">
        <div
          class="meme-stage__frame${mediaError !== null ? ' meme-stage__frame--error' : ''}"
          data-media-stage
        >
          ${stageContent}
          ${revealOverlay}
        </div>
        <div class="round-attribution">
          <img
            class="giphy-attribution"
            src="${escapeHtml(assetUrl('powered-by-giphy.png'))}"
            alt="Powered by GIPHY"
            width="641"
            height="85"
          />
        </div>
      </section>
      <section class="answers" aria-label="Answer choices, keys 1 to 4">
        ${options}
      </section>
    </main>
  `;
}

export function renderEndScreen(snapshot: GameSnapshot): string {
  const totalRounds = snapshot.totalRounds || ROUNDS_PER_GAME;

  return `
    <main class="screen screen--end">
      <section class="panel panel--end">
        <p class="eyebrow">Game over</p>
        <h1 class="title title--compact">Your score</h1>
        <p class="final-score">${formatScore(snapshot.totalScore)}</p>
        <p class="lead">${snapshot.correctCount} of ${totalRounds} correct</p>
        ${
          snapshot.isNewHighScore
            ? '<p class="record-badge">New high score!</p>'
            : ''
        }
        <div class="score-grid">
          <div class="score-card">
            <span class="score-card__label">High score</span>
            <span class="score-card__value">${formatScore(snapshot.highScore)}</span>
          </div>
        </div>
        <button type="button" class="button button--primary" data-action="play-again">Play again</button>
      </section>
    </main>
  `;
}

export function renderScreen(snapshot: GameSnapshot): string {
  switch (snapshot.state) {
    case 'finished':
      return renderEndScreen(snapshot);
    case 'playing':
    case 'reveal':
      return renderRoundScreen(snapshot);
    case 'idle':
    default:
      return renderStartScreen();
  }
}
