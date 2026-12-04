import type { Messages } from './en';

export const es: Messages = {
  'app.name': 'Guess the Meme',
  'language.trigger': 'Idioma: {language}',
  'language.menu': 'Elegir idioma',

  'start.eyebrow': 'Un quiz rápido de memes',
  'start.lead':
    'El clip de un meme empieza muy desenfocado y se aclara en {seconds} segundos. Elige el nombre correcto antes de que se acabe el tiempo.',
  'start.rule.rounds':
    '<strong>{rounds} rondas</strong> con cuatro respuestas cada una.',
  'start.rule.fast': '<strong>Responde rápido</strong> para sumar más puntos.',
  'start.rule.singleGuess': '<strong>Una respuesta</strong> por ronda.',
  'start.play': 'Jugar',
  'start.playWithFriends': 'Jugar con amigos',

  'round.counter': 'Ronda {current} de {total}',
  'round.timerAria': 'Tiempo de la ronda',
  'round.timeRemainingAria': 'Tiempo restante',
  'round.timeLeft': 'Tiempo',
  'round.clipAria': 'Clip del meme',
  'round.loadingClip': 'Cargando clip…',
  'round.answersAria': 'Opciones de respuesta, teclas 1 a 4',

  'reveal.correct': '¡Correcto! +{score} puntos',
  'reveal.mediaUnavailable': 'Clip no disponible. +0 puntos',
  'reveal.timeUp': '¡Sin tiempo! +0 puntos',
  'reveal.wrong': 'Casi. +0 puntos',
  'reveal.answer': 'La respuesta era <strong>{name}</strong>.',
  'reveal.hint': 'Toca el clip o pulsa Enter para continuar',

  'results.eyebrow': 'Fin del juego',
  'results.title': 'Tu puntuación',
  'results.correctCount': '{correct} de {total} correctas',
  'results.newHighScore': '¡Nuevo récord!',
  'results.highScore': 'Récord',
  'results.playAgain': 'Otra vez',

  'error.title': 'Clip no disponible',
  'error.missingApiKey':
    'Falta la clave de API de Giphy, así que este clip no se puede cargar.',
  'error.unauthorized':
    'Giphy rechazó la clave de API, así que este clip no se puede cargar.',
  'error.rateLimited':
    'Se alcanzó el límite de Giphy. Este clip no se puede cargar ahora.',
  'error.network':
    'No se pudo conectar con Giphy. Revisa tu conexión e inténtalo de nuevo.',
  'error.missingMedia':
    'Este meme no tiene un clip reproducible configurado.',
  'error.loadFailed': 'No se pudo cargar este clip desde Giphy.',
  'error.useFallback': 'Usar clip alternativo',
  'error.continue': 'Seguir sin clip',
  'error.hintFallback':
    'Usa el clip alternativo o sigue sin clip. Seguir suma 0 puntos en esta ronda.',
  'error.hintNoFallback':
    'Puedes seguir sin clip. Esta ronda suma 0 puntos.',
};
