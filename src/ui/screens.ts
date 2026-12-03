import { ROUNDS_PER_GAME, ROUND_MS } from '../config';
import type { GameState, RoundState } from '../game/engine';

export interface GameSnapshot {
  state: GameState;
  round: RoundState | null;
  roundNumber: number;
  totalRounds: number;
  totalScore: number;
  correctCount: number;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function formatScore(score: number): string {
  return score.toLocaleString('en-US');
}

export function renderStartScreen(): string {
  const seconds = Math.round(ROUND_MS / 1000);

  return `
    <main class="screen screen--start">
      <section class="panel panel--start">
        <p class="eyebrow">A quick meme quiz</p>
        <h1 class="title">Guess the Meme</h1>
        <p class="lead">
          A meme clip starts blurred and sharpens over ${seconds} seconds.
          Pick the right name before the time runs out.
        </p>
        <ul class="rules">
          <li><strong>${ROUNDS_PER_GAME} rounds</strong> with four answers each.</li>
          <li><strong>Answer fast</strong> to score more points.</li>
          <li><strong>One guess</strong> per round.</li>
        </ul>
        <button type="button" class="button button--primary" data-action="play">Play</button>
      </section>
    </main>
  `;
}

export function renderRoundScreen(snapshot: GameSnapshot): string {
  const round = snapshot.round;

  if (round === null) {
    return renderStartScreen();
  }

  const totalRounds = snapshot.totalRounds || ROUNDS_PER_GAME;
  const roundNumber = snapshot.roundNumber || 1;
  const isReveal = snapshot.state === 'reveal';
  const isLastRound = roundNumber >= totalRounds;

  const options = round.options
    .map((option, index) => {
      const selected = round.selectedOptionId === option.id;
      const pressed = selected ? ' aria-pressed="true"' : '';

      return `
        <button
          type="button"
          class="answer"
          data-action="answer"
          data-option-id="${escapeHtml(option.id)}"
          ${isReveal ? 'disabled' : ''}${pressed}
        >
          <span class="answer__index">${index + 1}</span>
          <span class="answer__name">${escapeHtml(option.name)}</span>
        </button>
      `;
    })
    .join('');

  return `
    <main class="screen screen--round">
      <header class="round-header">
        <span class="eyebrow">Guess the Meme</span>
        <span class="round-header__count">Round ${roundNumber} of ${totalRounds}</span>
      </header>
      <section class="meme-stage" aria-label="Meme video placeholder">
        <div class="meme-stage__inner">
          <span class="meme-stage__tag">Meme preview</span>
          <p class="meme-stage__text">Placeholder media</p>
          <p class="meme-stage__hint">The clip will appear here.</p>
        </div>
      </section>
      <section class="answers" aria-label="Answer choices">
        ${options}
      </section>
      <footer class="round-footer">
        ${
          isReveal
            ? `<button type="button" class="button button--primary" data-action="next">${
                isLastRound ? 'See results' : 'Next round'
              }</button>`
            : '<p class="round-footer__hint">Pick one answer.</p>'
        }
      </footer>
    </main>
  `;
}

export function renderEndScreen(snapshot: GameSnapshot): string {
  const totalRounds = snapshot.totalRounds || ROUNDS_PER_GAME;

  return `
    <main class="screen screen--end">
      <section class="panel panel--end">
        <p class="eyebrow">Game over</p>
        <h1 class="title title--compact">Your score</h1>
        <p class="final-score">${formatScore(snapshot.totalScore)}</p>
        <p class="lead">${snapshot.correctCount} of ${totalRounds} correct</p>
        <button type="button" class="button button--primary" data-action="play-again">Play again</button>
      </section>
    </main>
  `;
}

export function renderScreen(snapshot: GameSnapshot): string {
  switch (snapshot.state) {
    case 'finished':
      return renderEndScreen(snapshot);
    case 'playing':
    case 'reveal':
      return renderRoundScreen(snapshot);
    case 'idle':
    default:
      return renderStartScreen();
  }
}
