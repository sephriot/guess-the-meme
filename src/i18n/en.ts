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

  'mp.eyebrow': 'Play with friends',
  'mp.form.title': 'Choose a room',
  'mp.form.lead':
    'Create a room and share its name or link with friends, or join a room a friend already made.',
  'mp.form.tabsAria': 'Create or join a room',
  'mp.form.createTab': 'Create',
  'mp.form.joinTab': 'Join',
  'mp.form.nicknameLabel': 'Nickname',
  'mp.form.nicknamePlaceholder': 'Your name',
  'mp.form.roomLabel': 'Room name',
  'mp.form.roomPlaceholder': 'for example movie-night',
  'mp.form.roomHint': '3–24 letters, numbers, or dashes.',
  'mp.form.createSubmit': 'Create room',
  'mp.form.joinSubmit': 'Join room',
  'mp.form.nicknameError': 'Choose a nickname of 1-20 characters.',
  'mp.form.roomError': 'Invalid room name (3–24 letters, numbers, or dashes).',
  'mp.playSolo': 'Play solo',

  'mp.connecting.create': 'Creating room…',
  'mp.connecting.join': 'Joining room…',
  'mp.connecting.hint': 'This can take a few seconds.',

  'mp.room': 'Room',
  'mp.lobby.copyName': 'Copy name',
  'mp.lobby.copySuccess': 'Copied!',
  'mp.lobby.copyFailure': 'Could not copy. Select the room name and copy it.',
  'mp.lobby.membersAria': 'Players in this room',
  'mp.lobby.invite':
    'Invite friends with the room name or share this page link. The game starts when everyone is ready (at least two players).',
  'mp.lobby.spectatorNote':
    'You joined as a spectator. Ready-up is closed for this run.',
  'mp.lobby.leave': 'Leave room',
  'mp.lobby.ready': "I'm ready",
  'mp.member.waiting': 'Waiting for players…',
  'mp.member.ready': 'Ready',
  'mp.member.notReady': 'Not ready',
  'mp.member.watching': 'Watching',
  'mp.member.you': 'You',
  'mp.member.spectator': 'Spectator',

  'mp.status.waitingForPlayer': 'Waiting for at least one more player.',
  'mp.status.starting': 'Everyone is ready. Starting the game…',
  'mp.status.waitingForReady': 'Waiting for everyone to be ready.',

  'mp.runStarted.room': 'Room {room}',
  'mp.runStarted.title': 'Run started!',
  'mp.runStarted.lead':
    'Everyone is ready. The game has started for all players in this room.',
  'mp.runStarted.waiting': 'Waiting for the first shared round…',

  'mp.error.roomNotFoundTitle': 'Room not found',
  'mp.error.roomExistsTitle': 'Room already exists',
  'mp.error.roomFullTitle': 'Room is full',
  'mp.error.busyTitle': 'Multiplayer is busy',
  'mp.error.connectTitle': 'Could not connect',
  'mp.error.roomNotFound':
    'Check the name, or ask your friend to create the room.',
  'mp.error.roomExists':
    'That room already exists. Pick another name, or join the existing room.',
  'mp.error.roomFull': 'Try another room, or play solo.',
  'mp.error.invalidName':
    'Invalid room name (3–24 letters, numbers, or dashes).',
  'mp.error.invalidNickname': 'Choose a nickname of 1-20 characters.',
  'mp.error.quotaExhausted':
    'Multiplayer is busy right now. Try again later, or play solo.',
  'mp.error.badMessage': 'Something went wrong. Try again, or play solo.',
  'mp.error.joinThisRoom': 'Join this room',
  'mp.error.tryAgain': 'Try again',
  'mp.error.tryAnotherRoom': 'Try another room',
  'mp.error.offlineTitle': "Can't reach the room server",
  'mp.error.offline':
    'Check your connection, then try again. Solo play always works.',
  'mp.error.roomHint': 'Room: {room}',
  'mp.error.changeRoom': 'Change room',

  'mp.round.waitingForPlayers': 'Waiting for players…',
  'mp.round.over': 'Round over',
  'mp.round.lockedIn': 'Locked in',
  'mp.round.waitForLoad': 'Waiting for every player to load the clip…',
  'mp.round.clipUnavailable':
    'The clip is unavailable. The round will start anyway; answer from the names.',
  'mp.round.loading': 'Round {round} is loading',
  'mp.watch.badge': 'Watching',
  'mp.watch.nextGame': 'You can join the next game.',
  'mp.reveal.autoNext': 'The room starts the following round automatically.',

  'mp.leaderboard.title': 'Leaderboard',
  'mp.leaderboard.finalTitle': 'Final ranking',
  'mp.leaderboard.correctTitle': '{count} correct',
  'mp.leaderboard.nobodyCorrect': 'Nobody answered correctly this round.',
  'mp.leaderboard.firstCorrect': 'First correct: <strong>{name}</strong>',
  'mp.dots.correct': '{nickname} answered correctly',
  'mp.dots.incorrect': '{nickname} answered incorrectly',
  'mp.dots.unknownPlayer': 'A player',

  'mp.results.eyebrow': 'Final results',
  'mp.results.title': 'Run complete',
  'mp.results.roundFinished': 'The round is finished.',
  'mp.results.allRoundsFinished': 'All {rounds} rounds are finished.',
  'mp.rematch.spectator':
    'You are watching. Seated players can ready up for a rematch.',
  'mp.rematch.waitingForPlayer':
    'Waiting for at least one more player before a rematch can start.',
  'mp.rematch.starting': 'Everyone is ready. Starting a fresh run…',
  'mp.rematch.waiting': '{ready} of {seated} ready. Waiting for {waiting}.',
} as const;

export type MessageKey = keyof typeof en;

export type Messages = Record<MessageKey, string>;
