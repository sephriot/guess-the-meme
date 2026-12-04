import type { Messages } from './en';

export const it: Messages = {
  'app.name': 'Guess the Meme',
  'language.trigger': 'Lingua: {language}',
  'language.menu': 'Scegli la lingua',

  'start.eyebrow': 'Un quiz veloce sui meme',
  'start.lead':
    'Il clip di un meme parte molto sfocato e si schiarisce in {seconds} secondi. Scegli il nome giusto prima che scada il tempo.',
  'start.rule.rounds':
    '<strong>{rounds} round</strong> con quattro risposte ciascuno.',
  'start.rule.fast': '<strong>Rispondi in fretta</strong> per fare più punti.',
  'start.rule.singleGuess': '<strong>Una sola risposta</strong> per round.',
  'start.play': 'Gioca',
  'start.playWithFriends': 'Gioca con gli amici',

  'round.counter': 'Round {current} di {total}',
  'round.timerAria': 'Tempo del round',
  'round.timeRemainingAria': 'Tempo rimasto',
  'round.timeLeft': 'Tempo',
  'round.clipAria': 'Clip del meme',
  'round.loadingClip': 'Caricamento clip…',
  'round.answersAria': 'Risposte, tasti da 1 a 4',

  'reveal.correct': 'Giusto! +{score} punti',
  'reveal.mediaUnavailable': 'Clip non disponibile. +0 punti',
  'reveal.timeUp': 'Tempo scaduto! +0 punti',
  'reveal.wrong': 'Quasi. +0 punti',
  'reveal.answer': 'La risposta era <strong>{name}</strong>.',
  'reveal.hint': 'Tocca il clip o premi Invio per continuare',

  'results.eyebrow': 'Partita finita',
  'results.title': 'Il tuo punteggio',
  'results.correctCount': 'Risposte corrette: {correct} su {total}',
  'results.newHighScore': 'Nuovo record!',
  'results.highScore': 'Record',
  'results.playAgain': 'Gioca ancora',

  'error.title': 'Clip non disponibile',
  'error.missingApiKey':
    'Manca la chiave API di Giphy, quindi questo clip non può essere caricato.',
  'error.unauthorized':
    'Giphy ha rifiutato la chiave API, quindi questo clip non può essere caricato.',
  'error.rateLimited':
    'È stato raggiunto il limite di Giphy. Questo clip non può essere caricato ora.',
  'error.network':
    'Impossibile raggiungere Giphy. Controlla la connessione e riprova.',
  'error.missingMedia':
    'Questo meme non ha un clip riproducibile configurato.',
  'error.loadFailed':
    'Non è stato possibile caricare questo clip da Giphy.',
  'error.useFallback': 'Usa il clip alternativo',
  'error.continue': 'Continua senza clip',
  'error.hintFallback':
    'Usa il clip alternativo oppure continua senza clip. Continuare dà 0 punti per questo round.',
  'error.hintNoFallback':
    'Puoi continuare senza clip. Questo round dà 0 punti.',
};
