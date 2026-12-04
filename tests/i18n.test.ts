import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../src/game/engine';
import {
  getLocale,
  initLocale,
  LOCALE_STORAGE_KEY,
  onLocaleChange,
  setLocale,
  t,
  type Locale,
  type MessageKey,
} from '../src/i18n';
import { en } from '../src/i18n/en';
import { es } from '../src/i18n/es';
import { fr } from '../src/i18n/fr';
import { it as itTable } from '../src/i18n/it';
import { pl } from '../src/i18n/pl';
import type { Meme } from '../src/types';
import {
  renderEndScreen,
  renderRoundScreen,
  renderStartScreen,
  type GameSnapshot,
} from '../src/ui/screens';

const TABLES = { en, pl, es, fr, it: itTable } as const;

const meme: Meme = {
  id: 'this-is-fine',
  name: 'This Is Fine',
  aliases: [],
  tags: ['reaction'],
  difficulty: 'easy',
  sfw: true,
  media: { provider: 'giphy', giphyId: 'giphy-id' },
};

const options = [
  meme,
  { ...meme, id: 'other-1', name: 'Other 1' },
  { ...meme, id: 'other-2', name: 'Other 2' },
  { ...meme, id: 'other-3', name: 'Other 3' },
] as [Meme, Meme, Meme, Meme];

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

function snapshotOf(state: GameState): GameSnapshot {
  const revealed = state === 'reveal';

  return {
    state,
    round: {
      meme,
      options,
      startedAt: 0,
      endedAt: revealed ? 2_500 : null,
      selectedOptionId: revealed ? meme.id : null,
      correct: revealed,
      timedOut: false,
      score: revealed ? 420 : 0,
      elapsedMs: revealed ? 2_500 : 0,
    },
    roundNumber: 1,
    totalRounds: 12,
    totalScore: 420,
    correctCount: 1,
    highScore: 0,
    isNewHighScore: false,
    mediaError: null,
  };
}

function placeholdersOf(value: string): string[] {
  return [...value.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1] ?? '')
    .sort();
}

let storage: Storage;
let documentElement: { lang: string };

beforeEach(() => {
  storage = createStorage();
  documentElement = { lang: '' };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('document', { documentElement });
  initLocale();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('locale tables', () => {
  it('has exactly the same keys in every locale', () => {
    const englishKeys = Object.keys(en).sort();

    for (const [locale, table] of Object.entries(TABLES)) {
      expect(Object.keys(table).sort(), locale).toEqual(englishKeys);
    }
  });

  it('has no empty translation and no placeholder drift', () => {
    for (const [locale, table] of Object.entries(TABLES)) {
      for (const key of Object.keys(en) as MessageKey[]) {
        const value = table[key];

        expect(value.length, `${locale}.${key}`).toBeGreaterThan(0);
        expect(placeholdersOf(value), `${locale}.${key}`).toEqual(
          placeholdersOf(en[key]),
        );
      }
    }
  });
});

describe('locale lifecycle', () => {
  it('defaults to English and ignores the browser language', () => {
    vi.stubGlobal('navigator', {
      get language(): string {
        throw new Error('navigator.language must not be read');
      },
      get languages(): string[] {
        throw new Error('navigator.languages must not be read');
      },
    });

    expect(initLocale()).toBe('en');
    expect(getLocale()).toBe('en');
    expect(documentElement.lang).toBe('en');
  });

  it('uses a stored valid locale', () => {
    storage.setItem(LOCALE_STORAGE_KEY, 'fr');

    expect(initLocale()).toBe('fr');
    expect(getLocale()).toBe('fr');
    expect(documentElement.lang).toBe('fr');
  });

  it('falls back to English for an invalid stored value', () => {
    storage.setItem(LOCALE_STORAGE_KEY, 'de');

    expect(initLocale()).toBe('en');
    expect(getLocale()).toBe('en');
    expect(documentElement.lang).toBe('en');
  });

  it('falls back to English when storage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage);

    expect(initLocale()).toBe('en');
    expect(getLocale()).toBe('en');
    expect(documentElement.lang).toBe('en');
  });

  it('persists, updates the document language, and notifies listeners', () => {
    const seen: Locale[] = [];
    const unsubscribe = onLocaleChange((locale) => seen.push(locale));

    try {
      setLocale('es');

      expect(storage.getItem(LOCALE_STORAGE_KEY)).toBe('es');
      expect(documentElement.lang).toBe('es');
      expect(getLocale()).toBe('es');
      expect(seen).toEqual(['es']);

      setLocale('de' as Locale);

      expect(getLocale()).toBe('es');
      expect(seen).toEqual(['es']);
    } finally {
      unsubscribe();
    }
  });

  it('still applies a locale when storage writes throw', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage);

    expect(() => setLocale('it')).not.toThrow();
    expect(getLocale()).toBe('it');
    expect(documentElement.lang).toBe('it');
  });
});

describe('translation function', () => {
  it('interpolates parameters', () => {
    initLocale();

    expect(t('round.counter', { current: 3, total: 12 })).toBe(
      'Round 3 of 12',
    );
    expect(t('reveal.correct', { score: 420 })).toBe('Correct! +420 points');
  });

  it('falls back to English when a key is missing at runtime', () => {
    const polish = pl as unknown as Record<string, string>;
    const original = polish['round.timeLeft'];

    delete polish['round.timeLeft'];

    try {
      setLocale('pl');
      expect(t('round.timeLeft')).toBe(en['round.timeLeft']);
    } finally {
      polish['round.timeLeft'] = original;
      setLocale('en');
    }
  });
});

describe('localized screens', () => {
  it('renders the English source strings by default', () => {
    initLocale();

    expect(renderStartScreen()).toContain(en['start.eyebrow']);
    expect(renderRoundScreen(snapshotOf('playing'))).toContain(
      en['round.loadingClip'],
    );
    expect(renderEndScreen(snapshotOf('finished'))).toContain(
      en['results.playAgain'],
    );
  });

  it('translates the media error card', () => {
    setLocale('pl');

    const snapshot = snapshotOf('playing');
    snapshot.mediaError = { code: 'LOAD_FAILED', fallbackAvailable: true };

    const html = renderRoundScreen(snapshot);

    expect(html).toContain(t('error.title'));
    expect(html).toContain(t('error.loadFailed'));
    expect(html).toContain(t('error.useFallback'));
    expect(html).toContain(t('error.continue'));
    expect(html).not.toContain(en['error.loadFailed']);
  });

  it('renders every locale without throwing and without English leftovers', () => {
    for (const locale of Object.keys(TABLES) as Locale[]) {
      setLocale(locale);

      const start = renderStartScreen();
      const playing = renderRoundScreen(snapshotOf('playing'));
      const reveal = renderRoundScreen(snapshotOf('reveal'));
      const end = renderEndScreen(snapshotOf('finished'));

      expect(start).toContain('Guess the Meme');
      expect(playing).toContain('This Is Fine');
      expect(reveal).toContain('<strong>This Is Fine</strong>');

      if (locale !== 'en') {
        expect(start).not.toContain(en['start.eyebrow']);
        expect(start).not.toContain(en['start.play']);
        expect(playing).not.toContain(en['round.timeLeft']);
        expect(playing).not.toContain(en['round.loadingClip']);
        expect(reveal).not.toContain(en['reveal.hint']);
        expect(end).not.toContain(en['results.title']);
        expect(end).not.toContain(en['results.playAgain']);
      }
    }
  });
});
