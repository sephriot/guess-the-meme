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

  'mp.eyebrow': 'Juega con amigos',
  'mp.form.title': 'Elige una sala',
  'mp.form.lead':
    'Crea una sala y comparte su nombre o enlace con tus amigos, o únete a una sala que ya exista.',
  'mp.form.tabsAria': 'Crear o unirse a una sala',
  'mp.form.createTab': 'Crear',
  'mp.form.joinTab': 'Unirse',
  'mp.form.nicknameLabel': 'Apodo',
  'mp.form.nicknamePlaceholder': 'Tu nombre',
  'mp.form.roomLabel': 'Nombre de la sala',
  'mp.form.roomPlaceholder': 'por ejemplo noche-de-cine',
  'mp.form.roomHint': '3–24 letras, números o guiones.',
  'mp.form.createSubmit': 'Crear sala',
  'mp.form.joinSubmit': 'Unirse a la sala',
  'mp.form.nicknameError': 'Elige un apodo de 1 a 20 caracteres.',
  'mp.form.roomError':
    'Nombre de sala no válido (3–24 letras, números o guiones).',
  'mp.playSolo': 'Jugar solo',

  'mp.connecting.create': 'Creando la sala…',
  'mp.connecting.join': 'Uniéndose a la sala…',
  'mp.connecting.hint': 'Esto puede tardar unos segundos.',

  'mp.room': 'Sala',
  'mp.lobby.copyName': 'Copiar nombre',
  'mp.lobby.copySuccess': '¡Copiado!',
  'mp.lobby.copyFailure':
    'No se pudo copiar. Selecciona el nombre de la sala y cópialo.',
  'mp.lobby.membersAria': 'Jugadores en esta sala',
  'mp.lobby.invite':
    'Invita a tus amigos con el nombre de la sala o comparte el enlace de esta página. La partida empieza cuando todos estén listos (al menos dos jugadores).',
  'mp.lobby.spectatorNote':
    'Te has unido como espectador. En esta partida no puedes prepararte.',
  'mp.lobby.leave': 'Salir de la sala',
  'mp.lobby.ready': 'Estoy listo',
  'mp.member.waiting': 'Esperando jugadores…',
  'mp.member.ready': 'Listo',
  'mp.member.notReady': 'No listo',
  'mp.member.watching': 'Mirando',
  'mp.member.you': 'Tú',
  'mp.member.spectator': 'Espectador',

  'mp.status.waitingForPlayer': 'Esperando al menos a otro jugador.',
  'mp.status.starting': 'Todos están listos. Empezando la partida…',
  'mp.status.waitingForReady': 'Esperando a que todos estén listos.',

  'mp.runStarted.room': 'Sala {room}',
  'mp.runStarted.title': '¡Empieza la partida!',
  'mp.runStarted.lead':
    'Todos están listos. La partida ha empezado para todos los jugadores de esta sala.',
  'mp.runStarted.waiting': 'Esperando la primera ronda compartida…',

  'mp.error.roomNotFoundTitle': 'Sala no encontrada',
  'mp.error.roomExistsTitle': 'La sala ya existe',
  'mp.error.roomFullTitle': 'La sala está llena',
  'mp.error.busyTitle': 'Multijugador ocupado',
  'mp.error.connectTitle': 'No se pudo conectar',
  'mp.error.roomNotFound':
    'Revisa el nombre o pide a tu amigo que cree la sala.',
  'mp.error.roomExists':
    'Esa sala ya existe. Elige otro nombre o únete a la sala existente.',
  'mp.error.roomFull': 'Prueba otra sala o juega solo.',
  'mp.error.invalidName':
    'Nombre de sala no válido (3–24 letras, números o guiones).',
  'mp.error.invalidNickname': 'Elige un apodo de 1 a 20 caracteres.',
  'mp.error.quotaExhausted':
    'El multijugador está ocupado ahora. Inténtalo más tarde o juega solo.',
  'mp.error.badMessage':
    'Algo salió mal. Inténtalo de nuevo o juega solo.',
  'mp.error.joinThisRoom': 'Unirse a esta sala',
  'mp.error.tryAgain': 'Reintentar',
  'mp.error.tryAnotherRoom': 'Probar otra sala',
  'mp.error.offlineTitle': 'No se puede acceder al servidor de salas',
  'mp.error.offline':
    'Revisa tu conexión y vuelve a intentarlo. El juego individual siempre funciona.',
  'mp.error.roomHint': 'Sala: {room}',
  'mp.error.changeRoom': 'Cambiar de sala',

  'mp.round.waitingForPlayers': 'Esperando jugadores…',
  'mp.round.over': 'Fin de la ronda',
  'mp.round.lockedIn': 'Enviada',
  'mp.round.waitForLoad': 'Esperando a que todos carguen el clip…',
  'mp.round.clipUnavailable':
    'El clip no está disponible. La ronda empezará igualmente; responde por los nombres.',
  'mp.round.loading': 'Cargando la ronda {round}',
  'mp.watch.badge': 'Mirando',
  'mp.watch.nextGame': 'Puedes unirte a la próxima partida.',
  'mp.reveal.autoNext': 'La sala inicia la siguiente ronda automáticamente.',

  'mp.leaderboard.title': 'Clasificación',
  'mp.leaderboard.finalTitle': 'Clasificación final',
  'mp.leaderboard.correctTitle': 'Aciertos: {count}',
  'mp.leaderboard.nobodyCorrect': 'Nadie acertó esta ronda.',
  'mp.leaderboard.firstCorrect': 'Primer acierto: <strong>{name}</strong>',
  'mp.dots.correct': '{nickname} acertó',
  'mp.dots.incorrect': '{nickname} falló',
  'mp.dots.unknownPlayer': 'Un jugador',

  'mp.results.eyebrow': 'Resultados finales',
  'mp.results.title': 'Partida completada',
  'mp.results.roundFinished': 'La ronda ha terminado.',
  'mp.results.allRoundsFinished': 'Las {rounds} rondas han terminado.',
  'mp.rematch.spectator':
    'Estás mirando. Los jugadores pueden prepararse para la revancha.',
  'mp.rematch.waitingForPlayer':
    'Esperando al menos a otro jugador para empezar la revancha.',
  'mp.rematch.starting': 'Todos están listos. Empezando una partida nueva…',
  'mp.rematch.waiting': '{ready} de {seated} listos. Esperando a {waiting}.',
};
