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

  'mp.eyebrow': 'Jouer entre amis',
  'mp.form.title': 'Choisis une salle',
  'mp.form.lead':
    'Crée une salle et partage son nom ou son lien avec tes amis, ou rejoins une salle déjà créée.',
  'mp.form.tabsAria': 'Créer ou rejoindre une salle',
  'mp.form.createTab': 'Créer',
  'mp.form.joinTab': 'Rejoindre',
  'mp.form.nicknameLabel': 'Pseudo',
  'mp.form.nicknamePlaceholder': 'Ton nom',
  'mp.form.roomLabel': 'Nom de la salle',
  'mp.form.roomPlaceholder': 'par exemple soirée-ciné',
  'mp.form.roomHint': '3–24 lettres, chiffres ou tirets.',
  'mp.form.createSubmit': 'Créer la salle',
  'mp.form.joinSubmit': 'Rejoindre la salle',
  'mp.form.nicknameError': 'Choisis un pseudo de 1 à 20 caractères.',
  'mp.form.roomError':
    'Nom de salle invalide (3–24 lettres, chiffres ou tirets).',
  'mp.playSolo': 'Jouer seul',

  'mp.connecting.create': 'Création de la salle…',
  'mp.connecting.join': 'Connexion à la salle…',
  'mp.connecting.hint': 'Cela peut prendre quelques secondes.',

  'mp.room': 'Salle',
  'mp.lobby.copyName': 'Copier le nom',
  'mp.lobby.copySuccess': 'Copié !',
  'mp.lobby.copyFailure':
    'Impossible de copier. Sélectionne le nom de la salle et copie-le.',
  'mp.lobby.membersAria': 'Joueurs dans cette salle',
  'mp.lobby.invite':
    'Invite tes amis avec le nom de la salle ou partage le lien de cette page. La partie démarre quand tout le monde est prêt (au moins deux joueurs).',
  'mp.lobby.spectatorNote':
    'Tu as rejoint en tant que spectateur. Tu ne peux pas te déclarer prêt pour cette partie.',
  'mp.lobby.leave': 'Quitter la salle',
  'mp.lobby.ready': 'Je suis prêt',
  'mp.member.waiting': 'En attente de joueurs…',
  'mp.member.ready': 'Prêt',
  'mp.member.notReady': 'Pas prêt',
  'mp.member.watching': 'Observateur',
  'mp.member.you': 'Toi',
  'mp.member.spectator': 'Spectateur',

  'mp.status.waitingForPlayer': "En attente d'au moins un autre joueur.",
  'mp.status.starting': 'Tout le monde est prêt. Lancement de la partie…',
  'mp.status.waitingForReady': 'En attente que tout le monde soit prêt.',

  'mp.runStarted.room': 'Salle {room}',
  'mp.runStarted.title': 'La partie démarre !',
  'mp.runStarted.lead':
    'Tout le monde est prêt. La partie a démarré pour tous les joueurs de cette salle.',
  'mp.runStarted.waiting': 'En attente de la première manche partagée…',

  'mp.error.roomNotFoundTitle': 'Salle introuvable',
  'mp.error.roomExistsTitle': 'La salle existe déjà',
  'mp.error.roomFullTitle': 'La salle est complète',
  'mp.error.busyTitle': 'Multijoueur occupé',
  'mp.error.connectTitle': 'Connexion impossible',
  'mp.error.roomNotFound':
    'Vérifie le nom ou demande à ton ami de créer la salle.',
  'mp.error.roomExists':
    'Cette salle existe déjà. Choisis un autre nom ou rejoins la salle existante.',
  'mp.error.roomFull': 'Essaie une autre salle ou joue seul.',
  'mp.error.invalidName':
    'Nom de salle invalide (3–24 lettres, chiffres ou tirets).',
  'mp.error.invalidNickname': 'Choisis un pseudo de 1 à 20 caractères.',
  'mp.error.quotaExhausted':
    'Le multijoueur est occupé pour le moment. Réessaie plus tard ou joue seul.',
  'mp.error.badMessage':
    'Un problème est survenu. Réessaie ou joue seul.',
  'mp.error.joinThisRoom': 'Rejoindre cette salle',
  'mp.error.tryAgain': 'Réessayer',
  'mp.error.tryAnotherRoom': 'Essayer une autre salle',
  'mp.error.offlineTitle': 'Serveur de salles inaccessible',
  'mp.error.offline':
    'Vérifie ta connexion, puis réessaie. Le jeu solo fonctionne toujours.',
  'mp.error.roomHint': 'Salle : {room}',
  'mp.error.changeRoom': 'Changer de salle',

  'mp.round.waitingForPlayers': 'En attente de joueurs…',
  'mp.round.over': 'Manche terminée',
  'mp.round.lockedIn': 'Réponse envoyée',
  'mp.round.waitForLoad':
    'En attente du chargement du clip par tous les joueurs…',
  'mp.round.clipUnavailable':
    "Le clip est indisponible. La manche va démarrer quand même ; réponds d'après les noms.",
  'mp.round.loading': 'Chargement de la manche {round}',
  'mp.watch.badge': 'Observateur',
  'mp.watch.nextGame': 'Tu peux rejoindre la prochaine partie.',
  'mp.reveal.autoNext':
    'La salle lance la manche suivante automatiquement.',

  'mp.leaderboard.title': 'Classement',
  'mp.leaderboard.finalTitle': 'Classement final',
  'mp.leaderboard.correctTitle': 'Bonnes réponses : {count}',
  'mp.leaderboard.nobodyCorrect':
    "Personne n'a répondu correctement cette manche.",
  'mp.leaderboard.firstCorrect': 'Premier correct : <strong>{name}</strong>',
  'mp.dots.correct': '{nickname} a répondu correctement',
  'mp.dots.incorrect': '{nickname} a répondu faux',
  'mp.dots.unknownPlayer': 'Un joueur',

  'mp.results.eyebrow': 'Résultats finaux',
  'mp.results.title': 'Partie terminée',
  'mp.results.roundFinished': 'La manche est terminée.',
  'mp.results.allRoundsFinished': 'Les {rounds} manches sont terminées.',
  'mp.rematch.spectator':
    'Tu regardes. Les joueurs peuvent se déclarer prêts pour la revanche.',
  'mp.rematch.waitingForPlayer':
    "En attente d'au moins un autre joueur avant la revanche.",
  'mp.rematch.starting': 'Tout le monde est prêt. Nouvelle partie…',
  'mp.rematch.waiting':
    '{ready} sur {seated} prêts. En attente de {waiting}.',
};
