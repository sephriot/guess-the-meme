import { t, type MessageKey } from '../i18n';
import {
  errorKey,
  errorTitleKey,
  lobbyStatusCopy,
  localMember,
  type MultiplayerState,
} from './client';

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

export interface MultiplayerScreenOptions {
  /** The copy feedback is stored as a key so a language change re-renders it. */
  copyStatusKey?: MessageKey | null;
  /** Pre-translated fallback used by older callers; prefer `copyStatusKey`. */
  copyStatus?: string | null;
}

/** A small stable swatch shown beside every nickname in the lobby. */
function renderColorSwatch(color: string | undefined): string {
  if (color === undefined || color.length === 0) {
    return '';
  }

  return `<span class="color-swatch" style="--swatch-color: ${escapeHtml(color)}" aria-hidden="true"></span>`;
}

function renderMembers(state: MultiplayerState): string {
  if (state.members.length === 0) {
    return `<li class="member member--empty">${t('mp.member.waiting')}</li>`;
  }

  return state.members
    .map((member) => {
      const isLocal = member.playerId === state.playerId;
      const isSpectator = member.role === 'spectator';
      const status = isSpectator
        ? t('mp.member.watching')
        : member.ready
          ? t('mp.member.ready')
          : t('mp.member.notReady');
      const modifier = isSpectator
        ? ' member--spectator'
        : member.ready
          ? ' member--ready'
          : '';
      const you = isLocal
        ? ` <span class="member__you">${t('mp.member.you')}</span>`
        : '';
      const role = isSpectator
        ? ` <span class="member__role">${t('mp.member.spectator')}</span>`
        : '';

      return `
        <li class="member${modifier}">
          <span class="member__name">${renderColorSwatch(member.color)}${escapeHtml(member.nickname)}${you}${role}</span>
          <span class="member__status">${status}</span>
        </li>
      `;
    })
    .join('');
}

function renderForm(state: MultiplayerState): string {
  const isCreate = state.intent === 'create';
  const submitLabel = t(
    isCreate ? 'mp.form.createSubmit' : 'mp.form.joinSubmit',
  );
  const formError =
    state.formErrorKey === null
      ? ''
      : `<p class="mp-error" role="alert">${escapeHtml(t(state.formErrorKey))}</p>`;

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer">
        <p class="eyebrow">${t('mp.eyebrow')}</p>
        <h1 class="title title--compact">${t('mp.form.title')}</h1>
        <p class="mp-lead">
          ${t('mp.form.lead')}
        </p>
        <div class="mp-tabs" role="group" aria-label="${t('mp.form.tabsAria')}">
          <button
            type="button"
            class="mp-tab"
            data-action="select-create"
            aria-pressed="${isCreate ? 'true' : 'false'}"
          >
            ${t('mp.form.createTab')}
          </button>
          <button
            type="button"
            class="mp-tab"
            data-action="select-join"
            aria-pressed="${isCreate ? 'false' : 'true'}"
          >
            ${t('mp.form.joinTab')}
          </button>
        </div>
        <form class="mp-form" data-multiplayer-form novalidate>
          <label class="mp-field">
            <span class="mp-field__label">${t('mp.form.nicknameLabel')}</span>
            <input
              class="mp-input"
              name="nickname"
              type="text"
              autocomplete="nickname"
              maxlength="20"
              value="${escapeHtml(state.nickname)}"
              placeholder="${t('mp.form.nicknamePlaceholder')}"
              required
            />
          </label>
          <label class="mp-field">
            <span class="mp-field__label">${t('mp.form.roomLabel')}</span>
            <input
              class="mp-input"
              name="room"
              type="text"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              maxlength="24"
              value="${escapeHtml(state.roomInput)}"
              placeholder="${t('mp.form.roomPlaceholder')}"
              required
            />
          </label>
          <p class="mp-hint">${t('mp.form.roomHint')}</p>
          ${formError}
          <button type="submit" class="button button--primary">${submitLabel}</button>
        </form>
        <button type="button" class="button button--ghost" data-action="play-solo">
          ${t('mp.playSolo')}
        </button>
      </section>
    </main>
  `;
}

function renderConnecting(state: MultiplayerState): string {
  const verb = t(
    state.intent === 'create' ? 'mp.connecting.create' : 'mp.connecting.join',
  );
  const room = state.roomName || state.roomInput;

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer panel--centered" aria-live="polite">
        <p class="eyebrow">${t('mp.eyebrow')}</p>
        <span class="mp-spinner" aria-hidden="true"></span>
        <h1 class="title title--compact">${verb}</h1>
        <p class="mp-lead">
          <strong>${escapeHtml(room)}</strong>
        </p>
        <p class="mp-hint">${t('mp.connecting.hint')}</p>
        <button type="button" class="button button--ghost" data-action="play-solo">
          ${t('mp.playSolo')}
        </button>
      </section>
    </main>
  `;
}

function renderLobby(
  state: MultiplayerState,
  options: MultiplayerScreenOptions,
): string {
  const me = localMember(state);
  const isSeated = state.role === 'seated' && me !== undefined;
  const isReady = me?.ready === true;
  const copyStatusText =
    options.copyStatusKey !== undefined && options.copyStatusKey !== null
      ? t(options.copyStatusKey)
      : (options.copyStatus ?? null);
  const copyStatus =
    copyStatusText === null
      ? ''
      : `<p class="mp-hint mp-copy-status" role="status">${escapeHtml(copyStatusText)}</p>`;
  const readyButton = isSeated
    ? `
        <button
          type="button"
          class="button button--primary"
          data-action="toggle-ready"
          aria-pressed="${isReady ? 'true' : 'false'}"
        >
          ${isReady ? t('mp.member.ready') : t('mp.lobby.ready')}
        </button>
      `
    : '';

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer">
        <header class="mp-header">
          <div class="mp-header__text">
            <p class="eyebrow">${t('mp.room')}</p>
            <h1 class="room-name">${escapeHtml(state.roomName)}</h1>
          </div>
          <button
            type="button"
            class="button button--secondary button--small"
            data-action="copy-room"
          >
            ${t('mp.lobby.copyName')}
          </button>
        </header>
        ${copyStatus}
        <ul class="member-list" aria-label="${t('mp.lobby.membersAria')}">
          ${renderMembers(state)}
        </ul>
        <p class="mp-copy">
          ${t('mp.lobby.invite')}
        </p>
        ${
          isSeated
            ? ''
            : `<p class="mp-note">${t('mp.lobby.spectatorNote')}</p>`
        }
        <p class="mp-hint" aria-live="polite">${escapeHtml(lobbyStatusCopy(state))}</p>
        <div class="mp-actions">
          ${readyButton}
          <button type="button" class="button button--ghost" data-action="leave-room">
            ${t('mp.lobby.leave')}
          </button>
        </div>
      </section>
    </main>
  `;
}

function renderRunStarted(state: MultiplayerState): string {
  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer">
        <p class="eyebrow">${t('mp.runStarted.room', { room: escapeHtml(state.roomName) })}</p>
        <h1 class="title title--compact">${t('mp.runStarted.title')}</h1>
        <p class="mp-lead">
          ${t('mp.runStarted.lead')}
        </p>
        <ul class="member-list" aria-label="${t('mp.lobby.membersAria')}">
          ${renderMembers(state)}
        </ul>
        <p class="mp-hint" aria-live="polite">
          ${t('mp.runStarted.waiting')}
        </p>
        <button type="button" class="button button--ghost" data-action="play-solo">
          ${t('mp.playSolo')}
        </button>
      </section>
    </main>
  `;
}

function renderError(state: MultiplayerState): string {
  const busy = state.errorCode === 'quota-exhausted';
  const title = t(errorTitleKey(state.errorCode));
  const message = t(errorKey(state.errorCode));
  const joinButton =
    !busy && state.errorCode === 'room-exists'
      ? `
          <button type="button" class="button button--secondary" data-action="join-this-room">
            ${t('mp.error.joinThisRoom')}
          </button>
        `
      : '';
  const retryButton = busy
    ? `
          <button type="button" class="button button--primary" data-action="retry-connection">
            ${t('mp.error.tryAgain')}
          </button>
        `
    : '';
  const backButton = busy
    ? ''
    : `
          <button type="button" class="button button--primary" data-action="back-to-form">
            ${t('mp.error.tryAnotherRoom')}
          </button>
        `;

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer panel--centered"${busy ? ' data-busy="true"' : ''}>
        <p class="eyebrow">${t('mp.eyebrow')}</p>
        <h1 class="title title--compact">${title}</h1>
        <p class="mp-error mp-error--large" role="alert">${escapeHtml(message)}</p>
        <div class="mp-actions">
          ${joinButton}
          ${retryButton}
          ${backButton}
          <button type="button" class="button button--ghost" data-action="play-solo">
            ${t('mp.playSolo')}
          </button>
        </div>
      </section>
    </main>
  `;
}

function renderOffline(state: MultiplayerState): string {
  const room = state.roomName || state.roomInput;

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer panel--centered">
        <p class="eyebrow">${t('mp.eyebrow')}</p>
        <h1 class="title title--compact">${t('mp.error.offlineTitle')}</h1>
        <p class="mp-error mp-error--large" role="alert">
          ${t('mp.error.offline')}
        </p>
        ${
          room.length > 0
            ? `<p class="mp-hint">${t('mp.error.roomHint', { room: escapeHtml(room) })}</p>`
            : ''
        }
        <div class="mp-actions">
          <button type="button" class="button button--primary" data-action="retry-connection">
            ${t('mp.error.tryAgain')}
          </button>
          <button type="button" class="button button--ghost" data-action="back-to-form">
            ${t('mp.error.changeRoom')}
          </button>
          <button type="button" class="button button--ghost" data-action="play-solo">
            ${t('mp.playSolo')}
          </button>
        </div>
      </section>
    </main>
  `;
}

/** Pure HTML for every multiplayer view. The caller owns the DOM and events. */
export function renderMultiplayerScreen(
  state: MultiplayerState,
  options: MultiplayerScreenOptions = {},
): string {
  switch (state.view) {
    case 'connecting':
      return renderConnecting(state);
    case 'lobby':
      return renderLobby(state, options);
    case 'run-started':
      return renderRunStarted(state);
    case 'error':
      return renderError(state);
    case 'offline':
      return renderOffline(state);
    case 'form':
    default:
      return renderForm(state);
  }
}
