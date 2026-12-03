import {
  applyConnectionLost,
  applyServerMessage,
  backToForm,
  beginConnecting,
  createMultiplayerState,
  readyToggleMessage,
  RoomConnection,
} from '../multiplayer/client';
import { MP_SERVER_URL } from '../multiplayer/config';
import { renderMultiplayerScreen } from '../multiplayer/screens';

export interface MountMultiplayerOptions {
  root: HTMLElement;
  serverUrl?: string;
  onPlaySolo(): void;
  initialRoom?: string | null;
}

export interface MultiplayerHandle {
  open(): void;
  destroy(): void;
}

function roomFromLocation(): string {
  try {
    return new URLSearchParams(window.location.search).get('room')?.trim() ?? '';
  } catch {
    return '';
  }
}

function fallbackCopy(text: string): boolean {
  const textarea = document.createElement('textarea');

  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.append(textarea);
  textarea.select();

  let copied = false;

  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }

  textarea.remove();
  return copied;
}

/**
 * Mounts the create/join/lobby flow. No socket is opened until the player
 * submits the form, which keeps solo play completely independent of the
 * room server.
 */
export function mountMultiplayer({
  root,
  serverUrl = MP_SERVER_URL,
  onPlaySolo,
  initialRoom,
}: MountMultiplayerOptions): MultiplayerHandle {
  const prefillRoom = initialRoom ?? roomFromLocation();
  let state = createMultiplayerState({
    intent: prefillRoom.length > 0 ? 'join' : 'create',
    roomInput: prefillRoom,
  });
  let connection: RoomConnection | null = null;
  let active = false;
  let copyStatus: string | null = null;

  const render = (): void => {
    root.innerHTML = renderMultiplayerScreen(state, { copyStatus });
  };

  const disposeConnection = (): void => {
    connection?.dispose();
    connection = null;
  };

  const leaveConnection = (): void => {
    connection?.leave();
    connection = null;
  };

  const readForm = (): void => {
    const nickname = root.querySelector<HTMLInputElement>(
      'input[name="nickname"]',
    );
    const room = root.querySelector<HTMLInputElement>('input[name="room"]');

    state = {
      ...state,
      nickname: nickname?.value ?? state.nickname,
      roomInput: room?.value ?? state.roomInput,
    };
  };

  const openConnection = (): void => {
    disposeConnection();

    try {
      connection = new RoomConnection({
        serverUrl,
        roomName: state.roomName,
        nickname: state.nickname,
        intent: state.intent,
        resumeToken: state.resumeToken ?? undefined,
        onMessage: (message) => {
          copyStatus = null;
          state = applyServerMessage(state, message);
          render();
        },
        onUnreachable: () => {
          if (state.view === 'error') {
            return;
          }

          state = applyConnectionLost(state);
          render();
        },
      });
    } catch {
      state = applyConnectionLost(state);
      render();
    }
  };

  const submitForm = (): void => {
    readForm();

    const decision = beginConnecting({
      ...state,
      playerId: null,
      role: null,
      resumeToken: null,
    });

    state = decision.state;
    copyStatus = null;
    render();

    if (decision.ok) {
      openConnection();
    }
  };

  const retryConnection = (): void => {
    const decision = beginConnecting(state);

    state = decision.state;
    copyStatus = null;
    render();

    if (decision.ok) {
      openConnection();
    }
  };

  const sendReadyToggle = (): void => {
    const message = readyToggleMessage(state);

    if (message === null || connection === null) {
      return;
    }

    const sent =
      message.type === 'ready'
        ? connection.setReady(true)
        : connection.setReady(false);

    if (!sent) {
      state = applyConnectionLost(state);
      render();
    }
  };

  const copyRoomName = (): void => {
    if (state.roomName.length === 0) {
      return;
    }

    const done = (): void => {
      copyStatus = 'Copied!';
      render();
    };

    if (typeof navigator.clipboard?.writeText === 'function') {
      void navigator.clipboard
        .writeText(state.roomName)
        .then(done)
        .catch(() => {
          copyStatus = fallbackCopy(state.roomName)
            ? 'Copied!'
            : 'Could not copy. Select the room name and copy it.';
          render();
        });
      return;
    }

    copyStatus = fallbackCopy(state.roomName)
      ? 'Copied!'
      : 'Could not copy. Select the room name and copy it.';
    render();
  };

  const open = (): void => {
    active = true;
    leaveConnection();
    state = createMultiplayerState({
      intent: prefillRoom.length > 0 ? 'join' : 'create',
      roomInput: prefillRoom,
    });
    copyStatus = null;
    render();
  };

  const playSolo = (): void => {
    active = false;
    leaveConnection();
    state = createMultiplayerState();
    copyStatus = null;
    onPlaySolo();
  };

  const handleClick = (event: MouseEvent): void => {
    const target = event.target;

    if (!(target instanceof Element)) {
      return;
    }

    const button = target.closest<HTMLButtonElement>('[data-action]');

    if (button === null || !root.contains(button)) {
      return;
    }

    const action = button.dataset.action;

    if (action === 'open-multiplayer') {
      open();
      return;
    }

    if (!active) {
      return;
    }

    switch (action) {
      case 'select-create':
        readForm();
        state = { ...state, intent: 'create', formError: null };
        render();
        break;
      case 'select-join':
        readForm();
        state = { ...state, intent: 'join', formError: null };
        render();
        break;
      case 'join-this-room':
        state = {
          ...state,
          view: 'form',
          intent: 'join',
          formError: null,
          errorCode: null,
          errorMessage: null,
        };
        render();
        break;
      case 'back-to-form':
        leaveConnection();
        state = backToForm(state);
        render();
        break;
      case 'retry-connection':
        retryConnection();
        break;
      case 'toggle-ready':
        sendReadyToggle();
        break;
      case 'copy-room':
        copyRoomName();
        break;
      case 'leave-room':
        leaveConnection();
        state = backToForm(state);
        render();
        break;
      case 'play-solo':
        playSolo();
        break;
      default:
        break;
    }
  };

  const handleSubmit = (event: SubmitEvent): void => {
    if (!active) {
      return;
    }

    const target = event.target;

    if (
      !(target instanceof HTMLFormElement) ||
      !target.matches('[data-multiplayer-form]')
    ) {
      return;
    }

    event.preventDefault();
    submitForm();
  };

  root.addEventListener('click', handleClick);
  root.addEventListener('submit', handleSubmit);

  return {
    open,
    destroy: () => {
      leaveConnection();
      active = false;
      root.removeEventListener('click', handleClick);
      root.removeEventListener('submit', handleSubmit);
    },
  };
}
