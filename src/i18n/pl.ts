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
};
