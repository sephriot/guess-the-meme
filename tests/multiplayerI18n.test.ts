import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyConnectionLost,
  applyServerMessage,
  createMultiplayerState,
  errorKey,
  type MultiplayerState,
} from '../src/multiplayer/client';
import {
  MULTIPLAYER_BUSY_MESSAGE,
  type ErrorCode,
  type LobbyMember,
  type RunPlan,
} from '../src/multiplayer/protocol';
import { RemoteRunAdapter } from '../src/multiplayer/run';
import { renderMultiplayerScreen } from '../src/multiplayer/screens';
import { initLocale, setLocale, t, type Locale } from '../src/i18n';
import { en } from '../src/i18n/en';
import { es } from '../src/i18n/es';
import { fr } from '../src/i18n/fr';
import { it as itTable } from '../src/i18n/it';
import { pl } from '../src/i18n/pl';
import type { Meme } from '../src/types';
import {
  renderMultiplayerRoundScreen,
  renderMultiplayerRoundWait,
  renderMultiplayerRunComplete,
} from '../src/ui/multiplayerRound';

const TABLES = { en, pl, es, fr, it: itTable } as const;
const LOCALES = Object.keys(TABLES) as Locale[];

const ERROR_CODES: ErrorCode[] = [
  'bad-message',
  'invalid-name',
  'invalid-nickname',
  'room-exists',
  'room-not-found',
  'room-full',
  'quota-exhausted',
];

const alice: LobbyMember = {
  playerId: 'player-a',
  nickname: 'Alice',
  role: 'seated',
  ready: true,
  connected: true,
};

const bob: LobbyMember = {
  playerId: 'player-b',
  nickname: 'Bob',
  role: 'seated',
  ready: false,
  connected: true,
};

const members: LobbyMember[] = [alice, bob];

const memes: Meme[] = Array.from({ length: 5 }, (_, index) => ({
  id: `meme-${index}`,
  name: `Meme ${index}`,
  aliases: [],
  tags: ['reaction'],
  difficulty: 'easy',
  sfw: true,
  media: { provider: 'giphy', giphyId: `giphy-${index}` },
}));

const plan: RunPlan = {
  seed: '999',
  rounds: [
    {
      memeId: 'meme-0',
      options: [
        { id: 'meme-1', name: 'Meme 1' },
        { id: 'meme-0', name: 'Meme 0' },
        { id: 'meme-2', name: 'Meme 2' },
        { id: 'meme-3', name: 'Meme 3' },
      ],
    },
  ],
};

function createStorage(): Storage {
  const items = new Map<string, string>();

  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key: string) => items.get(key) ?? null,
    key: (index: number) => [...items.keys()][index] ?? null,
    removeItem: (key: string) => items.delete(key),
    setItem: (key: string, value: string) => items.set(key, String(value)),
  } as unknown as Storage;
}

function lobbyState(): MultiplayerState {
  return applyServerMessage(
    createMultiplayerState({ nickname: 'Alice', roomInput: 'movie-night' }),
    {
      type: 'welcome',
      playerId: 'player-a',
      role: 'seated',
      resumeToken: 'token-a',
      snapshot: {
        roomName: 'movie-night',
        phase: 'lobby',
        serverTime: 1_000,
        roundIndex: 0,
        members,
        leaderboard: [],
      },
    },
  );
}

function adapter(): RemoteRunAdapter {
  return new RemoteRunAdapter({
    plan,
    memes,
    localPlayerId: 'player-a',
    serverOffsetMs: 0,
  });
}

function playingView(): ReturnType<RemoteRunAdapter['view']> {
  const remote = adapter();
  remote.applyRoundStart({
    type: 'round-start',
    roundIndex: 0,
    roundStartedAt: 1_000,
  });
  remote.answer('meme-0');
  remote.applyAnswerDot({
    type: 'answer-dot',
    roundIndex: 0,
    playerId: 'player-a',
    elapsedMs: 1_000,
    correct: true,
  });

  return remote.view(2_000);
}

function revealView(): ReturnType<RemoteRunAdapter['view']> {
  const remote = adapter();
  remote.applyRoundStart({
    type: 'round-start',
    roundIndex: 0,
    roundStartedAt: 1_000,
  });
  remote.answer('meme-0');
  remote.applyRoundReveal({
    type: 'round-reveal',
    roundIndex: 0,
    correctOptionId: 'meme-0',
    firstCorrectPlayerId: 'player-a',
    results: [
      {
        playerId: 'player-a',
        optionId: 'meme-0',
        correct: true,
        score: 750,
        elapsedMs: 2_500,
      },
    ],
    leaderboard: [
      {
        playerId: 'player-a',
        nickname: 'Ada',
        score: 750,
        correctCount: 1,
        joinedAt: 1,
      },
    ],
  });

  return remote.view(2_500);
}

function resultsView(): ReturnType<RemoteRunAdapter['view']> {
  const remote = adapter();
  remote.applyRoundStart({
    type: 'round-start',
    roundIndex: 0,
    roundStartedAt: 1_000,
  });
  remote.applyRunEnd({
    type: 'run-end',
    leaderboard: [
      {
        playerId: 'player-a',
        nickname: 'Ada',
        score: 1_500,
        correctCount: 2,
        joinedAt: 1,
      },
    ],
    lobby: {
      roomName: 'movie-night',
      phase: 'results',
      serverTime: 9_000,
      roundIndex: 0,
      members,
      leaderboard: [],
    },
  });

  return remote.view(9_000);
}

let storage: Storage;

beforeEach(() => {
  storage = createStorage();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  initLocale();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('multiplayer error localization', () => {
  it('maps every server error code to a non-empty key in every locale', () => {
    for (const locale of LOCALES) {
      setLocale(locale);

      for (const code of ERROR_CODES) {
        const key = errorKey(code);

        expect(key, `${locale}.${code}`).toMatch(/^mp\.error\./);
        expect(t(key).trim().length, `${locale}.${code}`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the exact English busy copy shared with the Worker', () => {
    setLocale('en');

    expect(t('mp.error.quotaExhausted')).toBe(MULTIPLAYER_BUSY_MESSAGE);
  });

  it('never renders the raw server message', () => {
    for (const code of ERROR_CODES) {
      const raw = `raw-server-message:${code}`;
      const state = applyServerMessage(lobbyState(), {
        type: 'error',
        code,
        message: raw,
      });

      for (const locale of LOCALES) {
        setLocale(locale);
        const html = renderMultiplayerScreen(state);

        expect(html, `${locale}.${code}`).not.toContain(raw);
        expect(html, `${locale}.${code}`).not.toContain('raw-server-message');
      }
    }
  });
});

describe('language changes while multiplayer is open', () => {
  it('re-renders an existing error without changing the state', () => {
    const state = applyServerMessage(lobbyState(), {
      type: 'error',
      code: 'room-not-found',
      message: 'No active room with that name.',
    });
    const before = JSON.stringify(state);

    setLocale('en');
    const english = renderMultiplayerScreen(state);

    setLocale('pl');
    const polish = renderMultiplayerScreen(state);

    expect(english).toContain(en['mp.error.roomNotFound']);
    expect(polish).toContain(pl['mp.error.roomNotFound']);
    expect(polish).not.toContain(en['mp.error.roomNotFound']);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('re-renders lobby status and copy feedback without changing the state', () => {
    const state = applyConnectionLost(lobbyState());
    const before = JSON.stringify(state);

    setLocale('en');
    const english = renderMultiplayerScreen(lobbyState(), {
      copyStatusKey: 'mp.lobby.copySuccess',
    });

    setLocale('fr');
    const french = renderMultiplayerScreen(lobbyState(), {
      copyStatusKey: 'mp.lobby.copySuccess',
    });

    expect(english).toContain(en['mp.status.waitingForReady']);
    expect(english).toContain(en['mp.lobby.copySuccess']);
    expect(french).toContain(fr['mp.status.waitingForReady']);
    expect(french).toContain(fr['mp.lobby.copySuccess']);
    expect(french).not.toContain(en['mp.status.waitingForReady']);
    expect(french).not.toContain(en['mp.lobby.copySuccess']);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('keeps typed form values when the locale changes', () => {
    const state = createMultiplayerState({
      nickname: 'Alice',
      roomInput: 'movie-night',
    });
    const before = JSON.stringify(state);

    setLocale('it');
    const html = renderMultiplayerScreen(state);

    expect(html).toContain('value="Alice"');
    expect(html).toContain('value="movie-night"');
    expect(html).toContain(itTable['mp.form.title']);
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe('localized multiplayer screens', () => {
  it('renders form, lobby, round, reveal and results in every locale', () => {
    const playing = playingView();
    const reveal = revealView();
    const results = resultsView();

    for (const locale of LOCALES) {
      setLocale(locale);
      const table = TABLES[locale];

      const form = renderMultiplayerScreen(
        createMultiplayerState({ nickname: 'Alice', roomInput: 'movie-night' }),
      );
      const lobby = renderMultiplayerScreen(lobbyState());
      const wait = renderMultiplayerRoundWait(adapter().view(0), null);
      const round = renderMultiplayerRoundScreen(playing, {
        mediaError: null,
        canAnswer: true,
        spectator: false,
        localPlayerId: 'player-a',
        members,
      });
      const revealed = renderMultiplayerRoundScreen(reveal, {
        mediaError: null,
        canAnswer: true,
        spectator: false,
        localPlayerId: 'player-a',
        members,
      });
      const complete = renderMultiplayerRunComplete(results, {
        localPlayerId: 'player-a',
        localRole: 'seated',
        members,
      });

      expect(form).toContain(table['mp.form.title']);
      expect(form).toContain(table['mp.form.joinSubmit']);
      expect(lobby).toContain(table['mp.lobby.invite']);
      expect(lobby).toContain(table['mp.status.waitingForReady']);
      expect(wait).toContain(table['mp.round.waitForLoad']);
      expect(round).toContain(table['mp.round.lockedIn']);
      expect(round).toContain(
        t('mp.dots.correct', { nickname: 'Alice' }),
      );
      expect(revealed).toContain(table['mp.leaderboard.title']);
      expect(revealed).toContain(table['mp.leaderboard.firstCorrect'].split('<')[0]);
      expect(complete).toContain(table['mp.results.title']);
      expect(complete).toContain(table['mp.leaderboard.finalTitle']);

      if (locale !== 'en') {
        expect(form).not.toContain(en['mp.form.title']);
        expect(lobby).not.toContain(en['mp.lobby.invite']);
        expect(wait).not.toContain(en['mp.round.waitForLoad']);
        expect(revealed).not.toContain(en['mp.leaderboard.title']);
        expect(complete).not.toContain(en['mp.results.title']);
      }
    }
  });

  it('localizes the spectator badge and watching note', () => {
    const reveal = revealView();

    for (const locale of LOCALES) {
      setLocale(locale);
      const table = TABLES[locale];
      const html = renderMultiplayerRoundScreen(reveal, {
        mediaError: null,
        canAnswer: false,
        spectator: true,
        localPlayerId: 'spectator-a',
        members,
      });

      expect(html).toContain(table['mp.watch.badge']);
      expect(html).toContain(table['mp.watch.nextGame']);
      expect(html).toContain(table['mp.round.over']);
    }
  });
});
