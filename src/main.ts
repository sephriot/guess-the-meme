import './styles.css';
import { memes } from './data/loadMemes';
import { createGameEngine } from './game/engine';
import { initLocale, onLocaleChange } from './i18n';
import { mountLanguageSwitcher } from './i18n/switcher';
import { mountMultiplayer } from './ui/multiplayer';
import { mountGame } from './ui/render';

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('App root element not found');
}

document.title = 'Guess the Meme';

initLocale();
const languageSwitcher = mountLanguageSwitcher();

const engine = createGameEngine();

const game = mountGame({
  root: app,
  engine,
  memes,
});

const multiplayer = mountMultiplayer({
  root: app,
  memes,
  onPlaySolo: () => game.refresh(),
});

/**
 * Multiplayer screens are still English-only until the follow-up translation
 * issue, so a language change must never replace them with a solo screen.
 */
const stopLocaleRefresh = onLocaleChange(() => {
  if (app.querySelector('.screen--multiplayer, [data-timer-dots]') === null) {
    game.refresh();
  }
});

let frameId = requestAnimationFrame(function loop(nowMs: number): void {
  game.tick(nowMs);
  multiplayer.tick();
  frameId = requestAnimationFrame(loop);
});

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(frameId);
  stopLocaleRefresh();
  languageSwitcher.destroy();
  multiplayer.destroy();
  game.destroy();
});
