/**
 * The English table is the source of truth. Every other locale is typed as
 * `Messages`, so adding, removing, or renaming a key here is a compile error
 * until all translation tables are updated.
 *
 * Text may contain trusted inline markup (for example `<strong>`) and
 * `{name}` placeholders interpolated by `t()`.
 */
export const en = {
  'app.name': 'Guess the Meme',
  'language.trigger': 'Language: {language}',
  'language.menu': 'Choose language',

  'start.eyebrow': 'A quick meme quiz',
  'start.lead':
    'A meme clip starts blurred and sharpens over {seconds} seconds. Pick the right name before the time runs out.',
  'start.rule.rounds': '<strong>{rounds} rounds</strong> with four answers each.',
  'start.rule.fast': '<strong>Answer fast</strong> to score more points.',
  'start.rule.singleGuess': '<strong>One guess</strong> per round.',
  'start.play': 'Play',
  'start.playWithFriends': 'Play with friends',

  'round.counter': 'Round {current} of {total}',
  'round.timerAria': 'Round timer',
  'round.timeRemainingAria': 'Time remaining',
  'round.timeLeft': 'Time left',
  'round.clipAria': 'Meme clip',
  'round.loadingClip': 'Loading clip…',
  'round.answersAria': 'Answer choices, keys 1 to 4',

  'reveal.correct': 'Correct! +{score} points',
  'reveal.mediaUnavailable': 'Clip unavailable. +0 points',
  'reveal.timeUp': "Time's up! +0 points",
  'reveal.wrong': 'Not quite. +0 points',
  'reveal.answer': 'The answer was <strong>{name}</strong>.',
  'reveal.hint': 'Tap the clip or press Enter to continue',

  'results.eyebrow': 'Game over',
  'results.title': 'Your score',
  'results.correctCount': '{correct} of {total} correct',
  'results.newHighScore': 'New high score!',
  'results.highScore': 'High score',
  'results.playAgain': 'Play again',

  'error.title': 'Clip unavailable',
  'error.missingApiKey':
    'The Giphy API key is missing, so this clip cannot load.',
  'error.unauthorized':
    'Giphy rejected the API key, so this clip cannot load.',
  'error.rateLimited':
    "Giphy's rate limit was reached. This clip cannot load right now.",
  'error.network':
    'Could not reach Giphy. Check your internet connection and try again.',
  'error.missingMedia': 'This meme has no playable clip configured.',
  'error.loadFailed': 'This clip could not be loaded from Giphy.',
  'error.useFallback': 'Use fallback clip',
  'error.continue': 'Continue without clip',
  'error.hintFallback':
    'Use the fallback clip, or continue without a clip. Continuing scores 0 points for this round.',
  'error.hintNoFallback':
    'You can continue without a clip. This round scores 0 points.',
} as const;

export type MessageKey = keyof typeof en;

export type Messages = Record<MessageKey, string>;
