import {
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
    return '<li class="member member--empty">Waiting for players…</li>';
  }

  return state.members
    .map((member) => {
      const isLocal = member.playerId === state.playerId;
      const isSpectator = member.role === 'spectator';
      const status = isSpectator
        ? 'Watching'
        : member.ready
          ? 'Ready'
          : 'Not ready';
      const modifier = isSpectator
        ? ' member--spectator'
        : member.ready
          ? ' member--ready'
          : '';
      const you = isLocal ? ' <span class="member__you">You</span>' : '';
      const role = isSpectator
        ? ' <span class="member__role">Spectator</span>'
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
  const submitLabel = isCreate ? 'Create room' : 'Join room';
  const formError =
    state.formError === null
      ? ''
      : `<p class="mp-error" role="alert">${escapeHtml(state.formError)}</p>`;

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer">
        <p class="eyebrow">Play with friends</p>
        <h1 class="title title--compact">Choose a room</h1>
        <p class="mp-lead">
          Create a room and share its name or link with friends, or join a room a friend already made.
        </p>
        <div class="mp-tabs" role="group" aria-label="Create or join a room">
          <button
            type="button"
            class="mp-tab"
            data-action="select-create"
            aria-pressed="${isCreate ? 'true' : 'false'}"
          >
            Create
          </button>
          <button
            type="button"
            class="mp-tab"
            data-action="select-join"
            aria-pressed="${isCreate ? 'false' : 'true'}"
          >
            Join
          </button>
        </div>
        <form class="mp-form" data-multiplayer-form novalidate>
          <label class="mp-field">
            <span class="mp-field__label">Nickname</span>
            <input
              class="mp-input"
              name="nickname"
              type="text"
              autocomplete="nickname"
              maxlength="20"
              value="${escapeHtml(state.nickname)}"
              placeholder="Your name"
              required
            />
          </label>
          <label class="mp-field">
            <span class="mp-field__label">Room name</span>
            <input
              class="mp-input"
              name="room"
              type="text"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              maxlength="24"
              value="${escapeHtml(state.roomInput)}"
              placeholder="for example movie-night"
              required
            />
          </label>
          <p class="mp-hint">3–24 letters, numbers, or dashes.</p>
          ${formError}
          <button type="submit" class="button button--primary">${submitLabel}</button>
        </form>
        <button type="button" class="button button--ghost" data-action="play-solo">
          Play solo
        </button>
      </section>
    </main>
  `;
}

function renderConnecting(state: MultiplayerState): string {
  const verb = state.intent === 'create' ? 'Creating' : 'Joining';
  const room = state.roomName || state.roomInput;

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer panel--centered" aria-live="polite">
        <p class="eyebrow">Play with friends</p>
        <span class="mp-spinner" aria-hidden="true"></span>
        <h1 class="title title--compact">${verb} room…</h1>
        <p class="mp-lead">
          <strong>${escapeHtml(room)}</strong>
        </p>
        <p class="mp-hint">This can take a few seconds.</p>
        <button type="button" class="button button--ghost" data-action="play-solo">
          Play solo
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
  const copyStatus =
    options.copyStatus === undefined || options.copyStatus === null
      ? ''
      : `<p class="mp-hint mp-copy-status" role="status">${escapeHtml(options.copyStatus)}</p>`;
  const readyButton = isSeated
    ? `
        <button
          type="button"
          class="button button--primary"
          data-action="toggle-ready"
          aria-pressed="${isReady ? 'true' : 'false'}"
        >
          ${isReady ? 'Ready' : "I'm ready"}
        </button>
      `
    : '';

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer">
        <header class="mp-header">
          <div class="mp-header__text">
            <p class="eyebrow">Room</p>
            <h1 class="room-name">${escapeHtml(state.roomName)}</h1>
          </div>
          <button
            type="button"
            class="button button--secondary button--small"
            data-action="copy-room"
          >
            Copy name
          </button>
        </header>
        ${copyStatus}
        <ul class="member-list" aria-label="Players in this room">
          ${renderMembers(state)}
        </ul>
        <p class="mp-copy">
          Invite friends with the room name or share this page link.
          The game starts when everyone is ready (at least two players).
        </p>
        ${
          isSeated
            ? ''
            : '<p class="mp-note">You joined as a spectator. Ready-up is closed for this run.</p>'
        }
        <p class="mp-hint" aria-live="polite">${lobbyStatusCopy(state)}</p>
        <div class="mp-actions">
          ${readyButton}
          <button type="button" class="button button--ghost" data-action="leave-room">
            Leave room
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
        <p class="eyebrow">Room ${escapeHtml(state.roomName)}</p>
        <h1 class="title title--compact">Run started!</h1>
        <p class="mp-lead">
          Everyone is ready. The game has started for all players in this room.
        </p>
        <ul class="member-list" aria-label="Players in this room">
          ${renderMembers(state)}
        </ul>
        <p class="mp-hint" aria-live="polite">
          Waiting for the first shared round…
        </p>
        <button type="button" class="button button--ghost" data-action="play-solo">
          Play solo
        </button>
      </section>
    </main>
  `;
}

function errorTitle(code: MultiplayerState['errorCode']): string {
  switch (code) {
    case 'room-not-found':
      return 'Room not found';
    case 'room-exists':
      return 'Room already exists';
    case 'room-full':
      return 'Room is full';
    case 'quota-exhausted':
      return 'Multiplayer is busy';
    default:
      return 'Could not connect';
  }
}

function renderError(state: MultiplayerState): string {
  const message =
    state.errorMessage ?? 'Something went wrong. Try again, or play solo.';
  const busy = state.errorCode === 'quota-exhausted';
  const title = errorTitle(state.errorCode);
  const joinButton =
    !busy && state.errorCode === 'room-exists'
      ? `
          <button type="button" class="button button--secondary" data-action="join-this-room">
            Join this room
          </button>
        `
      : '';
  const retryButton = busy
    ? `
          <button type="button" class="button button--primary" data-action="retry-connection">
            Try again
          </button>
        `
    : '';
  const backButton = busy
    ? ''
    : `
          <button type="button" class="button button--primary" data-action="back-to-form">
            Try another room
          </button>
        `;

  return `
    <main class="screen screen--multiplayer">
      <section class="panel panel--multiplayer panel--centered"${busy ? ' data-busy="true"' : ''}>
        <p class="eyebrow">Play with friends</p>
        <h1 class="title title--compact">${title}</h1>
        <p class="mp-error mp-error--large" role="alert">${escapeHtml(message)}</p>
        <div class="mp-actions">
          ${joinButton}
          ${retryButton}
          ${backButton}
          <button type="button" class="button button--ghost" data-action="play-solo">
            Play solo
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
        <p class="eyebrow">Play with friends</p>
        <h1 class="title title--compact">Can't reach the room server</h1>
        <p class="mp-error mp-error--large" role="alert">
          Check your connection, then try again. Solo play always works.
        </p>
        ${
          room.length > 0
            ? `<p class="mp-hint">Room: ${escapeHtml(room)}</p>`
            : ''
        }
        <div class="mp-actions">
          <button type="button" class="button button--primary" data-action="retry-connection">
            Try again
          </button>
          <button type="button" class="button button--ghost" data-action="back-to-form">
            Change room
          </button>
          <button type="button" class="button button--ghost" data-action="play-solo">
            Play solo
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
