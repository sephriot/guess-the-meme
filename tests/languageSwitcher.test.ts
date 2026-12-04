// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GameState } from '../src/game/engine';
import { getLocale, initLocale } from '../src/i18n';
import {
  mountLanguageSwitcher,
  type LanguageSwitcherHandle,
} from '../src/i18n/switcher';
import {
  applyServerMessage,
  createMultiplayerState,
} from '../src/multiplayer/client';
import { renderMultiplayerScreen } from '../src/multiplayer/screens';
import type { Meme } from '../src/types';
import {
  renderRoundScreen,
  renderStartScreen,
  type GameSnapshot,
} from '../src/ui/screens';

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

function roundScreen(state: GameState): string {
  const snapshot: GameSnapshot = {
    state,
    round: {
      meme,
      options,
      startedAt: 0,
      endedAt: null,
      selectedOptionId: null,
      correct: null,
      timedOut: false,
      score: 0,
      elapsedMs: 0,
    },
    roundNumber: 1,
    totalRounds: 12,
    totalScore: 0,
    correctCount: 0,
    highScore: 0,
    isNewHighScore: false,
    mediaError: null,
  };

  return renderRoundScreen(snapshot);
}

function lobbyScreen(): string {
  const state = applyServerMessage(
    createMultiplayerState({ nickname: 'Ada', roomInput: 'movie-night' }),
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
        members: [],
        leaderboard: [],
      },
    },
  );

  return renderMultiplayerScreen(state);
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

function pointerDown(target: EventTarget): void {
  const event =
    typeof PointerEvent === 'function'
      ? new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'touch',
          isPrimary: true,
        })
      : new MouseEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
        });

  target.dispatchEvent(event);
}

function click(target: EventTarget): void {
  target.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true }),
  );
}

function keyDown(target: EventTarget, key: string): void {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }),
  );
}

let switcher: LanguageSwitcherHandle;

function host(): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    '[data-language-switcher="true"]',
  );

  if (element === null) {
    throw new Error('Language switcher is not mounted');
  }

  return element;
}

function trigger(): HTMLButtonElement {
  const element = host().querySelector<HTMLButtonElement>(
    '[data-lang-trigger="true"]',
  );

  if (element === null) {
    throw new Error('Language switcher trigger is missing');
  }

  return element;
}

function menu(): HTMLElement {
  const element = host().querySelector<HTMLElement>('[data-lang-menu="true"]');

  if (element === null) {
    throw new Error('Language switcher menu is missing');
  }

  return element;
}

function option(locale: string): HTMLButtonElement {
  const element = menu().querySelector<HTMLButtonElement>(
    `[data-locale="${locale}"]`,
  );

  if (element === null) {
    throw new Error(`Language option ${locale} is missing`);
  }

  return element;
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  initLocale();
  switcher = mountLanguageSwitcher();
});

afterEach(() => {
  switcher.destroy();
  document.body.innerHTML = '';
});

describe('language switcher', () => {
  it('applies the choice after a WebKit focusout with a null related target', () => {
    trigger().click();

    host().dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: null }),
    );

    const polish = option('pl');

    pointerDown(polish);

    // A real WebKit tap loses the click once the option is hidden. Only send
    // it if the menu survived, which is not the case after a pointer choice.
    if (!menu().hidden) {
      click(polish);
    }

    expect(getLocale()).toBe('pl');
    expect(document.documentElement.lang).toBe('pl');
    expect(menu().hidden).toBe(true);
    expect(host().dataset.open).toBe('false');
    expect(trigger().getAttribute('aria-label')).toContain('Polski');
    expect(trigger().innerHTML).toContain('#dc143c');
  });

  it('changes the locale on pointerdown without waiting for a click', () => {
    trigger().click();

    pointerDown(option('es'));

    expect(getLocale()).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(menu().hidden).toBe(true);
    expect(trigger().getAttribute('aria-label')).toContain('Español');
  });

  it('does not close on a null focusout while focus stays inside', async () => {
    trigger().focus();
    trigger().click();

    host().dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: null }),
    );

    await nextTask();

    expect(menu().hidden).toBe(false);
    expect(host().dataset.open).toBe('true');
  });

  it('closes after a null focusout once focus is outside the switcher', async () => {
    trigger().click();

    host().dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: null }),
    );

    await nextTask();

    expect(menu().hidden).toBe(true);
    expect(host().dataset.open).toBe('false');
  });

  it('closes when the trigger is clicked a second time', () => {
    trigger().click();
    expect(menu().hidden).toBe(false);

    trigger().click();

    expect(menu().hidden).toBe(true);
    expect(host().dataset.open).toBe('false');
  });

  it('closes on an outside pointerdown without changing the locale', () => {
    trigger().click();
    expect(menu().hidden).toBe(false);

    pointerDown(document.body);
    click(document.body);

    expect(menu().hidden).toBe(true);
    expect(getLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('closes on an outside click without changing the locale', () => {
    trigger().click();
    expect(menu().hidden).toBe(false);

    click(document.body);

    expect(menu().hidden).toBe(true);
    expect(getLocale()).toBe('en');
  });

  it('closes with Escape and returns focus to the trigger', () => {
    trigger().focus();
    trigger().click();

    keyDown(document, 'Escape');

    expect(menu().hidden).toBe(true);
    expect(document.activeElement).toBe(trigger());
  });

  it('opens with ArrowDown and moves through the options', () => {
    trigger().focus();
    keyDown(trigger(), 'ArrowDown');

    const optionElements = [
      ...menu().querySelectorAll<HTMLButtonElement>('[data-locale]'),
    ];

    expect(menu().hidden).toBe(false);
    expect(document.activeElement).toBe(optionElements[0]);

    keyDown(optionElements[0] as HTMLButtonElement, 'ArrowDown');

    expect(document.activeElement).toBe(optionElements[1]);
  });

  it('moves into the options with ArrowDown after a pointer opened the menu', () => {
    trigger().focus();
    trigger().click();

    expect(document.activeElement).toBe(trigger());

    keyDown(trigger(), 'ArrowDown');

    expect(document.activeElement).toBe(option('pl'));
  });

  it('opens with Enter on the trigger and focuses the first option', () => {
    trigger().focus();
    keyDown(trigger(), 'Enter');

    expect(menu().hidden).toBe(false);
    expect(document.activeElement).toBe(option('pl'));
  });

  it('changes the locale with Enter on a focused option', () => {
    trigger().focus();
    keyDown(trigger(), 'ArrowDown');

    const focused = document.activeElement as HTMLButtonElement;
    const locale = focused.dataset.locale;

    keyDown(focused, 'Enter');

    expect(locale).toBe('pl');
    expect(getLocale()).toBe(locale);
    expect(document.documentElement.lang).toBe(locale);
    expect(menu().hidden).toBe(true);
  });

  it('changes the locale with Space on a focused option', () => {
    trigger().focus();
    keyDown(trigger(), 'ArrowDown');

    const focused = document.activeElement as HTMLButtonElement;

    keyDown(focused, ' ');

    expect(getLocale()).toBe('pl');
    expect(document.documentElement.lang).toBe('pl');
    expect(menu().hidden).toBe(true);
  });

  it('is mounted once outside #app and survives every screen', () => {
    const app = document.createElement('div');
    app.id = 'app';
    document.body.append(app);

    expect(document.querySelectorAll('[data-language-switcher]')).toHaveLength(
      1,
    );
    expect(app.contains(host())).toBe(false);

    for (const screen of [
      renderStartScreen(),
      roundScreen('playing'),
      lobbyScreen(),
    ]) {
      app.innerHTML = screen;

      trigger().click();
      expect(menu().hidden).toBe(false);
      trigger().click();
      expect(menu().hidden).toBe(true);
      expect(app.contains(host())).toBe(false);
    }
  });

  it('removes its host and document listeners on destroy', () => {
    trigger().click();
    switcher.destroy();

    expect(document.querySelector('[data-language-switcher]')).toBeNull();
    expect(() => click(document.body)).not.toThrow();
  });
});

describe('language switcher styles', () => {
  it('keeps the flags non-interactive so the button is the event target', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');

    expect(css).toMatch(
      /\.lang-switch__trigger svg,\s*\.lang-switch__option svg\s*\{[^}]*pointer-events:\s*none;?/,
    );
  });
});
