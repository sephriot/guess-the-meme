import type { OptionTuple } from '../game/distractors';
import type { RemoteRunView } from '../multiplayer/run';
import type { MediaErrorInfo } from './media';
import { renderRoundScreen, type GameSnapshot } from './screens';

export interface MultiplayerRoundScreenOptions {
  mediaError: MediaErrorInfo | null;
  canAnswer: boolean;
  spectator: boolean;
}

/** The short timer label never wraps, so answering cannot move the stage. */
export function multiplayerTimerLabel(view: RemoteRunView): string {
  if (view.phase === 'waiting') {
    return 'Waiting for players…';
  }

  if (view.phase === 'reveal') {
    return 'Round over';
  }

  if (view.round !== null && view.round.selectedOptionId !== null) {
    return 'Locked in';
  }

  return 'Time left';
}

/**
 * Reuses the solo round markup with the server's official round data. The
 * snapshot carries no local score; the reveal overlay only reports the official
 * result for this player.
 */
export function remoteGameSnapshot(
  view: RemoteRunView,
  mediaError: MediaErrorInfo | null,
): GameSnapshot {
  const round = view.round;
  const isReveal = view.phase === 'reveal';
  const result = round?.result ?? null;

  return {
    state: isReveal ? 'reveal' : 'playing',
    round:
      round === null
        ? null
        : {
            meme: round.meme,
            options: round.options as OptionTuple,
            startedAt: round.startedAt,
            endedAt:
              isReveal && round.startedAt !== null
                ? round.startedAt + round.elapsedMs
                : null,
            selectedOptionId: round.selectedOptionId,
            correct: isReveal ? (result?.correct ?? false) : null,
            timedOut:
              isReveal && result !== null ? result.optionId === null : false,
            score: isReveal ? (result?.score ?? 0) : 0,
            elapsedMs: round.elapsedMs,
          },
    roundNumber: view.roundIndex + 1,
    totalRounds: view.totalRounds,
    totalScore: 0,
    correctCount: 0,
    highScore: 0,
    isNewHighScore: false,
    mediaError,
  };
}

/** The load wait stays off the round screen until the server starts the clock. */
export function renderMultiplayerRoundWait(
  view: RemoteRunView,
  mediaError: MediaErrorInfo | null,
): string {
  const roundNumber = view.roundIndex + 1;
  const copy =
    mediaError === null
      ? 'Waiting for every player to load the clip…'
      : 'The clip is unavailable. The round will start anyway; answer from the names.';

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer panel--centered" aria-live="polite">
        <p class="eyebrow">Room</p>
        <span class="mp-spinner" aria-hidden="true"></span>
        <h1 class="title title--compact">Round ${roundNumber} is loading</h1>
        <p class="mp-lead">${copy}</p>
        <button type="button" class="button button--ghost" data-action="play-solo">
          Play solo
        </button>
      </section>
    </main>
  `;
}

export function renderMultiplayerRoundScreen(
  view: RemoteRunView,
  options: MultiplayerRoundScreenOptions,
): string {
  const snapshot = remoteGameSnapshot(view, options.mediaError);
  const answered =
    view.round !== null && view.round.selectedOptionId !== null;

  return renderRoundScreen(snapshot, {
    mode: 'multiplayer',
    answersDisabled:
      !options.canAnswer || view.phase !== 'playing' || answered,
    timerLabel: multiplayerTimerLabel(view),
    spectator: options.spectator,
  });
}

/** A per-round key keeps the DOM stable between animation frames. */
export function remoteRoundRenderKey(
  view: RemoteRunView,
  mediaError: MediaErrorInfo | null,
): string {
  const round = view.round;

  return [
    view.phase,
    view.roundIndex,
    round?.meme.id ?? '',
    round?.selectedOptionId ?? '',
    round?.result?.correct ?? '',
    round?.result?.score ?? '',
    mediaError?.code ?? '',
    mediaError?.fallbackAvailable === true ? 'fallback' : '',
  ].join(':');
}

/**
 * The round screen is the whole shared run view. This small results screen is
 * only a placeholder until the leaderboard ticket; it stays in the same
 * one-viewport shell.
 */
export function renderMultiplayerRunComplete(view: RemoteRunView): string {
  const progress =
    view.totalRounds === 1
      ? 'The round is finished.'
      : `All ${view.totalRounds} rounds are finished.`;

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer panel--centered">
        <p class="eyebrow">Room</p>
        <h1 class="title title--compact">Run complete</h1>
        <p class="mp-lead">${progress} Play solo or leave the room.</p>
        <div class="mp-actions">
          <button type="button" class="button button--primary" data-action="play-solo">
            Play solo
          </button>
          <button type="button" class="button button--ghost" data-action="leave-room">
            Leave room
          </button>
        </div>
      </section>
    </main>
  `;
}
