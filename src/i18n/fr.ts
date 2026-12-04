import type { Messages } from './en';

export const fr: Messages = {
  'app.name': 'Guess the Meme',
  'language.trigger': 'Langue : {language}',
  'language.menu': 'Choisir la langue',

  'start.eyebrow': 'Un quiz de memes éclair',
  'start.lead':
    "Le clip d'un meme démarre très flou et s'affine pendant {seconds} secondes. Choisis le bon nom avant la fin du temps.",
  'start.rule.rounds':
    '<strong>{rounds} manches</strong> de quatre réponses chacune.',
  'start.rule.fast':
    '<strong>Réponds vite</strong> pour marquer plus de points.',
  'start.rule.singleGuess': '<strong>Une seule réponse</strong> par manche.',
  'start.play': 'Jouer',
  'start.playWithFriends': 'Jouer entre amis',

  'round.counter': 'Manche {current} sur {total}',
  'round.timerAria': 'Chronomètre de la manche',
  'round.timeRemainingAria': 'Temps restant',
  'round.timeLeft': 'Temps',
  'round.clipAria': 'Clip du meme',
  'round.loadingClip': 'Chargement du clip…',
  'round.answersAria': 'Choix de réponse, touches 1 à 4',

  'reveal.correct': 'Bravo ! +{score} points',
  'reveal.mediaUnavailable': 'Clip indisponible. +0 point',
  'reveal.timeUp': 'Temps écoulé ! +0 point',
  'reveal.wrong': 'Pas tout à fait. +0 point',
  'reveal.answer': 'La réponse était <strong>{name}</strong>.',
  'reveal.hint': 'Touche le clip ou appuie sur Entrée pour continuer',

  'results.eyebrow': 'Partie terminée',
  'results.title': 'Ton score',
  'results.correctCount': 'Bonnes réponses : {correct} sur {total}',
  'results.newHighScore': 'Nouveau record !',
  'results.highScore': 'Record',
  'results.playAgain': 'Rejouer',

  'error.title': 'Clip indisponible',
  'error.missingApiKey':
    "La clé API Giphy est absente, donc ce clip ne peut pas se charger.",
  'error.unauthorized':
    "Giphy a refusé la clé API, donc ce clip ne peut pas se charger.",
  'error.rateLimited':
    'La limite de Giphy est atteinte. Ce clip ne peut pas se charger pour le moment.',
  'error.network':
    'Impossible de joindre Giphy. Vérifie ta connexion et réessaie.',
  'error.missingMedia': "Ce meme n'a aucun clip jouable configuré.",
  'error.loadFailed': "Ce clip n'a pas pu être chargé depuis Giphy.",
  'error.useFallback': 'Utiliser le clip de secours',
  'error.continue': 'Continuer sans clip',
  'error.hintFallback':
    'Utilise le clip de secours ou continue sans clip. Continuer rapporte 0 point pour cette manche.',
  'error.hintNoFallback':
    'Tu peux continuer sans clip. Cette manche rapporte 0 point.',
};
