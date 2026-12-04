import { ROUND_MS } from '../config';
import { prefetchGifMp4Url } from '../data/giphy';
import type { MessageKey } from '../i18n';
import type { Meme } from '../types';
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
import type { RoundAnswerDot } from '../multiplayer/protocol';
import { RemoteRunAdapter, type RemoteRunView } from '../multiplayer/run';
import { renderMultiplayerScreen } from '../multiplayer/screens';
import {
  createMemeMediaPlayer,
  releaseMp4Preload,
  warmMp4Cache,
  type MediaErrorInfo,
  type MemeMediaPlayer,
} from './media';
import {
  remoteRoundRenderKey,
  renderMultiplayerRoundScreen,
  renderMultiplayerRoundWait,
  renderMultiplayerRunComplete,
} from './multiplayerRound';

export interface MountMultiplayerOptions {
  root: HTMLElement;
  memes: readonly Meme[];
  serverUrl?: string;
  now?: () => number;
  onPlaySolo(): void;
  initialRoom?: string | null;
}

export interface MultiplayerHandle {
  open(): void;
  tick(): void;
  refresh(): void;
  isActive(): boolean;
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
 * Mounts the create/join/lobby flow and the shared lockstep round screen. No
 * socket is opened until the player submits the form, which keeps solo play
 * completely independent of the room server.
 */
export function mountMultiplayer({
  root,
  memes,
  serverUrl = MP_SERVER_URL,
  now = () => Date.now(),
  onPlaySolo,
  initialRoom,
}: MountMultiplayerOptions): MultiplayerHandle {
  const prefillRoom = initialRoom ?? roomFromLocation();
  const memeById = new Map(memes.map((meme) => [meme.id, meme]));
  const media: MemeMediaPlayer = createMemeMediaPlayer();
  const mediaPreloadContainer = document.createElement('div');
  const prefetchedRounds = new Set<number>();

  let state = createMultiplayerState({
    intent: prefillRoom.length > 0 ? 'join' : 'create',
    roomInput: prefillRoom,
  });
  let connection: RoomConnection | null = null;
  let active = false;
  let copyStatusKey: MessageKey | null = null;
  let serverOffsetMs = 0;
  let resumeRoundIndex = 0;
  let resumeAnswerDots: RoundAnswerDot[] = [];
  let remote: RemoteRunAdapter | null = null;
  let remoteMediaError: MediaErrorInfo | null = null;
  let renderedKey: string | null = null;
  let clipReadyRound = -1;
  let clipFailedRound = -1;
  let roundWaitSeen = false;
  let finishedRendered = false;

  const resetRemote = (): void => {
    remote = null;
    resumeAnswerDots = [];
    remoteMediaError = null;
    renderedKey = null;
    clipReadyRound = -1;
    clipFailedRound = -1;
    roundWaitSeen = false;
    finishedRendered = false;
    prefetchedRounds.clear();
    releaseMp4Preload();
    media.unmount();
  };

  const updateRemoteTimer = (view: RemoteRunView): void => {
    const timer = root.querySelector<HTMLElement>('[data-timer]');
    const fill = root.querySelector<HTMLElement>('[data-timer-fill]');
    const text = root.querySelector<HTMLElement>('[data-timer-text]');
    const round = view.round;

    if (timer === null || fill === null || text === null || round === null) {
      return;
    }

    const remaining = Math.min(Math.max(round.remainingMs, 0), ROUND_MS);
    const percent = (remaining / ROUND_MS) * 100;

    fill.style.width = `${percent}%`;
    timer.setAttribute('aria-valuenow', String(Math.round(percent)));
    text.textContent = `${(remaining / 1000).toFixed(1)}s`;
  };

  const prefetchRound = (index: number): void => {
    if (remote === null || prefetchedRounds.has(index)) {
      return;
    }

    const planRound = remote.planRounds[index];
    const meme =
      planRound === undefined ? undefined : memeById.get(planRound.memeId);
    const giphyId = meme?.media.giphyId;

    if (
      meme?.media.provider !== 'giphy' ||
      typeof giphyId !== 'string' ||
      giphyId.trim().length === 0
    ) {
      return;
    }

    prefetchedRounds.add(index);

    void prefetchGifMp4Url(giphyId).then((url) => {
      if (url !== null) {
        warmMp4Cache(url);
      }
    });
  };

  const signalClip = (status: 'ready' | 'failed'): void => {
    if (
      connection === null ||
      remote === null ||
      !roundWaitSeen ||
      state.role !== 'seated' ||
      remote.currentPhase !== 'waiting'
    ) {
      return;
    }

    const roundIndex = remote.currentIndex;

    if (
      (status === 'ready' && clipReadyRound === roundIndex) ||
      (status === 'failed' && clipFailedRound === roundIndex)
    ) {
      return;
    }

    const sent =
      status === 'ready'
        ? connection.sendClipReady(roundIndex)
        : connection.sendClipFailed(roundIndex);

    if (!sent) {
      return;
    }

    if (status === 'ready') {
      clipReadyRound = roundIndex;
    } else {
      clipFailedRound = roundIndex;
    }
  };

  const handleRemoteMediaError = (error: MediaErrorInfo): void => {
    remoteMediaError = error;
    signalClip('failed');
    render();
  };

  /** Load the official clip off-screen while the room is still in its wait. */
  const preloadRemoteMedia = (view: RemoteRunView): void => {
    const round = view.round;

    if (round === null) {
      media.unmount();
      return;
    }

    media.mount({
      container: mediaPreloadContainer,
      meme: round.meme,
      onReady: () => signalClip('ready'),
      onError: handleRemoteMediaError,
    });
  };

  const syncRemoteMedia = (view: RemoteRunView): void => {
    const stage = root.querySelector<HTMLElement>('[data-media-stage]');
    const round = view.round;

    if (round === null || view.phase === 'finished' || stage === null) {
      media.unmount();
      return;
    }

    media.mount({
      container: stage,
      meme: round.meme,
      onReady: () => signalClip('ready'),
      onError: handleRemoteMediaError,
    });

    if (view.phase === 'reveal') {
      media.reveal();
    } else {
      media.setElapsed(round.elapsedMs);
    }
  };

  const render = (): void => {
    if (
      remote !== null &&
      roundWaitSeen &&
      state.view === 'run-started' &&
      state.playerId !== null
    ) {
      const view = remote.view(now());

      if (view.phase === 'finished') {
        finishedRendered = true;
        renderedKey = 'finished';
        media.unmount();

        // A lobby message after `run-end` updates the rematch ready flags, so
        // this screen re-renders in place rather than only once.
        root.innerHTML = renderMultiplayerRunComplete(view, {
          localPlayerId: state.playerId,
          members: state.members,
          localRole: state.role,
        });
        return;
      }

      if (view.phase === 'waiting') {
        const key = `waiting:${view.roundIndex}:${remoteMediaError?.code ?? ''}`;

        if (key !== renderedKey) {
          renderedKey = key;
          root.innerHTML = renderMultiplayerRoundWait(view, remoteMediaError);
        }

        preloadRemoteMedia(view);
        return;
      }

      if (view.round !== null) {
        const key = remoteRoundRenderKey(view, remoteMediaError);

        if (key !== renderedKey) {
          renderedKey = key;
          root.innerHTML = renderMultiplayerRoundScreen(view, {
            mediaError: remoteMediaError,
            canAnswer: state.role === 'seated',
            spectator: state.role !== 'seated',
            localPlayerId: state.playerId,
            members: state.members,
          });
        }

        updateRemoteTimer(view);
        syncRemoteMedia(view);
        return;
      }
    }

    renderedKey = null;
    finishedRendered = false;
    root.innerHTML = renderMultiplayerScreen(state, { copyStatusKey });
  };

  const tick = (): void => {
    if (
      !active ||
      remote === null ||
      !roundWaitSeen ||
      state.view !== 'run-started'
    ) {
      return;
    }

    const view = remote.view(now());

    if (view.phase === 'finished') {
      if (!finishedRendered) {
        render();
      }
      return;
    }

    if (view.phase === 'waiting' || view.round === null) {
      return;
    }

    if (remoteRoundRenderKey(view, remoteMediaError) !== renderedKey) {
      render();
      return;
    }

    updateRemoteTimer(view);
    syncRemoteMedia(view);
  };

  const submitAnswer = (optionId: string): void => {
    if (
      remote === null ||
      connection === null ||
      state.role !== 'seated'
    ) {
      return;
    }

    const message = remote.answer(optionId);

    if (message === null) {
      return;
    }

    if (!connection.sendAnswer(message.optionId)) {
      resetRemote();
      state = applyConnectionLost(state);
      render();
      return;
    }

    render();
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
    resetRemote();

    try {
      connection = new RoomConnection({
        serverUrl,
        roomName: state.roomName,
        nickname: state.nickname,
        intent: state.intent,
        resumeToken: state.resumeToken ?? undefined,
        onMessage: (message) => {
          copyStatusKey = null;

          if (message.type === 'welcome') {
            serverOffsetMs = message.snapshot.serverTime - now();
            resumeRoundIndex = message.snapshot.roundIndex;
            resetRemote();
            resumeAnswerDots = (message.snapshot.answerDots ?? []).map(
              (dot) => ({ ...dot }),
            );
          }

          if (message.type === 'run-plan') {
            remote = new RemoteRunAdapter({
              plan: message.plan,
              memes,
              localPlayerId: state.playerId ?? '',
              serverOffsetMs,
              initialRoundIndex: resumeRoundIndex,
              initialAnswerDots: resumeAnswerDots,
            });
            remoteMediaError = null;
            renderedKey = null;
            clipReadyRound = -1;
            clipFailedRound = -1;
            roundWaitSeen = false;
            finishedRendered = false;
            prefetchedRounds.clear();
            prefetchRound(resumeRoundIndex);
            resumeAnswerDots = [];
          } else if (message.type === 'round-wait' && remote !== null) {
            const changed = remote.currentIndex !== message.roundIndex;
            roundWaitSeen = true;
            remote.applyRoundWait(message);

            if (changed) {
              remoteMediaError = null;
              clipReadyRound = -1;
              clipFailedRound = -1;
            }

            prefetchRound(message.roundIndex);
            prefetchRound(message.roundIndex + 1);
          } else if (message.type === 'round-start' && remote !== null) {
            roundWaitSeen = true;
            remote.applyRoundStart(message);
            prefetchRound(message.roundIndex + 1);
          } else if (message.type === 'answer-dot' && remote !== null) {
            remote.applyAnswerDot(message);
          } else if (message.type === 'round-reveal' && remote !== null) {
            roundWaitSeen = true;
            remote.applyRoundReveal(message);
          } else if (message.type === 'run-end' && remote !== null) {
            roundWaitSeen = true;
            remote.applyRunEnd(message);
          }

          state = applyServerMessage(state, message);
          render();
        },
        onUnreachable: () => {
          if (state.view === 'error') {
            return;
          }

          resetRemote();
          state = applyConnectionLost(state);
          render();
        },
      });
    } catch {
      resetRemote();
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
    copyStatusKey = null;
    render();

    if (decision.ok) {
      openConnection();
    }
  };

  const retryConnection = (): void => {
    const decision = beginConnecting(state);

    state = decision.state;
    copyStatusKey = null;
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
      copyStatusKey = 'mp.lobby.copySuccess';
      render();
    };

    if (typeof navigator.clipboard?.writeText === 'function') {
      void navigator.clipboard
        .writeText(state.roomName)
        .then(done)
        .catch(() => {
          copyStatusKey = fallbackCopy(state.roomName)
            ? 'mp.lobby.copySuccess'
            : 'mp.lobby.copyFailure';
          render();
        });
      return;
    }

    copyStatusKey = fallbackCopy(state.roomName)
      ? 'mp.lobby.copySuccess'
      : 'mp.lobby.copyFailure';
    render();
  };

  const open = (): void => {
    active = true;
    leaveConnection();
    resetRemote();
    state = createMultiplayerState({
      intent: prefillRoom.length > 0 ? 'join' : 'create',
      roomInput: prefillRoom,
    });
    copyStatusKey = null;
    render();
  };

  const playSolo = (): void => {
    active = false;
    leaveConnection();
    resetRemote();
    state = createMultiplayerState();
    copyStatusKey = null;
    onPlaySolo();
  };

  /**
   * Re-render the current view in the new locale without touching the socket,
   * the ready flags, the typed form values, or the running round clock.
   */
  const refresh = (): void => {
    if (!active) {
      return;
    }

    readForm();
    renderedKey = null;
    finishedRendered = false;
    render();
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
        state = { ...state, intent: 'create', formErrorKey: null };
        render();
        break;
      case 'select-join':
        readForm();
        state = { ...state, intent: 'join', formErrorKey: null };
        render();
        break;
      case 'join-this-room':
        state = {
          ...state,
          view: 'form',
          intent: 'join',
          formErrorKey: null,
          errorCode: null,
        };
        render();
        break;
      case 'back-to-form':
        leaveConnection();
        resetRemote();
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
        resetRemote();
        state = backToForm(state);
        render();
        break;
      case 'answer': {
        const optionId = button.dataset.optionId;

        if (optionId !== undefined) {
          submitAnswer(optionId);
        }
        break;
      }
      case 'play-solo':
        playSolo();
        break;
      default:
        break;
    }
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (
      !active ||
      remote === null ||
      state.view !== 'run-started' ||
      state.role !== 'seated'
    ) {
      return;
    }

    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const view = remote.view(now());

    if (
      view.phase !== 'playing' ||
      view.round === null ||
      view.round.selectedOptionId !== null
    ) {
      return;
    }

    const optionIndex = Number.parseInt(event.key, 10) - 1;

    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
      return;
    }

    const option = view.round.options[optionIndex];

    if (option === undefined) {
      return;
    }

    event.preventDefault();
    submitAnswer(option.id);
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
  window.addEventListener('keydown', handleKeyDown);

  return {
    open,
    tick,
    refresh,
    isActive: () => active,
    destroy: () => {
      leaveConnection();
      resetRemote();
      active = false;
      root.removeEventListener('click', handleClick);
      root.removeEventListener('submit', handleSubmit);
      window.removeEventListener('keydown', handleKeyDown);
    },
  };
}
