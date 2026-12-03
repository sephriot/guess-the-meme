import { describe, expect, it } from 'vitest';
import type { GameState } from '../src/game/engine';
import type { Meme } from '../src/types';
import { renderRoundScreen, type GameSnapshot } from '../src/ui/screens';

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

function snapshotOf(state: GameState): GameSnapshot {
  return {
    state,
    round: {
      meme,
      options,
      startedAt: 0,
      endedAt: state === 'reveal' ? 2_500 : null,
      selectedOptionId: state === 'reveal' ? meme.id : null,
      correct: state === 'reveal' ? true : null,
      timedOut: false,
      score: state === 'reveal' ? 420 : 0,
      elapsedMs: state === 'reveal' ? 2_500 : 0,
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

describe('round screen', () => {
  it('shows the reveal result as an overlay inside the meme stage', () => {
    const html = renderRoundScreen(snapshotOf('reveal'));
    const stageIndex = html.indexOf('data-media-stage');
    const overlayIndex = html.indexOf('class="reveal-overlay"');

    expect(stageIndex).toBeGreaterThan(-1);
    expect(overlayIndex).toBeGreaterThan(stageIndex);
    expect(html).toContain('Correct! +420 points');
    expect(html).toContain('The answer was <strong>This Is Fine</strong>.');
    expect(html).toContain('Tap the clip or press Enter to continue');
  });

  it('does not render a Skip or Next button during reveal', () => {
    const html = renderRoundScreen(snapshotOf('reveal'));

    expect(html).not.toContain('data-action="next"');
    expect(html).not.toMatch(/>\s*(Skip|Next)[^<]*</i);
  });

  it('does not add the multiplayer watching badge to solo play', () => {
    const playing = renderRoundScreen(snapshotOf('playing'));
    const revealed = renderRoundScreen(snapshotOf('reveal'));

    expect(playing).not.toContain('mp-watch');
    expect(revealed).not.toContain('mp-watch');
    expect(playing).not.toContain('You can join the next game.');
    expect(revealed).not.toContain('You can join the next game.');
  });
});
