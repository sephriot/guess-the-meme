import './styles.css';
import { memes } from './data/loadMemes';
import { createGameEngine } from './game/engine';
import { mountMultiplayer } from './ui/multiplayer';
import { mountGame } from './ui/render';

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('App root element not found');
}

document.title = 'Guess the Meme';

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

let frameId = requestAnimationFrame(function loop(nowMs: number): void {
  game.tick(nowMs);
  multiplayer.tick();
  frameId = requestAnimationFrame(loop);
});

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(frameId);
  multiplayer.destroy();
  game.destroy();
});
