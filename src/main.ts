import './styles.css';
import { memes } from './data/loadMemes';
import { createGameEngine } from './game/engine';
import { mountGame } from './ui/render';

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('App root element not found');
}

document.title = 'Guess the Meme';

const engine = createGameEngine();

mountGame({
  root: app,
  engine,
  memes,
});
