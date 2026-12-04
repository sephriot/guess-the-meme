import type { Messages } from './en';

export const pl: Messages = {
  'app.name': 'Guess the Meme',
  'language.trigger': 'Język: {language}',
  'language.menu': 'Wybierz język',

  'start.eyebrow': 'Szybki quiz z memów',
  'start.lead':
    'Klip z memem jest na początku mocno rozmyty i wyostrza się przez {seconds} sekund. Wybierz właściwą nazwę, zanim skończy się czas.',
  'start.rule.rounds': '<strong>{rounds} rund</strong>, po cztery odpowiedzi w każdej.',
  'start.rule.fast': '<strong>Odpowiadaj szybko</strong>, aby zdobyć więcej punktów.',
  'start.rule.singleGuess': '<strong>Jedna próba</strong> na rundę.',
  'start.play': 'Graj',
  'start.playWithFriends': 'Graj ze znajomymi',

  'round.counter': 'Runda {current} z {total}',
  'round.timerAria': 'Czas rundy',
  'round.timeRemainingAria': 'Pozostały czas',
  'round.timeLeft': 'Pozostało',
  'round.clipAria': 'Klip z memem',
  'round.loadingClip': 'Ładowanie klipu…',
  'round.answersAria': 'Odpowiedzi, klawisze od 1 do 4',

  'reveal.correct': 'Trafione! +{score} pkt',
  'reveal.mediaUnavailable': 'Klip niedostępny. +0 pkt',
  'reveal.timeUp': 'Czas minął! +0 pkt',
  'reveal.wrong': 'Niestety. +0 pkt',
  'reveal.answer': 'Poprawna odpowiedź: <strong>{name}</strong>.',
  'reveal.hint': 'Dotknij klipu lub naciśnij Enter, aby przejść dalej',

  'results.eyebrow': 'Koniec gry',
  'results.title': 'Twój wynik',
  'results.correctCount': 'Poprawne: {correct} z {total}',
  'results.newHighScore': 'Nowy rekord!',
  'results.highScore': 'Rekord',
  'results.playAgain': 'Jeszcze raz',

  'error.title': 'Klip niedostępny',
  'error.missingApiKey':
    'Brak klucza API Giphy, więc ten klip nie może się wczytać.',
  'error.unauthorized':
    'Giphy odrzuciło klucz API, więc ten klip nie może się wczytać.',
  'error.rateLimited':
    'Osiągnięto limit Giphy. Ten klip nie może teraz zostać wczytany.',
  'error.network':
    'Nie udało się połączyć z Giphy. Sprawdź internet i spróbuj ponownie.',
  'error.missingMedia': 'Ten mem nie ma skonfigurowanego odtwarzalnego klipu.',
  'error.loadFailed': 'Nie udało się wczytać tego klipu z Giphy.',
  'error.useFallback': 'Użyj zapasowego klipu',
  'error.continue': 'Kontynuuj bez klipu',
  'error.hintFallback':
    'Użyj zapasowego klipu albo kontynuuj bez klipu. Kontynuacja daje 0 punktów w tej rundzie.',
  'error.hintNoFallback':
    'Możesz kontynuować bez klipu. Ta runda daje 0 punktów.',

  'mp.eyebrow': 'Graj ze znajomymi',
  'mp.form.title': 'Wybierz pokój',
  'mp.form.lead':
    'Utwórz pokój i udostępnij jego nazwę lub link znajomym albo dołącz do pokoju, który już powstał.',
  'mp.form.tabsAria': 'Utwórz lub dołącz do pokoju',
  'mp.form.createTab': 'Utwórz',
  'mp.form.joinTab': 'Dołącz',
  'mp.form.nicknameLabel': 'Nick',
  'mp.form.nicknamePlaceholder': 'Twoja nazwa',
  'mp.form.roomLabel': 'Nazwa pokoju',
  'mp.form.roomPlaceholder': 'np. nocka-filmowa',
  'mp.form.roomHint': '3–24 litery, cyfry lub myślniki.',
  'mp.form.createSubmit': 'Utwórz pokój',
  'mp.form.joinSubmit': 'Dołącz do pokoju',
  'mp.form.nicknameError': 'Wybierz nick od 1 do 20 znaków.',
  'mp.form.roomError':
    'Nieprawidłowa nazwa pokoju (3–24 litery, cyfry lub myślniki).',
  'mp.playSolo': 'Graj solo',

  'mp.connecting.create': 'Tworzenie pokoju…',
  'mp.connecting.join': 'Dołączanie do pokoju…',
  'mp.connecting.hint': 'To może potrwać kilka sekund.',

  'mp.room': 'Pokój',
  'mp.lobby.copyName': 'Kopiuj nazwę',
  'mp.lobby.copySuccess': 'Skopiowano!',
  'mp.lobby.copyFailure':
    'Nie udało się skopiować. Zaznacz nazwę pokoju i skopiuj ją.',
  'mp.lobby.membersAria': 'Gracze w tym pokoju',
  'mp.lobby.invite':
    'Zaproś znajomych nazwą pokoju lub wyślij im link do tej strony. Gra zacznie się, gdy wszyscy będą gotowi (co najmniej dwóch graczy).',
  'mp.lobby.spectatorNote':
    'Dołączyłeś jako widz. W tej partii nie możesz zgłosić gotowości.',
  'mp.lobby.leave': 'Wyjdź z pokoju',
  'mp.lobby.ready': 'Jestem gotowy',
  'mp.member.waiting': 'Czekamy na graczy…',
  'mp.member.ready': 'Gotowy',
  'mp.member.notReady': 'Niegotowy',
  'mp.member.watching': 'Ogląda',
  'mp.member.you': 'Ty',
  'mp.member.spectator': 'Widz',

  'mp.status.waitingForPlayer': 'Czekamy na co najmniej jednego gracza.',
  'mp.status.starting': 'Wszyscy są gotowi. Zaczynamy grę…',
  'mp.status.waitingForReady': 'Czekamy, aż wszyscy będą gotowi.',

  'mp.runStarted.room': 'Pokój {room}',
  'mp.runStarted.title': 'Gra się zaczęła!',
  'mp.runStarted.lead':
    'Wszyscy są gotowi. Gra rozpoczęła się dla wszystkich w tym pokoju.',
  'mp.runStarted.waiting': 'Czekamy na pierwszą wspólną rundę…',

  'mp.error.roomNotFoundTitle': 'Nie znaleziono pokoju',
  'mp.error.roomExistsTitle': 'Pokój już istnieje',
  'mp.error.roomFullTitle': 'Pokój jest pełny',
  'mp.error.busyTitle': 'Multiplayer jest zajęty',
  'mp.error.connectTitle': 'Nie udało się połączyć',
  'mp.error.roomNotFound':
    'Sprawdź nazwę lub poproś znajomego o utworzenie pokoju.',
  'mp.error.roomExists':
    'Ten pokój już istnieje. Wybierz inną nazwę lub dołącz do istniejącego pokoju.',
  'mp.error.roomFull': 'Wybierz inny pokój albo graj solo.',
  'mp.error.invalidName':
    'Nieprawidłowa nazwa pokoju (3–24 litery, cyfry lub myślniki).',
  'mp.error.invalidNickname': 'Wybierz nick od 1 do 20 znaków.',
  'mp.error.quotaExhausted':
    'Multiplayer jest teraz zajęty. Spróbuj później albo graj solo.',
  'mp.error.badMessage':
    'Coś poszło nie tak. Spróbuj ponownie albo graj solo.',
  'mp.error.joinThisRoom': 'Dołącz do tego pokoju',
  'mp.error.tryAgain': 'Spróbuj ponownie',
  'mp.error.tryAnotherRoom': 'Wybierz inny pokój',
  'mp.error.offlineTitle': 'Brak połączenia z serwerem pokoi',
  'mp.error.offline':
    'Sprawdź połączenie i spróbuj ponownie. Gra solo zawsze działa.',
  'mp.error.roomHint': 'Pokój: {room}',
  'mp.error.changeRoom': 'Zmień pokój',

  'mp.round.waitingForPlayers': 'Czekamy na graczy…',
  'mp.round.over': 'Koniec rundy',
  'mp.round.lockedIn': 'Wybrano',
  'mp.round.waitForLoad': 'Czekamy, aż wszyscy wczytają klip…',
  'mp.round.clipUnavailable':
    'Klip jest niedostępny. Runda i tak się zacznie; odpowiadaj po nazwach.',
  'mp.round.loading': 'Ładowanie rundy {round}',
  'mp.watch.badge': 'Oglądasz',
  'mp.watch.nextGame': 'Możesz dołączyć do następnej gry.',
  'mp.reveal.autoNext': 'Pokój sam zacznie następną rundę.',

  'mp.leaderboard.title': 'Ranking',
  'mp.leaderboard.finalTitle': 'Klasyfikacja końcowa',
  'mp.leaderboard.correctTitle': 'Poprawne: {count}',
  'mp.leaderboard.nobodyCorrect':
    'Nikt nie odpowiedział poprawnie w tej rundzie.',
  'mp.leaderboard.firstCorrect':
    'Pierwszy poprawnie: <strong>{name}</strong>',
  'mp.dots.correct': '{nickname} odpowiedział poprawnie',
  'mp.dots.incorrect': '{nickname} odpowiedział niepoprawnie',
  'mp.dots.unknownPlayer': 'Gracz',

  'mp.results.eyebrow': 'Wyniki końcowe',
  'mp.results.title': 'Gra ukończona',
  'mp.results.roundFinished': 'Runda jest skończona.',
  'mp.results.allRoundsFinished': 'Wszystkie rundy ({rounds}) są skończone.',
  'mp.rematch.spectator':
    'Oglądasz. Grający mogą zgłosić gotowość do rewanżu.',
  'mp.rematch.waitingForPlayer':
    'Czekamy na co najmniej jednego gracza, zanim zacznie się rewanż.',
  'mp.rematch.starting': 'Wszyscy są gotowi. Zaczynamy nową grę…',
  'mp.rematch.waiting': 'Gotowi: {ready} z {seated}. Czekamy na: {waiting}.',
};
