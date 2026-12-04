import { ROUND_MS } from '../config';
import type { OptionTuple } from '../game/distractors';
import { t } from '../i18n';
import type {
  LeaderboardEntry,
  LobbyMember,
  PlayerRole,
  RoundAnswerDot,
} from '../multiplayer/protocol';
import type { RemoteRunView } from '../multiplayer/run';
import type { MediaErrorInfo } from './media';
import { renderRoundScreen, type GameSnapshot } from './screens';

export interface MultiplayerRoundScreenOptions {
  mediaError: MediaErrorInfo | null;
  canAnswer: boolean;
  spectator: boolean;
  localPlayerId?: string | null;
  /** The room members, used for dot colors, names, and accessible labels. */
  members?: readonly LobbyMember[];
}

export interface MultiplayerResultsOptions {
  localPlayerId?: string | null;
  members?: readonly LobbyMember[];
  localRole?: PlayerRole | null;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) => HTML_ESCAPES[character] ?? character,
  );
}

function formatScore(score: number): string {
  return score.toLocaleString('en-US');
}

/** A small stable swatch shown beside every nickname in a table or lobby. */
function renderColorSwatch(color: string | undefined): string {
  if (color === undefined || color.length === 0) {
    return '';
  }

  return `<span class="color-swatch" style="--swatch-color: ${escapeHtml(color)}" aria-hidden="true"></span>`;
}

/**
 * The cumulative table is compact and scroll-free: rank, nickname, correct
 * answers, and points. Long nicknames are clipped by CSS so rows never wrap
 * and the overlay keeps the same height after every round.
 */
function renderLeaderboard(
  entries: readonly LeaderboardEntry[],
  localPlayerId: string | null | undefined,
  options: { final?: boolean } = {},
): string {
  if (entries.length === 0) {
    return '';
  }

  const modifier = options.final === true ? ' mp-table--final' : '';
  const title = t(
    options.final === true ? 'mp.leaderboard.finalTitle' : 'mp.leaderboard.title',
  );
  const rows = entries
    .map((entry, index) => {
      const isLocal =
        localPlayerId !== null &&
        localPlayerId !== undefined &&
        entry.playerId === localPlayerId;
      const you = isLocal
        ? ` <span class="mp-table__you">${t('mp.member.you')}</span>`
        : '';

      return `
        <li class="mp-table__row${isLocal ? ' mp-table__row--you' : ''}">
          <span class="mp-table__rank">${index + 1}</span>
          <span class="mp-table__name">${renderColorSwatch(entry.color)}${escapeHtml(entry.nickname)}${you}</span>
          <span class="mp-table__correct" title="${escapeHtml(t('mp.leaderboard.correctTitle', { count: entry.correctCount }))}">${entry.correctCount}</span>
          <span class="mp-table__score">${formatScore(entry.score)}</span>
        </li>
      `;
    })
    .join('');

  return `
          <div class="mp-table${modifier}" data-leaderboard>
            <p class="mp-table__title">${title}</p>
            <ol class="mp-table__list" aria-label="${title}">
              ${rows}
            </ol>
          </div>`;
}

/** The reveal names the fastest correct player from the server's table. */
function renderRevealDetails(
  view: RemoteRunView,
  localPlayerId: string | null | undefined,
): string {
  if (view.leaderboard.length === 0) {
    return '';
  }

  const first = view.firstCorrectPlayerId;
  const firstEntry =
    first === null
      ? undefined
      : view.leaderboard.find((entry) => entry.playerId === first);
  const firstLine =
    firstEntry === undefined
      ? `<p class="mp-table__first">${t('mp.leaderboard.nobodyCorrect')}</p>`
      : `<p class="mp-table__first">${t('mp.leaderboard.firstCorrect', { name: escapeHtml(firstEntry.nickname) })}</p>`;

  return `${firstLine}${renderLeaderboard(view.leaderboard, localPlayerId)}`;
}

interface DotPlayer {
  nickname: string;
  color: string;
}

/**
 * Build the lookup once per render. Lobby members carry the stable color; the
 * leaderboard is the fallback for a player who already left the room.
 */
function dotPlayerLookup(
  members: readonly LobbyMember[] | undefined,
  leaderboard: readonly LeaderboardEntry[],
): Map<string, DotPlayer> {
  const lookup = new Map<string, DotPlayer>();

  for (const entry of leaderboard) {
    lookup.set(entry.playerId, {
      nickname: entry.nickname,
      color: entry.color ?? '#E6E6E6',
    });
  }

  for (const member of members ?? []) {
    lookup.set(member.playerId, {
      nickname: member.nickname,
      color: member.color ?? lookup.get(member.playerId)?.color ?? '#E6E6E6',
    });
  }

  return lookup;
}

/**
 * The dot sits on the shrinking edge of the timer fill. The fill shows the
 * remaining time from the left, so an early answer belongs near the right and a
 * late answer near the left.
 */
export function dotLeftPercent(elapsedMs: number): number {
  const elapsed = Math.min(Math.max(elapsedMs, 0), ROUND_MS);
  return (1 - elapsed / ROUND_MS) * 100;
}

/** One dot per accepted answer, placed by its server-stamped elapsed time. */
function renderAnswerDots(
  dots: readonly RoundAnswerDot[],
  localPlayerId: string | null | undefined,
  members: readonly LobbyMember[] | undefined,
  leaderboard: readonly LeaderboardEntry[],
): string {
  if (dots.length === 0) {
    return '';
  }

  const lookup = dotPlayerLookup(members, leaderboard);

  return dots
    .map((dot) => {
      const player = lookup.get(dot.playerId);
      const nickname = player?.nickname ?? t('mp.dots.unknownPlayer');
      const color = player?.color ?? '#E6E6E6';
      const percent = dotLeftPercent(dot.elapsedMs);
      const left = `${Math.round(percent * 100) / 100}%`;
      const local =
        localPlayerId !== null &&
        localPlayerId !== undefined &&
        dot.playerId === localPlayerId;
      const modifier = dot.correct
        ? ' timer-dot--correct'
        : ' timer-dot--wrong';
      const localModifier = local ? ' timer-dot--local' : '';
      const label = t(
        dot.correct ? 'mp.dots.correct' : 'mp.dots.incorrect',
        { nickname },
      );
      const playerId = escapeHtml(dot.playerId);

      return `<span class="timer-dot${modifier}${localModifier}" style="left: ${left}; --dot-color: ${escapeHtml(color)}" data-dot-player-id="${playerId}"><span class="visually-hidden">${escapeHtml(label)}</span></span>`;
    })
    .join('');
}

/** The short timer label never wraps, so answering cannot move the stage. */
export function multiplayerTimerLabel(view: RemoteRunView): string {
  if (view.phase === 'waiting') {
    return t('mp.round.waitingForPlayers');
  }

  if (view.phase === 'reveal') {
    return t('mp.round.over');
  }

  if (view.round !== null && view.round.selectedOptionId !== null) {
    return t('mp.round.lockedIn');
  }

  return t('round.timeLeft');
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
      ? t('mp.round.waitForLoad')
      : t('mp.round.clipUnavailable');

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer panel--centered" aria-live="polite">
        <p class="eyebrow">${t('mp.room')}</p>
        <span class="mp-spinner" aria-hidden="true"></span>
        <h1 class="title title--compact">${t('mp.round.loading', { round: roundNumber })}</h1>
        <p class="mp-lead">${copy}</p>
        <button type="button" class="button button--ghost" data-action="play-solo">
          ${t('mp.playSolo')}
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
  const localPlayerId = options.localPlayerId ?? null;

  return renderRoundScreen(snapshot, {
    mode: 'multiplayer',
    answersDisabled:
      !options.canAnswer || view.phase !== 'playing' || answered,
    timerLabel: multiplayerTimerLabel(view),
    spectator: options.spectator,
    revealDetails:
      view.phase === 'reveal'
        ? renderRevealDetails(view, localPlayerId)
        : '',
    timerDots: renderAnswerDots(
      view.answerDots,
      localPlayerId,
      options.members,
      view.leaderboard,
    ),
  });
}

/** A per-round key keeps the DOM stable between animation frames. */
export function remoteRoundRenderKey(
  view: RemoteRunView,
  mediaError: MediaErrorInfo | null,
): string {
  const round = view.round;
  const table = view.leaderboard
    .map((entry) => `${entry.playerId}:${entry.score}:${entry.correctCount}`)
    .join(',');
  const dots = view.answerDots
    .map((dot) => `${dot.playerId}:${dot.elapsedMs}:${dot.correct}`)
    .join(',');

  return [
    view.phase,
    view.roundIndex,
    round?.meme.id ?? '',
    round?.selectedOptionId ?? '',
    dots,
    round?.result?.correct ?? '',
    round?.result?.score ?? '',
    view.firstCorrectPlayerId ?? '',
    table,
    mediaError?.code ?? '',
    mediaError?.fallbackAvailable === true ? 'fallback' : '',
  ].join(':');
}

/**
 * The results screen doubles as the rematch lobby. A single compact status
 * line lists who still needs to ready up, so the table and controls keep the
 * whole view inside one viewport.
 */
function rematchStatusCopy(
  members: readonly LobbyMember[],
  localRole: PlayerRole | null | undefined,
): string {
  if (localRole === 'spectator') {
    return t('mp.rematch.spectator');
  }

  const seated = members.filter((member) => member.role === 'seated');
  const ready = seated.filter((member) => member.ready);

  if (seated.length < 2) {
    return t('mp.rematch.waitingForPlayer');
  }

  if (ready.length === seated.length) {
    return t('mp.rematch.starting');
  }

  const waiting = seated
    .filter((member) => !member.ready)
    .map((member) => escapeHtml(member.nickname))
    .join(', ');

  return t('mp.rematch.waiting', {
    ready: ready.length,
    seated: seated.length,
    waiting,
  });
}

function renderRematchStatus(options: MultiplayerResultsOptions): string {
  if (options.members === undefined) {
    return '';
  }

  return `
        <p class="mp-hint mp-rematch-status" role="status">
          ${rematchStatusCopy(options.members, options.localRole)}
        </p>`;
}

function renderRematchReadyButton(options: MultiplayerResultsOptions): string {
  if (options.members === undefined || options.localPlayerId === null) {
    return '';
  }

  const local = options.members.find(
    (member) => member.playerId === options.localPlayerId,
  );

  if (options.localRole !== 'seated' || local === undefined) {
    return '';
  }

  return `
          <button
            type="button"
            class="button button--primary"
            data-action="toggle-ready"
            aria-pressed="${local.ready ? 'true' : 'false'}"
          >
            ${local.ready ? t('mp.member.ready') : t('mp.lobby.ready')}
          </button>`;
}

/** The final ranking comes straight from the server's `run-end` table. */
export function renderMultiplayerRunComplete(
  view: RemoteRunView,
  options: MultiplayerResultsOptions = {},
): string {
  const progress =
    view.totalRounds === 1
      ? t('mp.results.roundFinished')
      : t('mp.results.allRoundsFinished', { rounds: view.totalRounds });
  const table = renderLeaderboard(
    view.leaderboard,
    options.localPlayerId ?? null,
    { final: true },
  );

  return `
    <main class="screen screen--multiplayer screen--results">
      <section class="panel panel--multiplayer panel--centered panel--results">
        <p class="eyebrow">${t('mp.results.eyebrow')}</p>
        <h1 class="title title--compact">${t('mp.results.title')}</h1>
        <p class="mp-lead">${progress}</p>
        ${table}
        ${renderRematchStatus(options)}
        <div class="mp-actions">
          ${renderRematchReadyButton(options)}
          <button type="button" class="button button--primary" data-action="play-solo">
            ${t('mp.playSolo')}
          </button>
          <button type="button" class="button button--ghost" data-action="leave-room">
            ${t('mp.lobby.leave')}
          </button>
        </div>
      </section>
    </main>
  `;
}
