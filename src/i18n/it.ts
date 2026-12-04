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

  'mp.eyebrow': 'Gioca con gli amici',
  'mp.form.title': 'Scegli una stanza',
  'mp.form.lead':
    'Crea una stanza e condividi il nome o il link con gli amici, oppure unisciti a una stanza già creata.',
  'mp.form.tabsAria': 'Crea o unisciti a una stanza',
  'mp.form.createTab': 'Crea',
  'mp.form.joinTab': 'Unisciti',
  'mp.form.nicknameLabel': 'Soprannome',
  'mp.form.nicknamePlaceholder': 'Il tuo nome',
  'mp.form.roomLabel': 'Nome stanza',
  'mp.form.roomPlaceholder': 'ad esempio serata-film',
  'mp.form.roomHint': '3–24 lettere, numeri o trattini.',
  'mp.form.createSubmit': 'Crea stanza',
  'mp.form.joinSubmit': 'Unisciti alla stanza',
  'mp.form.nicknameError': 'Scegli un soprannome da 1 a 20 caratteri.',
  'mp.form.roomError':
    'Nome stanza non valido (3–24 lettere, numeri o trattini).',
  'mp.playSolo': 'Gioca da solo',

  'mp.connecting.create': 'Creazione della stanza…',
  'mp.connecting.join': 'Accesso alla stanza…',
  'mp.connecting.hint': 'Può richiedere qualche secondo.',

  'mp.room': 'Stanza',
  'mp.lobby.copyName': 'Copia nome',
  'mp.lobby.copySuccess': 'Copiato!',
  'mp.lobby.copyFailure':
    'Impossibile copiare. Seleziona il nome della stanza e copialo.',
  'mp.lobby.membersAria': 'Giocatori in questa stanza',
  'mp.lobby.invite':
    'Invita gli amici con il nome della stanza o condividi il link di questa pagina. La partita inizia quando tutti sono pronti (almeno due giocatori).',
  'mp.lobby.spectatorNote':
    'Ti sei unito come spettatore. Per questa partita non puoi dichiararti pronto.',
  'mp.lobby.leave': 'Esci dalla stanza',
  'mp.lobby.ready': 'Sono pronto',
  'mp.member.waiting': 'In attesa di giocatori…',
  'mp.member.ready': 'Pronto',
  'mp.member.notReady': 'Non pronto',
  'mp.member.watching': 'Spettatore',
  'mp.member.you': 'Tu',
  'mp.member.spectator': 'Spettatore',

  'mp.status.waitingForPlayer': 'In attesa di almeno un altro giocatore.',
  'mp.status.starting': 'Tutti sono pronti. Avvio della partita…',
  'mp.status.waitingForReady': 'In attesa che tutti siano pronti.',

  'mp.runStarted.room': 'Stanza {room}',
  'mp.runStarted.title': 'La partita è iniziata!',
  'mp.runStarted.lead':
    'Tutti sono pronti. La partita è iniziata per tutti i giocatori di questa stanza.',
  'mp.runStarted.waiting': 'In attesa del primo round condiviso…',

  'mp.error.roomNotFoundTitle': 'Stanza non trovata',
  'mp.error.roomExistsTitle': 'La stanza esiste già',
  'mp.error.roomFullTitle': 'La stanza è piena',
  'mp.error.busyTitle': 'Multigiocatore occupato',
  'mp.error.connectTitle': 'Connessione non riuscita',
  'mp.error.roomNotFound':
    'Controlla il nome o chiedi a un amico di creare la stanza.',
  'mp.error.roomExists':
    'Questa stanza esiste già. Scegli un altro nome o unisciti alla stanza esistente.',
  'mp.error.roomFull': "Prova un'altra stanza o gioca da solo.",
  'mp.error.invalidName':
    'Nome stanza non valido (3–24 lettere, numeri o trattini).',
  'mp.error.invalidNickname': 'Scegli un soprannome da 1 a 20 caratteri.',
  'mp.error.quotaExhausted':
    'Il multigiocatore è occupato in questo momento. Riprova più tardi o gioca da solo.',
  'mp.error.badMessage':
    'Qualcosa è andato storto. Riprova o gioca da solo.',
  'mp.error.joinThisRoom': 'Unisciti a questa stanza',
  'mp.error.tryAgain': 'Riprova',
  'mp.error.tryAnotherRoom': "Prova un'altra stanza",
  'mp.error.offlineTitle': 'Impossibile raggiungere il server delle stanze',
  'mp.error.offline':
    'Controlla la connessione e riprova. Il gioco da solo funziona sempre.',
  'mp.error.roomHint': 'Stanza: {room}',
  'mp.error.changeRoom': 'Cambia stanza',

  'mp.round.waitingForPlayers': 'In attesa di giocatori…',
  'mp.round.over': 'Round terminato',
  'mp.round.lockedIn': 'Risposta inviata',
  'mp.round.waitForLoad': 'In attesa che tutti carichino il clip…',
  'mp.round.clipUnavailable':
    'Il clip non è disponibile. Il round inizierà comunque; rispondi dai nomi.',
  'mp.round.loading': 'Caricamento del round {round}',
  'mp.watch.badge': 'Spettatore',
  'mp.watch.nextGame': 'Puoi unirti alla prossima partita.',
  'mp.reveal.autoNext':
    'La stanza avvia automaticamente il round successivo.',

  'mp.leaderboard.title': 'Classifica',
  'mp.leaderboard.finalTitle': 'Classifica finale',
  'mp.leaderboard.correctTitle': 'Risposte corrette: {count}',
  'mp.leaderboard.nobodyCorrect':
    'Nessuno ha risposto correttamente in questo round.',
  'mp.leaderboard.firstCorrect': 'Primo corretto: <strong>{name}</strong>',
  'mp.dots.correct': '{nickname} ha risposto correttamente',
  'mp.dots.incorrect': '{nickname} ha sbagliato',
  'mp.dots.unknownPlayer': 'Un giocatore',

  'mp.results.eyebrow': 'Risultati finali',
  'mp.results.title': 'Partita completata',
  'mp.results.roundFinished': 'Il round è terminato.',
  'mp.results.allRoundsFinished': 'Tutti i {rounds} round sono terminati.',
  'mp.rematch.spectator':
    'Stai guardando. I giocatori in campo possono dichiararsi pronti per la rivincita.',
  'mp.rematch.waitingForPlayer':
    'In attesa di almeno un altro giocatore prima della rivincita.',
  'mp.rematch.starting': 'Tutti sono pronti. Nuova partita in arrivo…',
  'mp.rematch.waiting': '{ready} di {seated} pronti. In attesa di {waiting}.',
};
