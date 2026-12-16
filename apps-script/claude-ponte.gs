/*
 * Cosmos · il ponte: i clienti delle app di Cosmos Technology (Hestia, Atlas), abbonamenti e lettura con Claude
 *
 * Questo script sta nel tuo account Google, dentro un foglio Google, ed è il centro del servizio che dai ai clienti delle
 * app della linea Cosmos: i bar con Hestia e le imprese edili con Atlas (dalla versione 17; ogni cliente ha la sua
 * app, nella colonna «App» del foglio «Bar», e il suo codice vale solo in quella):
 * - tiene i tuoi clienti (foglio «Bar», per tutte le app) con anagrafica e abbonamento, i pagamenti («Pagamenti»), gli
 *   interventi da fatturare («Interventi») e gli avvisi per le app dei clienti («Avvisi»);
 * - dice all'app Hestia di ogni bar come sta il suo abbonamento (in regola, in scadenza, in ritardo, limitato,
 *   sospeso) e gli passa i tuoi avvisi: in ritardo il bar vede un promemoria, limitato si ferma la lettura con Claude,
 *   sospeso l'app va in sola lettura, con i dati sempre visibili ed esportabili;
 * - custodisce la chiave API di Claude (i bar non la vedono mai), legge con Claude le foto delle etichette e quelle
 *   della chiusura di cassa (la Prima nota del bar), conta le foto del mese di ogni bar e segna ogni lettura nel foglio «Letture»;
 * - fa parlare l'assistente dell'app del bar: risponde sull'app e sul lavoro del bar, legge i dati con gli strumenti
 *   dell'app (girano sul telefono del bar) e prepara i moduli da confermare; conta le domande del mese di ogni bar;
 * - controlla con Claude le fatture che il bar importa: abbina le righe agli articoli, propone gli articoli nuovi e le
 *   conversioni per il magazzino, segnala quello che non torna, rilegge i PDF e dice che documento sono (una fattura, un
 *   ordine, un DDT…: dalla versione 14); e propone come riordinare gli articoli.
 *   Questi controlli non tolgono niente al bar: si contano a parte e il pannello li fa vedere, con il costo;
 * - ha un pannello: aprendo l'URL dell'app web con il tuo account Google gestisci tutto da lì; ogni mattina, se vuoi,
 *   ti manda per email scadenze e ritardi. A chiunque altro lo stesso indirizzo risponde soltanto che il ponte c'è;
 * - manda per email ai clienti codice e indirizzo per attivare la loro app, con il link (dalla versione 19);
 * - fa parlare l'assistente di Cosmos, nella console: il titolare chiede e gestisce tutto parlando (dalla versione 20);
 * - dà un codice sviluppatore per provare l'assistente di Atlas con i dati di esempio, senza registrare un'impresa
 *   (dalla versione 22): si conta a parte, come l'assistente della console;
 * - risponde all'app della console sul telefono e sull'iPad (Cosmos, su GitHub Pages): ogni dispositivo si
 *   collega una volta con un codice di 6 cifre chiesto dal pannello, e poi ha la sua chiave, che puoi revocare;
 * - si aggiorna dalla console (dalla versione 14): «Aggiorna il ponte» scarica la versione nuova dal repository su GitHub
 *   e la usa al posto di questa, senza copiarla e senza ripubblicare.
 * Come si installa: README di Cosmos (repository Cosmos-tecnology-admin, che fino al 14 dicembre 2026 si chiamava
 *   Barista-administration-), sezione «Il ponte».
 */

// Valori di partenza: si cambiano dal pannello (Impostazioni), senza toccare lo script.
var MODELLO = 'claude-haiku-5-5';
var IMPEGNO = 'medium';                             // effort di Claude: low, medium o high (medio: quello che Anthropic consiglia per Haiku 5.5)
var PREZZO_ENTRATA = 0.10, PREZZO_USCITA = 0.50;    // dollari per milione di token (richieste fino a 100.000 token)
var TETTO = 200;                                    // foto al mese per bar, se nella sua riga non ne scrivi altre
var TETTO_AIUTO = 100;                              // richieste all'assistente al mese, per i bar con l'assistente nel piano
var TETTO_SOLO_AIUTO = 30;                          // domande alla chat Aiuto al mese, per i bar senza l'assistente
var PREAVVISO = 7;                                  // giorni prima della scadenza in cui il bar vede il promemoria
var LIMITA_DOPO = 10;                               // giorni di ritardo dopo i quali il servizio si limita da solo (0: mai)
var SOSPENDI_DOPO = 30;                             // giorni di ritardo dopo i quali l'app va in sola lettura (0: mai)
var CAMBIO = 0.89;                                  // euro per un dollaro, per i margini: Claude costa in dollari
var SICUREZZA = 10;                                 // per cento in più sul costo stimato: il conto vero di Claude esce un po' più alto della stima
var APP = 'https://blfrlrnz.github.io/Cosmos-tecnology-admin/';   // l'app della console (GitHub Pages): se la pubblichi altrove, cambia qui
var ORA_EMAIL = 8;                                  // ora del riepilogo del mattino
// Fissi
var MAX_FOTO = 3;                                   // foto per lettura: fronte, retro, timbro
var MAX_BASE64 = 6 * 1024 * 1024;                   // grandezza massima di una foto, già in base64
var FUSO = 'Europe/Rome';
var ABBINA_MINUTI = 10, ABBINA_ERRORI = 5;          // il codice per collegare l'app: quanti minuti vale, quanti tentativi sbagliati
var MAX_DISPOSITIVI = 12;                           // dispositivi collegati all'app: oltre, il meno usato lascia il posto
var GIRI_AIUTO = 10;                                // chiamate a Claude per domanda, al massimo: ogni strumento usato è un giro
var MAX_AIUTO = 300000;                             // grandezza massima di una richiesta all'assistente (caratteri)
var MAX_FATTURE = 3000;                             // controlli delle fatture al mese per bar, al massimo: non è un tetto del bar, solo una sicura
var MAX_RICH_FATTURE = 400000;                      // grandezza massima di un controllo delle fatture (caratteri)
var VERSIONE = 22;
var BASE = 1;   // permessi di Google e funzioni chiamate da fuori (menu, attivatori, pannello): una versione con BASE più alta si copia a mano

/* le app della linea Cosmos: la chiave va nella colonna «App» del foglio «Bar» (vuota: Hestia, come i clienti di prima)
   e nelle richieste delle app (prodotto=…; Hestia non lo manda). sigla: l'inizio dei codici dei clienti */
var PRODOTTI = {baristaflow: {nome: 'Hestia', sigla: 'BF', cliente: 'bar', assistente: true}, atlas: {nome: 'Atlas', sigla: 'AT', cliente: 'impresa', assistente: true, sviluppo: true}};   // assistente: dalla versione 18 anche Atlas; sviluppo: il codice sviluppatore (dalla 22)
// per l'email di attivazione (dalla versione 19): dove si apre l'app e dove il cliente scrive indirizzo e codice
var ATTIVAZIONE = {baristaflow: {sito: 'https://blfrlrnz.github.io/BaristaFlow/', dove: 'Impostazioni → Servizio e collegamenti → Attiva il servizio', di: 'del bar', suo: 'il tuo bar'},
  atlas: {sito: 'https://blfrlrnz.github.io/Atlas/', dove: 'Impostazioni → Servizio → Attiva il servizio', di: 'dell’impresa', suo: 'la tua impresa'}};
var MITTENTE = 'Cosmos Technology';   // il nome con cui arrivano ai clienti le email del ponte; l'indirizzo è quello dell'account Google
function prodotto_(x) { var k = String(x == null ? '' : x).trim().toLowerCase().replace(/[^a-z]/g, ''); return PRODOTTI[k] ? k : 'baristaflow'; }
function prodottoValido_(x) { var k = String(x == null ? '' : x).trim().toLowerCase(); return PRODOTTI[k] ? k : ''; }
var FOGLIO_BAR = 'Bar', FOGLIO_LETTURE = 'Letture', FOGLIO_PAGAMENTI = 'Pagamenti', FOGLIO_INTERVENTI = 'Interventi', FOGLIO_AVVISI = 'Avvisi';
var TESTA_BAR = ['Bar', 'Codice', 'Servizio', 'Foto al mese', 'Foto nel mese', 'Ultima lettura', 'Note', 'Ragione sociale', 'Partita IVA',
  'Referente', 'Telefono', 'Email', 'Indirizzo', 'Piano', 'Canone (€)', 'Inizio', 'Gratis fino al', 'Assistente', 'Dati dal bar', 'App'];
var TESTA_LETTURE = ['Data e ora', 'Bar', 'Codice', 'Cosa', 'Foto', 'Token in entrata', 'Token in uscita', 'Costo stimato ($)', 'Esito'];
var TESTA_PAGAMENTI = ['ID', 'Data', 'Codice', 'Bar', 'Importo (€)', 'Metodo', 'Copre fino al', 'Note'];
var TESTA_INTERVENTI = ['ID', 'Data', 'Codice', 'Bar', 'Descrizione', 'Importo (€)', 'Stato', 'Note'];
var TESTA_AVVISI = ['ID', 'Testo', 'A chi', 'Dal', 'Al', 'Importante', 'Creato', 'App'];   // App: per «tutti», di quale app (o «tutte»)
var COL = {nome: 0, codice: 1, servizio: 2, tetto: 3, foto: 4, ultima: 5, note: 6, ragione: 7, piva: 8, referente: 9, telefono: 10, email: 11,
  indirizzo: 12, piano: 13, canone: 14, inizio: 15, prova: 16, assistente: 17, dalbar: 18, prodotto: 19};
var PIANI = {mensile: 1, trimestrale: 3, semestrale: 6, annuale: 12};   // mesi coperti da un canone
var MODI = ['automatico', 'attivo', 'limitato', 'sospeso'];
var METODI = ['bonifico', 'contanti', 'carta', 'altro'];
var STATI_INTERVENTO = ['da fatturare', 'fatturato', 'pagato'];
var ALLERGENI = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta_guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
var CAMPI_DUBBI = ['prodotto', 'ean', 'lotto', 'scadenza', 'confezionamento', 'quantita', 'ingredienti', 'allergeni'];
var PREDEFINITE = {modello: MODELLO, impegno: IMPEGNO, prezzoEntrata: PREZZO_ENTRATA, prezzoUscita: PREZZO_USCITA, sicurezza: SICUREZZA, tetto: TETTO, tettoAiuto: TETTO_AIUTO, tettoSoloAiuto: TETTO_SOLO_AIUTO, indirizzo: '',
  preavviso: PREAVVISO, limitaDopo: LIMITA_DOPO, sospendiDopo: SOSPENDI_DOPO, contatto: '', cambio: CAMBIO,
  emailAttiva: false, emailOra: ORA_EMAIL, email: '', emailSempre: false};

/* ---------- menu del foglio: il pannello anche da qui, sul computer ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Cosmos').addItem('Apri la console', 'apriPannello').addToUi();
}
function apriPannello() {
  var n = nuovaPonte_(); if (n) return n.apriPannello();   // la versione scaricata dalla console, se c'è
  SpreadsheetApp.getUi().showModalDialog(paginaPannello_().setWidth(480).setHeight(700), 'Cosmos');
}

/* ---------- richieste ---------- */
// GET ?codice=…&app=…&prodotto=… (dall'app del cliente; app è la versione dell'app, prodotto quale app: Hestia non lo
// manda): abbonamento, avvisi e, ai bar, foto rimaste; il ponte segna quando il cliente si è fatto vivo. Un codice vale
// solo nella sua app: dall'altra risponde errore «app», con il nome di quella giusta.
// GET senza codice: al proprietario del ponte, entrato con il suo account Google, il pannello; agli altri solo che il ponte c'è.
// POST (testo JSON): {codice, cosa: 'lotto' | 'articolo', foto: [{tipo, dati}], articolo, fornitore} legge l'etichetta;
// {codice, cosa: 'assistente', sistema, strumenti, messaggi, domanda} è un giro dell'assistente; con modo: 'aiuto' (senza
// strumenti) è una domanda alla chat Aiuto, l'unica per i bar che non hanno l'assistente nel piano.
// {codice, cosa: 'fatture', modo: 'righe' | 'pdf' | 'riordino', ...} controlla una fattura o propone come riordinare gli articoli;
// con testo (un PDF) dice anche che documento è, anche senza righe.
function doGet(e) {
  var n = nuovaPonte_(); if (n) { try { return n.doGet(e); } catch (err) { fallaPonte_(err); throw err; } }
  var p = (e && e.parameter) || {};
  if (p.codice) {
    if (eSviluppo_(p.codice)) return json(servizioSviluppo_(p));   // il codice sviluppatore (dalla versione 22)
    var b = trovaBar(p.codice, p.prodotto);
    if (b.errore) return json(erroreBar_(b));
    visto_(b.codice, p.app);
    // l'assistente (dati e azioni) per i clienti che lo hanno nel piano; agli altri la chat Aiuto, su come si usa l'app
    var att = b.abb.stato === 'attivo', ta = tettoAiuto_(), ts = tettoSoloAiuto_(), n = usoAiuto_(b.codice).n;
    if (b.prodotto !== 'baristaflow')   // le altre app: abbonamento, avvisi, contatto e (dalla versione 18) l'assistente; letture e fatture sono dei bar
      return json({ok: true, cliente: b.nome, bar: b.nome, prodotto: b.prodotto, versione: VERSIONE, servizio: perAltraApp_(b.abb), avvisi: avvisiPer_(b), contatto: imp_().contatto,
        assistente: att && b.assistente && ta > 0, assistenteTetto: ta, assistenteRimaste: Math.max(0, ta - n),
        aiuto: att && !b.assistente && ts > 0, aiutoTetto: ts, aiutoRimaste: Math.max(0, ts - n)});
    return json({ok: true, bar: b.nome, tetto: b.tetto, usate: b.usate, rimaste: Math.max(0, b.tetto - b.usate), versione: VERSIONE,
      lettura: att, servizio: perIlBar_(b.abb), avvisi: avvisiPer_(b), contatto: imp_().contatto,
      assistente: att && b.assistente && ta > 0, assistenteTetto: ta, assistenteRimaste: Math.max(0, ta - n),
      aiuto: att && !b.assistente && ts > 0, aiutoTetto: ts, aiutoRimaste: Math.max(0, ts - n),
      fatture: att, chiusura: att});   // chiusura: la lettura della chiusura di cassa, dalla versione 13
  }
  if (proprietario_()) return paginaPannello_();
  return json({ok: true, servizio: 'barista-flow-claude', versione: VERSIONE,
    pannello: 'Questo è il ponte di Cosmos. Il pannello si apre solo con l’account Google che lo ha pubblicato: entra con quello e ricarica la pagina.'});
}
function doPost(e) {
  var n = nuovaPonte_(); if (n) { try { return n.doPost(e); } catch (err) { fallaPonte_(err); throw err; } }
  var p;
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}') || {}; } catch (err) { return json({ok: false, errore: 'richiesta'}); }
  if (p.cosa === 'abbina') return json(abbina_(p));         // l'app della console si collega con il codice di 6 cifre
  if (p.cosa === 'pannello') return json(pannelloApp_(p));  // l'app della console, già collegata: le stesse azioni del pannello
  if (p.cosa === 'assistente') return json(assistente_(p)); // l'assistente dell'app del cliente (Hestia, Atlas)
  if (p.cosa === 'fatture') return json(fatture_(p));       // il controllo delle fatture e il riordino degli articoli
  if (p.cosa === 'anagrafica') return json(anagraficaDalBar_(p));   // i dati con cui il bar si è registrato (dalla versione 16)
  return json(leggi(p));
}
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- aggiornamenti dalla console (dalla versione 14) ----------
   «Aggiorna il ponte» nella console: il ponte scarica la versione nuova sempre dagli stessi indirizzi (il repository di
   Cosmos su GitHub, Cosmos-tecnology-admin: la console fa partire l'aggiornamento, non manda codice), controlla che sia il ponte, più
   nuovo, con la stessa BASE, e che parta; la tiene nel foglio «Aggiornamento del ponte» (nascosto) con la sua impronta.
   Da lì le richieste, il pannello, il menu e il riepilogo del mattino la eseguono al posto di questa, dentro una funzione
   sua: le sue variabili restano sue. Se il foglio sparisce o non torna con l'impronta risponde di nuovo questa; se non
   parte, o si rompe rispondendo tre volte in dieci minuti, resta questa e quella non si reinstalla. Per tornare a mano a
   questa versione basta cancellare il foglio. Una versione con BASE più alta (permessi nuovi) si copia a mano. */
var AGGIORNA_DA = ['https://raw.githubusercontent.com/BLFRLRNZ/Cosmos-tecnology-admin/main/apps-script/claude-ponte.gs', APP + 'apps-script/claude-ponte.gs'];
var FOGLIO_AGGIORNAMENTO = 'Aggiornamento del ponte';
var PEZZO_PONTE = 30000;   // la cache tiene 100 KB per valore, una cella del foglio 50.000 caratteri: 30.000 ci stanno sempre
var NUOVA_PONTE;   // in questa esecuzione: la versione scaricata caricata (null se non c'è, undefined se non ancora guardato)
// la versione copiata a mano su Google (quella che ha i permessi): dentro una versione scaricata la passa questa
function installataPonte_() { return typeof INSTALLATA === 'object' && INSTALLATA ? INSTALLATA : {versione: VERSIONE, base: BASE}; }
function aggPonte_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('AGGIORNAMENTO') || 'null'); } catch (err) { return null; } }
function salvaAggPonte_(a) { PropertiesService.getScriptProperties().setProperty('AGGIORNAMENTO', JSON.stringify(a)); }
function nuovaPonte_() {
  if (NUOVA_PONTE !== undefined) return NUOVA_PONTE;
  NUOVA_PONTE = null;
  var a = aggPonte_();
  if (!a || !(a.v > VERSIONE) || a.rotto) return null;
  var codice = codicePonte_(a);
  if (!codice) return null;
  try { NUOVA_PONTE = caricaPonte_(codice); } catch (err) { NUOVA_PONTE = null; rottoPonte_(err); }
  return NUOVA_PONTE;
}
var ENTRATE_PONTE = ['doGet', 'doPost', 'pannello', 'apriPannello', 'riepilogoGiornaliero'];   // quello che Google chiama da fuori
function caricaPonte_(codice) {
  var m = new Function('INSTALLATA', codice + '\n;return {' + ENTRATE_PONTE.map(function (k) { return k + ': ' + k; }).join(', ') + ', VERSIONE: VERSIONE, BASE: BASE};')(installataPonte_());
  ENTRATE_PONTE.forEach(function (k) { if (typeof m[k] !== 'function') throw new Error('manca ' + k); });
  return m;
}
function rottoPonte_(err) {
  NUOVA_PONTE = null;
  var a = aggPonte_(); if (!a || a.rotto) return;
  a.rotto = String((err && err.message) || err).slice(0, 200); a.rottoT = Date.now(); salvaAggPonte_(a);
}
function fallaPonte_(err) {   // rispondendo non dovrebbe mai rompersi: una volta può essere Google, tre in dieci minuti è lei
  var n = 3; try { var c = CacheService.getScriptCache(); n = Number(c.get('agg-falle') || 0) + 1; c.put('agg-falle', String(n), 600); } catch (e2) { n = 3; }
  if (n >= 3) rottoPonte_(err);
}
function cachePonte_(a, s) {
  try { var o = {}; for (var i = 0; i * PEZZO_PONTE < s.length; i++) o['pon|' + a.v + '|' + i] = s.slice(i * PEZZO_PONTE, (i + 1) * PEZZO_PONTE); CacheService.getScriptCache().putAll(o, 21600); }
  catch (err) { /* senza cache si rilegge dal foglio */ }
}
function codicePonte_(a) {   // dalla cache (sei ore) o dal foglio, dove torna solo con l'impronta
  var n = Math.ceil((a.lung || 0) / PEZZO_PONTE), chiavi = [], i, s = '';
  for (i = 0; i < n; i++) chiavi.push('pon|' + a.v + '|' + i);
  var c = {}; try { c = n ? CacheService.getScriptCache().getAll(chiavi) || {} : {}; } catch (err) { c = {}; }
  for (i = 0; i < n && s !== null; i++) s = c[chiavi[i]] == null ? null : s + c[chiavi[i]];
  if (s !== null && n && s.length === a.lung) return s;   // la cache la scrive solo il ponte, dopo averla controllata
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FOGLIO_AGGIORNAMENTO);
  if (!sh || !n) return null;
  s = sh.getRange(1, 1, n, 1).getValues().map(function (r) { return String(r[0]).slice(1); }).join('');   // ogni pezzo ha davanti una «x»
  if (impronta_(s) !== a.sha) return null;   // cambiato o tolto: risponde questa versione
  cachePonte_(a, s);
  return s;
}
function aggiornaPonte_() {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var inst = installataPonte_(), testo = '', errori = [];
    for (var i = 0; i < AGGIORNA_DA.length && !testo; i++) {
      try {
        var r = UrlFetchApp.fetch(AGGIORNA_DA[i] + '?t=' + Date.now(), {muteHttpExceptions: true});
        if (r.getResponseCode() === 200) testo = r.getContentText(); else errori.push(r.getResponseCode());
      } catch (err) { errori.push(String((err && err.message) || err).slice(0, 80)); }
    }
    var MSG = {'scaricare': 'Non sono riuscito a scaricare la versione nuova da GitHub: riprova tra poco.', 'non è il ponte': 'Da GitHub non è arrivato il ponte: riprova tra poco.',
      'a mano': 'Questa versione chiede a Google permessi nuovi: va copiata a mano, una volta, come la prima.', 'rotto': 'Questa versione non è partita qui: resta quella di prima.', 'non parte': 'Questa versione non parte: resta quella di prima.'};
    var no = function (motivo, extra) { return merge({ok: false, errore: 'aggiornamento', motivo: motivo, messaggio: (extra && extra.nuova ? 'Versione ' + extra.nuova + '. ' : '') + MSG[motivo], versione: VERSIONE, installata: inst.versione}, extra || {}); };
    if (!testo) return no('scaricare', {dettagli: errori.join(', ')});
    var v = Number((testo.match(/^var VERSIONE = (\d+);/m) || [])[1]), base = Number((testo.match(/^var BASE = (\d+);/m) || [])[1]);
    if (!(v > 0) || !(base > 0) || testo.indexOf("servizio: 'barista-flow-claude'") < 0) return no('non è il ponte');
    if (v <= VERSIONE) return {ok: true, gia: true, versione: VERSIONE, installata: inst.versione};
    if (base > inst.base) return no('a mano', {nuova: v});
    var a0 = aggPonte_();
    if (a0 && a0.v === v && a0.rotto) return no('rotto', {nuova: v, dettagli: a0.rotto});
    var m;
    try { m = caricaPonte_(testo); } catch (err) { return no('non parte', {nuova: v, dettagli: String((err && err.message) || err).slice(0, 200)}); }
    if (m.VERSIONE !== v) return no('non parte', {nuova: v});
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(FOGLIO_AGGIORNAMENTO) || ss.insertSheet(FOGLIO_AGGIORNAMENTO), pezzi = [];
    for (var j = 0; j * PEZZO_PONTE < testo.length; j++) pezzi.push(['x' + testo.slice(j * PEZZO_PONTE, (j + 1) * PEZZO_PONTE)]);   // la «x»: un pezzo che comincia con = o con un numero resta testo
    sh.clear(); sh.getRange(1, 1, pezzi.length, 1).setNumberFormat('@').setValues(pezzi);
    try { sh.hideSheet(); } catch (err) { /* resta visibile */ }
    var a = {v: v, sha: impronta_(testo), lung: testo.length, t: Date.now(), da: VERSIONE};
    cachePonte_(a, testo);
    salvaAggPonte_(a);
    return {ok: true, nuova: v, prima: VERSIONE, versione: VERSIONE, installata: inst.versione};
  } finally { lock.releaseLock(); }
}

function leggi(p) {
  var b = trovaBar(p.codice, 'baristaflow');   // le letture con Claude e le fatture sono solo dei bar (l'assistente, dalla 18, anche di Atlas)
  if (b.errore) return erroreBar_(b);
  if (b.abb.stato !== 'attivo') return {ok: false, errore: b.abb.stato};   // limitato o sospeso: niente lettura
  var foto = Array.isArray(p.foto) ? p.foto : [];
  var male = function (f) { return !f || typeof f.dati !== 'string' || !f.dati || f.dati.length > MAX_BASE64 || /[^A-Za-z0-9+/=]/.test(f.dati) || !/^image\/(jpeg|png|webp)$/.test(f.tipo || 'image/jpeg'); };
  if (!foto.length || foto.length > MAX_FOTO || foto.some(male)) return {ok: false, errore: 'foto'};
  if (b.usate + foto.length > b.tetto) return {ok: false, errore: 'tetto', tetto: b.tetto, rimaste: Math.max(0, b.tetto - b.usate)};
  var cosa = p.cosa === 'articolo' ? 'articolo' : p.cosa === 'chiusura' ? 'chiusura' : 'lotto', c = imp_(), cassa = cosa === 'chiusura';
  var contenuto = foto.map(function (f) { return {type: 'image', source: {type: 'base64', media_type: f.tipo || 'image/jpeg', data: f.dati}}; });
  contenuto.push({type: 'text', text: richiesta(p, cosa)});   // prima le foto, poi il testo: Claude le legge meglio così
  var r = chiama({model: c.modello, max_tokens: 8000, system: cassa ? ISTRUZIONI_CHIUSURA : ISTRUZIONI, output_config: {effort: c.impegno, format: {type: 'json_schema', schema: cassa ? SCHEMA_CHIUSURA : SCHEMA}}, messages: [{role: 'user', content: contenuto}]});
  if (!r.ok) { segna(b, cosa, foto.length, 0, 0, r.errore + (r.messaggio ? ' · ' + r.messaggio : '')); return {ok: false, errore: r.errore}; }
  // da qui i token sono spesi: le foto contano anche se la risposta non serve
  var j = r.j, u = j.usage || {}, tin = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), tout = u.output_tokens || 0;
  var n = conta(b, foto.length, costo_(tin, tout)), resto = {tetto: b.tetto, rimaste: Math.max(0, b.tetto - n)};
  if (j.stop_reason === 'refusal') { segna(b, cosa, foto.length, tin, tout, 'rifiuto'); return merge({ok: false, errore: 'rifiuto'}, resto); }
  if (j.stop_reason === 'max_tokens') { segna(b, cosa, foto.length, tin, tout, 'risposta troncata'); return merge({ok: false, errore: 'claude'}, resto); }
  var testo = (j.content || []).filter(function (c) { return c && c.type === 'text'; }).map(function (c) { return c.text; }).join('');
  var d = null; try { d = JSON.parse(testo); } catch (err) { d = null; }
  if (!d || typeof d !== 'object') { segna(b, cosa, foto.length, tin, tout, 'risposta non leggibile'); return merge({ok: false, errore: 'claude'}, resto); }
  var dati = cassa ? pulisciChiusura_(d) : pulisci(d, cosa);
  segna(b, cosa, foto.length, tin, tout, dati.leggibile ? 'ok' : cassa ? 'chiusura non leggibile' : 'etichetta non leggibile');
  return merge({ok: true, dati: dati}, resto);
}
function merge(a, b) { for (var k in b) a[k] = b[k]; return a; }

/* ---------- l'assistente dell'app del bar ----------
   L'app manda le sue istruzioni (la guida dell'app, la data, il bar), i suoi strumenti e la conversazione. Gli
   strumenti girano sul telefono del bar: leggono i dati dell'app e preparano i moduli, che la persona controlla e
   salva; qui passano solo le domande, le risposte e i risultati che servono. Il ponte mette davanti le sue regole,
   conta le domande del mese (domanda: true quando la persona scrive, non quando l'app risponde a uno strumento) e
   segna ogni giro nel foglio «Letture», con il costo, che si somma a quello del bar nel mese. */
var REGOLE_AIUTO = 'Sei l’assistente di Hestia, il gestionale di un bar con laboratorio: produzione e lotti, schede tecniche, magazzino, ' +
  'acquisti e fatture, prezzi, HACCP. Parli con chi lavora nel bar, dentro l’app, anche a voce. Rispondi in italiano, breve e chiaro: si legge ' +
  'sul telefono e a volte si ascolta.\n' +
  'Aiuti solo con l’app e con il lavoro del bar (produzione, magazzino, acquisti, conservazione, allergeni, etichette, HACCP). Per tutto il resto ' +
  'rispondi con gentilezza che puoi aiutare solo con queste cose.\n' +
  'Per i dati del bar usa gli strumenti dell’app: non inventare mai numeri, lotti, date, prezzi o nomi. Gli strumenti che cambiano i dati ' +
  'preparano un riepilogo: la persona lo conferma con un tocco (o dicendo «sì»), e solo allora l’app lo applica. Non dire mai che hai già ' +
  'registrato, cambiato o eliminato qualcosa: di’ cosa farai e chiedi conferma.\n' +
  'Su regole sanitarie e di legge dai indicazioni generali e consiglia di sentire il consulente HACCP o l’ASL per i casi concreti. Se non sai, ' +
  'o l’app non lo fa, dillo e suggerisci «Chiama l’assistenza» in Impostazioni → Aiuto.';
// la chat Aiuto dei bar senza l'assistente: solo come si usa l'app, niente dati del bar e niente azioni
var REGOLE_SOLO_AIUTO = 'Sei la chat Aiuto di Hestia, il gestionale di un bar con laboratorio. Rispondi solo su come si usa l’app, con ' +
  'la guida che segue: dove si trova una funzione, come si fa una cosa, passo per passo. Rispondi in italiano, breve e chiaro: si legge sul telefono.\n' +
  'Non vedi i dati del bar e non puoi registrare o cambiare niente: se te lo chiedono, spiega dove farlo nell’app. Non inventare funzioni che ' +
  'la guida non descrive. Per tutto quello che non riguarda l’app rispondi con gentilezza che puoi aiutare solo con Hestia. Se non sai, ' +
  'suggerisci «Chiama l’assistenza» in Impostazioni → Aiuto.';
// Atlas, il magazzino materiali dell'impresa edile (dalla versione 18): le stesse regole, per il suo lavoro
var REGOLE_ATLAS = 'Sei l’assistente di Atlas, il gestionale del magazzino materiali di un’impresa edile: magazzini, officine e cantieri, ' +
  'articoli e giacenze, DDT dei fornitori e DDT interni (consegne in cantiere, rientri, trasferimenti), inventari, fatture dei fornitori, consumi ' +
  'delle commesse. Parli con chi lavora nell’impresa, dentro l’app, spesso a voce dal cantiere o dal magazzino. Rispondi in italiano, breve e ' +
  'chiaro: si legge sul telefono e a volte si ascolta.\n' +
  'Aiuti solo con l’app e con il lavoro del magazzino e dei cantieri (materiali, quantità, unità e conversioni, documenti di trasporto, ' +
  'consumi). Per tutto il resto rispondi con gentilezza che puoi aiutare solo con queste cose.\n' +
  'Per i dati dell’impresa usa gli strumenti dell’app: non inventare mai quantità, giacenze, numeri di documento, date, prezzi o nomi. Gli ' +
  'strumenti che cambiano i dati preparano un riepilogo: la persona lo conferma con un tocco (o dicendo «sì»), e solo allora l’app lo applica. ' +
  'Non dire mai che hai già registrato, cambiato o eliminato qualcosa: di’ cosa farai e chiedi conferma.\n' +
  'Su sicurezza in cantiere, norme e obblighi di legge dai indicazioni generali e consiglia di sentire il responsabile o il consulente. Se non ' +
  'sai, o l’app non lo fa, dillo e suggerisci «Chiama l’assistenza» in Impostazioni → Aiuto.';
var REGOLE_SOLO_AIUTO_ATLAS = 'Sei la chat Aiuto di Atlas, il gestionale del magazzino materiali di un’impresa edile. Rispondi solo su come si ' +
  'usa l’app, con la guida che segue: dove si trova una funzione, come si fa una cosa, passo per passo. Rispondi in italiano, breve e chiaro: si ' +
  'legge sul telefono.\n' +
  'Non vedi i dati dell’impresa e non puoi registrare o cambiare niente: se te lo chiedono, spiega dove farlo nell’app. Non inventare funzioni ' +
  'che la guida non descrive. Per tutto quello che non riguarda l’app rispondi con gentilezza che puoi aiutare solo con Atlas. Se non sai, ' +
  'suggerisci «Chiama l’assistenza» in Impostazioni → Aiuto.';
function regole_(prodotto, soloAiuto) {
  if (prodotto === 'atlas') return soloAiuto ? REGOLE_SOLO_AIUTO_ATLAS : REGOLE_ATLAS;
  return soloAiuto ? REGOLE_SOLO_AIUTO : REGOLE_AIUTO;
}
var BLOCCHI_AIUTO = ['text', 'tool_use', 'tool_result'], PENSIERI = ['thinking', 'redacted_thinking'];   // il ragionamento di Claude: torna all'app e da lì, com'era, al giro dopo
function assistente_(p) {
  if (eSviluppo_(p.codice)) return assistenteSviluppo_(p);   // il codice sviluppatore (dalla versione 22)
  var b = trovaBar(p.codice, p.prodotto);   // Hestia non manda l'app; Atlas sì (dalla versione 18)
  if (b.errore) return erroreBar_(b);
  if (!PRODOTTI[b.prodotto].assistente) return {ok: false, errore: 'app'};
  if (b.abb.stato !== 'attivo') return {ok: false, errore: b.abb.stato};   // limitato o sospeso: come la lettura
  var msg = Array.isArray(p.messaggi) ? p.messaggi : [], tools = Array.isArray(p.strumenti) ? p.strumenti : [], sis = typeof p.sistema === 'string' ? p.sistema : '';
  var soloAiuto = p.modo === 'aiuto';
  if (!b.assistente && !soloAiuto) return {ok: false, errore: 'piano'};   // senza l'assistente nel piano: solo la chat Aiuto
  if (!messaggiOk_(msg) || tools.length > 40 || (soloAiuto && tools.length) || !tools.every(strumentoOk_) || sis.length > 80000
    || JSON.stringify(msg).length + JSON.stringify(tools).length + sis.length > MAX_AIUTO) return {ok: false, errore: 'richiesta'};
  var c = imp_(), tetto = b.assistente ? tettoAiuto_() : tettoSoloAiuto_(), u = usoAiuto_(b.codice), domanda = p.domanda === true;
  if ((domanda && u.n >= tetto) || u.chiamate >= tetto * GIRI_AIUTO) return {ok: false, errore: 'tetto', tetto: tetto, rimaste: Math.max(0, tetto - u.n)};
  // la cache dei prompt: strumenti, regole e guida sono uguali a ogni giro, e la conversazione cresce solo in fondo.
  // Il segno va sull'ultimo blocco delle istruzioni e sull'ultimo messaggio: il giro dopo rilegge tutto dalla cache.
  var sistema = [{type: 'text', text: regole_(b.prodotto, soloAiuto)}].concat(sis ? [{type: 'text', text: sis}] : []);
  sistema[sistema.length - 1].cache_control = {type: 'ephemeral'};
  // max_tokens conta anche il ragionamento: con l'impegno medio ci vuole spazio, si paga solo quello che si usa
  var body = {model: c.modello, max_tokens: soloAiuto ? 4000 : 8000, system: sistema, messages: conCache_(msg), output_config: {effort: c.impegno}};
  if (tools.length) body.tools = tools;
  var cosa = soloAiuto ? 'aiuto' : 'assistente';
  var r = chiama(body);
  if (!r.ok) { segnaAiuto_(b, 0, 0, r.errore + (r.messaggio ? ' · ' + r.messaggio : ''), cosa); return {ok: false, errore: r.errore}; }
  var j = r.j, us = j.usage || {}, tin = (us.input_tokens || 0) + (us.cache_creation_input_tokens || 0) + (us.cache_read_input_tokens || 0), tout = us.output_tokens || 0;
  var co = costoUso_(us), n = contaAiuto_(b, domanda, co), resto = {tetto: tetto, rimaste: Math.max(0, tetto - n)};
  // il ragionamento torna all'app così com'è (la firma lo lega alla conversazione): con gli strumenti va ripassato al giro dopo,
  // perché porta il piano di Claude; nella chat Aiuto, senza strumenti, non serve
  var cont = contenuto_(j, !soloAiuto);
  var fine = String(j.stop_reason || '');
  segnaAiuto_(b, tin, tout, esitoGiro_(fine, cont), cosa, co);
  if (fine === 'refusal') return merge({ok: false, errore: 'rifiuto'}, resto);
  return merge({ok: true, contenuto: cont, fine: fine}, resto);
}
// la risposta di Claude per l'app: testo e, con gli strumenti, le loro chiamate e il ragionamento (con la sua firma)
function contenuto_(j, strumenti) {
  return (j.content || []).filter(function (x) { return x && (x.type === 'text' || (strumenti && (x.type === 'tool_use' || PENSIERI.indexOf(x.type) >= 0))); }).map(function (x) {
    if (x.type === 'thinking') return {type: 'thinking', thinking: String(x.thinking || ''), signature: String(x.signature || '')};
    if (x.type === 'redacted_thinking') return {type: 'redacted_thinking', data: String(x.data || '')};
    return x.type === 'text' ? {type: 'text', text: String(x.text || '')} : {type: 'tool_use', id: String(x.id || ''), name: String(x.name || ''), input: x.input && typeof x.input === 'object' ? x.input : {}};
  });
}
function esitoGiro_(fine, cont) {
  return fine === 'refusal' ? 'rifiuto' : fine === 'max_tokens' ? 'risposta troncata' : fine === 'tool_use' ? 'ok · strumenti: ' + cont.filter(function (x) { return x.type === 'tool_use'; }).map(function (x) { return x.name; }).join(', ') : 'ok';
}

/* ---------- l'assistente di Cosmos (dalla versione 20) ----------
   Nella console il titolare chiede e gestisce tutto parlando. Gli strumenti li ha la console: leggono quello che lei sa
   già (lo stato del pannello) e preparano le modifiche, che il titolare conferma con un tocco; poi la console le fa con
   le stesse azioni del pannello. Qui si chiama Claude con la chiave del ponte, il modello e l'impegno delle impostazioni,
   e queste regole davanti. È un'azione del pannello: solo il proprietario (sulla pagina di Google) e i dispositivi
   collegati. Non ha un tetto: le richieste e il costo del mese si contano a parte (console|uso, e nei totali del mese
   «k» e «kc», fuori dal costo dei clienti), e ogni giro finisce nel foglio «Letture» come «console». */
var REGOLE_CONSOLE = 'Sei l’assistente di Cosmos, la console con cui Cosmos Technology gestisce i clienti delle sue app (Hestia per i bar, Atlas per le imprese edili): ' +
  'anagrafiche, abbonamenti e pagamenti, interventi da fatturare, avvisi nelle app dei clienti, email di attivazione, l’uso di Claude e le impostazioni del servizio. ' +
  'Parli con il titolare, dentro la console. Rispondi in italiano, breve e preciso, senza titoli; elenchi solo quando servono. ' +
  'Leggi i dati con gli strumenti: non inventare clienti, importi, date o numeri, e se una cosa non c’è dillo. ' +
  'Per cambiare qualcosa usa lo strumento che prepara la modifica: la console mostra il riepilogo e il titolare conferma con un tocco o dicendo «sì». ' +
  'Finché non conferma non è fatto: non dire «fatto», chiudi con «Confermi?». Se la richiesta è ambigua (più clienti con un nome simile, un importo che non torna, ' +
  'una data che manca) chiedi prima di preparare. La chiave API di Claude e l’indirizzo del servizio non li tocchi: si cambiano dalle impostazioni.';
function usoConsole_() {   // richieste, giri e costo dell'assistente della console nel mese in corso
  var x; try { x = JSON.parse(PropertiesService.getScriptProperties().getProperty('console|uso') || '{}') || {}; } catch (e) { x = {}; }
  return x.mese === mese() ? {n: Number(x.n) || 0, chiamate: Number(x.chiamate) || 0, costo: Number(x.costo) || 0} : {n: 0, chiamate: 0, costo: 0};
}
function contaConsole_(domanda, costo) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var pr = PropertiesService.getScriptProperties(), m = mese(), u = usoConsole_(), co = Number(costo) || 0;
    if (domanda) u.n += 1;
    u.chiamate += 1; u.costo = tondo_(u.costo + co);
    pr.setProperty('console|uso', JSON.stringify({mese: m, n: u.n, chiamate: u.chiamate, costo: u.costo}));
    var tot = mesiRec_(pr), t = tot[m] || {f: 0, c: 0, l: 0};
    t.k = (t.k || 0) + (domanda ? 1 : 0); t.kc = tondo_((t.kc || 0) + co); tot[m] = t;
    pr.setProperty('MESI', JSON.stringify(tot));
    return u;
  } finally { lock.releaseLock(); }
}
function segnaConsole_(tin, tout, esito, costo) {
  foglio(FOGLIO_LETTURE, TESTA_LETTURE).appendRow([new Date(), 'Console', '', 'console', 0, tin, tout, costo || 0, cella_(String(esito).slice(0, 300))]);
}
function assistenteConsole_(d) {
  if (!chiave()) return {ok: false, errore: 'chiave_api', messaggio: 'Manca la chiave API di Claude: impostala in Impostazioni → Claude.'};
  var msg = Array.isArray(d.messaggi) ? d.messaggi : [], tools = Array.isArray(d.strumenti) ? d.strumenti : [], sis = typeof d.sistema === 'string' ? d.sistema : '';
  if (!messaggiOk_(msg) || tools.length > 60 || !tools.every(strumentoOk_) || sis.length > 80000
    || JSON.stringify(msg).length + JSON.stringify(tools).length + sis.length > MAX_AIUTO) return {ok: false, errore: 'richiesta'};
  var c = imp_(), sistema = [{type: 'text', text: REGOLE_CONSOLE}].concat(sis ? [{type: 'text', text: sis}] : []);
  sistema[sistema.length - 1].cache_control = {type: 'ephemeral'};
  var body = {model: c.modello, max_tokens: 8000, system: sistema, messages: conCache_(msg), output_config: {effort: c.impegno}};
  if (tools.length) body.tools = tools;
  var r = chiama(body);
  if (!r.ok) { segnaConsole_(0, 0, r.errore + (r.messaggio ? ' · ' + r.messaggio : ''), 0); return {ok: false, errore: r.errore, messaggio: r.messaggio || ''}; }
  var j = r.j, us = j.usage || {}, tin = (us.input_tokens || 0) + (us.cache_creation_input_tokens || 0) + (us.cache_read_input_tokens || 0), tout = us.output_tokens || 0;
  var co = costoUso_(us), u = contaConsole_(d.domanda === true, co), cont = contenuto_(j, true), fine = String(j.stop_reason || '');
  segnaConsole_(tin, tout, esitoGiro_(fine, cont), co);
  if (fine === 'refusal') return {ok: false, errore: 'rifiuto', uso: u};
  return {ok: true, contenuto: cont, fine: fine, uso: u};
}

/* ---------- il codice sviluppatore (dalla versione 22) ----------
   Per provare l'assistente di Atlas con i dati di esempio, senza registrare un'impresa e senza un cliente nel foglio:
   la console crea un codice DEV-…, che si scrive in Atlas nella modalità sviluppatore (sette tocchi sulla versione, in
   Impostazioni). Vale solo per l'assistente delle app che lo prevedono (PRODOTTI: sviluppo), con le loro regole; il
   controllo del servizio risponde «attivo, con l'assistente» e nient'altro (niente letture, fatture, anagrafica). Le
   richieste e il costo si contano a parte, come quelli della console (sviluppo|uso, e nei totali del mese «s» e «sc»);
   ogni giro finisce nel foglio «Letture» come «sviluppo», senza codice. Cambiarlo o spegnerlo lo toglie a tutti i
   dispositivi che lo avevano. MAX_SVILUPPO non è un tetto: è una sicura, se il codice finisse in giro. */
var SVILUPPO_K = 'sviluppo|codice', MAX_SVILUPPO = 2000;
function codiceSviluppo_() { return String(PropertiesService.getScriptProperties().getProperty(SVILUPPO_K) || ''); }
function eSviluppo_(c) { var d = codiceSviluppo_(); return !!d && String(c == null ? '' : c).replace(/\s+/g, '').toUpperCase() === d; }
function appSviluppo_(x) { var k = prodottoValido_(x); return k && PRODOTTI[k].sviluppo ? k : ''; }   // Hestia non manda l'app: per lei il codice non vale
function salvaSviluppo_(d) {   // fai: 'crea' (anche al posto di quello di prima) o 'spegni'
  var pr = PropertiesService.getScriptProperties();
  if (d.fai === 'spegni') pr.deleteProperty(SVILUPPO_K);
  else if (d.fai === 'crea') pr.setProperty(SVILUPPO_K, nuovoCodice('DEV'));
  else return {ok: false, errore: 'Azione sconosciuta.'};
  return {ok: true, stato: stato_()};
}
function servizioSviluppo_(p) {   // il controllo del servizio fatto con il codice sviluppatore
  var k = appSviluppo_(p.prodotto);
  if (!k) return {ok: false, errore: 'codice'};
  return {ok: true, cliente: 'Prova sviluppatore', bar: 'Prova sviluppatore', prodotto: k, versione: VERSIONE, sviluppo: true,
    servizio: {stato: 'attivo', fase: 'libero'}, avvisi: [], contatto: imp_().contatto, assistente: true, aiuto: false};
}
function usoSviluppo_() {   // richieste, giri e costo del mese con il codice sviluppatore
  var x; try { x = JSON.parse(PropertiesService.getScriptProperties().getProperty('sviluppo|uso') || '{}') || {}; } catch (e) { x = {}; }
  return x.mese === mese() ? {n: Number(x.n) || 0, chiamate: Number(x.chiamate) || 0, costo: Number(x.costo) || 0} : {n: 0, chiamate: 0, costo: 0};
}
function contaSviluppo_(domanda, costo) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var pr = PropertiesService.getScriptProperties(), m = mese(), u = usoSviluppo_(), co = Number(costo) || 0;
    if (domanda) u.n += 1;
    u.chiamate += 1; u.costo = tondo_(u.costo + co);
    pr.setProperty('sviluppo|uso', JSON.stringify({mese: m, n: u.n, chiamate: u.chiamate, costo: u.costo}));
    var tot = mesiRec_(pr), t = tot[m] || {f: 0, c: 0, l: 0};
    t.s = (t.s || 0) + (domanda ? 1 : 0); t.sc = tondo_((t.sc || 0) + co); tot[m] = t;
    pr.setProperty('MESI', JSON.stringify(tot));
    return u;
  } finally { lock.releaseLock(); }
}
function segnaSviluppo_(k, tin, tout, esito, costo) {
  foglio(FOGLIO_LETTURE, TESTA_LETTURE).appendRow([new Date(), 'Sviluppo · ' + PRODOTTI[k].nome, '', 'sviluppo', 0, tin, tout, costo || 0, cella_(String(esito).slice(0, 300))]);
}
function assistenteSviluppo_(p) {   // come assistente_, per un cliente che non c'è: niente abbonamento, piano o tetto del mese
  var k = appSviluppo_(p.prodotto);
  if (!k) return {ok: false, errore: 'codice'};
  var msg = Array.isArray(p.messaggi) ? p.messaggi : [], tools = Array.isArray(p.strumenti) ? p.strumenti : [], sis = typeof p.sistema === 'string' ? p.sistema : '';
  var soloAiuto = p.modo === 'aiuto', domanda = p.domanda === true;
  if (!messaggiOk_(msg) || tools.length > 40 || (soloAiuto && tools.length) || !tools.every(strumentoOk_) || sis.length > 80000
    || JSON.stringify(msg).length + JSON.stringify(tools).length + sis.length > MAX_AIUTO) return {ok: false, errore: 'richiesta'};
  var u0 = usoSviluppo_();
  if ((domanda && u0.n >= MAX_SVILUPPO) || u0.chiamate >= MAX_SVILUPPO * GIRI_AIUTO) return {ok: false, errore: 'tetto', tetto: MAX_SVILUPPO};
  var c = imp_(), sistema = [{type: 'text', text: regole_(k, soloAiuto)}].concat(sis ? [{type: 'text', text: sis}] : []);
  sistema[sistema.length - 1].cache_control = {type: 'ephemeral'};
  var body = {model: c.modello, max_tokens: soloAiuto ? 4000 : 8000, system: sistema, messages: conCache_(msg), output_config: {effort: c.impegno}};
  if (tools.length) body.tools = tools;
  var r = chiama(body);
  if (!r.ok) { segnaSviluppo_(k, 0, 0, r.errore + (r.messaggio ? ' · ' + r.messaggio : ''), 0); return {ok: false, errore: r.errore}; }
  var j = r.j, us = j.usage || {}, tin = (us.input_tokens || 0) + (us.cache_creation_input_tokens || 0) + (us.cache_read_input_tokens || 0), tout = us.output_tokens || 0;
  var co = costoUso_(us), cont = contenuto_(j, !soloAiuto), fine = String(j.stop_reason || '');
  contaSviluppo_(domanda, co);
  segnaSviluppo_(k, tin, tout, esitoGiro_(fine, cont), co);
  if (fine === 'refusal') return {ok: false, errore: 'rifiuto'};
  return {ok: true, contenuto: cont, fine: fine};
}
// l'ultimo messaggio con il segno della cache: una copia, la conversazione dell'app resta com'è
function conCache_(msg) {
  var m = JSON.parse(JSON.stringify(msg)), u = m[m.length - 1];
  if (typeof u.content === 'string') u.content = [{type: 'text', text: u.content}];
  u.content[u.content.length - 1].cache_control = {type: 'ephemeral'};
  return m;
}
// il costo con la cache: scriverla costa 1,25 volte l'entrata, rileggerla 0,1 (0,05 per Opus e Sonnet 5.5, 0,025 per Fable e Mythos 5)
function costoUso_(us) {
  var c = imp_(), m = String(c.modello), rilettura = /fable-5|mythos-5/.test(m) ? 0.025 : /(opus|sonnet)-5-5/.test(m) ? 0.05 : 0.1;
  var tin = (us.input_tokens || 0) + (us.cache_creation_input_tokens || 0) * 1.25 + (us.cache_read_input_tokens || 0) * rilettura;
  return Math.round((tin * c.prezzoEntrata + (us.output_tokens || 0) * c.prezzoUscita) * piuSicurezza_(c) / 1e6 * 1e5) / 1e5;
}
function tettoAiuto_() { var t = Number(imp_().tettoAiuto); return t >= 0 && t === Math.floor(t) ? t : TETTO_AIUTO; }   // 0: assistente spento
function tettoSoloAiuto_() { var t = Number(imp_().tettoSoloAiuto); return t >= 0 && t === Math.floor(t) ? t : TETTO_SOLO_AIUTO; }   // 0: chat Aiuto spenta
function messaggiOk_(m) {   // la conversazione come la vuole Claude: si alternano persona e assistente, solo testo, strumenti e (dell'assistente) il suo ragionamento
  if (!m.length || m.length > 80 || m[0].role !== 'user') return false;
  return m.every(function (x, i) {
    if (!x || (x.role !== 'user' && x.role !== 'assistant') || (i > 0 && x.role === m[i - 1].role)) return false;
    if (typeof x.content === 'string') return x.content.length > 0 && x.content.length <= 20000;
    return Array.isArray(x.content) && x.content.length > 0 && x.content.length <= 40 && x.content.every(function (k) {
      if (!k) return false;
      if (k.type === 'thinking') return x.role === 'assistant' && typeof k.thinking === 'string' && typeof k.signature === 'string' && k.signature.length > 0;
      if (k.type === 'redacted_thinking') return x.role === 'assistant' && typeof k.data === 'string' && k.data.length > 0;
      return BLOCCHI_AIUTO.indexOf(k.type) >= 0;
    });
  });
}
function strumentoOk_(t) { return !!t && /^[a-z_][a-z0-9_]{0,63}$/.test(String(t.name || '')) && typeof t.description === 'string' && !!t.input_schema && typeof t.input_schema === 'object'; }
function usoAiuto_(c) {   // domande, giri e costo dell'assistente del bar nel mese in corso
  var x; try { x = JSON.parse(PropertiesService.getScriptProperties().getProperty('aiuto|' + c) || '{}') || {}; } catch (e) { x = {}; }
  return x.mese === mese() ? {n: Number(x.n) || 0, chiamate: Number(x.chiamate) || 0, costo: Number(x.costo) || 0} : {n: 0, chiamate: 0, costo: 0};
}
function contaAiuto_(b, domanda, costo) {   // come conta(): il costo va anche nel mese del bar e nei totali, le foto no
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var pr = PropertiesService.getScriptProperties(), m = mese(), u = usoAiuto_(b.codice), co = Number(costo) || 0;
    if (domanda) u.n += 1;
    u.chiamate += 1; u.costo = tondo_(u.costo + co);
    pr.setProperty('aiuto|' + b.codice, JSON.stringify({mese: m, n: u.n, chiamate: u.chiamate, costo: u.costo}));
    var f = usoRec_(pr, b.codice); pr.setProperty('uso|' + b.codice, JSON.stringify({mese: m, n: f.n, costo: tondo_(f.costo + co)}));
    var tot = mesiRec_(pr), t = tot[m] || {f: 0, c: 0, l: 0};
    t.c = tondo_(t.c + co); t.a = (t.a || 0) + (domanda ? 1 : 0); t.ac = tondo_((t.ac || 0) + co); tot[m] = t;
    pr.setProperty('MESI', JSON.stringify(tot));
    return u.n;
  } finally { lock.releaseLock(); }
}
function segnaAiuto_(b, tin, tout, esito, cosa, costo) {   // cosa: 'assistente' o 'aiuto'; costo: già calcolato con la cache
  foglio(FOGLIO_LETTURE, TESTA_LETTURE).appendRow([new Date(), cella_(b.nome), b.codice, cosa || 'assistente', 0, tin, tout, costo != null ? costo : costo_(tin, tout), cella_(String(esito).slice(0, 300))]);
}

/* ---------- le fatture del bar: abbinamenti, articoli nuovi, conversioni, PDF da rileggere, riordino degli articoli ----------
   L'app manda le righe della fattura (o il testo del PDF) e l'elenco degli articoli del bar; Claude risponde con il JSON
   dello schema e il ponte lo ripulisce: gli id devono essere quelli dell'elenco, i valori quelli ammessi. La persona
   controlla e conferma nell'app. Non conta nel tetto del bar: si conta a parte (fatt|codice) e va nel costo del mese.
   L'app controlla le fatture appena arrivano dalla posta, su ogni dispositivo del bar: la stessa domanda (stessa
   fattura, stessi articoli) entro sei ore ha la risposta già data, senza chiamare Claude e senza costo. */
var REGOLE_FATTURE = [
  'Lavori per Hestia, il gestionale di un bar con laboratorio. Ricevi le righe della fattura di un fornitore e l’elenco degli articoli del magazzino del bar (id, nome, unità, categoria, confezione, ultimo prezzo per unità). Rispondi solo con il JSON dello schema.',
  'Per ogni riga (i):',
  '- tipo «articolo» se è un articolo dell’elenco: in «articolo» il suo id, copiato dall’elenco. Deve essere lo stesso prodotto (stessa materia e stesso tipo): Farina 00 e Farina Manitoba, Cioccolato fondente 55% e 70%, Latte intero e Latte scremato sono articoli diversi. Marca o formato diversi dello stesso prodotto vanno bene.',
  '- tipo «nuovo» se è merce che il bar usa o rivende e non c’è nell’elenco. In «nuovo»: nome pulito in italiano, con l’iniziale maiuscola e senza codici, quantità, lotti o scadenze (es. «Farina Manitoba W350», «Panna fresca 35%», «Acqua naturale 0,5 l»); categoria: materia (ingredienti per produrre), rivendita (venduto così com’è: bibite, acqua, snack confezionati), imballaggio (vaschette, sacchetti, bicchieri, tovaglioli); unita del magazzino: kg per quello che si pesa, l per i liquidi, pz per quello che si conta (anche bottiglie e lattine); confQta e confUnita: quanto contiene una confezione (es. 25 e kg, 500 e g, 6 e pz; 0 e pz se non si sa); conservazione: ambiente, frigo o freezer; allergeni: solo quelli certi dal nome (farina di grano: glutine; latte, burro, panna, formaggi: latte; uova; mandorle, nocciole, pistacchi: frutta_guscio); nel dubbio nessuno.',
  '- tipo «non_merce» per trasporto, spese di consegna, cauzioni, contributi, sconti e abbuoni, servizi, attrezzature, prodotti per la pulizia, righe solo descrittive.',
  '- fattore: quante unità del magazzino (kg, l o pz dell’articolo) fa 1 unità della riga (la sua unità di misura; se manca, una riga). Esempi: «FARINA 00 SACCO 25KG» in PZ, articolo in kg: 25. «PANNA 35% CT 6X0,5LT» in CT, articolo in l: 3. «LATTE LT 1» in LT, articolo in l: 1. «UOVA CF 30» in CF, articolo in pz: 30. «MASCARPONE 500G» in PZ, articolo in kg: 0,5. «ACQUA 0,5L CF 24» in CF, articolo in pz: 24, in l: 12. Il codice di un lotto (es. «LOTTO: CF2610») non è una confezione. Per «non_merce» 0.',
  '- lotto e scadenza: solo se scritti nella descrizione (scadenza come AAAA-MM-GG), altrimenti vuoti.',
  '- nota: breve, solo se qualcosa non torna (prezzo per unità molto diverso dall’ultimo dell’articolo, quantità strana, abbinamento incerto); altrimenti vuota.',
  '- sicuro: true solo se l’abbinamento e il fattore sono chiari.',
  'documento: merce true se è una fattura di merce per il bar (alimenti, bevande, imballaggi); false se è di servizi, utenze, affitto, consulenze, attrezzature o altro, e in nota il perché.'
].join('\n');
// dalla versione 14, con il testo di un PDF: che documento è (un ordine non è una fattura, e il suo numero non è quello di una fattura)
var TIPI_DOC = ['fattura', 'nota_credito', 'ordine', 'ddt', 'preventivo', 'proforma', 'altro'];
var REGOLE_TIPO = [
  'Con il testo del PDF dimmi prima che documento è, in documento.tipo: «fattura» (anche accompagnatoria, differita, immediata, o la copia di cortesia di una fattura elettronica); «nota_credito»; «ordine» (ordine di acquisto, conferma d’ordine, ordine del cliente o al fornitore: chiede o conferma merce da consegnare, non è una fattura); «ddt» (documento di trasporto, bolla di consegna); «preventivo» (anche offerta); «proforma»; «altro» (estratto conto, sollecito di pagamento, listino, ricevuta e ogni altro documento che non è una fattura).',
  'Conta come si presenta il documento, non i riferimenti ad altri: una fattura che cita «Vs. ordine n. 45» o un DDT resta una fattura.',
  'In documento.numero il numero di questo documento, quello accanto al suo titolo (Fattura n. …, Ordine n. …): mai il numero di un ordine, DDT o preventivo citato. In documento.data la sua data (AAAA-MM-GG). Se non è una fattura, in nota una frase breve su cosa è (di chi, per cosa) e righe vuote. Se non ci sono righe da abbinare, righe vuote.'
].join('\n');
var REGOLE_PDF = 'Il testo viene da un PDF di fattura, letto riga per riga (le colonne sono separate da due spazi). Prima ricostruisci la fattura: in documento numero, data (AAAA-MM-GG), fornitore (chi emette la fattura, non il cliente), piva del fornitore (solo cifre), imponibile e totale; in righe ogni riga di merce o di spesa con descrizione, codice, quantità, unità di misura come scritta (PZ, KG, CT…), prezzo unitario e importo della riga senza IVA (0 se non c’è). Non inventare righe: se un dato manca, 0 o vuoto. Poi per ogni riga fai l’abbinamento come sopra.';
var REGOLE_RIORDINO = [
  'Lavori per Hestia, il gestionale di un bar con laboratorio. Ricevi l’elenco degli articoli del magazzino del bar e proponi come metterlo in ordine. Rispondi solo con il JSON dello schema; al massimo 80 proposte, le più utili prima.',
  '- tipo «unisci» per due articoli che sono lo stesso prodotto scritto in due modi (es. «Farina 00» e «FARINA TIPO 00»): id è quello da togliere, in è quello che resta (di solito quello con più acquisti o ricette). Solo con la stessa unità.',
  '- tipo «modifica» per sistemare un articolo: in cambia i campi da cambiare (nome, categoria, unita, confezione, conservazione, allergeni) e in campi i valori nuovi; i campi che non cambi copiali uguali. Nome pulito in italiano, iniziale maiuscola, senza codici, lotti o quantità d’acquisto (la confezione va nei suoi campi). Categoria: materia, rivendita o imballaggio. unita solo se l’articolo non è bloccato. allergeni: aggiungi solo quelli certi dal nome che mancano, non toglierne mai.',
  'motivo: una frase breve che spiega la proposta. Se l’elenco è già in ordine, nessuna proposta.'
].join('\n');
var SCHEMA_NUOVO = {type: 'object', additionalProperties: false, required: ['nome', 'categoria', 'unita', 'confQta', 'confUnita', 'conservazione', 'allergeni'], properties: {
  nome: {type: 'string'}, categoria: {type: 'string', enum: ['materia', 'rivendita', 'imballaggio']}, unita: {type: 'string', enum: ['kg', 'l', 'pz']},
  confQta: {type: 'number'}, confUnita: {type: 'string', enum: ['kg', 'g', 'l', 'ml', 'pz']}, conservazione: {type: 'string', enum: ['ambiente', 'frigo', 'freezer']},
  allergeni: {type: 'array', items: {type: 'string', enum: ALLERGENI}}}};
var CAMPI_ABBINA = {tipo: {type: 'string', enum: ['articolo', 'nuovo', 'non_merce']}, articolo: {type: 'string', description: 'id dall’elenco per tipo articolo, altrimenti vuoto'},
  nuovo: SCHEMA_NUOVO, fattore: {type: 'number'}, lotto: {type: 'string'}, scadenza: {type: 'string', description: 'AAAA-MM-GG oppure vuoto'}, nota: {type: 'string'}, sicuro: {type: 'boolean'}};
var RICHIESTI_ABBINA = ['tipo', 'articolo', 'nuovo', 'fattore', 'lotto', 'scadenza', 'nota', 'sicuro'];
function schemaFatture_(modo, conTesto) {
  if (modo === 'riordino') return {type: 'object', additionalProperties: false, required: ['proposte'], properties: {proposte: {type: 'array', items: {type: 'object', additionalProperties: false,
    required: ['tipo', 'id', 'in', 'cambia', 'campi', 'motivo'], properties: {tipo: {type: 'string', enum: ['unisci', 'modifica']}, id: {type: 'string'}, in: {type: 'string', description: 'per unisci: l’id che resta; altrimenti vuoto'},
      cambia: {type: 'array', items: {type: 'string', enum: ['nome', 'categoria', 'unita', 'confezione', 'conservazione', 'allergeni']}}, campi: SCHEMA_NUOVO, motivo: {type: 'string'}}}}}};
  var riga = {type: 'object', additionalProperties: false, required: (modo === 'pdf' ? ['descr', 'codice', 'qta', 'um', 'prezzo', 'totale'] : ['i']).concat(RICHIESTI_ABBINA), properties: {}};
  if (modo === 'pdf') { riga.properties.descr = {type: 'string'}; riga.properties.codice = {type: 'string'}; riga.properties.qta = {type: 'number'}; riga.properties.um = {type: 'string'}; riga.properties.prezzo = {type: 'number'}; riga.properties.totale = {type: 'number'}; }
  else riga.properties.i = {type: 'number'};
  for (var k in CAMPI_ABBINA) riga.properties[k] = CAMPI_ABBINA[k];
  var doc = {type: 'object', additionalProperties: false, required: ['merce', 'nota'], properties: {merce: {type: 'boolean'}, nota: {type: 'string'}}};
  if (modo === 'pdf') { doc.required = doc.required.concat(['numero', 'data', 'fornitore', 'piva', 'imponibile', 'totale']);
    doc.properties.numero = {type: 'string'}; doc.properties.data = {type: 'string'}; doc.properties.fornitore = {type: 'string'}; doc.properties.piva = {type: 'string'}; doc.properties.imponibile = {type: 'number'}; doc.properties.totale = {type: 'number'}; }
  if (conTesto) {   // che documento è, con il suo numero e la sua data
    doc.required = doc.required.concat(modo === 'pdf' ? ['tipo'] : ['tipo', 'numero', 'data']);
    doc.properties.tipo = {type: 'string', enum: TIPI_DOC}; doc.properties.numero = {type: 'string'}; doc.properties.data = {type: 'string', description: 'AAAA-MM-GG oppure vuoto'};
  }
  return {type: 'object', additionalProperties: false, required: ['documento', 'righe'], properties: {documento: doc, righe: {type: 'array', items: riga}}};
}
function fatture_(p) {
  var b = trovaBar(p.codice, 'baristaflow');   // le letture con Claude e le fatture sono solo dei bar (l'assistente, dalla 18, anche di Atlas)
  if (b.errore) return erroreBar_(b);
  if (b.abb.stato !== 'attivo') return {ok: false, errore: b.abb.stato};   // limitato o sospeso: come la lettura
  var modo = ['righe', 'pdf', 'riordino'].indexOf(p.modo) >= 0 ? p.modo : '', art = Array.isArray(p.articoli) ? p.articoli : [];
  var righe = Array.isArray(p.righe) ? p.righe : [], testo = Array.isArray(p.testo) ? p.testo : [];
  // le righe senza testo; il testo di un PDF anche senza righe (allora Claude dice solo che documento è)
  if (!modo || art.length > 2000 || righe.length > 300 || testo.length > 3000 || JSON.stringify(p).length > MAX_RICH_FATTURE
    || (modo === 'righe' && !righe.length && !testo.length) || (modo === 'pdf' && !testo.length) || (modo === 'riordino' && art.length < 2)) return {ok: false, errore: 'richiesta'};
  var conTesto = modo !== 'riordino' && testo.length > 0;
  if (usoFatture_(b.codice).n >= MAX_FATTURE) return {ok: false, errore: 'tetto'};
  var dati = {articoli: art.map(function (a) { return a && typeof a === 'object' ? a : null; }).filter(Boolean)};
  if (modo !== 'riordino') {
    dati.fornitore = p.fornitore && typeof p.fornitore === 'object' ? {nome: String(p.fornitore.nome || '').slice(0, 120), piva: String(p.fornitore.piva || '').slice(0, 30)} : {};
    if (modo === 'righe') dati.righe = righe;
    if (conTesto) dati.testo = testo.map(function (x) { return String(x).slice(0, 400); });
  }
  // la risposta tenuta sei ore: per lo stesso modello e lo stesso impegno (cambiati nella console, si chiede di nuovo)
  var c = imp_(), memo = modo === 'riordino' ? '' : 'fz15|' + b.codice + '|' + impronta_(JSON.stringify([modo, dati, c.modello, c.impegno])), gia = memo ? cacheLeggi_(memo) : null;
  if (gia) return merge({ok: true}, gia);
  var sis = modo === 'riordino' ? REGOLE_RIORDINO : REGOLE_FATTURE + (modo === 'pdf' ? '\n' + REGOLE_PDF : '') + (conTesto ? '\n' + REGOLE_TIPO : '');
  var r = chiama({model: c.modello, max_tokens: 16000, system: sis, output_config: {effort: c.impegno, format: {type: 'json_schema', schema: schemaFatture_(modo, conTesto)}},
    messages: [{role: 'user', content: JSON.stringify(dati)}]});
  var cosa = modo === 'riordino' ? 'riordino' : 'fatture';
  if (!r.ok) { segnaFatture_(b, cosa, 0, 0, r.errore + (r.messaggio ? ' · ' + r.messaggio : '')); return {ok: false, errore: r.errore}; }
  var j = r.j, u = j.usage || {}, tin = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), tout = u.output_tokens || 0;
  contaFatture_(b, costo_(tin, tout));
  if (j.stop_reason === 'refusal') { segnaFatture_(b, cosa, tin, tout, 'rifiuto'); return {ok: false, errore: 'rifiuto'}; }
  if (j.stop_reason === 'max_tokens') { segnaFatture_(b, cosa, tin, tout, 'risposta troncata'); return {ok: false, errore: 'claude'}; }
  var txt = (j.content || []).filter(function (x) { return x && x.type === 'text'; }).map(function (x) { return x.text; }).join(''), d = null;
  try { d = JSON.parse(txt); } catch (err) { d = null; }
  if (!d || typeof d !== 'object') { segnaFatture_(b, cosa, tin, tout, 'risposta non leggibile'); return {ok: false, errore: 'claude'}; }
  var ids = {}; dati.articoli.forEach(function (a) { ids[String(a.id)] = a; });
  var out = modo === 'riordino' ? {proposte: pulisciRiordino_(d, ids)} : pulisciFatture_(d, ids, modo, righe, conTesto);
  var tipo = out.documento && out.documento.tipo && out.documento.tipo !== 'fattura' ? ' · ' + out.documento.tipo.replace('_', ' ') : '';
  segnaFatture_(b, cosa, tin, tout, modo === 'riordino' ? 'ok · ' + out.proposte.length + ' proposte' : 'ok · ' + out.righe.length + (out.righe.length === 1 ? ' riga' : ' righe') + (modo === 'pdf' ? ' dal PDF' : '') + tipo);
  if (memo) cacheScrivi_(memo, out);
  return merge({ok: true}, out);
}
// la cache di Google: sei ore al massimo, 100 KB per valore; se non c'è o non ci sta, si va avanti senza
function cacheLeggi_(k) { try { var v = CacheService.getScriptCache().get(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function cacheScrivi_(k, v) { try { CacheService.getScriptCache().put(k, JSON.stringify(v), 21600); } catch (e) { /* troppo grande: la prossima volta si richiede */ } }
function numF_(x) { var n = Number(x); return isFinite(n) ? n : 0; }
function nuovoF_(n) {
  n = n && typeof n === 'object' ? n : {};
  var one = function (v, ok, d) { return ok.indexOf(v) >= 0 ? v : d; };
  return {nome: String(n.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80), categoria: one(n.categoria, ['materia', 'rivendita', 'imballaggio'], 'materia'), unita: one(n.unita, ['kg', 'l', 'pz'], 'kg'),
    confQta: numF_(n.confQta) > 0 ? Math.round(numF_(n.confQta) * 1e6) / 1e6 : 0, confUnita: one(n.confUnita, ['kg', 'g', 'l', 'ml', 'pz'], 'pz'),
    conservazione: one(n.conservazione, ['ambiente', 'frigo', 'freezer'], 'ambiente'), allergeni: alg(n.allergeni)};
}
function pulisciFatture_(d, ids, modo, righe, conTesto) {
  var doc = d.documento && typeof d.documento === 'object' ? d.documento : {}, presi = {}, out = [];
  (Array.isArray(d.righe) ? d.righe : []).slice(0, 300).forEach(function (x) {
    if (!x || typeof x !== 'object') return;
    var i = Math.round(numF_(x.i));
    if (modo === 'righe') { if (presi[i] || !righe.some(function (r) { return r && Math.round(numF_(r.i)) === i; })) return; presi[i] = true; }
    var tipo = ['articolo', 'nuovo', 'non_merce'].indexOf(x.tipo) >= 0 ? x.tipo : 'nuovo', id = String(x.articolo || '');
    if (tipo === 'articolo' && !ids[id]) tipo = 'nuovo';   // un id che non c'è: meglio proporre un articolo nuovo
    var r = {tipo: tipo, articolo: tipo === 'articolo' ? id : '', nuovo: tipo === 'nuovo' ? nuovoF_(x.nuovo) : null, fattore: tipo === 'non_merce' ? 0 : Math.max(0, numF_(x.fattore)),
      lotto: String(x.lotto || '').trim().slice(0, 40), scadenza: dataVera(x.scadenza) ? String(x.scadenza) : '', nota: String(x.nota || '').replace(/\s+/g, ' ').trim().slice(0, 200), sicuro: x.sicuro === true};
    if (tipo === 'nuovo' && !r.nuovo.nome) r.nuovo.nome = String(x.descr || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (modo === 'pdf') { r.descr = String(x.descr || '').replace(/\s+/g, ' ').trim().slice(0, 200); r.codice = String(x.codice || '').trim().slice(0, 40); r.qta = numF_(x.qta); r.um = String(x.um || '').trim().slice(0, 10); r.prezzo = numF_(x.prezzo); r.totale = numF_(x.totale); }
    else r.i = i;
    out.push(r);
  });
  var documento = {merce: doc.merce !== false, nota: String(doc.nota || '').replace(/\s+/g, ' ').trim().slice(0, 300)};
  if (modo === 'pdf') { documento.numero = String(doc.numero || '').trim().slice(0, 40); documento.data = dataVera(doc.data) ? String(doc.data) : ''; documento.fornitore = String(doc.fornitore || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    documento.piva = String(doc.piva || '').replace(/\D/g, '').slice(0, 16); documento.imponibile = numF_(doc.imponibile); documento.totale = numF_(doc.totale); }
  if (conTesto) {
    documento.tipo = TIPI_DOC.indexOf(doc.tipo) >= 0 ? doc.tipo : '';
    documento.numero = String(doc.numero || '').trim().slice(0, 40); documento.data = dataVera(doc.data) ? String(doc.data) : '';
    if (documento.tipo && documento.tipo !== 'fattura' && documento.tipo !== 'nota_credito') out = [];   // non è una fattura: le righe non servono
  }
  return {documento: documento, righe: out};
}
function pulisciRiordino_(d, ids) {
  var out = [], tolti = {};
  (Array.isArray(d.proposte) ? d.proposte : []).slice(0, 80).forEach(function (x) {
    if (!x || typeof x !== 'object' || !ids[String(x.id)] || tolti[String(x.id)]) return;
    var id = String(x.id), a = ids[id], motivo = String(x.motivo || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (x.tipo === 'unisci') {
      var dove = String(x['in'] || ''), b = ids[dove];
      if (!b || dove === id || tolti[dove] || String(a.unita) !== String(b.unita)) return;   // solo fra articoli con la stessa unità
      tolti[id] = true; out.push({tipo: 'unisci', id: id, 'in': dove, motivo: motivo}); return;
    }
    if (x.tipo !== 'modifica') return;
    var campi = nuovoF_(x.campi), cambia = (Array.isArray(x.cambia) ? x.cambia : []).filter(function (k, i, z) { return ['nome', 'categoria', 'unita', 'confezione', 'conservazione', 'allergeni'].indexOf(k) >= 0 && z.indexOf(k) === i; });
    if (a.bloccato) cambia = cambia.filter(function (k) { return k !== 'unita'; });   // con lotti o ricette l'unità non si cambia
    if (cambia.indexOf('nome') >= 0 && !campi.nome) cambia = cambia.filter(function (k) { return k !== 'nome'; });
    if (!cambia.length) return;
    out.push({tipo: 'modifica', id: id, cambia: cambia, campi: campi, motivo: motivo});
  });
  return out;
}
function usoFatture_(c) {   // controlli delle fatture e riordini del bar nel mese in corso, con il loro costo
  var x; try { x = JSON.parse(PropertiesService.getScriptProperties().getProperty('fatt|' + c) || '{}') || {}; } catch (e) { x = {}; }
  return x.mese === mese() ? {n: Number(x.n) || 0, costo: Number(x.costo) || 0} : {n: 0, costo: 0};
}
function contaFatture_(b, costo) {   // come contaAiuto_: il costo va anche nel mese del bar e nei totali; il tetto delle foto non si tocca
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var pr = PropertiesService.getScriptProperties(), m = mese(), u = usoFatture_(b.codice), co = Number(costo) || 0;
    u.n += 1; u.costo = tondo_(u.costo + co);
    pr.setProperty('fatt|' + b.codice, JSON.stringify({mese: m, n: u.n, costo: u.costo}));
    var f = usoRec_(pr, b.codice); pr.setProperty('uso|' + b.codice, JSON.stringify({mese: m, n: f.n, costo: tondo_(f.costo + co)}));
    var tot = mesiRec_(pr), t = tot[m] || {f: 0, c: 0, l: 0};
    t.c = tondo_(t.c + co); t.fz = (t.fz || 0) + 1; t.fzc = tondo_((t.fzc || 0) + co); tot[m] = t;
    pr.setProperty('MESI', JSON.stringify(tot));
    return u.n;
  } finally { lock.releaseLock(); }
}
function segnaFatture_(b, cosa, tin, tout, esito) {
  foglio(FOGLIO_LETTURE, TESTA_LETTURE).appendRow([new Date(), cella_(b.nome), b.codice, cosa, 0, tin, tout, costo_(tin, tout), cella_(String(esito).slice(0, 300))]);
}

function richiesta(p, cosa) {
  if (cosa === 'chiusura') {   // i reparti che il bar usa già: se ci sono anche in questa chiusura, Claude scrive gli stessi nomi
    var rep = (Array.isArray(p.reparti) ? p.reparti : []).map(function (x) { return String(x || '').replace(/\s+/g, ' ').trim().slice(0, 40); }).filter(Boolean).slice(0, 12);
    return 'Chiusura di cassa del bar.' + (rep.length ? ' I reparti che il bar usa di solito: ' + rep.join(', ') + '. Se nella chiusura ci sono, scrivili con questi nomi.' : '');
  }
  var art = String(p.articolo || '').replace(/\s+/g, ' ').trim().slice(0, 80), forn = String(p.fornitore || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return (art ? 'Etichetta che dovrebbe essere di «' + art + '»' + (forn ? ', comprato da ' + forn : '') + '. ' : '') +
    (cosa === 'articolo' ? 'Compila tutti i campi, compresi ingredienti, allergeni, tracce e conservazione.'
      : 'Servono soprattutto lotto e scadenza: lascia vuoti ingredienti, allergeni, tracce e conservazione.');
}

/* ---------- Claude ---------- */
var ISTRUZIONI = [
  'Leggi le foto dell’etichetta di un prodotto alimentare comprato da un bar (anche il retro e i timbri) e compila i campi.',
  'Scrivi solo quello che vedi nelle foto. Se un dato non c’è, lascialo vuoto (testo vuoto, 0 o elenco vuoto). Se lo leggi ma non sei sicuro di ogni carattere, scrivilo e metti il campo anche in «dubbi».',
  'lotto: il codice del lotto come stampato, senza la parola «Lotto» o «Lot» e senza la lettera L staccata davanti (L 23145 diventa 23145; L23145 resta L23145). Non confonderlo con codici articolo, codici a barre, orari o date.',
  'scadenza: la data di «da consumarsi entro» o «da consumarsi preferibilmente entro» (anche TMC, best before, exp), nel formato AAAA-MM-GG. Le date stampate sono di solito giorno/mese/anno. Se ci sono solo mese e anno, usa l’ultimo giorno del mese.',
  'tipoScadenza: «entro» per «da consumarsi entro», «preferibilmente» per «da consumarsi preferibilmente entro» o TMC, «non indicato» se non si capisce.',
  'confezionamento: la data di confezionamento o di produzione, se è stampata, nel formato AAAA-MM-GG.',
  'ean: solo le cifre sotto il codice a barre (8, 12, 13 o 14 cifre).',
  'quantita e unita: il contenuto netto della confezione: 25 kg diventa 25 e kg, 500 g diventa 0,5 e kg, 1 L diventa 1 e l; per prodotti a pezzi usa pz.',
  'ingredienti, allergeni, tracce, conservazione: compilali solo se la richiesta lo dice. Gli allergeni sono quelli evidenziati fra gli ingredienti (grassetto o maiuscolo); le tracce sono quelle di «può contenere».',
  'leggibile: false se nelle foto non c’è l’etichetta di un prodotto alimentare o è del tutto illeggibile.'
].join('\n');
var SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['leggibile', 'prodotto', 'marca', 'ean', 'lotto', 'scadenza', 'tipoScadenza', 'confezionamento', 'quantita', 'unita', 'ingredienti', 'allergeni', 'tracce', 'conservazione', 'dubbi'],
  properties: {
    leggibile: {type: 'boolean'},
    prodotto: {type: 'string', description: 'nome del prodotto come scritto in etichetta'},
    marca: {type: 'string'},
    ean: {type: 'string', description: 'solo cifre'},
    lotto: {type: 'string'},
    scadenza: {type: 'string', description: 'AAAA-MM-GG oppure vuoto'},
    tipoScadenza: {type: 'string', enum: ['entro', 'preferibilmente', 'non indicato']},
    confezionamento: {type: 'string', description: 'AAAA-MM-GG oppure vuoto'},
    quantita: {type: 'number'},
    unita: {type: 'string', enum: ['kg', 'l', 'pz', 'non indicata']},
    ingredienti: {type: 'string'},
    allergeni: {type: 'array', items: {type: 'string', enum: ALLERGENI}},
    tracce: {type: 'array', items: {type: 'string', enum: ALLERGENI}},
    conservazione: {type: 'string'},
    dubbi: {type: 'array', items: {type: 'string', enum: CAMPI_DUBBI}}
  }
};
/* la chiusura di cassa: lo scontrino di fine giornata del registratore telematico (Prima nota del bar, dalla versione 13).
   Conta come una foto, come le etichette. Il bar controlla e salva nell'app. */
var CAMPI_DUBBI_CHIUSURA = ['data', 'totale', 'contanti', 'elettronico', 'nonRiscosso', 'reparti', 'aliquote', 'documenti'];
var ISTRUZIONI_CHIUSURA = [
  'Leggi la foto della chiusura giornaliera del registratore telematico di un bar (scontrino di chiusura, chiusura fiscale, rapporto Z, azzeramento) e compila i campi.',
  'Scrivi solo quello che vedi nella foto. Se un dato non c’è, lascialo vuoto o a 0. Se lo leggi ma non sei sicuro di ogni cifra, scrivilo e metti il campo anche in «dubbi».',
  'Importi in euro come numeri, con il punto per i decimali: 1.358,50 diventa 1358.5.',
  'totale: l’incasso della giornata IVA compresa (totale giornaliero, totale complessivo, totale corrispettivi del giorno), al netto di resi e annulli se la chiusura li toglie già. Non usare i totali progressivi o cumulativi (dalla messa in servizio, dall’inizio dell’anno).',
  'contanti: il pagato in contanti. elettronico: carte, bancomat, POS e altri pagamenti elettronici. nonRiscosso: il corrispettivo non riscosso (buoni pasto, ticket, crediti), se c’è.',
  'reparti: i totali per reparto, solo se stampati, con il nome del reparto con l’iniziale maiuscola e il resto minuscolo (BAR CAFFETTERIA diventa Bar caffetteria). Non inventarli e non metterci le aliquote.',
  'aliquote: il riepilogo IVA stampato, una voce per aliquota: aliquota (per esempio 10 o 22; 0 per le operazioni senza IVA), imponibile e imposta.',
  'documenti: quanti documenti commerciali (scontrini) sono stati emessi nella giornata, se stampato.',
  'data: la data della chiusura nel formato AAAA-MM-GG; sulle chiusure è di solito giorno/mese/anno.',
  'nota: una frase breve solo se c’è qualcosa da sapere (resi, annulli, una chiusura di più giorni, la foto tagliata); altrimenti vuoto.',
  'leggibile: false se nella foto non c’è una chiusura di cassa o è del tutto illeggibile.'
].join('\n');
var SCHEMA_CHIUSURA = {
  type: 'object', additionalProperties: false,
  required: ['leggibile', 'data', 'totale', 'contanti', 'elettronico', 'nonRiscosso', 'documenti', 'reparti', 'aliquote', 'nota', 'dubbi'],
  properties: {
    leggibile: {type: 'boolean'},
    data: {type: 'string', description: 'AAAA-MM-GG oppure vuoto'},
    totale: {type: 'number', description: 'euro, IVA compresa; 0 se non c’è'},
    contanti: {type: 'number'}, elettronico: {type: 'number'}, nonRiscosso: {type: 'number'},
    documenti: {type: 'number', description: 'numero di scontrini della giornata; 0 se non c’è'},
    reparti: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['nome', 'importo'], properties: {nome: {type: 'string'}, importo: {type: 'number'}}}},
    aliquote: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['aliquota', 'imponibile', 'imposta'], properties: {aliquota: {type: 'number'}, imponibile: {type: 'number'}, imposta: {type: 'number'}}}},
    nota: {type: 'string'},
    dubbi: {type: 'array', items: {type: 'string', enum: CAMPI_DUBBI_CHIUSURA}}
  }
};
function pulisciChiusura_(d) {
  var dubbi = [], dub = function (k) { if (dubbi.indexOf(k) < 0) dubbi.push(k); };
  (Array.isArray(d.dubbi) ? d.dubbi : []).forEach(function (x) { x = String(x); if (CAMPI_DUBBI_CHIUSURA.indexOf(x) >= 0) dub(x); });
  var s = function (x, n) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n); };
  var eur = function (x) { var n = Number(x); return isFinite(n) && n > 0 && n < 1e6 ? Math.round(n * 100) / 100 : 0; };
  var data = s(d.data, 20); if (data && !dataVera(data)) { dub('data'); data = ''; }
  var visti = {}, reparti = (Array.isArray(d.reparti) ? d.reparti : []).map(function (x) { return {nome: s(x && x.nome, 40), importo: eur(x && x.importo)}; })
    .filter(function (x) { var k = x.nome.toLowerCase(); if (!x.nome || !(x.importo > 0) || visti[k]) return false; visti[k] = 1; return true; }).slice(0, 20);
  var aliquote = (Array.isArray(d.aliquote) ? d.aliquote : []).map(function (x) { var a = Number(x && x.aliquota); return {aliquota: isFinite(a) && a >= 0 && a <= 30 ? Math.round(a * 100) / 100 : 0, imponibile: eur(x && x.imponibile), imposta: eur(x && x.imposta)}; })
    .filter(function (x) { return x.imponibile > 0; }).slice(0, 8);
  var n = Number(d.documenti), tot = eur(d.totale);
  if (Number(d.totale) >= 1e6) dub('totale');
  return {leggibile: d.leggibile !== false, data: data, totale: tot, contanti: eur(d.contanti), elettronico: eur(d.elettronico), nonRiscosso: eur(d.nonRiscosso),
    documenti: isFinite(n) && n > 0 && n < 100000 ? Math.round(n) : 0, reparti: reparti, aliquote: aliquote, nota: s(d.nota, 240), dubbi: dubbi};
}
function chiama(body, kk) {   // kk: una chiave da provare prima di salvarla; senza, quella salvata
  var k = kk || chiave();
  if (!k) return {ok: false, errore: 'chiave_api', messaggio: 'chiave API non impostata'};
  var res;
  try {
    res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: {'x-api-key': k, 'anthropic-version': '2023-06-01'}, payload: JSON.stringify(body)});
  } catch (err) { return {ok: false, errore: 'occupato', messaggio: String((err && err.message) || err).slice(0, 200)}; }
  var code = res.getResponseCode(), txt = res.getContentText(), j = null;
  try { j = JSON.parse(txt); } catch (err) { j = null; }
  if (code === 200 && j) return {ok: true, j: j};
  var msg = String((j && j.error && j.error.message) || txt || '').replace(/\s+/g, ' ').slice(0, 300);
  var errore = code === 401 || code === 403 ? 'chiave_api'
    : /credit balance|billing/i.test(msg) ? 'crediti'
    : code === 429 || code === 529 || code >= 500 ? 'occupato'
    : code === 413 || /image/i.test(msg) ? 'foto' : 'claude';
  return {ok: false, errore: errore, messaggio: code + ' ' + msg};
}

/* ---------- pulizia di quello che torna ---------- */
function pulisci(d, cosa) {
  var dubbi = [];
  var dub = function (k) { if (dubbi.indexOf(k) < 0) dubbi.push(k); };
  (Array.isArray(d.dubbi) ? d.dubbi : []).forEach(function (x) { x = String(x).toLowerCase(); if (CAMPI_DUBBI.indexOf(x) >= 0) dub(x); });
  var s = function (x, n) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n); };
  var data = function (x, k) { var v = s(x, 20); if (!v) return ''; if (!dataVera(v)) { dub(k); return ''; } return v; };
  var ean = s(d.ean, 40).replace(/\D/g, '');
  if (ean && !gtin(ean)) { dub('ean'); ean = ''; }
  var tipo = String(d.tipoScadenza || '').toLowerCase(), u = String(d.unita || '').toLowerCase(), q = Number(d.quantita);
  var al = alg(d.allergeni), tr = alg(d.tracce).filter(function (x) { return al.indexOf(x) < 0; }), art = cosa === 'articolo';
  return {
    leggibile: d.leggibile !== false,
    prodotto: s(d.prodotto, 120), marca: s(d.marca, 60), ean: ean,
    lotto: s(d.lotto, 40).replace(/^(lotto|lot|l\.|l(?=\s))\s*[:.]?\s*/i, ''),
    scadenza: data(d.scadenza, 'scadenza'),
    tipoScadenza: tipo === 'entro' || tipo === 'preferibilmente' ? tipo : '',
    confezionamento: data(d.confezionamento, 'confezionamento'),
    quantita: q > 0 && q < 100000 ? Math.round(q * 1000) / 1000 : 0,
    unita: ['kg', 'l', 'pz'].indexOf(u) >= 0 ? u : '',
    ingredienti: art ? s(d.ingredienti, 2000) : '', allergeni: art ? al : [], tracce: art ? tr : [], conservazione: art ? s(d.conservazione, 200) : '',
    dubbi: dubbi
  };
}
function dataVera(v) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return false;
  var y = +m[1], mo = +m[2], g = +m[3], dt = new Date(Date.UTC(y, mo - 1, g));
  return y >= 2000 && y <= 2100 && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === g;
}
function gtin(c) {   // cifra di controllo di EAN-8, UPC-A, EAN-13 e GTIN-14
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(c)) return false;
  var t = 0;
  for (var i = 0; i < c.length - 1; i++) t += +c[c.length - 2 - i] * (i % 2 === 0 ? 3 : 1);
  return (10 - t % 10) % 10 === +c[c.length - 1];
}
function alg(a) { var r = []; (Array.isArray(a) ? a : []).forEach(function (x) { x = String(x).toLowerCase(); if (ALLERGENI.indexOf(x) >= 0 && r.indexOf(x) < 0) r.push(x); }); return r; }

/* ---------- bar, conteggi e registro ---------- */
// il cliente dal codice; prodotto: l'app che chiede (vuoto: Hestia). Un codice di un'altra app: {errore: 'app'}
function trovaBar(codice, prodotto) {
  var c = codiceValido_(codice);
  if (!c) return {errore: 'codice'};
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FOGLIO_BAR);
  if (!sh) return {errore: 'codice'};
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][1] || '').trim().toUpperCase() !== c) continue;
    var b = barDaRiga_(v[i], i);
    if (b.prodotto !== prodotto_(prodotto)) return {errore: 'app', prodotto: b.prodotto};
    b.nome = b.nome || (b.prodotto === 'baristaflow' ? 'Bar' : 'Cliente'); b.tetto = b.tetto || imp_().tetto; b.usate = usate(c);
    b.abb = abbonamento_(b, pagatoFino_(c), oggi_());
    return b;
  }
  return {errore: 'codice'};
}
// all'app: l'errore, e per un codice di un'altra app quale (il nome, da dire al cliente)
function erroreBar_(b) { return b.errore === 'app' ? {ok: false, errore: 'app', prodotto: b.prodotto, app: PRODOTTI[b.prodotto].nome} : {ok: false, errore: b.errore}; }
function barDaRiga_(r, i) {
  var g = function (k) { var x = r[COL[k]]; return x == null ? '' : x; }, s = function (k) { return String(g(k)).replace(/^'/, '').trim(); };
  var t = Number(g('tetto')), u = g('ultima'), piano = s('piano').toLowerCase(), canone = euro_(g('canone'));
  return {riga: i + 1, nome: s('nome'), codice: s('codice').toUpperCase(), modo: modo_(g('servizio')), tetto: t > 0 ? Math.floor(t) : null,
    ultima: u && typeof u.getTime === 'function' ? u.getTime() : null, note: s('note'),
    ragione: s('ragione'), piva: s('piva'), referente: s('referente'), telefono: s('telefono'), email: s('email'), indirizzo: s('indirizzo'),
    piano: PIANI[piano] ? piano : '', canone: canone > 0 ? canone : 0, inizio: iso_(g('inizio')), prova: iso_(g('prova')), assistente: assistenteSi_(g('assistente')),
    dalBar: dalBar_(g('dalbar')), prodotto: prodotto_(g('prodotto'))};
}
// la colonna «Assistente»: «no» per i bar con il solo gestionale; vuota nei bar di prima, che l'assistente l'avevano già
function assistenteSi_(x) { return !/^(no|n|0|falso|false|senza)$/.test(String(x == null ? '' : x).trim().toLowerCase()) && x !== false; }
function modo_(x) {   // la scelta a mano della colonna «Servizio»; il «sì» dei bar di prima vuol dire automatico
  var s = String(x == null ? '' : x).trim().toLowerCase();
  if (x === false || /^(no|n|0|falso|false|sospeso)$/.test(s)) return 'sospeso';
  return s === 'limitato' || s === 'attivo' ? s : 'automatico';
}
function mese() { return oggi_().slice(0, 7); }
function oggi_() { return Utilities.formatDate(new Date(), FUSO, 'yyyy-MM-dd'); }
function usoRec_(pr, c) {   // foto e costo del bar nel mese in corso
  var x; try { x = JSON.parse(pr.getProperty('uso|' + c) || '{}') || {}; } catch (e) { x = {}; }
  return x.mese === mese() ? {n: Number(x.n) || 0, costo: Number(x.costo) || 0} : {n: 0, costo: 0};
}
function usoDi(pr, c) { return usoRec_(pr, c).n; }
function usate(c) { return usoDi(PropertiesService.getScriptProperties(), c); }
function conta(b, n, costo) {   // una chiave per bar, che riparte da zero il mese dopo, più i totali di ogni mese
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var pr = PropertiesService.getScriptProperties(), m = mese(), u = usoRec_(pr, b.codice), co = Number(costo) || 0;
    u.n += n; u.costo = tondo_(u.costo + co);
    pr.setProperty('uso|' + b.codice, JSON.stringify({mese: m, n: u.n, costo: u.costo}));
    var tot = mesiRec_(pr), t = tot[m] || {f: 0, c: 0, l: 0};
    t.f += n; t.c = tondo_(t.c + co); t.l += 1; tot[m] = t;
    var ks = Object.keys(tot).sort(); while (ks.length > 24) delete tot[ks.shift()];
    pr.setProperty('MESI', JSON.stringify(tot));
    // la riga si cerca di nuovo: nel frattempo dal pannello o dal foglio si può aver tolto un bar
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FOGLIO_BAR), riga = sh ? rigaDi_(sh, b.codice) : 0;
    if (riga) sh.getRange(riga, 5, 1, 2).setValues([[u.n, new Date()]]);
    return u.n;
  } finally { lock.releaseLock(); }
}
function segna(b, cosa, n, tin, tout, esito) {
  foglio(FOGLIO_LETTURE, TESTA_LETTURE).appendRow([new Date(), cella_(b.nome), b.codice, cosa === 'articolo' ? 'nuovo articolo' : cosa === 'chiusura' ? 'chiusura di cassa' : 'lotto e scadenza', n, tin, tout, costo_(tin, tout), cella_(String(esito).slice(0, 300))]);
}
function costo_(tin, tout) { var c = imp_(); return Math.round((tin * c.prezzoEntrata + tout * c.prezzoUscita) * piuSicurezza_(c) / 1e6 * 1e5) / 1e5; }
function piuSicurezza_(c) { var s = Number(c.sicurezza); return 1 + (s >= 0 && s <= 100 ? s : SICUREZZA) / 100; }   // il margine di sicurezza sul costo stimato
function tondo_(x) { return Math.round(x * 1e6) / 1e6; }
function foglio(nome, testa) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(nome);
  if (!sh) sh = ss.insertSheet(nome);
  if (sh.getLastRow() === 0) { sh.appendRow(testa); sh.setFrozenRows(1); }
  return sh;
}
function chiave() { return PropertiesService.getScriptProperties().getProperty('CHIAVE_API') || ''; }
function nuovoCodice(sigla) {   // BF-7KQ3-M9XT per Hestia, AT-… per Atlas
  var A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + ':' + Date.now()), c = (sigla || 'BF') + '-';
  for (var i = 0; i < 8; i++) { c += A[(b[i] + 256) % A.length]; if (i === 3) c += '-'; }
  return c;
}
var _imp = null;   // le impostazioni lette una volta per richiesta
function imp_() {
  if (_imp) return _imp;
  var x; try { x = JSON.parse(PropertiesService.getScriptProperties().getProperty('IMPOSTAZIONI') || '{}') || {}; } catch (e) { x = {}; }
  var r = {};
  for (var k in PREDEFINITE) r[k] = x[k] != null && x[k] !== '' ? x[k] : PREDEFINITE[k];
  return (_imp = r);
}

/* ---------- abbonamenti ---------- */
// Si paga in anticipo: ogni pagamento copre fino a un giorno («Copre fino al»). Senza pagamenti l'abbonamento è coperto
// fino al giorno prima dell'inizio, o fino a «Gratis fino al» se c'è un periodo di prova. Il canone successivo va pagato
// entro il giorno dopo l'ultimo coperto; da lì si contano i giorni di ritardo: prima un promemoria, poi limitato (niente
// lettura con Claude né fatture dalla posta), poi sospeso (sola lettura).
function abbonamento_(b, pagato, oggi) {
  var c = imp_(), r = {stato: 'attivo', fase: 'libero', coperto: '', entro: '', giorni: 0, prossimo: null, modo: b.modo};
  if (b.piano && b.canone > 0) {
    var cop = [pagato, b.prova].filter(Boolean).sort().pop() || (b.inizio ? piuGiorni_(b.inizio, -1) : '');
    r.primo = !pagato && !b.prova;   // non ha ancora pagato niente: il primo canone si paga all'inizio
    r.gratis = !!b.prova && !(pagato >= b.prova);   // la copertura viene dalla prova gratuita
    if (!cop) r.fase = 'regola';   // piano senza inizio né pagamenti: non c'è ancora niente da chiedere
    else {
      var entro = piuGiorni_(cop, 1), d = giorni_(entro, oggi);   // giorni di ritardo: 0 si paga oggi, 1 andava pagato ieri
      r.coperto = cop; r.entro = entro; r.giorni = d;
      if (d <= 0) { r.fase = -d <= c.preavviso ? 'scadenza' : 'regola'; r.prossimo = {fase: 'ritardo', data: piuGiorni_(entro, 1)}; }
      else if (c.sospendiDopo > 0 && d > c.sospendiDopo) { r.fase = 'sospeso'; r.stato = 'sospeso'; }
      else if (c.limitaDopo > 0 && d > c.limitaDopo) {
        r.fase = 'limitato'; r.stato = 'limitato';
        if (c.sospendiDopo > 0) r.prossimo = {fase: 'sospeso', data: piuGiorni_(entro, c.sospendiDopo + 1)};
      } else {
        r.fase = 'ritardo';
        if (c.limitaDopo > 0) r.prossimo = {fase: 'limitato', data: piuGiorni_(entro, c.limitaDopo + 1)};
        else if (c.sospendiDopo > 0) r.prossimo = {fase: 'sospeso', data: piuGiorni_(entro, c.sospendiDopo + 1)};
      }
    }
  }
  if (b.modo !== 'automatico') { r.stato = b.modo; if (b.modo !== 'attivo') r.prossimo = null; }   // scelto a mano: vale su tutto
  return r;
}
function perIlBar_(a) { return {stato: a.stato, fase: a.fase, coperto: a.coperto, entro: a.entro, giorni: a.giorni, prossimo: a.prossimo, primo: !!a.primo, gratis: !!a.gratis, manuale: a.modo !== 'automatico'}; }
// alle altre app anche il giorno in cui, senza pagamento, l'app andrà in sola lettura: in Atlas limitato vuol dire solo un
// avviso rosso, e il promemoria dice da subito quando si ferma davvero
function perAltraApp_(a) {
  var r = perIlBar_(a), c = imp_();
  r.sola = a.modo === 'automatico' && a.entro && a.fase !== 'sospeso' && c.sospendiDopo > 0 ? piuGiorni_(a.entro, c.sospendiDopo + 1) : '';
  return r;
}
function prossimoFino_(b, cop) {   // fin dove arriva il prossimo canone
  var da = cop ? piuGiorni_(cop, 1) : (b.inizio || oggi_());
  return piuGiorni_(piuMesi_(da, PIANI[b.piano] || 1), -1);
}
function visto_(c, app) {   // quando il bar si è fatto vivo e con quale versione dell'app: una scrittura ogni dieci minuti al massimo
  try {
    var pr = PropertiesService.getScriptProperties(), k = 'visto|' + c, v = String(app || '').replace(/[^\w.-]/g, '').slice(0, 24), x = vistoRec_(pr, c) || {};
    if (Date.now() - (x.t || 0) < 10 * 60000 && (!v || x.v === v)) return;
    pr.setProperty(k, JSON.stringify({t: Date.now(), v: v || x.v || ''}));
  } catch (e) { /* non è importante */ }
}
function vistoRec_(pr, c) { try { return JSON.parse(pr.getProperty('visto|' + c) || 'null'); } catch (e) { return null; } }
function avvisiPer_(b) {   // quelli per lui, e quelli per tutti i clienti della sua app (o di tutte le app)
  var o = oggi_();
  return avvisi_().filter(function (x) { return (x.a === b.codice || (x.a === 'tutti' && (x.app === 'tutte' || x.app === b.prodotto))) && (!x.dal || x.dal <= o) && (!x.al || x.al >= o); })
    .slice(0, 5).map(function (x) { return {id: x.id, testo: x.testo, importante: x.importante}; });
}

/* date AAAA-MM-GG: si contano a giorni interi, senza ore né fusi orari */
function iso_(v) {   // una data del foglio come AAAA-MM-GG; vuoto se non c'è o non è una data
  if (v && typeof v.getTime === 'function') return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, fusoFoglio_(), 'yyyy-MM-dd');
  var s = String(v == null ? '' : v).trim().replace(/^'/, '');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && dataVera(s) ? s : '';
}
function fusoFoglio_() { try { return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone() || FUSO; } catch (e) { return FUSO; } }
function utc_(s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); }
function giorni_(a, b) { return Math.round((utc_(b) - utc_(a)) / 864e5); }
function piuGiorni_(s, n) { return new Date(utc_(s) + n * 864e5).toISOString().slice(0, 10); }
function piuMesi_(s, n) {   // lo stesso giorno n mesi dopo; il 31 diventa l'ultimo del mese
  var y = +s.slice(0, 4), m = +s.slice(5, 7) - 1 + n, d = +s.slice(8, 10), fine = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, fine))).toISOString().slice(0, 10);
}

/* ---------- il pannello ---------- */
// Si apre solo al proprietario: con «Esegui come: Io» Google rivela chi apre la pagina soltanto quando è chi ha
// pubblicato il ponte; per tutti gli altri l'indirizzo è vuoto.
function proprietario_() {
  try {
    var a = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
    var e = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
    return !!a && a === e;
  } catch (err) { return false; }
}
function paginaPannello_() {
  var st = null, errore = '';
  try { st = stato_(); } catch (err) { errore = String((err && err.message) || err); }   // la pagina allora mostra l'errore
  var js = function (x) { return JSON.stringify(x).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'); };
  var dati = js(st), err = js(errore);
  return HtmlService.createHtmlOutput(PANNELLO.replace('/*STATO*/null', function () { return dati; }).replace("/*ERRORE*/''", function () { return err; })
      .replace('/*GOOGLE*/false', 'true').replace('/*PONTE*/0', String(VERSIONE)))
    .setTitle('Cosmos')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}
// Le porte del pannello sono due, con le stesse azioni: la pagina su Google chiama google.script.run.pannello(azione, dati)
// e vale solo per il proprietario; l'app sul telefono manda lo stesso con la chiave del suo dispositivo (pannelloApp_).
function pannello(azione, dati) {
  var n = nuovaPonte_(); if (n) return n.pannello(azione, dati);
  if (!proprietario_()) throw new Error('Il pannello si apre solo con l’account Google che ha pubblicato il ponte.');
  return azione_(azione, dati);
}
function azione_(azione, dati) {
  var d = dati && typeof dati === 'object' ? dati : {};
  switch (String(azione)) {
    case 'stato': return {ok: true, stato: stato_()};
    case 'chiave': return salvaChiave_(d);
    case 'prova': return provaChiave_();
    case 'impostazioni': return salvaImpostazioni_(d);
    case 'aggiungi': return aggiungiBar_(d);
    case 'cliente': return salvaCliente_(d);
    case 'servizio': return salvaServizio_(d);
    case 'codice': return cambiaCodice_(d);
    case 'elimina': return eliminaBar_(d);
    case 'pagamento': return salvaPagamento_(d);
    case 'togli-pagamento': return togli_(FOGLIO_PAGAMENTI, d.id);
    case 'intervento': return salvaIntervento_(d);
    case 'togli-intervento': return togli_(FOGLIO_INTERVENTI, d.id);
    case 'avviso': return salvaAvviso_(d);
    case 'togli-avviso': return togli_(FOGLIO_AVVISI, d.id);
    case 'letture': var lc = codiceValido_(d.codice); return {ok: true, letture: ultimeLetture_(lc, 25, 'foto'), uso: lc ? usoRec_(PropertiesService.getScriptProperties(), lc) : null, aiuto: lc ? usoAiuto_(lc) : null, fatture: lc ? usoFatture_(lc) : null};
    case 'riepilogo': return provaRiepilogo_();
    case 'abbina': return nuovoAbbinamento_();
    case 'dispositivi': return {ok: true, dispositivi: elencoDispositivi_(PropertiesService.getScriptProperties())};   // mentre il codice è a schermo
    case 'scollega': return scollegaDispositivo_(d.id);
    case 'aggiorna-ponte': return aggiornaPonte_();
    case 'tieni-dal-bar': return tieniDalBar_(d);
    case 'email-attivazione': return mandaAttivazione_(d);
    case 'assistente': return assistenteConsole_(d);
    case 'sviluppo': return salvaSviluppo_(d);
  }
  throw new Error('Azione sconosciuta: ' + azione);
}

function stato_() {
  prepara_();
  var pr = PropertiesService.getScriptProperties(), k = chiave(), o = oggi_(), pag = pagamenti_();
  var ag = aggPonte_();
  return {
    versione: VERSIONE, installata: installataPonte_().versione, base: installataPonte_().base,
    aggiornamento: ag ? {v: ag.v, t: ag.t, rotto: ag.rotto || ''} : null,
    account: String(Session.getEffectiveUser().getEmail() || ''),
    chiave: {impostata: !!k, fine: k ? k.slice(-4) : ''},
    imp: imp_(), predefinite: PREDEFINITE, oggi: o, mese: o.slice(0, 7),
    bar: elencoBar_().map(function (b) {
      var u = usoRec_(pr, b.codice);
      b.usate = u.n; b.costo = u.costo; b.aiuto = usoAiuto_(b.codice); b.fatture = usoFatture_(b.codice); b.abb = abbonamento_(b, pagatoFino_(b.codice, pag), o); b.visto = vistoRec_(pr, b.codice);
      b.mail = mailRec_(pr, b.codice);   // l'email di attivazione: a chi e quando (dalla versione 19)
      b.prossimo = b.piano && b.canone > 0 ? {importo: b.canone, fino: prossimoFino_(b, b.abb.coperto)} : null;   // il canone da registrare
      delete b.riga; return b;
    }),
    pagamenti: pag.map(senzaRiga_), interventi: interventi_().map(senzaRiga_), avvisi: avvisi_().map(senzaRiga_),
    mesi: mesi_(pr), letture: ultimeLetture_('', 30, 'foto'), domande: ultimeLetture_('', 30, 'assistente'), fatture: ultimeLetture_('', 30, 'fatture'), tettoAiuto: tettoAiuto_(), tettoSoloAiuto: tettoSoloAiuto_(), riepilogo: orologio_() ? 'attivo' : '',
    app: APP, dispositivi: elencoDispositivi_(pr), prodotti: PRODOTTI, console: usoConsole_(),
    sviluppo: {codice: codiceSviluppo_(), uso: usoSviluppo_()}   // il codice sviluppatore (dalla versione 22)
  };
}
// i fogli che mancano si creano; il foglio «Bar» dei primi ponti prende le colonne nuove (la terza diventa «Servizio»)
// (dalla versione 17 anche la colonna «App» del foglio «Bar» e di quello «Avvisi»: vuota vuol dire Hestia)
function prepara_() {
  var sh = foglio(FOGLIO_BAR, TESTA_BAR), n = TESTA_BAR.length, testa = sh.getRange(1, 1, 1, n).getValues()[0];
  if (String(testa[n - 1]) !== TESTA_BAR[n - 1] || String(testa[2]) !== TESTA_BAR[2]) sh.getRange(1, 1, 1, n).setValues([TESTA_BAR]);
  foglio(FOGLIO_LETTURE, TESTA_LETTURE); foglio(FOGLIO_PAGAMENTI, TESTA_PAGAMENTI); foglio(FOGLIO_INTERVENTI, TESTA_INTERVENTI);
  var av = foglio(FOGLIO_AVVISI, TESTA_AVVISI), na = TESTA_AVVISI.length;
  if (String(av.getRange(1, na, 1, 1).getValues()[0][0]) !== TESTA_AVVISI[na - 1]) av.getRange(1, 1, 1, na).setValues([TESTA_AVVISI]);
}

/* chiave API e impostazioni */
function salvaChiave_(d) {
  var k = String(d.chiave || '').replace(/\s+/g, '');
  if (!/^sk-ant-[\w-]{20,}$/.test(k)) return no_('Non sembra una chiave di Claude: comincia con sk-ant- e va copiata intera dalla Console.');
  var r = prova_(k, imp_().modello);   // prima la prova: una chiave che Claude rifiuta non si salva
  if (!r.ok && r.errore === 'chiave_api') return no_('Claude non accetta questa chiave (' + r.messaggio + '). Controlla di averla copiata intera.');
  PropertiesService.getScriptProperties().setProperty('CHIAVE_API', k);
  return {ok: true, prova: r, stato: stato_()};
}
function provaChiave_() {
  var k = chiave();
  if (!k) return no_('La chiave API non è ancora impostata.');
  return {ok: true, prova: prova_(k, imp_().modello), stato: stato_()};
}
function prova_(k, modello) {
  var r = chiama({model: modello, max_tokens: 64, thinking: {type: 'disabled'}, output_config: {effort: 'low'}, messages: [{role: 'user', content: 'Rispondi solo: ok'}]}, k);
  return r.ok ? {ok: true, modello: modello} : {ok: false, errore: r.errore, messaggio: r.messaggio || ''};
}
// si salva solo quello che arriva; il resto resta com'era
function salvaImpostazioni_(d) {
  var cur = imp_(), x = {}, k;
  for (k in PREDEFINITE) x[k] = cur[k];
  var intero = function (v, min, max) { var n = numero_(v); return n >= min && n <= max && n === Math.floor(n) ? n : null; };
  if (d.modello != null) { x.modello = String(d.modello).trim().toLowerCase(); if (!/^claude-[a-z0-9][a-z0-9.-]{1,60}$/.test(x.modello)) return no_('Il modello si scrive come claude-haiku-5-5.'); }
  if (d.impegno != null) { x.impegno = String(d.impegno); if (['low', 'medium', 'high'].indexOf(x.impegno) < 0) return no_('L’impegno è basso, medio o alto.'); }
  if (d.prezzoEntrata != null) x.prezzoEntrata = numero_(d.prezzoEntrata);
  if (d.prezzoUscita != null) x.prezzoUscita = numero_(d.prezzoUscita);
  if (!(x.prezzoEntrata >= 0 && x.prezzoEntrata <= 1000 && x.prezzoUscita >= 0 && x.prezzoUscita <= 1000)) return no_('I prezzi sono dollari per milione di token: numeri fra 0 e 1000.');
  if (d.sicurezza != null) { x.sicurezza = String(d.sicurezza).trim() === '' ? SICUREZZA : numero_(d.sicurezza); if (!(x.sicurezza >= 0 && x.sicurezza <= 100)) return no_('Il margine di sicurezza è una percentuale fra 0 e 100.'); }
  if (d.tetto != null) { x.tetto = String(d.tetto).trim() === '' ? TETTO : intero(d.tetto, 1, 100000); if (x.tetto === null) return no_('Le foto al mese sono un numero intero fra 1 e 100.000.'); }
  if (d.tettoAiuto != null) { x.tettoAiuto = String(d.tettoAiuto).trim() === '' ? TETTO_AIUTO : intero(d.tettoAiuto, 0, 100000); if (x.tettoAiuto === null) return no_('Le richieste all’assistente sono un numero intero fra 0 e 100.000 (0: assistente spento).'); }
  if (d.tettoSoloAiuto != null) { x.tettoSoloAiuto = String(d.tettoSoloAiuto).trim() === '' ? TETTO_SOLO_AIUTO : intero(d.tettoSoloAiuto, 0, 100000); if (x.tettoSoloAiuto === null) return no_('Le domande alla chat Aiuto sono un numero intero fra 0 e 100.000 (0: chat Aiuto spenta).'); }
  if (d.indirizzo != null) { var ind = indirizzo_(d.indirizzo); if (ind.errore) return no_(ind.errore); x.indirizzo = ind.url; }
  if (d.preavviso != null) { x.preavviso = intero(d.preavviso, 0, 60); if (x.preavviso === null) return no_('Il preavviso è un numero di giorni fra 0 e 60.'); }
  if (d.limitaDopo != null) { x.limitaDopo = intero(d.limitaDopo, 0, 365); if (x.limitaDopo === null) return no_('Dopo quanti giorni limitare: un numero fra 0 e 365 (0: mai).'); }
  if (d.sospendiDopo != null) { x.sospendiDopo = intero(d.sospendiDopo, 0, 365); if (x.sospendiDopo === null) return no_('Dopo quanti giorni sospendere: un numero fra 0 e 365 (0: mai).'); }
  if (x.limitaDopo > 0 && x.sospendiDopo > 0 && x.sospendiDopo <= x.limitaDopo) return no_('La sospensione deve venire dopo la limitazione: più giorni di ritardo.');
  if (d.contatto != null) x.contatto = testo_(d.contatto, 140);
  if (d.cambio != null) { x.cambio = numero_(d.cambio); if (!(x.cambio >= 0.1 && x.cambio <= 10)) return no_('Il cambio è quanti euro vale un dollaro, per esempio 0,89.'); }
  if (d.email != null) { x.email = testo_(d.email, 120).toLowerCase(); if (x.email && !emailValida_(x.email)) return no_('L’indirizzo email non sembra giusto.'); }
  if (d.emailAttiva != null) x.emailAttiva = !!d.emailAttiva;
  if (d.emailOra != null) { x.emailOra = intero(d.emailOra, 0, 23); if (x.emailOra === null) return no_('L’ora del riepilogo va da 0 a 23.'); }
  if (d.emailSempre != null) x.emailSempre = !!d.emailSempre;
  var avviso = '';
  if (x.modello !== cur.modello && chiave()) {   // un modello nuovo si prova prima di usarlo con i bar
    var r = prova_(chiave(), x.modello);
    if (!r.ok && /^404\b/.test(r.messaggio)) return no_('Claude non conosce il modello «' + x.modello + '»: controlla il nome.');
    if (!r.ok) avviso = 'Salvato, ma la prova del modello non è riuscita: ' + r.messaggio;
  }
  PropertiesService.getScriptProperties().setProperty('IMPOSTAZIONI', JSON.stringify(x));
  _imp = null;
  if (x.emailAttiva !== cur.emailAttiva || x.emailOra !== cur.emailOra || (x.emailAttiva && !orologio_())) orologio_(true);
  return {ok: true, avviso: avviso, stato: stato_()};
}
function indirizzo_(u) {   // l'URL dell'app web da dare ai bar, ripulito dall'account (/u/1/) e dai parametri
  u = String(u == null ? '' : u).trim();
  if (!u) return {url: ''};
  var m = /^https:\/\/script\.google\.com\/(macros|a\/macros\/[a-z0-9.-]+)(?:\/u\/\d+)?\/s\/([\w-]{20,})\/(exec|dev)\/?(?:[?#].*)?$/i.exec(u);
  if (!m) return {errore: 'Non è l’URL di un’app web di Google: comincia con https://script.google.com/macros/s/ e finisce con /exec.'};
  if (m[3].toLowerCase() === 'dev') return {errore: 'Questo è l’indirizzo di prova (finisce con /dev) e funziona solo per te: usa quello che finisce con /exec.'};
  return {url: 'https://script.google.com/' + m[1] + '/s/' + m[2] + '/exec'};
}

/* clienti */
function elencoBar_() {
  var v = foglio(FOGLIO_BAR, TESTA_BAR).getDataRange().getValues(), r = [];
  for (var i = 1; i < v.length; i++) { var b = barDaRiga_(v[i], i); if (b.codice) r.push(b); }
  return r;
}
function datiCliente_(d, nuovo) {   // i campi del cliente controllati; {errore} se qualcosa non va
  var x = {nome: testo_(d.nome, 80), note: testo_(d.note, 300), tetto: tettoBar_(d.tetto), ragione: testo_(d.ragione, 120),
    piva: testo_(d.piva, 20).replace(/\s/g, '').toUpperCase(), referente: testo_(d.referente, 80), telefono: testo_(d.telefono, 30),
    email: testo_(d.email, 120).toLowerCase(), indirizzo: testo_(d.indirizzo, 200), piano: testo_(d.piano, 20).toLowerCase(),
    canone: String(d.canone == null ? '' : d.canone).trim() === '' ? 0 : euro_(d.canone), inizio: dataData_(d.inizio), prova: dataData_(d.prova),
    assistente: d.assistente === true || /^(s[iì]|true)$/i.test(String(d.assistente == null ? '' : d.assistente)),
    prodotto: d.prodotto == null || d.prodotto === '' ? 'baristaflow' : prodottoValido_(d.prodotto)};
  if (!x.prodotto) return {errore: 'Scegli l’app del cliente.'};
  if (!x.nome) return {errore: nuovo ? (x.prodotto === 'baristaflow' ? 'Scrivi il nome del bar.' : 'Scrivi il nome del cliente.') : 'Il nome non può restare vuoto.'};
  if (x.tetto === null) return {errore: 'Foto al mese: un numero intero fra 1 e 100.000, oppure vuoto per il predefinito.'};
  if (x.piva && !/^[A-Z0-9]{8,20}$/.test(x.piva)) return {errore: 'La partita IVA (o il codice fiscale) ha solo lettere e cifre.'};
  if (x.telefono && !/^[+0-9 ()./-]{5,30}$/.test(x.telefono)) return {errore: 'Il telefono ha solo cifre, spazi e +.'};
  if (x.email && !emailValida_(x.email)) return {errore: 'L’email del cliente non sembra giusta.'};
  if (x.piano && !PIANI[x.piano]) return {errore: 'Il piano è mensile, trimestrale, semestrale o annuale.'};
  if (x.inizio === null || x.prova === null) return {errore: 'Una data non è valida.'};
  if (!(x.canone >= 0 && x.canone <= 100000)) return {errore: 'Il canone è un importo in euro, per esempio 39 o 39,90.'};
  if (x.piano && !(x.canone > 0)) return {errore: 'Con un piano serve il canone, in euro.'};
  if (x.piano && !x.inizio) x.inizio = oggi_();
  if (!x.piano) x.canone = 0;
  if (!PRODOTTI[x.prodotto].assistente) x.assistente = false;   // l'assistente: Hestia e, dalla versione 18, Atlas
  return x;
}
function aggiungiBar_(d) {
  var x = datiCliente_(d, true);
  if (x.errore) return no_(x.errore);
  return conLucchetto_(function () {
    prepara_();   // la colonna «App» in un foglio di prima
    var sh = foglio(FOGLIO_BAR, TESTA_BAR), cod = codiceLibero_(sh, PRODOTTI[x.prodotto].sigla);
    sh.appendRow([cella_(x.nome), cod, 'automatico', x.tetto, 0, ''].concat(campiCliente_(x), ['', x.prodotto]));
    return {ok: true, codice: cod, stato: stato_()};
  });
}
function campiCliente_(x) {   // le colonne dalla 7 (Note) alla 18 (Assistente)
  return [cella_(x.note), cella_(x.ragione), testo1_(x.piva), cella_(x.referente), testo1_(x.telefono), cella_(x.email), cella_(x.indirizzo),
    x.piano, x.canone || '', testo1_(x.inizio), testo1_(x.prova), x.assistente ? 'sì' : 'no'];
}
function salvaCliente_(d) {   // l'app non cambia: resta quella con cui il cliente è nato (il suo codice vale lì)
  var c = codiceValido_(d.codice), r0 = rigaBar_(c), pr0 = r0 ? prodotto_(r0.sh.getRange(r0.riga, COL.prodotto + 1, 1, 1).getValues()[0][0]) : 'baristaflow';
  var x = datiCliente_(merge(merge({}, d), {prodotto: pr0}), false);
  if (x.errore) return no_(x.errore);
  return conLucchetto_(function () {
    var r = rigaBar_(c); if (!r) return sparito_();
    r.sh.getRange(r.riga, 1, 1, 1).setValues([[cella_(x.nome)]]);
    r.sh.getRange(r.riga, 4, 1, 1).setValues([[x.tetto]]);
    r.sh.getRange(r.riga, 7, 1, 12).setValues([campiCliente_(x)]);
    return {ok: true, stato: stato_()};
  });
}
/* ---------- l'anagrafica dal bar (dalla versione 16) ----------
   L'app Hestia del bar manda i dati con cui si è registrato, e di nuovo ogni volta che li cambia: nome, ragione
   sociale, partita IVA, referente, telefono, email e indirizzo. Nella riga del cliente i campi vuoti si riempiono da
   soli; quelli già scritti restano come sono, e la console mostra sotto il campo il dato del bar diverso, con «Usa» e
   «Tieni il mio» (che lo mette da parte finché il bar non ne manda un altro). Tutto quello che il bar ha mandato, con
   quando, resta nella colonna «Dati dal bar». Si controlla come nella console: un campo che non va (un telefono con
   lettere, un'email senza @) non si prende, il resto sì. */
var CAMPI_DAL_BAR = ['nome', 'ragione', 'piva', 'referente', 'telefono', 'email', 'indirizzo'];
function dalBar_(x) {   // {dati, il, tieni} dalla colonna «Dati dal bar», o null
  var o = null; try { o = JSON.parse(String(x == null ? '' : x).replace(/^'/, '') || 'null'); } catch (err) { o = null; }
  if (!o || typeof o !== 'object' || !o.dati || typeof o.dati !== 'object') return null;
  var dati = {}, tieni = {};
  CAMPI_DAL_BAR.forEach(function (k) { dati[k] = testo_(o.dati[k], 200); if (o.tieni && o.tieni[k]) tieni[k] = testo_(o.tieni[k], 200); });
  return {dati: dati, il: String(o.il || ''), tieni: tieni};
}
function datiDalBar_(d) {   // come datiCliente_, ma un campo che non va resta fuori invece di fermare tutto
  var x = {nome: testo_(d.nome, 80), ragione: testo_(d.ragione, 120), piva: testo_(d.piva, 20).replace(/\s/g, '').toUpperCase(), referente: testo_(d.referente, 80),
    telefono: testo_(d.telefono, 30), email: testo_(d.email, 120).toLowerCase(), indirizzo: testo_(d.indirizzo, 200)};
  if (x.piva && !/^[A-Z0-9]{8,20}$/.test(x.piva)) x.piva = '';
  if (x.telefono && !/^[+0-9 ()./-]{5,30}$/.test(x.telefono)) x.telefono = '';
  if (x.email && !emailValida_(x.email)) x.email = '';
  return x;
}
function anagraficaDalBar_(p) {
  var c = codiceValido_(p.codice);
  if (!c) return {ok: false, errore: 'codice'};
  if (!p.dati || typeof p.dati !== 'object' || JSON.stringify(p.dati).length > 5000) return {ok: false, errore: 'richiesta'};
  var x = datiDalBar_(p.dati);
  return conLucchetto_(function () {
    var r = rigaBar_(c); if (!r) return {ok: false, errore: 'codice'};
    prepara_();   // le colonne «Dati dal bar» e «App» in un foglio di prima
    var b = barDaRiga_(r.sh.getRange(r.riga, 1, 1, TESTA_BAR.length).getValues()[0], r.riga - 1), prima = b.dalBar || {}, riempiti = [];
    if (b.prodotto !== prodotto_(p.prodotto)) return erroreBar_({errore: 'app', prodotto: b.prodotto});   // il codice di un'altra app
    CAMPI_DAL_BAR.forEach(function (k) {
      if (!x[k] || b[k]) return;   // solo i campi vuoti: quello scritto nella console resta
      r.sh.getRange(r.riga, COL[k] + 1, 1, 1).setValues([[k === 'piva' || k === 'telefono' ? testo1_(x[k]) : cella_(x[k])]]);
      riempiti.push(k);
    });
    r.sh.getRange(r.riga, COL.dalbar + 1, 1, 1).setValues([[cella_(JSON.stringify({dati: x, il: new Date().toISOString(), tieni: prima.tieni || {}}))]]);
    return {ok: true, riempiti: riempiti};
  });
}
function tieniDalBar_(d) {   // «Tieni il mio» nella console
  var c = codiceValido_(d.codice), k = String(d.campo || '');
  if (CAMPI_DAL_BAR.indexOf(k) < 0) return no_('Questo campo non arriva dal bar.');
  return conLucchetto_(function () {
    var r = rigaBar_(c); if (!r) return sparito_();
    var cella = r.sh.getRange(r.riga, COL.dalbar + 1, 1, 1), db = dalBar_(cella.getValues()[0][0]);
    if (db && db.dati[k]) { db.tieni[k] = db.dati[k]; cella.setValues([[cella_(JSON.stringify(db))]]); }
    return {ok: true, stato: stato_()};
  });
}
function salvaServizio_(d) {   // la scelta a mano: automatico (segue l'abbonamento), attivo, limitato o sospeso
  var c = codiceValido_(d.codice), modo = String(d.modo || '');
  if (MODI.indexOf(modo) < 0) return no_('Il servizio è automatico, attivo, limitato o sospeso.');
  return conLucchetto_(function () {
    var r = rigaBar_(c); if (!r) return sparito_();
    r.sh.getRange(r.riga, 3, 1, 1).setValues([[modo]]);
    return {ok: true, stato: stato_()};
  });
}
function cambiaCodice_(d) {   // il vecchio codice smette subito di valere; foto del mese, pagamenti, interventi e avvisi passano al nuovo
  var c = codiceValido_(d.codice);
  return conLucchetto_(function () {
    var r = rigaBar_(c); if (!r) return sparito_();
    var sigla = PRODOTTI[prodotto_(r.sh.getRange(r.riga, COL.prodotto + 1, 1, 1).getValues()[0][0])].sigla;
    var nuovo = codiceLibero_(r.sh, sigla), pr = PropertiesService.getScriptProperties(), u = pr.getProperty('uso|' + c), v = pr.getProperty('visto|' + c);
    r.sh.getRange(r.riga, 2, 1, 1).setValues([[nuovo]]);
    if (u != null) { pr.setProperty('uso|' + nuovo, u); pr.deleteProperty('uso|' + c); }
    if (v != null) { pr.setProperty('visto|' + nuovo, v); pr.deleteProperty('visto|' + c); }
    pr.setProperty('prima|' + nuovo, JSON.stringify([c].concat(precedenti_(pr, c)).slice(0, 20)));   // per ritrovarne le letture
    pr.deleteProperty('prima|' + c);
    pr.deleteProperty('mail|' + c);   // l'email di attivazione mandata aveva il codice vecchio: quella nuova è da mandare
    [[FOGLIO_PAGAMENTI, 3], [FOGLIO_INTERVENTI, 3], [FOGLIO_AVVISI, 3]].forEach(function (f) {
      var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(f[0]); if (!sh) return;
      sh.getDataRange().getValues().forEach(function (x, i) { if (i && String(x[f[1] - 1]).trim().toUpperCase() === c) sh.getRange(i + 1, f[1], 1, 1).setValues([[nuovo]]); });
    });
    return {ok: true, codice: nuovo, stato: stato_()};
  });
}
function eliminaBar_(d) {   // la riga sparisce dal foglio «Bar»; letture, pagamenti e interventi restano nei loro fogli
  var c = codiceValido_(d.codice);
  return conLucchetto_(function () {
    var r = rigaBar_(c); if (!r) return sparito_();
    r.sh.deleteRow(r.riga);
    var pr = PropertiesService.getScriptProperties();
    ['uso|', 'prima|', 'visto|', 'mail|'].forEach(function (k) { pr.deleteProperty(k + c); });
    return {ok: true, stato: stato_()};
  });
}
function rigaBar_(c) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FOGLIO_BAR), r = sh && c ? rigaDi_(sh, c) : 0;
  return r ? {sh: sh, riga: r} : null;
}
function rigaDi_(sh, c) {
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (String(v[i][1] || '').trim().toUpperCase() === c) return i + 1;
  return 0;
}
function codiceLibero_(sh, sigla) {
  var usati = sh.getDataRange().getValues().map(function (r) { return String(r[1] || '').trim().toUpperCase(); }), c = nuovoCodice(sigla);
  for (var i = 0; i < 20 && usati.indexOf(c) >= 0; i++) c = nuovoCodice(sigla);
  return c;
}
function codiceValido_(c) { c = String(c || '').trim().toUpperCase(); return /^[A-Z0-9-]{6,40}$/.test(c) ? c : ''; }
function tettoBar_(v) {   // vuoto: il predefinito delle impostazioni; null: non valido
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  var n = numero_(s);
  return n >= 1 && n <= 100000 && n === Math.floor(n) ? n : null;
}
function nomeBar_(c) { var r = rigaBar_(c); return r ? String(r.sh.getRange(r.riga, 1, 1, 1).getValues()[0][0] || '').replace(/^'/, '') : ''; }

/* pagamenti, interventi e avvisi: una riga ciascuno, ritrovata dal suo ID */
function righe_(nome, fn) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!sh) return [];
  return sh.getDataRange().getValues().slice(1).map(function (r, i) { var x = fn(r); x.riga = i + 2; x.id = String(r[0] || ''); return x; })
    .filter(function (x) { return x.id; });
}
function pagamenti_() {
  return righe_(FOGLIO_PAGAMENTI, function (r) {
    return {data: iso_(r[1]), codice: String(r[2] || '').trim().toUpperCase(), bar: String(r[3] || '').replace(/^'/, ''), importo: euro_(r[4]) || 0,
      metodo: String(r[5] || ''), fino: iso_(r[6]), note: String(r[7] == null ? '' : r[7]).replace(/^'/, '')};
  }).sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; });
}
function interventi_() {
  return righe_(FOGLIO_INTERVENTI, function (r) {
    var st = String(r[6] || '').toLowerCase();
    return {data: iso_(r[1]), codice: String(r[2] || '').trim().toUpperCase(), bar: String(r[3] || '').replace(/^'/, ''), descrizione: String(r[4] || '').replace(/^'/, ''),
      importo: euro_(r[5]) || 0, stato: STATI_INTERVENTO.indexOf(st) >= 0 ? st : 'da fatturare', note: String(r[7] == null ? '' : r[7]).replace(/^'/, '')};
  }).sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; });
}
function avvisi_() {
  return righe_(FOGLIO_AVVISI, function (r) {
    var a = String(r[2] || '').trim();
    var ap = String(r[7] == null ? '' : r[7]).trim().toLowerCase();   // vuota negli avvisi di prima: erano per i bar
    return {testo: String(r[1] || '').replace(/^'/, ''), a: /^tutti$/i.test(a) || !a ? 'tutti' : a.toUpperCase(), dal: iso_(r[3]), al: iso_(r[4]),
      importante: r[5] === true || /^(sì|si|true|vero|1)$/i.test(String(r[5])), creato: iso_(r[6]), app: ap === 'tutte' ? 'tutte' : prodotto_(ap)};
  }).sort(function (a, b) { return (a.dal || a.creato) < (b.dal || b.creato) ? 1 : -1; });
}
function pagatoFino_(codice, tutti) { var m = ''; (tutti || pagamenti_()).forEach(function (p) { if (p.codice === codice && p.fino > m) m = p.fino; }); return m; }
function senzaRiga_(x) { var y = {}; for (var k in x) if (k !== 'riga') y[k] = x[k]; return y; }
// scrive la riga con questo ID, o ne aggiunge una nuova
function scriviRiga_(nome, testa, id, valori) {
  var sh = foglio(nome, testa), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (String(v[i][0]) === id) { sh.getRange(i + 1, 1, 1, valori.length).setValues([valori]); return; }
  sh.appendRow(valori);
}
function togli_(nome, id) {
  id = String(id || '');
  return conLucchetto_(function () {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome), v = sh ? sh.getDataRange().getValues() : [];
    for (var i = 1; i < v.length; i++) if (String(v[i][0]) === id) { sh.deleteRow(i + 1); return {ok: true, stato: stato_()}; }
    return no_('Questa riga non c’è più: forse l’hai già tolta.');
  });
}
function nuovoId_(p) { return p + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(); }
function salvaPagamento_(d) {
  var c = codiceValido_(d.codice), data = dataData_(d.data) || oggi_(), importo = euro_(d.importo), metodo = String(d.metodo || 'bonifico'), fino = dataData_(d.fino), note = testo_(d.note, 200);
  if (data === null || fino === null) return no_('Una data non è valida.');
  if (!(importo > 0 && importo <= 1000000)) return no_('L’importo è in euro, per esempio 39 o 39,90.');
  if (METODI.indexOf(metodo) < 0) return no_('Il metodo è bonifico, contanti, carta o altro.');
  return conLucchetto_(function () {
    if (!rigaBar_(c)) return sparito_();
    var id = String(d.id || '') || nuovoId_('P');
    scriviRiga_(FOGLIO_PAGAMENTI, TESTA_PAGAMENTI, id, [id, testo1_(data), c, cella_(nomeBar_(c)), importo, metodo, testo1_(fino), cella_(note)]);
    return {ok: true, id: id, stato: stato_()};
  });
}
function salvaIntervento_(d) {
  var c = codiceValido_(d.codice), data = dataData_(d.data) || oggi_(), descr = testo_(d.descrizione, 200), importo = String(d.importo == null ? '' : d.importo).trim() === '' ? 0 : euro_(d.importo),
    st = String(d.stato || 'da fatturare'), note = testo_(d.note, 200);
  if (data === null) return no_('La data non è valida.');
  if (!descr) return no_('Scrivi che intervento è.');
  if (!(importo >= 0 && importo <= 1000000)) return no_('L’importo è in euro, per esempio 80 o 80,50.');
  if (STATI_INTERVENTO.indexOf(st) < 0) return no_('Lo stato è da fatturare, fatturato o pagato.');
  return conLucchetto_(function () {
    if (!rigaBar_(c)) return sparito_();
    var id = String(d.id || '') || nuovoId_('I');
    scriviRiga_(FOGLIO_INTERVENTI, TESTA_INTERVENTI, id, [id, testo1_(data), c, cella_(nomeBar_(c)), cella_(descr), importo, st, cella_(note)]);
    return {ok: true, id: id, stato: stato_()};
  });
}
function salvaAvviso_(d) {
  var testo = String(d.testo == null ? '' : d.testo).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 280),
    a = String(d.a || 'tutti') === 'tutti' ? 'tutti' : codiceValido_(d.a), dal = dataData_(d.dal) || oggi_(), al = dataData_(d.al),
    app = String(d.app == null ? '' : d.app).trim().toLowerCase();
  app = app === 'tutte' ? 'tutte' : app ? prodottoValido_(app) : 'baristaflow';   // senza app: per i bar, come dalle console di prima
  if (!testo) return no_('Scrivi il testo dell’avviso.');
  if (!a || (a === 'tutti' && !app)) return no_('Scegli a chi va l’avviso.');
  if (dal === null || al === null) return no_('Una data non è valida.');
  if (al && al < dal) return no_('L’avviso deve finire dopo che comincia.');
  return conLucchetto_(function () {
    var r = a !== 'tutti' ? rigaBar_(a) : null;
    if (a !== 'tutti' && !r) return sparito_();
    if (r) app = prodotto_(r.sh.getRange(r.riga, COL.prodotto + 1, 1, 1).getValues()[0][0]);   // a un cliente: la sua app
    prepara_();   // la colonna «App» in un foglio «Avvisi» di prima
    var id = String(d.id || '') || nuovoId_('A');
    scriviRiga_(FOGLIO_AVVISI, TESTA_AVVISI, id, [id, cella_(testo), a, testo1_(dal), testo1_(al), !!d.importante, testo1_(oggi_()), app]);
    return {ok: true, id: id, stato: stato_()};
  });
}

/* letture e mesi */
function ultimeLetture_(codice, n, solo) {   // codice: solo quel bar, comprese le letture fatte con i suoi codici di prima; solo: 'foto', 'assistente' o 'fatture'
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FOGLIO_LETTURE), last = sh ? sh.getLastRow() : 0;
  if (last < 2) return [];
  var codici = codice ? [codice].concat(precedenti_(PropertiesService.getScriptProperties(), codice)) : [];
  var quante = Math.min(last - 1, codice || solo ? 1500 : n), v = sh.getRange(last - quante + 1, 1, quante, 9).getValues(), r = [];
  for (var i = v.length - 1; i >= 0 && r.length < n; i--) {
    var x = v[i];
    if (codice && codici.indexOf(String(x[2] || '').trim().toUpperCase()) < 0) continue;
    var tipo = String(x[3] || ''), di = tipo === 'console' ? 'console' : tipo === 'assistente' || tipo === 'aiuto' || tipo === 'sviluppo' ? 'assistente' : tipo === 'fatture' || tipo === 'riordino' ? 'fatture' : 'foto';
    if (solo && solo !== di) continue;
    r.push({t: x[0] && typeof x[0].getTime === 'function' ? x[0].getTime() : null, bar: String(x[1] || ''), codice: String(x[2] || ''), cosa: String(x[3] || ''),
      foto: Number(x[4]) || 0, tin: Number(x[5]) || 0, tout: Number(x[6]) || 0, costo: Number(x[7]) || 0, esito: String(x[8] || '')});
  }
  return r;
}
function precedenti_(pr, c) { var x; try { x = JSON.parse(pr.getProperty('prima|' + c) || '[]'); } catch (e) { x = []; } return Array.isArray(x) ? x : []; }
function mesiRec_(pr) { var x; try { x = JSON.parse(pr.getProperty('MESI') || '{}') || {}; } catch (e) { x = {}; } return x; }
function mesi_(pr) {
  var x = mesiRec_(pr);
  return Object.keys(x).sort().reverse().slice(0, 12).map(function (m) { var t = x[m] || {}; return {mese: m, foto: Number(t.f) || 0, costo: Number(t.c) || 0, letture: Number(t.l) || 0, domande: Number(t.a) || 0, costoAssistente: Number(t.ac) || 0, fatture: Number(t.fz) || 0, costoFatture: Number(t.fzc) || 0,
    console: Number(t.k) || 0, costoConsole: Number(t.kc) || 0, sviluppo: Number(t.s) || 0, costoSviluppo: Number(t.sc) || 0}; });
}

/* ---------- il riepilogo del mattino, per email ---------- */
// L'attivatore giornaliero lo installa il pannello quando lo accendi; parte all'ora scelta, nel fuso italiano.
function riepilogoGiornaliero() {
  var n = nuovaPonte_(); if (n) return n.riepilogoGiornaliero();
  var c = imp_();
  if (!c.emailAttiva) return;
  var r = riepilogo_();
  if (r.cose || c.emailSempre) manda_(r);
}
function provaRiepilogo_() { var r = riepilogo_(); manda_(r); return {ok: true, a: r.a, oggetto: r.oggetto}; }
function riepilogo_() {
  var st = stato_(), c = st.imp, o = st.oggi, r = {a: c.email || st.account, ritardo: [], limitati: [], sospesi: [], scadenze: [], cambiano: [], fatturare: [], gravi: []};
  st.bar.forEach(function (b) {
    var a = b.abb;
    if (a.modo === 'automatico' && ((a.fase === 'limitato' && a.giorni === c.limitaDopo + 1) || (a.fase === 'sospeso' && a.giorni === c.sospendiDopo + 1))) r.cambiano.push(b);
    if (a.stato === 'sospeso') r.sospesi.push(b);
    else if (a.stato === 'limitato') r.limitati.push(b);
    else if (a.fase === 'ritardo') r.ritardo.push(b);
    else if (a.fase === 'scadenza') r.scadenze.push(b);
  });
  r.fatturare = st.interventi.filter(function (x) { return x.stato === 'da fatturare'; });
  var ieri = Date.now() - 864e5;
  r.gravi = st.letture.concat(st.domande || [], st.fatture || []).filter(function (x) { return x.t > ieri && /^(crediti|chiave_api)\b/.test(x.esito); }).sort(function (a, b) { return b.t - a.t; });
  r.cose = r.ritardo.length + r.limitati.length + r.sospesi.length + r.scadenze.length + r.cambiano.length + r.gravi.length;
  var parti = [];
  if (r.gravi.length) parti.push('problemi con Claude');
  if (r.ritardo.length + r.limitati.length + r.sospesi.length) parti.push((r.ritardo.length + r.limitati.length + r.sospesi.length) + ' in ritardo');
  if (r.scadenze.length) parti.push(r.scadenze.length + (r.scadenze.length === 1 ? ' scadenza' : ' scadenze'));
  r.oggetto = 'Cosmos · ' + (parti.length ? parti.join(', ') : 'tutto in regola');
  r.st = st;
  return r;
}
function manda_(r) {
  var st = r.st, c = st.imp, eu = function (x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ',') + ' €'; };
  var data = function (s) { return s ? +s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : ''; };
  var h = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var piuApp = st.bar.some(function (b) { return b.prodotto !== 'baristaflow'; });   // con clienti di più app, accanto al nome c'è l'app
  var chi = function (b) { return b.nome + (piuApp && b.prodotto && PRODOTTI[b.prodotto] ? ' (' + PRODOTTI[b.prodotto].nome + ')' : ''); };
  var riga = function (b, dett) { return '<li><b>' + h(chi(b)) + '</b> · ' + h(dett) + (b.telefono ? ' · ' + h(b.telefono) : '') + '</li>'; };
  var sez = [], testo = [];
  var aggiungi = function (titolo, elenco, dett) {
    if (!elenco.length) return;
    sez.push('<h3 style="margin:18px 0 6px;font:600 15px sans-serif">' + h(titolo) + '</h3><ul style="margin:0;padding-left:18px">' + elenco.map(function (b) { return riga(b, dett(b)); }).join('') + '</ul>');
    testo.push(titolo + ':\n' + elenco.map(function (b) { return '- ' + chi(b) + ' · ' + dett(b); }).join('\n'));
  };
  if (r.gravi.length) aggiungi('Claude', [r.gravi[0]].map(function (x) { return {nome: /^crediti/.test(x.esito) ? 'Crediti finiti' : 'Chiave API rifiutata', telefono: ''}; }), function () { return 'le letture si fermano per tutti i bar'; });
  aggiungi('Cambiano oggi', r.cambiano, function (b) { return b.abb.fase === 'sospeso' ? 'da oggi in sola lettura' : b.prodotto === 'baristaflow' ? 'da oggi senza lettura con Claude' : 'da oggi limitato'; });
  aggiungi('Sospesi', r.sospesi.filter(function (b) { return r.cambiano.indexOf(b) < 0; }), function (b) { return b.abb.modo === 'sospeso' ? 'sospeso a mano' : 'da pagare dal ' + data(b.abb.entro); });
  aggiungi('Limitati', r.limitati.filter(function (b) { return r.cambiano.indexOf(b) < 0; }), function (b) { return b.abb.modo === 'limitato' ? 'limitato a mano' : 'da pagare dal ' + data(b.abb.entro) + (b.abb.prossimo ? ', sola lettura dal ' + data(b.abb.prossimo.data) : ''); });
  aggiungi('In ritardo', r.ritardo, function (b) { return 'da pagare entro il ' + data(b.abb.entro) + ' · canone ' + eu(b.canone) + (b.abb.prossimo ? ' · ' + (b.abb.prossimo.fase === 'limitato' ? 'si limita' : 'va in sola lettura') + ' il ' + data(b.abb.prossimo.data) : ''); });
  aggiungi('In scadenza', r.scadenze, function (b) { return (b.abb.primo ? 'primo canone' : 'rinnovo') + ' entro il ' + data(b.abb.entro) + ' · canone ' + eu(b.canone); });
  var daf = r.fatturare.reduce(function (t, x) { return t + x.importo; }, 0);
  var piede = (r.fatturare.length ? 'Interventi da fatturare: ' + r.fatturare.length + ', per ' + eu(daf) + '. ' : '') + 'Foto lette questo mese: ' + ((st.mesi[0] && st.mesi[0].mese === st.mese) ? st.mesi[0].foto : 0) + '.';
  var html = '<div style="font:15px/1.5 sans-serif;color:#17211d;max-width:560px">' + (sez.length ? sez.join('') : '<p>Tutto in regola: nessun ritardo e nessuna scadenza vicina.</p>') +
    '<p style="margin-top:18px;color:#5c6661">' + h(piede) + '</p>' + (c.indirizzo ? '<p><a href="' + h(c.indirizzo) + '">Apri la console</a></p>' : '') + '</div>';
  MailApp.sendEmail({to: r.a, subject: r.oggetto, htmlBody: html, body: (testo.length ? testo.join('\n\n') : 'Tutto in regola.') + '\n\n' + piede, name: 'Cosmos'});
}
/* ---------- l'email di attivazione (dalla versione 19) ----------
   «Email» nella scheda del cliente: il ponte manda al cliente codice e indirizzo del servizio, con il link dell'app e dove
   si scrivono. Va solo all'email del foglio «Bar» (se mancava, la console la manda insieme e finisce prima nel foglio).
   Parte dall'account Google del ponte, con il nome di Cosmos Technology: le risposte tornano a quell'account. Si segna a
   chi e quando (mail|codice) per la console; con un codice nuovo il segno sparisce: l'email di prima ha quello vecchio. */
function mailRec_(pr, c) { try { var x = JSON.parse(pr.getProperty('mail|' + c) || 'null'); return x && x.t && x.a ? {t: Number(x.t), a: String(x.a)} : null; } catch (e) { return null; } }
function mandaAttivazione_(d) {
  var c = codiceValido_(d.codice), nuova = testo_(d.email, 120).toLowerCase(), ind = imp_().indirizzo;
  if (nuova && !emailValida_(nuova)) return no_('L’email del cliente non sembra giusta.');
  if (!ind) return no_('Manca l’indirizzo del servizio: salvalo nelle impostazioni, poi manda l’email.');
  var b = conLucchetto_(function () {
    var r = rigaBar_(c); if (!r) return null;
    if (nuova) r.sh.getRange(r.riga, COL.email + 1, 1, 1).setValues([[cella_(nuova)]]);
    return barDaRiga_(r.sh.getRange(r.riga, 1, 1, TESTA_BAR.length).getValues()[0], r.riga - 1);
  });
  if (!b) return sparito_();
  var fermo = function (m) { var x = no_(m); if (nuova) x.stato = stato_(); return x; };   // l'email appena salvata la console la deve vedere
  if (!b.email || !emailValida_(b.email)) return fermo('Manca l’email del cliente: scrivila nell’anagrafica.');
  var resto = 1;
  try { resto = MailApp.getRemainingDailyQuota(); } catch (err) { resto = 1; }
  if (resto < 1) return fermo('Per oggi Google non lascia mandare altre email da questo account: riprova domani.');
  var m = emailAttivazione_(b, ind);
  try { MailApp.sendEmail({to: b.email, subject: m.oggetto, htmlBody: m.html, body: m.testo, name: MITTENTE}); }
  catch (err) { return fermo('Google non ha mandato l’email: ' + String((err && err.message) || err).slice(0, 160)); }
  PropertiesService.getScriptProperties().setProperty('mail|' + b.codice, JSON.stringify({t: Date.now(), a: b.email}));
  return {ok: true, a: b.email, stato: stato_()};
}
function emailAttivazione_(b, ind) {   // {oggetto, testo, html}: la stessa sostanza del messaggio di WhatsApp, con il pulsante dell'app
  var P = PRODOTTI[b.prodotto] || PRODOTTI.baristaflow, A = ATTIVAZIONE[b.prodotto] || ATTIVAZIONE.baristaflow, contatto = imp_().contatto;
  var h = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var saluto = 'Buongiorno' + (b.referente ? ' ' + b.referente : '') + ',', cosa = 'ecco i dati per attivare il servizio di ' + P.nome + (b.nome ? ' per ' + b.nome : '') + '.';
  var etichetta = 'Codice ' + A.di, nota = 'Il codice vale solo per ' + A.suo + ': non condividerlo.';
  var testo = [saluto, cosa, '', 'L’app: ' + A.sito, 'Se è già sulla schermata Home, aprila da lì.', '', 'In ' + P.nome + ' apri ' + A.dove + ' e scrivi:', '',
    'Indirizzo del servizio:', ind, '', etichetta + ':', b.codice, '', nota].concat(contatto ? ['Per qualsiasi cosa: ' + contatto] : [], ['', MITTENTE]).join('\n');
  var mono = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
  var valore = function (titolo, v, stile) {
    return '<div style="background:#f2f3f5;border-radius:12px;padding:12px 14px;margin:0 0 8px"><div style="font-size:13px;line-height:1.4;color:#5d6670">' + h(titolo) + '</div>' +
      '<div style="' + stile + ';font-family:' + mono + ';color:#17191c;margin-top:2px">' + h(v) + '</div></div>';
  };
  var html = '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">' + h('Codice e indirizzo per attivare ' + P.nome + '.') + '</div>' +
    '<div style="background:#eef0f2;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#17191c">' +
    '<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden">' +
    '<div style="background:#15181c;padding:18px 24px"><div style="font-size:20px;font-weight:700;line-height:1.2;color:#ffffff">' + h(P.nome) + '</div>' +
    '<div style="font-size:13px;line-height:1.4;color:#9aa3ad;margin-top:2px">' + h(MITTENTE) + '</div></div>' +
    '<div style="padding:24px">' +
    '<p style="margin:0;font-size:16px;line-height:1.5">' + h(saluto) + '<br>' + h(cosa) + '</p>' +
    '<p style="margin:22px 0 6px"><a href="' + h(A.sito) + '" style="display:inline-block;background:#ffb21e;color:#17130a;text-decoration:none;font-weight:600;font-size:16px;line-height:1.2;padding:13px 22px;border-radius:12px">Apri ' + h(P.nome) + '</a></p>' +
    '<p style="margin:0 0 22px;font-size:13px;line-height:1.45;color:#5d6670">Se ' + h(P.nome) + ' è già sulla schermata Home, aprilo da lì.</p>' +
    '<p style="margin:0 0 10px;font-size:15px;line-height:1.5">In ' + h(P.nome) + ' apri <b>' + h(A.dove) + '</b> e scrivi:</p>' +
    valore('Indirizzo del servizio', ind, 'font-size:14px;line-height:1.45;word-break:break-all') +
    valore(etichetta, b.codice, 'font-size:20px;line-height:1.3;font-weight:600;letter-spacing:.06em') +
    '<p style="margin:16px 0 0;font-size:14px;line-height:1.5;color:#5d6670">' + h(nota) + (contatto ? '<br>Per qualsiasi cosa: ' + h(contatto) : '') + '</p>' +
    '</div></div></div>';
  return {oggetto: P.nome + ' · Attivazione del servizio', testo: testo, html: html};
}
// senza argomenti dice se l'attivatore c'è; con true lo rimette all'ora scelta (o lo toglie se il riepilogo è spento)
function orologio_(rifai) {
  var ts = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'riepilogoGiornaliero'; });
  if (!rifai) return ts.length > 0;
  ts.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  var c = imp_();
  if (c.emailAttiva) ScriptApp.newTrigger('riepilogoGiornaliero').timeBased().everyDays(1).atHour(c.emailOra).inTimezone(FUSO).create();
  return c.emailAttiva;
}

/* ---------- l'app della console: dispositivi collegati con un codice di 6 cifre ----------
 * Il pannello chiede un codice (vale ABBINA_MINUTI minuti, una volta sola, e dopo ABBINA_ERRORI tentativi sbagliati
 * non vale più); l'app lo manda con il nome del dispositivo e riceve la sua chiave. Nelle proprietà dello script
 * restano solo le impronte delle chiavi (SHA-256): chi le legge non può usarle. Un dispositivo scollegato dal pannello
 * alla richiesta dopo torna alla schermata del codice. */
function dispositivi_(pr) { try { var x = JSON.parse(pr.getProperty('DISPOSITIVI') || '{}'); return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; } catch (e) { return {}; } }
function haDisp_(ds, id) { return Object.prototype.hasOwnProperty.call(ds, id); }
function elencoDispositivi_(pr) {
  var ds = dispositivi_(pr);
  return Object.keys(ds).map(function (id) { return {id: id, nome: ds[id].nome, creato: ds[id].creato, visto: ds[id].visto}; })
    .sort(function (a, b) { return (b.visto || 0) - (a.visto || 0); });
}
function impronta_(s) {   // SHA-256 in esadecimale
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s)), h = '';
  for (var i = 0; i < b.length; i++) { var v = (b[i] + 256) % 256; h += (v < 16 ? '0' : '') + v.toString(16); }
  return h;
}
function casuale_(n) { var s = ''; while (s.length < n) s += Utilities.getUuid().replace(/-/g, '').slice(0, 12); return s.slice(0, n); }   // dal generatore di Google
// Dall'editor di Apps Script (scegli «codiceApp» accanto a Esegui): il codice per collegare l'app, nel log di esecuzione.
// Serve se la console su Google non si apre: con l'app collegata si lavora da lì.
function codiceApp() {
  if (!proprietario_()) throw new Error('Il codice si chiede solo con l’account Google che ha pubblicato il ponte.');
  var a = nuovoAbbinamento_().abbina, ind = imp_().indirizzo;
  var m = 'Codice per collegare l’app: ' + a.codice.slice(0, 3) + ' ' + a.codice.slice(3) + ' (vale ' + a.minuti + ' minuti, una volta sola). ' +
    (ind ? 'Indirizzo del ponte: ' + ind : 'Indirizzo del ponte: quello dell’app web, che finisce con /exec.') + ' L’app: ' + APP;
  Logger.log(m);
  return a.codice;
}
function nuovoAbbinamento_() {
  var codice = ('00000' + (parseInt(casuale_(12), 16) % 1000000)).slice(-6), scade = Date.now() + ABBINA_MINUTI * 60000;
  conLucchetto_(function () { PropertiesService.getScriptProperties().setProperty('ABBINA', JSON.stringify({codice: codice, scade: scade, errori: 0})); });
  return {ok: true, abbina: {codice: codice, scade: scade, minuti: ABBINA_MINUTI}};
}
function abbina_(p) {
  return conLucchetto_(function () {
    var pr = PropertiesService.getScriptProperties(), a = null, no = function (e, m) { return {ok: false, errore: e, messaggio: m, versione: VERSIONE}; };
    try { a = JSON.parse(pr.getProperty('ABBINA') || 'null'); } catch (e) { a = null; }
    if (!a || !(a.scade > Date.now())) {
      if (a) pr.deleteProperty('ABBINA');
      return no('scaduto', 'Questo codice non vale più: nella console premi di nuovo «Collega un dispositivo».');
    }
    if (String(p.codice == null ? '' : p.codice).replace(/\D/g, '') !== a.codice) {
      a.errori = (+a.errori || 0) + 1;
      if (a.errori >= ABBINA_ERRORI) { pr.deleteProperty('ABBINA'); return no('scaduto', 'Troppi codici sbagliati: nella console chiedine uno nuovo.'); }
      pr.setProperty('ABBINA', JSON.stringify(a));
      return no('codice', 'Il codice non è giusto: controllalo e riprova.');
    }
    pr.deleteProperty('ABBINA');
    var ds = dispositivi_(pr), ora = Date.now(), id = casuale_(12), k = casuale_(64);
    var vecchi = Object.keys(ds).sort(function (x, y) { return (ds[x].visto || 0) - (ds[y].visto || 0); });
    while (vecchi.length >= MAX_DISPOSITIVI) delete ds[vecchi.shift()];   // il meno usato lascia il posto
    ds[id] = {nome: testo_(p.nome, 40) || 'Dispositivo', h: impronta_(k), creato: ora, visto: ora};
    pr.setProperty('DISPOSITIVI', JSON.stringify(ds));
    return {ok: true, disp: id, chiave: k, nome: ds[id].nome, account: String(Session.getEffectiveUser().getEmail() || ''), versione: VERSIONE};
  });
}
function pannelloApp_(p) {
  var pr = PropertiesService.getScriptProperties(), id = String(p.disp || ''), ds = dispositivi_(pr), d = haDisp_(ds, id) ? ds[id] : null;
  if (!d || !p.chiave || impronta_(p.chiave) !== d.h) {
    return {ok: false, errore: 'dispositivo', messaggio: 'Questo dispositivo non è più collegato al ponte: collegalo di nuovo con un codice dalla console.', versione: VERSIONE};
  }
  if (Date.now() - (+d.visto || 0) > 10 * 60000) conLucchetto_(function () {   // l'ultimo uso, al massimo ogni 10 minuti
    var x = dispositivi_(pr); if (haDisp_(x, id)) { x[id].visto = Date.now(); pr.setProperty('DISPOSITIVI', JSON.stringify(x)); }
  });
  try { return azione_(p.azione, p.dati); } catch (e) { return {ok: false, messaggio: String((e && e.message) || e)}; }
}
function scollegaDispositivo_(id) {
  id = String(id == null ? '' : id);
  var c = conLucchetto_(function () {
    var pr = PropertiesService.getScriptProperties(), ds = dispositivi_(pr);
    if (!haDisp_(ds, id)) return false;
    delete ds[id]; pr.setProperty('DISPOSITIVI', JSON.stringify(ds)); return true;
  });
  return c ? {ok: true, stato: stato_()} : {ok: false, messaggio: 'Questo dispositivo era già scollegato.', stato: stato_()};
}

/* piccoli aiuti */
function conLucchetto_(fn) { var lock = LockService.getScriptLock(); lock.waitLock(20000); try { return fn(); } finally { lock.releaseLock(); } }
function no_(m) { return {ok: false, messaggio: m}; }
function sparito_() { return no_('Questo bar non c’è più nel foglio: forse l’hai tolto da lì.'); }
function testo_(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }
function numero_(v) { var s = String(v == null ? '' : v).trim().replace(',', '.'); return s && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; }
function euro_(v) { var n = typeof v === 'number' ? v : numero_(String(v == null ? '' : v).replace(/[€\s]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
function dataData_(v) { var s = String(v == null ? '' : v).trim(); if (!s) return ''; return iso_(s) || null; }   // vuoto, una data AAAA-MM-GG, o null
function emailValida_(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); }
function cella_(s) { s = String(s == null ? '' : s); return /^[=+\-@]/.test(s) ? "'" + s : s; }   // un nome che comincia con = non diventa una formula
function testo1_(s) { return s ? "'" + s : ''; }   // date, partite IVA e telefoni restano testo: niente zeri persi, niente date girate

/* ---------- la pagina del pannello ----------
 * La scrive build.py a partire da apps-script/pannello.html: per cambiarla si modifica quel file e si rilancia build.py.
 * Così su Google si incolla un file solo. */
var PANNELLO = [
"<!DOCTYPE html>",
"<html lang=\"it\">",
"<head>",
"<base target=\"_top\">",
"<meta charset=\"utf-8\">",
"<meta name=\"color-scheme\" content=\"dark light\">",
"<script>",
"/* il tema scelto in Impostazioni → Aspetto vale prima che la pagina si disegni: grafite (scuro) di serie */",
"try { var t0 = localStorage.getItem('cosmos-tema'); document.documentElement.setAttribute('data-theme', t0 === 'light' || t0 === 'auto' ? t0 : 'dark'); } catch (e) { document.documentElement.setAttribute('data-theme', 'dark'); }",
"/* il guardiano: se lo script della console non parte (un errore, anche di sintassi) o resta in attesa del ponte, dopo",
"   12 secondi al posto di «Un attimo…» dice cosa è successo e con che cosa, da mandare in foto. Script a parte, in ES5. */",
"window.__guasti = [];",
"window.addEventListener('error', function (e) { window.__guasti.push((e.message || 'errore') + (e.lineno ? ' (riga ' + e.lineno + ')' : '')); });",
"window.addEventListener('unhandledrejection', function (e) { var r = e.reason; window.__guasti.push(String((r && r.message) || r)); });",
"setTimeout(function () {",
"  var a = document.getElementById('app');",
"  if (!a || !a.querySelector('.load')) return;",
"  var esc = function (x) { return String(x).replace(/[&<>]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]; }); };",
"  var v = /*PONTE*/0, fase = window.__parte, g = window.__guasti.join(' · '), ua = navigator.userAgent;",
"  var b = ua.match(/(CriOS|FxiOS|EdgiOS|Chrome|Firefox)\\/(\\d+)/), sf = ua.match(/Version\\/([\\d.]+)/);",
"  var cosa = !fase ? 'Lo script della console non è partito' + (g ? '.' : ': forse il browser lo blocca.') : fase < 3 ? 'Lo script della console si è fermato all’avvio.' : 'Il ponte non ha risposto in tempo.';",
"  var dove = [v ? 'ponte versione ' + v : 'app', 'google.script: ' + (window.google && google.script && google.script.run ? 'sì' : 'no'), b ? b[1] + ' ' + b[2] : sf ? 'Safari ' + sf[1] : ''].join(' · ');",
"  a.innerHTML = '<div class=\"blocco\" id=\"guasto\"><h1>La console non è partita</h1><p class=\"muted\">' + esc(cosa) + (g ? ' Errore: ' + esc(g) : '') + '</p>' +",
"    '<p class=\"hint\">' + esc(dove) + '</p><p class=\"hint\">Ricarica la pagina; se si ripete, manda una foto di questa schermata.</p>' +",
"    (v ? '' : '<p><button type=\"button\" class=\"btn pri\" onclick=\"location.reload()\">Ricarica</button></p>') + '</div>';",
"}, 12000);",
"</script>",
"<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">",
"<link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin>",
"<link rel=\"stylesheet\" href=\"https://fonts.googleapis.com/css2?family=Geist:wght@300..700&display=swap\" media=\"print\" onload=\"this.media='all'\">",
"<style>",
"/* Cosmos, la console delle app di Cosmos Technology: lo stile «Grafite» di Atlas. Fondo grafite con un alone ambra in",
"   alto, superfici morbide e arrotondate, un solo carattere (Geist), l'ambra per le azioni e l'attenzione; rosso solo per",
"   quello che non va, verde per quello che è in regola. Scuro di serie; chiaro, o come il dispositivo, da Impostazioni. */",
":root{",
"  color-scheme:dark;",
"  --bg:light-dark(#f2f3f5,#0e1114);--surf:light-dark(#ffffff,#161a1f);--surf2:light-dark(#eceef1,#1c2126);--surf3:light-dark(#e1e4e8,#262c33);",
"  --line:light-dark(rgba(18,22,27,.08),rgba(255,255,255,.065));--line2:light-dark(rgba(18,22,27,.15),rgba(255,255,255,.11));",
"  --ink:light-dark(#12161b,#f1f3f5);--ink2:light-dark(#59636d,#8f99a4);--ink3:light-dark(#8b949d,#6c7682);",
"  --acc:#ffb21e;--onacc:#17130a;--acct:light-dark(#9a6500,#ffb21e);--accs:light-dark(rgba(255,178,30,.2),rgba(255,178,30,.15));",
"  --red:light-dark(#c4362b,#ff7a70);--redbg:light-dark(#fbe7e5,rgba(255,93,82,.12));--redln:light-dark(rgba(196,54,43,.3),rgba(255,93,82,.28));",
"  --amb:light-dark(#8a5a00,#ffc35c);--ambbg:light-dark(#fbefd6,rgba(255,178,30,.13));",
"  --good:light-dark(#1f7a4d,#59d49a);--goodbg:light-dark(#e1f3e9,rgba(89,212,154,.12));",
"  --glow:light-dark(rgba(255,178,30,.13),rgba(255,178,30,.10));--sh:0 12px 32px light-dark(rgba(18,22,27,.16),rgba(0,0,0,.5));",
"  --f:\"Geist\",ui-sans-serif,system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif;",
"  --mono:ui-monospace,\"SF Mono\",Menlo,Consolas,monospace;",
"}",
":root[data-theme=light]{color-scheme:light}",
":root[data-theme=auto]{color-scheme:light dark}",
"*{box-sizing:border-box;min-width:0}",
"[hidden]{display:none!important}",
"html{-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;font-synthesis:none}",
"body{margin:0;min-height:100dvh;background:radial-gradient(130% 460px at 50% -90px,var(--glow),transparent 72%) no-repeat,var(--bg);color:var(--ink);font:16px/1.5 var(--f);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;padding-bottom:calc(env(safe-area-inset-bottom) + 104px)}",
"body.lock{overflow:hidden}",
"button,input,select,textarea{font:inherit;color:inherit}",
"p{margin:0 0 10px}",
"a{color:var(--acct)}",
"svg.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:none}",
":focus-visible{outline:2px solid var(--acc);outline-offset:2px}",
"::selection{background:color-mix(in srgb,var(--acc) 35%,transparent)}",
".wrap{max-width:720px;margin:0 auto;padding:0 18px 24px}",
"",
"/* testata: il marchio di Cosmos, Aggiorna e (sul telefono) le Impostazioni */",
".top{display:flex;align-items:center;gap:10px;padding:calc(env(safe-area-inset-top) + 14px) 0 6px}",
".logo{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:var(--surf);color:var(--acc);flex:none;box-shadow:inset 0 0 0 1px var(--line2)}",
".logo svg{width:24px;height:24px}",
".names{display:grid;flex:1;line-height:1.2}",
".names b{font-size:17px;font-weight:600;letter-spacing:-.012em}",
".names small{font-size:12.5px;color:var(--ink2)}",
".iconbtn{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;border:0;background:var(--surf);color:var(--ink);cursor:pointer;flex:none;box-shadow:inset 0 0 0 1px var(--line)}",
".iconbtn:hover{background:var(--surf2)}",
".iconbtn.busy svg{animation:gira .8s linear infinite}",
"@keyframes gira{to{transform:rotate(360deg)}}",
"",
".hero{margin:16px 0 22px}",
".kick{margin:0 0 4px;font-size:13.5px;font-weight:400;color:var(--ink2)}",
".hero h1{margin:0;font-size:clamp(38px,11.5vw,46px);font-weight:300;line-height:1.08;letter-spacing:-.03em}",
".hero h1 span{font-size:.42em;font-weight:500;letter-spacing:-.005em;color:var(--ink2);white-space:nowrap;display:inline-block}",
".hero .sub{margin:8px 0 0;color:var(--ink2);font-size:15px}",
".hero .sub b{color:var(--ink);font-weight:600}",
"",
"/* avvisi in cima: rosso quello che ferma, ambra quello da guardare */",
".alert{display:flex;gap:12px;align-items:flex-start;margin:0 0 16px;padding:14px 16px;border-radius:20px;background:var(--redbg);color:var(--red);border:1px solid var(--redln)}",
".alert.amb{background:var(--ambbg);color:var(--amb);border-color:color-mix(in srgb,var(--acc) 34%,transparent)}",
".alert svg.i{margin-top:2px}",
".alert div{flex:1}",
".alert b{display:block;font-weight:600}",
".alert p{margin:2px 0 0;font-size:14.5px;line-height:1.45;color:inherit;opacity:.92}",
".alert .btn{margin-top:10px}",
"",
"/* le sezioni: sul telefono una barra sospesa in vetro; da 1000 punti una colonna a sinistra */",
".tabs{position:fixed;left:14px;right:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:30;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-items:center;max-width:560px;height:64px;margin:0 auto;padding:0 6px;border-radius:32px;background:color-mix(in srgb,var(--surf) 84%,transparent);backdrop-filter:saturate(160%) blur(18px);-webkit-backdrop-filter:saturate(160%) blur(18px);box-shadow:var(--sh),inset 0 0 0 1px var(--line2)}",
".tabs>button{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;height:56px;padding:0;border:0;border-radius:26px;background:none;color:var(--ink2);font-size:11px;font-weight:500;line-height:1.1;cursor:pointer}",
".tabs>button svg.i{width:22px;height:22px}",
".tabs>button[aria-current=page]{color:var(--ink);font-weight:600}",
".tabs>button[aria-current=page] svg.i{color:var(--acct)}",
".tabs>button.side-only{display:none}",
".tabs .n{position:absolute;top:3px;left:calc(50% + 6px);min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--red);color:#fff;font-size:11px;font-weight:700;line-height:18px}",
"",
"/* segmenti e filtri */",
".seg{display:flex;gap:2px;padding:4px;border-radius:24px;background:var(--surf);box-shadow:inset 0 0 0 1px var(--line);overflow-x:auto;scrollbar-width:none}",
".seg::-webkit-scrollbar{display:none}",
".seg button{appearance:none;flex:1 1 auto;min-height:38px;padding:0 13px;border:0;border-radius:20px;background:transparent;color:var(--ink2);font-weight:500;font-size:14px;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s}",
".seg button[aria-pressed=true]{background:light-dark(#12161b,var(--surf3));color:light-dark(#fff,var(--ink));font-weight:600}",
".seg button.busy{opacity:.55;cursor:progress}",
".seg.sm{display:inline-flex}",
".seg.sm button{flex:none;min-height:34px;padding:0 13px}",
".claude-seg{max-width:380px;margin:0 0 16px}",
".ass-stato{margin-bottom:18px}",
".ass-stato h3{margin-bottom:4px}",
".ass-stato .spieg{margin:0 0 12px}",
".fld .seg{margin:0}",
".sheet .seg,.card .seg{background:var(--surf2);box-shadow:none}",
".sheet .card .seg{background:var(--surf3)}",
"",
"h2{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:28px 0 12px;font-size:18px;font-weight:600;line-height:1.25;letter-spacing:-.012em}",
"h2:first-child{margin-top:0}",
"h3{margin:0 0 8px;font-size:15.5px;font-weight:600;line-height:1.3}",
".card{margin:0 0 14px;padding:16px;border-radius:22px;background:var(--surf);box-shadow:inset 0 0 0 1px var(--line)}",
".card>:last-child{margin-bottom:0}",
".sheet .card{background:var(--surf2);box-shadow:none}",
".muted{color:var(--ink2)}",
".hint{display:block;margin:4px 0 12px;font-size:13.5px;line-height:1.45;color:var(--ink2)}",
".foot{margin:34px 0 0;font-size:12.5px;color:var(--ink3);text-align:center}",
"",
"/* pulsanti */",
".btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;height:48px;padding:0 18px;border:0;border-radius:16px;background:var(--surf2);color:var(--ink);font-family:var(--f);font-weight:600;font-size:15px;line-height:1;cursor:pointer;text-decoration:none;white-space:nowrap;transition:transform .08s,background .15s,opacity .15s}",
".btn:hover{background:var(--surf3)}",
".btn:active{transform:scale(.98)}",
".btn.pri{background:var(--acc);color:var(--onacc)}",
".btn.pri:hover{background:color-mix(in srgb,var(--acc) 90%,#fff)}",
".btn.dan{background:var(--redbg);color:var(--red)}",
".btn.ghost{background:transparent}",
".btn.sm{height:40px;padding:0 14px;border-radius:12px;font-size:14px}",
".btn.w{width:100%}",
".btn.icon{width:44px;height:44px;padding:0;border-radius:50%}",
".btn[disabled]{opacity:.5;cursor:progress;transform:none}",
".btn.busy{position:relative;color:transparent!important}",
".btn.busy::after{content:\"\";position:absolute;width:18px;height:18px;border-radius:50%;border:2px solid currentColor;border-color:var(--ink2) transparent var(--ink2) transparent;animation:gira .8s linear infinite}",
".btn.pri.busy::after{border-color:var(--onacc) transparent var(--onacc) transparent}",
".btn svg.i{width:18px;height:18px}",
".card .btn:not(.pri):not(.dan){background:var(--surf2)}",
".card .btn:not(.pri):not(.dan):hover{background:var(--surf3)}",
".sheet .card .btn:not(.pri):not(.dan){background:var(--surf3)}",
".acts{display:flex;flex-wrap:wrap;gap:8px}",
".acts .btn{flex:1 1 auto}",
"",
"/* campi */",
".fld{display:grid;gap:6px;margin:0 0 14px}",
".fld>span{font-size:13px;font-weight:500;color:var(--ink2)}",
"input[type=text],input[type=url],input[type=password],input[type=search],input[type=email],input[type=tel],input[type=date],select,textarea{width:100%;min-height:48px;padding:10px 14px;font-size:16px;color:var(--ink);background:var(--surf2);border:1px solid transparent;border-radius:14px;-webkit-appearance:none;appearance:none;transition:border-color .15s,background .15s,box-shadow .15s}",
".card input[type=text],.card input[type=url],.card input[type=password],.card input[type=email],.card input[type=tel],.card input[type=date],.card select,.card textarea{background-color:var(--surf2)}",
".sheet .card input[type=text],.sheet .card input[type=url],.sheet .card input[type=email],.sheet .card input[type=tel],.sheet .card input[type=date],.sheet .card select,.sheet .card textarea,.modulo input[type=text],.modulo input[type=date]{background-color:var(--surf3)}",
"select{background-image:linear-gradient(45deg,transparent 50%,var(--ink2) 50%),linear-gradient(135deg,var(--ink2) 50%,transparent 50%);background-position:calc(100% - 20px) 21px,calc(100% - 15px) 21px;background-size:5px 5px;background-repeat:no-repeat;padding-right:38px}",
"select option,select optgroup{background:var(--surf);color:var(--ink)}",
"textarea{min-height:96px;resize:vertical;line-height:1.5}",
"input::placeholder,textarea::placeholder{color:var(--ink3)}",
"input:focus,select:focus,textarea:focus{outline:none;border-color:var(--acc);background-color:var(--surf);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 22%,transparent)}",
"input[type=date]::-webkit-calendar-picker-indicator{filter:light-dark(none,invert(.8))}",
".g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}",
".chk{display:flex;align-items:center;gap:12px;min-height:44px;margin:0 0 8px;font-weight:500;cursor:pointer}",
".chk input{width:21px;height:21px;margin:0;accent-color:var(--acc);flex:none}",
".err{margin:0 0 14px;padding:10px 14px;border-radius:14px;background:var(--redbg);color:var(--red);font-weight:600;font-size:14.5px}",
".err:empty{display:none}",
".conta{float:right;font-size:12.5px;color:var(--ink3);font-weight:500}",
"",
"/* primo avvio */",
".guida ol{list-style:none;margin:0;padding:0}",
".guida li{display:flex;align-items:center;gap:12px;padding:12px 0}",
".guida li+li{border-top:1px solid var(--line)}",
".guida .n{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;flex:none;background:var(--accs);color:var(--acct);font-weight:650;font-size:14px}",
".guida li.ok .n{background:var(--goodbg);color:var(--good)}",
".guida li.ok .n svg{width:17px;height:17px}",
".guida .m{flex:1;display:grid}",
".guida .m b{font-weight:600;line-height:1.3}",
".guida .m small{font-size:13.5px;color:var(--ink2);line-height:1.4}",
".guida li.ok .m b{color:var(--ink2)}",
"",
"/* elenchi: sulle pagine righe libere con un filo fra l'una e l'altra; nei fogli dentro un riquadro */",
".list{margin:0 -10px}",
".row{position:relative;display:flex;align-items:center;gap:14px;width:100%;min-height:60px;padding:10px;border:0;border-radius:16px;background:transparent;text-align:left;color:var(--ink);cursor:pointer;-webkit-appearance:none;appearance:none;font-family:var(--f)}",
".row.ro,.row[disabled]{cursor:default}",
"button.row:hover:not([disabled]){background:color-mix(in srgb,var(--ink) 4%,transparent)}",
".row+.row::before{content:\"\";position:absolute;top:0;right:10px;left:10px;border-top:1px solid var(--line)}",
".sheet .list,.card .list{margin:0;border-radius:20px;background:var(--surf2);overflow:hidden}",
".sheet .card .list{background:var(--surf3)}",
".sheet .list .row,.card .list .row{padding:10px 16px;border-radius:0}",
".sheet .list .row+.row::before,.card .list .row+.row::before{left:16px;right:0}",
".row .m{flex:1;display:grid;gap:2px}",
".row .m b{font-weight:550;font-size:15.5px;line-height:1.3}",
".row .m>span{font-size:13.5px;color:var(--ink2);line-height:1.4}",
".row .m small{font-size:12.5px;color:var(--ink3);line-height:1.35;overflow-wrap:anywhere}",
".row .m>.tit{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--ink);font-size:15.5px}",
".row .s{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:6px;text-align:right}",
".row .s .t{font-size:12.5px;color:var(--ink2);white-space:nowrap}",
".row .s b{font-weight:600}",
".row .s small{font-size:12.5px;color:var(--ink2)}",
".row .chev{width:18px;height:18px;color:var(--ink3)}",
".empty{margin:0;padding:24px 20px;border-radius:22px;background:var(--surf);box-shadow:inset 0 0 0 1px var(--line);color:var(--ink2);text-align:center;font-size:15px}",
".sheet .empty{background:var(--surf2);box-shadow:none}",
".hd{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px}",
".hd h2{margin:0}",
".filtri{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}",
".fch{appearance:none;min-height:36px;padding:0 14px;border:0;border-radius:999px;background:var(--surf);box-shadow:inset 0 0 0 1px var(--line);color:var(--ink2);font:500 13.5px var(--f);cursor:pointer}",
".fch[aria-pressed=true]{background:light-dark(#12161b,var(--surf3));color:light-dark(#fff,var(--ink));box-shadow:none;font-weight:600}",
".fch svg{width:15px;height:15px;vertical-align:-3px;margin-right:4px}",
".srch{margin:0 0 12px}",
".srch input{background:var(--surf);border-color:var(--line);border-radius:16px}",
"",
".meter{display:block;height:6px;margin:6px 0 2px;border-radius:99px;background:var(--surf3);overflow:hidden}",
".meter i{display:block;height:100%;border-radius:99px;background:var(--ink2);min-width:3px}",
".meter.amb i{background:var(--acc)}",
".meter.red i{background:var(--red)}",
".meter.big{height:9px;margin:10px 0 8px}",
"",
".chip{display:inline-flex;align-items:center;gap:5px;min-height:22px;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;line-height:1.25;background:var(--surf2);color:var(--ink2);white-space:nowrap}",
".sheet .list .chip{background:var(--surf3)}",
".chip.red{background:var(--redbg);color:var(--red)}",
".chip.amb{background:var(--ambbg);color:var(--amb)}",
".chip.okk{background:var(--goodbg);color:var(--good)}",
"",
"/* l'app di un cliente: il marchio piccolo e il nome */",
".app-tag{display:inline-flex;align-items:center;gap:5px;color:var(--ink2);white-space:nowrap}",
".app-tag svg{width:14px;height:14px;color:var(--acct);flex:none}",
".appi{display:grid;place-items:center;width:46px;height:46px;border-radius:15px;background:var(--surf2);color:var(--acc);flex:none;box-shadow:inset 0 0 0 1px var(--line)}",
".appi svg{width:26px;height:26px}",
".appi.grande{width:60px;height:60px;border-radius:19px}",
".appi.grande svg{width:34px;height:34px}",
".sh-app{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:13.5px;color:var(--ink2)}",
".sh-app svg{width:16px;height:16px;color:var(--acct)}",
".sh-app b{font-family:var(--mono);font-weight:600;color:var(--ink);letter-spacing:.02em}",
"",
"/* casa delle app: il canone del mese, gli incassi in barre, quello da seguire e le app */",
".le-app-hd{margin-top:22px}",
"@container (min-width:760px){.casa .le-app-hd{margin-top:26px}.casa>.col>.hd:first-child{margin-top:26px}}",
".mesi12{display:flex;align-items:flex-end;gap:5px;height:64px;margin:16px 0 6px}",
".mesi12 i{flex:1;min-height:3px;border-radius:4px 4px 2px 2px;background:color-mix(in srgb,var(--ink) 16%,transparent)}",
".mesi12 i.ora{background:var(--acc)}",
".mesi12-x{display:flex;justify-content:space-between;font-size:11.5px;color:var(--ink2)}",
".mesi12-x b{color:var(--ink);font-weight:600}",
".alb{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 8px;padding:12px 14px;border:1px solid var(--redln);border-radius:20px;background:var(--redbg);color:var(--ink);text-align:left;font-family:var(--f);cursor:pointer}",
".alb .ai{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:color-mix(in srgb,var(--red) 16%,transparent);color:var(--red)}",
".alb .m{flex:1;display:grid;gap:2px}",
".alb b{font-size:15.5px;font-weight:600}",
".alb .m>span{font-size:13px;line-height:1.35;color:light-dark(#8c3a33,#d9b3b0);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}",
".alb.ok{border-color:transparent;background:var(--goodbg);cursor:default}",
".alb.ok .ai{background:color-mix(in srgb,var(--good) 18%,transparent);color:var(--good)}",
".alb.ok .m>span{color:var(--good)}",
".app-row .m b{font-size:16.5px;font-weight:600}",
".row .m .rosso{color:var(--red);font-weight:600}",
".app-row .s b{font-size:16px}",
"",
"/* stato dell'abbonamento */",
".stato{padding:16px 18px;border-radius:22px;margin:0 0 14px;background:var(--surf2)}",
".stato.okk{background:var(--goodbg);color:var(--good)}",
".stato.amb{background:var(--ambbg);color:var(--amb)}",
".stato.red{background:var(--redbg);color:var(--red);box-shadow:inset 0 0 0 1px var(--redln)}",
".stato b.t{display:block;font-size:22px;font-weight:600;letter-spacing:-.015em;margin:0 0 4px}",
".stato p{margin:0 0 4px;font-size:14.5px;line-height:1.45;color:inherit}",
".stato .btn{margin-top:12px}",
".stato .piano{color:var(--ink2)}",
".stato.okk .piano,.stato.amb .piano,.stato.red .piano{color:inherit;opacity:.85}",
".spieg{margin:10px 0 0;font-size:14px;line-height:1.45;color:var(--ink2)}",
"",
"/* scheda del cliente */",
".conn{background:color-mix(in srgb,var(--acc) 7%,var(--surf2))!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--acc) 22%,transparent)!important}",
".kv{display:grid;gap:2px;margin:0 0 12px}",
".kv>span{font-size:13px;font-weight:500;color:var(--ink2)}",
".kv .val{display:flex;align-items:center;gap:6px}",
".kv .val>*:first-child{flex:1}",
".code{font-family:var(--mono);font-size:24px;font-weight:600;letter-spacing:.04em;user-select:all;-webkit-user-select:all}",
".url{font-family:var(--mono);font-size:13px;line-height:1.45;color:var(--ink);overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}",
".kv .btn.icon{background:var(--surf3)}",
".ok-banner{display:flex;gap:10px;align-items:center;margin:0 0 14px;padding:12px 14px;border-radius:16px;background:var(--goodbg);color:var(--good);font-weight:600}",
".nums{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:14.5px;color:var(--ink2)}",
".nums b{color:var(--ink);font-weight:600}",
".conf{margin:12px 0 0;padding:14px;border-radius:16px;background:var(--surf3)}",
".conf p{font-size:14.5px;line-height:1.45}",
".sheet .conf input[type=email]{background-color:var(--surf2)}",
"/* impostazioni in sezioni: sul telefono l'elenco, poi una sezione alla volta */",
".setidx .row .ico{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:var(--surf2);color:var(--ink2);flex:none}",
".setidx .row .ico svg.i{width:20px;height:20px}",
".setidx .row .ico.red{background:var(--redbg);color:var(--red)}",
".setidx .row .ico.amb{background:var(--ambbg);color:var(--amb)}",
".setidx .row.sel{background:transparent}",
".setidx .row.sel .chev{color:var(--ink3)}",
".imp.aperta>.hero,.imp.aperta .setidx{display:none}",
".imp:not(.aperta) .imp-sez{display:none}",
".imp-sez>.indietro{display:inline-flex;align-items:center;gap:2px;margin:4px 0 2px -8px;padding:6px 10px 6px 4px;border:0;border-radius:12px;background:none;color:var(--ink2);font:500 15px/1.2 var(--f);cursor:pointer}",
".imp-sez>.indietro:hover{color:var(--ink);background:var(--surf2)}",
".imp-sez>.indietro svg.i{width:20px;height:20px}",
".sez-tit{margin:6px 0 16px;font-size:30px;font-weight:300;letter-spacing:-.02em;line-height:1.15}",
".card h3.sotto{margin:24px -16px 12px;padding:18px 16px 0;border-top:1px solid var(--line)}",
"/* l'assistente: il fumetto in alto (sul telefono) o nella colonna, la chat, i riepiloghi da confermare */",
".iconbtn.ass-btn{color:var(--acct)}",
".iconbtn.ass-btn[hidden],.tabs>.nav-ass{display:none}   /* sul telefono il fumetto sta in alto, non fra le sezioni in basso */",
".ass-barra{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:28px}",
".ass-barra .lnk{font-size:14px;font-weight:550;color:var(--ink2)}",
".ass-barra .lnk:disabled{opacity:.5;cursor:default}",
".ass-leggi{display:inline-flex;align-items:center;gap:6px}",
".ass-leggi svg.i{width:17px;height:17px}",
".ass-intro{display:grid;gap:14px}",
".ass-intro>.btn{justify-self:start}",
".ass-big{margin:0;font-size:17px;line-height:1.5;color:var(--ink)}",
".ass-intro .hint{margin:0}",
".ass-sugg{display:flex;flex-wrap:wrap;gap:8px}",
".dchip{appearance:none;min-height:40px;padding:8px 14px;border:0;border-radius:999px;background:var(--surf2);color:var(--ink);font:500 14px/1.3 var(--f);text-align:left;cursor:pointer}",
".dchip:hover{background:var(--surf3)}",
".ass-log{display:grid;gap:16px;padding-bottom:4px}",
".ass-tu{justify-self:end;max-width:86%;padding:10px 15px;border-radius:20px 20px 6px 20px;background:var(--acc);color:var(--onacc);font-size:16px;line-height:1.4;white-space:pre-wrap;overflow-wrap:anywhere}",
".ass-ai{display:grid;gap:10px;font-size:16px;line-height:1.5;color:var(--ink);overflow-wrap:anywhere}",
".ass-ai p{margin:0}",
".ass-ai ul{margin:0;padding-left:22px}",
".ass-ai li+li{margin-top:3px}",
".ass-err p:first-child{color:var(--red)}",
".ass-dots{display:inline-flex;gap:5px;padding:6px 0}",
".ass-dots i{width:8px;height:8px;border-radius:50%;background:var(--ink3);animation:assPunto 1.1s infinite ease-in-out}",
".ass-dots i:nth-child(2){animation-delay:.15s}",
".ass-dots i:nth-child(3){animation-delay:.3s}",
"@keyframes assPunto{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}",
".ass-carta{display:grid;gap:8px;padding:14px 14px 12px;border-radius:18px;background:var(--surf2);box-shadow:inset 0 0 0 1px var(--line)}",
".ass-carta-h{display:flex;align-items:center;gap:6px;margin:0;font-size:13px;font-weight:650;color:var(--acct)}",
".ass-carta-h svg.i{width:16px;height:16px;stroke-width:2.4}",
".ass-carta-t{font-size:16px;line-height:1.35;font-weight:650}",
".ass-carta dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 14px;margin:0;font-size:14.5px;line-height:1.4}",
".ass-carta dt{color:var(--ink2)}",
".ass-carta dd{margin:0;color:var(--ink);overflow-wrap:anywhere}",
".ass-carta-esito{margin:0;font-size:14.5px;color:var(--ink2)}",
".ass-carta .err{margin:0}",
".ass-carta-az{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}",
".ass-carta-az .btn{flex:1 1 auto;height:46px}",
".sheet .ass-carta .btn:not(.pri):not(.dan){background:var(--surf3)}",
".ass-carta.s-fatta .ass-carta-h{color:var(--good)}",
".ass-carta.s-errore .ass-carta-h{color:var(--red)}",
".ass-carta.s-lasciata,.ass-carta.s-scartata{background:transparent}",
".ass-carta.s-lasciata .ass-carta-h,.ass-carta.s-scartata .ass-carta-h{color:var(--ink3)}",
".ass-carta.s-lasciata :is(dl,.ass-carta-t),.ass-carta.s-scartata :is(dl,.ass-carta-t){opacity:.55}",
".ass-carta.rossa.s-attesa{background:var(--redbg);box-shadow:none}",
".ass-carta.rossa.s-attesa .ass-carta-h{color:var(--red)}",
".ass-carta .btn.dan{background:#c4372d;color:#fff}   /* bianco su rosso scuro: si legge anche nel tema grafite */",
".sh-foot .ass-piede{flex:1 1 100%;display:grid;gap:8px;min-width:0}",
".ass-in{display:flex;align-items:flex-end;gap:10px}",
".ass-in textarea{flex:1;min-width:0;min-height:48px;max-height:140px;margin:0;padding:13px 16px;resize:none;border:0;border-radius:24px;background:var(--surf2);color:var(--ink);font:inherit;font-size:16px;line-height:1.3}",
".ass-in textarea:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--acc)}",
".sh-foot .ass-in .btn{flex:none;width:48px;height:48px;padding:0;border-radius:50%}",
".ass-in .btn svg.i{width:22px;height:22px;stroke-width:2}",
".sh-foot .ass-in .ass-mic{background:var(--surf2);color:var(--ink)}",
".sh-foot .ass-in .ass-mic.on{background:var(--red);color:#fff;animation:assAscolta 1.6s ease-out infinite}",
"@keyframes assAscolta{0%{box-shadow:0 0 0 0 rgba(216,68,58,.45)}100%{box-shadow:0 0 0 14px rgba(216,68,58,0)}}",
".ass-voce{display:flex;align-items:center;gap:10px;padding:6px 6px 6px 14px;border-radius:999px;background:var(--accs);color:var(--acct);font-size:14.5px;font-weight:600}",
".ass-voce[hidden]{display:none}",
".ass-voce .t{flex:1;min-width:0;color:var(--ink)}",
".ass-voce .lnk{flex:none;min-height:34px;padding:0 12px}",
".ass-onda{display:inline-flex;align-items:center;gap:3px;height:18px}",
".ass-onda i{width:3px;height:6px;border-radius:2px;background:currentColor;opacity:.5}",
".ass-voce[data-stato=ascolto] .ass-onda i{animation:assOnda .9s ease-in-out infinite;opacity:1}",
".ass-voce[data-stato=ascolto] .ass-onda i:nth-child(2){animation-delay:.15s}",
".ass-voce[data-stato=ascolto] .ass-onda i:nth-child(3){animation-delay:.3s}",
".ass-voce[data-stato=ascolto] .ass-onda i:nth-child(4){animation-delay:.45s}",
".ass-voce[data-stato=parlo] .ass-onda i{animation:assOnda 1.3s ease-in-out infinite;opacity:.8}",
"@keyframes assOnda{0%,100%{height:5px}50%{height:16px}}",
".ass-torna{display:inline-flex;align-items:center;gap:2px;margin:0 0 10px -4px;color:var(--ink2);font-weight:550}",
".ass-torna svg.i{width:18px;height:18px}",
"@media (prefers-reduced-motion:reduce){.sh-foot .ass-in .ass-mic.on,.ass-dots i,.ass-voce .ass-onda i{animation:none}}",
".ver{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0;font-size:17px}",
"#cfg-ponte .spieg{margin:8px 0 0}",
"#cfg-ponte .btn.w{margin-top:14px}",
".mandata{display:flex;align-items:flex-start;gap:8px;margin:12px 0 0}",
".mandata svg.i{width:17px;height:17px;margin-top:1px;color:var(--good)}",
".modulo{margin:0 0 14px;padding:16px;border-radius:22px;background:var(--surf2);box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--acc) 45%,transparent)}",
".contatti{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}",
".dalbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:-6px 0 12px;padding:8px 10px;border-radius:12px;background:var(--ambbg);color:var(--ink);font-size:14px;line-height:1.4}",
".dalbar .acts{display:flex;gap:6px;margin:0}",
"",
"/* soldi */",
".cifre{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0 0 14px}",
".cifra{padding:14px 16px;border-radius:20px;background:var(--surf);box-shadow:inset 0 0 0 1px var(--line)}",
".sheet .cifra{background:var(--surf2);box-shadow:none}",
".cifra span{display:block;font-size:12.5px;font-weight:500;color:var(--ink2)}",
".cifra b{display:block;margin-top:2px;font-size:24px;font-weight:400;letter-spacing:-.02em}",
".cifra small{display:block;font-size:12.5px;color:var(--ink3)}",
".barra{display:block;height:6px;margin-top:6px;border-radius:99px;background:var(--surf3);overflow:hidden}",
".barra i{display:block;height:100%;background:var(--acc);border-radius:99px}",
"",
"/* fogli che salgono dal basso */",
"#sheet{position:fixed;inset:0;z-index:50;display:flex;align-items:flex-end;justify-content:center}",
".scrim{position:absolute;inset:0;background:light-dark(rgba(14,16,18,.42),rgba(0,0,0,.66));animation:fade .2s ease-out}",
".sheet{position:relative;width:100%;max-width:620px;max-height:calc(100dvh - 12px);display:flex;flex-direction:column;background:var(--surf);border-radius:28px 28px 0 0;box-shadow:0 -12px 40px rgba(0,0,0,.25),inset 0 1px 0 var(--line2);animation:su .28s cubic-bezier(.2,.85,.25,1)}",
".sh-head{display:flex;align-items:center;gap:10px;padding:16px 14px 10px 20px}",
".sh-head h2{flex:1;margin:0;font-size:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}",
".sh-head .btn.icon{background:var(--surf2)}",
".sh-tabs{padding:0 16px 10px}",
".sh-body{flex:1;overflow:auto;padding:4px 16px 24px;overscroll-behavior:contain}",
".sh-foot{display:flex;gap:10px;padding:12px 16px calc(env(safe-area-inset-bottom) + 12px);border-top:1px solid var(--line)}",
".sh-foot .btn{flex:1 1 0;height:52px;border-radius:18px}",
"@keyframes fade{from{opacity:0}}",
"@keyframes su{from{transform:translateY(40px);opacity:.4}}",
"@media (min-width:700px){#sheet{align-items:center}.sheet{border-radius:28px;max-height:min(88dvh,900px)}}",
"#sheet.fermo .scrim,#sheet.fermo .sheet{animation:none}   /* già aperto: cambia solo il contenuto */",
"@media (prefers-reduced-motion:reduce){.scrim,.sheet{animation:none}}",
"",
"#toast{position:fixed;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 96px);z-index:70;display:grid;justify-items:center;gap:8px;padding:0 16px;pointer-events:none}",
".toast{max-width:560px;padding:12px 16px;border-radius:16px;background:light-dark(#12161b,#f1f3f5);color:light-dark(#f1f3f5,#12161b);font-size:14.5px;font-weight:550;line-height:1.4;box-shadow:var(--sh);animation:su .25s ease-out}",
".toast.ko{background:#d8443a;color:#fff}",
"body.lock #toast{bottom:calc(env(safe-area-inset-bottom) + 18px)}",
".blocco{margin:60px auto;max-width:440px;text-align:center}",
".blocco h1{font-size:26px;font-weight:600;letter-spacing:-.02em;margin:0 0 10px}",
".load{margin:60px 0;text-align:center;color:var(--ink2)}",
".passi{margin:0 0 16px;padding-left:22px;line-height:1.5;color:var(--ink2);font-size:15px}",
".passi li{margin:0 0 6px}",
".passi b{color:var(--ink);font-weight:600}",
".codice-grande{margin:18px 0 6px;text-align:center;font-family:var(--mono);font-size:46px;font-weight:600;letter-spacing:.08em;color:var(--ink);user-select:all;-webkit-user-select:all}",
".codice-grande span{display:inline-block;width:.4em}",
".codice-in{font-family:var(--mono);font-size:22px;letter-spacing:.12em}",
".row.disp{cursor:default}",
".lnk{border:0;padding:0;background:none;color:var(--acct);font:inherit;font-weight:600;text-decoration:none;cursor:pointer}",
".lnk:hover{text-decoration:underline;text-underline-offset:3px}",
".btn.grande{height:56px;font-size:16.5px;border-radius:18px}",
".btn.grande svg.i{width:22px;height:22px}",
".oppure{display:flex;align-items:center;gap:12px;margin:18px 0 14px;color:var(--ink3);font-size:13px;font-weight:500}",
".oppure::before,.oppure::after{content:\"\";flex:1;border-top:1px solid var(--line)}",
".qr-box{display:grid;justify-items:center;gap:10px;margin:2px 0 4px}",
".qr{width:min(300px,76vw);padding:10px;border-radius:18px;background:#fff;box-shadow:var(--sh)}",
".qr svg{display:block;width:100%;height:auto}",
".qr-testo{margin:0;max-width:340px;text-align:center;font-size:14.5px;color:var(--ink2)}",
".qr-testo b{color:var(--ink)}",
".codice-grande.medio{margin:6px 0 2px;font-size:32px}",
"/* il cliente scelto nell'elenco, mentre la sua scheda è aperta accanto */",
".row.sel{background:color-mix(in srgb,var(--acc) 9%,transparent)}",
".row.sel .chev{color:var(--acct)}",
"/* colonne affiancate quando c'è posto: sul telefono una sotto l'altra */",
"#app{container-type:inline-size}",
".colonne>.col+.col{margin-top:28px}",
".nav-top,.nav-piede{display:none}",
"@container (min-width:760px){",
"  .cifre{grid-template-columns:repeat(4,minmax(0,1fr))}",
"  .list.clienti .row .m{grid-template-columns:minmax(0,1.45fr) minmax(0,1.15fr) minmax(0,.9fr);align-items:center;column-gap:24px}",
"  .colonne{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 40px;align-items:start}",
"  .colonne.largo{grid-template-columns:minmax(0,1.7fr) minmax(0,1fr)}",
"  .colonne.uno{display:block}",
"  .colonne>.col+.col{margin-top:0}",
"  .colonne>.col>h2:first-child,.colonne>.col>.hd:first-child{margin-top:0}",
"  .colonne>.col>h2:first-child{min-height:40px}   /* alla stessa altezza della testata con il pulsante, nell'altra colonna */",
"  /* le impostazioni: l'elenco delle sezioni a sinistra, quella scelta accanto */",
"  .imp.aperta>.hero{display:block}",
"  .imp-corpo{display:grid;grid-template-columns:minmax(250px,300px) minmax(0,1fr);gap:0 36px;align-items:start}",
"  .imp .setidx,.imp.aperta .setidx{display:block;position:sticky;top:24px}",
"  .imp .imp-sez,.imp:not(.aperta) .imp-sez{display:block}",
"  .imp-sez>.indietro{display:none}",
"  .setidx .row.sel{background:color-mix(in srgb,var(--acc) 9%,transparent)}",
"  .setidx .row.sel .chev{color:var(--acct)}",
"}",
"/* schermi grandi (iPad in orizzontale, computer): le sezioni a sinistra, la pagina larga */",
"@media (min-width:1000px){",
"  :root{--nav:256px}",
"  body.con-nav{padding-bottom:0}",
"  body.con-nav .top,body.con-nav .foot{display:none}",
"  body.con-nav .wrap{max-width:none;margin:0 0 0 var(--nav);padding:30px 44px 48px}",
"  body.con-nav #app{max-width:1160px;margin:0 auto}",
"  body.con-nav .hero{margin-top:6px}",
"  body.con-nav #toast{left:var(--nav);bottom:28px}",
"  .tabs{top:0;left:0;right:auto;bottom:0;width:var(--nav);max-width:none;height:auto;margin:0;display:flex;flex-direction:column;align-items:stretch;gap:2px;padding:calc(env(safe-area-inset-top) + 22px) 14px 16px;border-radius:0;background:color-mix(in srgb,var(--surf) 55%,var(--bg));box-shadow:inset -1px 0 0 var(--line);backdrop-filter:none;-webkit-backdrop-filter:none}",
"  .tabs .nav-top{display:flex;align-items:center;gap:11px;margin:0 6px 24px}",
"  .tabs .nav-top{order:-2}",
"  .tabs .nav-ass{order:-1;display:flex;align-items:center;gap:12px;height:46px;margin:0 0 16px;padding:0 14px;border:0;border-radius:14px;background:var(--accs);color:var(--acct);font:600 15px var(--f);cursor:pointer}",
"  .tabs .nav-ass svg.i{width:21px;height:21px}",
"  .tabs .nav-ass:hover,.tabs .nav-ass[aria-current]{background:color-mix(in srgb,var(--acc) 24%,transparent)}",
"  .tabs>button,.tabs>button.side-only{display:flex;flex-direction:row;justify-content:flex-start;gap:12px;height:46px;padding:0 12px;border-radius:14px;font-size:15px;font-weight:500}",
"  .tabs>button svg.i{width:21px;height:21px}",
"  .tabs>button:hover{background:var(--surf2);color:var(--ink)}",
"  .tabs>button[aria-current=page]{background:var(--surf2)}",
"  .tabs .n{position:static;margin-left:auto}",
"  .tabs .nav-piede{display:grid;gap:2px;margin-top:auto;padding:14px 6px 0;border-top:1px solid var(--line)}",
"  .tabs .nav-piede small{font-size:12px;line-height:1.45;color:var(--ink3);overflow-wrap:anywhere}",
"  .tabs .nav-piede .btn{justify-content:flex-start;gap:10px;height:40px;margin:0 0 6px;padding:0 10px;background:transparent;color:var(--ink2);font-weight:500}",
"  .tabs .nav-piede .btn:hover{background:var(--surf2);color:var(--ink)}",
"}",
"/* e con ancora più posto: la scheda del cliente resta aperta accanto all'elenco, che si può ancora usare */",
"@media (min-width:1100px){",
"  :root{--dock:min(480px,38vw)}",
"  body.dock .wrap{margin-right:var(--dock)}",
"  body.dock #toast{right:var(--dock)}",
"  body.lock.dock{overflow:auto}",
"  #sheet.dock{left:auto;width:var(--dock);align-items:stretch}",
"  #sheet.dock .scrim{display:none}",
"  #sheet.dock .sheet{max-width:none;max-height:none;height:100%;border-radius:0;box-shadow:inset 1px 0 0 var(--line);animation:da-destra .22s cubic-bezier(.2,.85,.25,1)}",
"  #sheet.dock .sh-head{padding-top:calc(env(safe-area-inset-top) + 18px)}",
"}",
"@keyframes da-destra{from{transform:translateX(28px);opacity:.4}}",
"@media (prefers-reduced-motion:reduce){#sheet.dock .sheet{animation:none}}",
"#scanner{position:fixed;inset:0;z-index:80;background:#000;color:#fff}",
"#scanner video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}",
".sc-mirino{position:absolute;left:50%;top:44%;width:min(68vw,68vh,340px);aspect-ratio:1;transform:translate(-50%,-50%);border-radius:22px;box-shadow:0 0 0 100vmax rgba(0,0,0,.45);outline:3px solid rgba(255,178,30,.95);outline-offset:-3px}",
".sc-sotto{position:absolute;left:0;right:0;bottom:0;display:grid;justify-items:center;gap:12px;padding:16px 20px calc(env(safe-area-inset-bottom) + 22px);text-align:center}",
".sc-sotto p{margin:0;max-width:360px;font-size:15.5px;font-weight:550;text-shadow:0 1px 3px rgba(0,0,0,.6)}",
".sc-sotto .btn{min-width:160px;background:rgba(255,255,255,.16);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}",
"</style>",
"</head>",
"<body>",
"<div class=\"wrap\">",
"  <header class=\"top\">",
"    <span class=\"logo\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"3.6\"/><ellipse cx=\"12\" cy=\"12\" rx=\"10\" ry=\"4.2\" transform=\"rotate(-24 12 12)\"/></svg></span>",
"    <span class=\"names\"><b>Cosmos</b><small>Cosmos Technology</small></span>",
"    <button type=\"button\" class=\"iconbtn ass-btn\" data-act=\"ass-apri\" aria-label=\"Assistente\" title=\"Assistente\" hidden><svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M20 11.5a7.5 7.5 0 0 1-11.1 6.6L4 19.5l1.4-4.6A7.5 7.5 0 1 1 20 11.5z\"/><path d=\"M12.5 7.6c.3 1.8 1 2.5 2.8 2.8-1.8.3-2.5 1-2.8 2.8-.3-1.8-1-2.5-2.8-2.8 1.8-.3 2.5-1 2.8-2.8z\"/></svg></button>",
"    <button type=\"button\" class=\"iconbtn\" data-act=\"aggiorna\" aria-label=\"Aggiorna\" title=\"Aggiorna\"><svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7\"/></svg></button>",
"    <button type=\"button\" class=\"iconbtn\" data-act=\"tab\" data-v=\"impostazioni\" aria-label=\"Impostazioni\" title=\"Impostazioni\"><svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M4 7h9M17 7h3M4 17h3M11 17h9\"/><circle cx=\"15\" cy=\"7\" r=\"2\"/><circle cx=\"9\" cy=\"17\" r=\"2\"/></svg></button>",
"  </header>",
"  <main id=\"app\"><p class=\"load\">Un attimo…</p></main>",
"</div>",
"<nav class=\"tabs\" id=\"tabs\" aria-label=\"Sezioni\" hidden></nav>",
"<div id=\"sheet\" hidden></div>",
"<div id=\"toast\" aria-live=\"polite\"></div>",
"<script>",
"/* QR della console: lo crea (nella pagina su Google e nell'app, per collegare un dispositivo) e lo legge dalla",
"   fotocamera (nell'app, con «Inquadra il QR»). Testo in modalità byte (UTF-8). Nessuna libreria: le stesse tabelle",
"   servono a scrivere e a leggere, con il metodo della norma ISO/IEC 18004.",
"   Non si incolla su Google: build.py lo mette dentro la pagina della console. Prove: test/check_qr.js.",
"   Niente template fra apici inversi qui dentro: Google, prima di servire la pagina, toglie i commenti con un lettore",
"   che non li conosce (vedi pannello.html). */",
"var QR = (function () {",
"  'use strict';",
"",
"  /* ---------- campo GF(256), polinomio 0x11D ---------- */",
"  var ESP = new Uint8Array(512), LOG = new Uint8Array(256);",
"  (function () {",
"    var x = 1;",
"    for (var i = 0; i < 255; i++) { ESP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; }",
"    for (i = 255; i < 512; i++) ESP[i] = ESP[i - 255];",
"  })();",
"  function mul(a, b) { return a && b ? ESP[LOG[a] + LOG[b]] : 0; }",
"  function div(a, b) { return a ? ESP[(LOG[a] + 255 - LOG[b]) % 255] : 0; }",
"  function pot(a, p) { return p === 0 ? 1 : a ? ESP[(LOG[a] * p) % 255] : 0; }",
"  function pop(x) { var n = 0; while (x) { n += x & 1; x >>>= 1; } return n; }",
"",
"  /* ---------- tabelle: per livello di correzione (L, M, Q, H) e versione (1-40) ---------- */",
"  var LIVELLI = {L: 0, M: 1, Q: 2, H: 3}, BIT_LIVELLO = [1, 0, 3, 2];",
"  var ECC = [   // codeword di correzione per blocco",
"    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],",
"    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],",
"    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],",
"    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]];",
"  var BLOCCHI = [   // blocchi di correzione",
"    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],",
"    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],",
"    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],",
"    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]];",
"  function moduliDati(v) {   // moduli per dati e correzione, senza gli schemi fissi",
"    var r = (16 * v + 128) * v + 64;",
"    if (v >= 2) { var n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }",
"    return r;",
"  }",
"  function codewordDati(v, l) { return Math.floor(moduliDati(v) / 8) - ECC[l][v] * BLOCCHI[l][v]; }",
"  function blocchi(v, l) {   // il blocco i ha lung - ec + (i < corti ? 0 : 1) codeword di dati",
"    var nb = BLOCCHI[l][v], raw = Math.floor(moduliDati(v) / 8);",
"    return {nb: nb, ec: ECC[l][v], raw: raw, corti: nb - raw % nb, lung: Math.floor(raw / nb)};",
"  }",
"  function posAllineamento(v) {",
"    if (v === 1) return [];",
"    var n = Math.floor(v / 7) + 2, lato = v * 4 + 17, passo = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6];",
"    for (var p = lato - 7; r.length < n; p -= passo) r.splice(1, 0, p);",
"    return r;",
"  }",
"",
"  /* ---------- schemi fissi, formato e versione ---------- */",
"  function schema(v) {   // per una versione: quali moduli sono fissi (funz) e il loro colore (scuro)",
"    var n = v * 4 + 17, scuro = [], funz = [], i, j, dx, dy;",
"    for (i = 0; i < n; i++) { scuro.push(new Uint8Array(n)); funz.push(new Uint8Array(n)); }",
"    function metti(x, y, s) { scuro[y][x] = s ? 1 : 0; funz[y][x] = 1; }",
"    for (i = 0; i < n; i++) { metti(6, i, i % 2 === 0); metti(i, 6, i % 2 === 0); }",
"    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) {",
"      for (dy = -4; dy <= 4; dy++) for (dx = -4; dx <= 4; dx++) {",
"        var d = Math.max(Math.abs(dx), Math.abs(dy)), x = c[0] + dx, y = c[1] + dy;",
"        if (x >= 0 && x < n && y >= 0 && y < n) metti(x, y, d !== 2 && d !== 4);",
"      }",
"    });",
"    var pa = posAllineamento(v), k = pa.length;",
"    for (i = 0; i < k; i++) for (j = 0; j < k; j++) {",
"      if (i === 0 && j === 0 || i === 0 && j === k - 1 || i === k - 1 && j === 0) continue;",
"      for (dy = -2; dy <= 2; dy++) for (dx = -2; dx <= 2; dx++) metti(pa[i] + dx, pa[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);",
"    }",
"    postiFormato(n).forEach(function (copia) { copia.forEach(function (p) { metti(p[0], p[1], 0); }); });",
"    metti(8, n - 8, 1);   // sempre scuro",
"    if (v >= 7) postiVersione(n).forEach(function (copia) { copia.forEach(function (p) { metti(p[0], p[1], 0); }); });",
"    return {n: n, scuro: scuro, funz: funz};",
"  }",
"  function postiFormato(n) {   // per ogni bit (dal meno significativo): [x, y] nella prima e nella seconda copia",
"    var a = [], b = [];",
"    for (var i = 0; i < 15; i++) {",
"      a.push(i <= 5 ? [8, i] : i === 6 ? [8, 7] : i === 7 ? [8, 8] : i === 8 ? [7, 8] : [14 - i, 8]);",
"      b.push(i < 8 ? [n - 1 - i, 8] : [8, n - 15 + i]);",
"    }",
"    return [a, b];",
"  }",
"  function postiVersione(n) {",
"    var a = [], b = [];",
"    for (var i = 0; i < 18; i++) { var p = n - 11 + i % 3, q = Math.floor(i / 3); a.push([p, q]); b.push([q, p]); }",
"    return [a, b];",
"  }",
"  function bitsFormato(l, mk) {",
"    var d = BIT_LIVELLO[l] << 3 | mk, r = d;",
"    for (var i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);",
"    return (d << 10 | r) ^ 0x5412;",
"  }",
"  function bitsVersione(v) {",
"    var r = v;",
"    for (var i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);",
"    return v << 12 | r;",
"  }",
"  function scrivi(m, posti, bits) { posti.forEach(function (copia) { copia.forEach(function (p, i) { m[p[1]][p[0]] = bits >>> i & 1; }); }); }",
"  function ordine(n, funz) {   // le posizioni dei dati, a zig-zag a due colonne dal basso a destra: [x0, y0, x1, y1, …]",
"    var r = [];",
"    for (var destra = n - 1; destra >= 1; destra -= 2) {",
"      if (destra === 6) destra = 5;",
"      for (var vert = 0; vert < n; vert++) for (var j = 0; j < 2; j++) {",
"        var x = destra - j, y = ((destra + 1) & 2) === 0 ? n - 1 - vert : vert;",
"        if (!funz[y][x]) r.push(x, y);",
"      }",
"    }",
"    return r;",
"  }",
"  var MASCHERE = [",
"    function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; },",
"    function (x) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },",
"    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; }, function (x, y) { return x * y % 2 + x * y % 3 === 0; },",
"    function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; }, function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }];",
"",
"  /* ---------- Reed-Solomon ---------- */",
"  function divisore(g) {",
"    var r = [], radice = 1, i, j;",
"    for (i = 0; i < g - 1; i++) r.push(0);",
"    r.push(1);",
"    for (i = 0; i < g; i++) {",
"      for (j = 0; j < r.length; j++) { r[j] = mul(r[j], radice); if (j + 1 < r.length) r[j] ^= r[j + 1]; }",
"      radice = mul(radice, 2);",
"    }",
"    return r;",
"  }",
"  function resto(dati, d) {",
"    var r = d.map(function () { return 0; });",
"    dati.forEach(function (b) {",
"      var f = b ^ r.shift();",
"      r.push(0);",
"      d.forEach(function (c, i) { r[i] ^= mul(c, f); });",
"    });",
"    return r;",
"  }",
"  // corregge sul posto i codeword di un blocco (dati e correzione); false se gli errori sono troppi",
"  function correggi(c, ec) {",
"    var N = c.length, S = [], i, j, k, s, nulle = true;",
"    for (j = 0; j < ec; j++) { s = 0; for (i = 0; i < N; i++) s = mul(s, ESP[j]) ^ c[i]; S.push(s); if (s) nulle = false; }",
"    if (nulle) return true;",
"    var C = [1], B = [1], L = 0, m = 1, b = 1;   // Berlekamp-Massey: il polinomio che localizza gli errori",
"    for (var n = 0; n < ec; n++) {",
"      var d = S[n];",
"      for (i = 1; i <= L; i++) d ^= mul(C[i] || 0, S[n - i]);",
"      if (d === 0) { m++; continue; }",
"      var f = div(d, b), T = C.slice();",
"      while (C.length < B.length + m) C.push(0);",
"      for (i = 0; i < B.length; i++) C[i + m] ^= mul(f, B[i]);",
"      if (2 * L <= n) { L = n + 1 - L; B = T; b = d; m = 1; } else m++;",
"    }",
"    if (2 * L > ec) return false;",
"    var pos = [];   // Chien: le posizioni sbagliate",
"    for (i = 0; i < N; i++) {",
"      var xi = ESP[(255 - (N - 1 - i) % 255) % 255], v = 0;",
"      for (k = C.length - 1; k >= 0; k--) v = mul(v, xi) ^ C[k];",
"      if (v === 0) pos.push(i);",
"    }",
"    if (pos.length !== L) return false;",
"    var Om = [];   // Forney: quanto vale ogni errore",
"    for (i = 0; i < ec; i++) { v = 0; for (k = 0; k <= i && k < C.length; k++) v ^= mul(C[k], S[i - k]); Om.push(v); }",
"    for (j = 0; j < pos.length; j++) {",
"      var e = (N - 1 - pos[j]) % 255, X = ESP[e], Xi = ESP[(255 - e) % 255], om = 0, dl = 0;",
"      for (k = Om.length - 1; k >= 0; k--) om = mul(om, Xi) ^ Om[k];",
"      for (k = 1; k < C.length; k += 2) dl ^= mul(C[k], pot(Xi, k - 1));",
"      if (!dl) return false;",
"      c[pos[j]] ^= mul(X, div(om, dl));",
"    }",
"    for (j = 0; j < ec; j++) { s = 0; for (i = 0; i < N; i++) s = mul(s, ESP[j]) ^ c[i]; if (s) return false; }",
"    return true;",
"  }",
"",
"  /* ---------- creare ---------- */",
"  function utf8(s) { return Array.prototype.slice.call(new TextEncoder().encode(String(s))); }",
"  function penalita(m, n) {   // le quattro regole della norma, per scegliere la maschera",
"    var p = 0, scuri = 0, x, y, k;",
"    var P1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], P2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];",
"    function at(xx, yy) { return xx < 0 || yy < 0 || xx >= n || yy >= n ? 0 : m[yy][xx]; }",
"    for (var dir = 0; dir < 2; dir++) for (var a = 0; a < n; a++) {",
"      var corsa = 0, prima = -1;",
"      for (var c = 0; c < n; c++) {",
"        var col = dir ? m[c][a] : m[a][c];",
"        if (col === prima) corsa++; else { if (corsa >= 5) p += corsa - 2; corsa = 1; prima = col; }",
"        var ok1 = true, ok2 = true;",
"        for (k = 0; k < 11 && (ok1 || ok2); k++) {",
"          var val = dir ? at(a, c + k) : at(c + k, a);",
"          if (val !== P1[k]) ok1 = false;",
"          if (val !== P2[k]) ok2 = false;",
"        }",
"        if (ok1) p += 40;",
"        if (ok2) p += 40;",
"      }",
"      if (corsa >= 5) p += corsa - 2;",
"    }",
"    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) { var q = m[y][x]; if (q === m[y][x + 1] && q === m[y + 1][x] && q === m[y + 1][x + 1]) p += 3; }",
"    for (y = 0; y < n; y++) for (x = 0; x < n; x++) scuri += m[y][x];",
"    var tot = n * n;",
"    return p + (Math.ceil(Math.abs(scuri * 20 - tot * 10) / tot) - 1) * 10;",
"  }",
"  // il QR di un testo: {n, v, m} con m[y][x] = 1 per i moduli scuri (per le prove: versione e maschera imposte)",
"  function crea(testo, livello, opz) {",
"    opz = opz || {};",
"    var l = LIVELLI[livello || 'M'], byte = utf8(testo), v, i, j;",
"    for (v = opz.versione || 1; v <= 40; v++) if (4 + (v < 10 ? 8 : 16) + byte.length * 8 <= codewordDati(v, l) * 8) break;",
"    if (v > 40) throw new Error('Testo troppo lungo per un QR.');",
"    var bits = [];",
"    function metti(val, n) { for (var k = n - 1; k >= 0; k--) bits.push(val >>> k & 1); }",
"    metti(4, 4); metti(byte.length, v < 10 ? 8 : 16);",
"    byte.forEach(function (b) { metti(b, 8); });",
"    var cap = codewordDati(v, l) * 8;",
"    metti(0, Math.min(4, cap - bits.length));",
"    metti(0, (8 - bits.length % 8) % 8);",
"    var dati = [];",
"    for (i = 0; i < bits.length; i += 8) { var b = 0; for (j = 0; j < 8; j++) b = b << 1 | bits[i + j]; dati.push(b); }",
"    for (var pad = 0xEC; dati.length < cap / 8; pad ^= 0xEC ^ 0x11) dati.push(pad);",
"    // correzione e intreccio dei blocchi",
"    var bl = blocchi(v, l), div = divisore(bl.ec), parti = [], tutto = [];",
"    for (i = 0, j = 0; i < bl.nb; i++) {",
"      var d = dati.slice(j, j + bl.lung - bl.ec + (i < bl.corti ? 0 : 1));",
"      j += d.length;",
"      var e = resto(d, div);",
"      if (i < bl.corti) d.push(0);",
"      parti.push(d.concat(e));",
"    }",
"    for (i = 0; i < parti[0].length; i++) parti.forEach(function (p, k) { if (i !== bl.lung - bl.ec || k >= bl.corti) tutto.push(p[i]); });",
"    var s = schema(v), n = s.n, ord = ordine(n, s.funz), base = s.scuro.map(function (r) { return r.slice(); });",
"    for (i = 0, j = 0; j < ord.length; j += 2, i++) base[ord[j + 1]][ord[j]] = i < tutto.length * 8 ? tutto[i >>> 3] >>> (7 - (i & 7)) & 1 : 0;",
"    var meglio = null;",
"    for (var mk = 0; mk < 8; mk++) {",
"      if (opz.maschera != null && mk !== opz.maschera) continue;",
"      var m = base.map(function (r) { return r.slice(); }), f = MASCHERE[mk];",
"      for (j = 0; j < ord.length; j += 2) if (f(ord[j], ord[j + 1])) m[ord[j + 1]][ord[j]] ^= 1;",
"      scrivi(m, postiFormato(n), bitsFormato(l, mk));",
"      if (v >= 7) scrivi(m, postiVersione(n), bitsVersione(v));",
"      var pe = penalita(m, n);",
"      if (!meglio || pe < meglio.p) meglio = {p: pe, m: m, mk: mk};",
"    }",
"    return {n: n, v: v, m: meglio.m, maschera: meglio.mk};",
"  }",
"  // come SVG, con il margine bianco di quattro moduli che serve per leggerlo",
"  function svg(testo, opz) {",
"    opz = opz || {};",
"    var q = crea(testo, opz.livello), b = 4, N = q.n + 2 * b, d = '';",
"    for (var y = 0; y < q.n; y++) for (var x = 0; x < q.n;) {",
"      if (!q.m[y][x]) { x++; continue; }",
"      var k = x;",
"      while (k < q.n && q.m[y][k]) k++;",
"      d += 'M' + (x + b) + ' ' + (y + b) + 'h' + (k - x) + 'v1h' + (x - k) + 'z';",
"      x = k;",
"    }",
"    return '<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ' + N + ' ' + N + '\" shape-rendering=\"crispEdges\" focusable=\"false\"' +",
"      (opz.titolo ? ' role=\"img\" aria-label=\"' + String(opz.titolo).replace(/[&<>\"]/g, '') + '\"' : ' aria-hidden=\"true\"') +",
"      '><rect width=\"' + N + '\" height=\"' + N + '\" fill=\"#fff\"/><path fill=\"#000\" d=\"' + d + '\"/></svg>';",
"  }",
"",
"  /* ---------- leggere ---------- */",
"  function grigio(px, w, h) {   // RGBA (ImageData) o già in grigi",
"    if (px.length === w * h) return px;",
"    var g = new Uint8Array(w * h);",
"    for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;",
"    return g;",
"  }",
"  // bianco e nero con una soglia locale (Bradley): scuro un punto più scuro della media dei vicini",
"  function binarizza(g, w, h) {",
"    var W = w + 1, I = new Float64Array(W * (h + 1)), x, y;",
"    for (y = 0; y < h; y++) { var s = 0; for (x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + s; } }",
"    var r = Math.max(6, Math.round(Math.min(w, h) / 14)), out = new Uint8Array(w * h);",
"    for (y = 0; y < h; y++) {",
"      var y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);",
"      for (x = 0; x < w; x++) {",
"        var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);",
"        var somma = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];",
"        out[y * w + x] = g[y * w + x] * (x1 - x0) * (y1 - y0) * 100 < somma * 88 ? 1 : 0;",
"      }",
"    }",
"    return out;",
"  }",
"  // i tre mirini: righe con scuro, chiaro, scuro, chiaro, scuro in proporzione 1:1:3:1:1, confermate in verticale",
"  function cercaMirini(bn, w, h) {",
"    var centri = [];",
"    function nero(x, y) { return bn[y * w + x] === 1; }",
"    function croce(s) {",
"      var t = s[0] + s[1] + s[2] + s[3] + s[4];",
"      if (t < 7) return false;",
"      var m = t / 7, v = m / 2;",
"      return Math.abs(m - s[0]) < v && Math.abs(m - s[1]) < v && Math.abs(3 * m - s[2]) < 3 * v && Math.abs(m - s[3]) < v && Math.abs(m - s[4]) < v;",
"    }",
"    function daFine(s, fine) { return fine - s[4] - s[3] - s[2] / 2; }",
"    function conferma(lungo, fisso, cent, max, tot, vert) {   // conta le corse lungo una colonna (vert) o una riga",
"      var s = [0, 0, 0, 0, 0], lim = vert ? h : w, i = cent;",
"      function n(k) { return vert ? nero(fisso, k) : nero(k, fisso); }",
"      while (i >= 0 && n(i)) { s[2]++; i--; }",
"      if (i < 0) return NaN;",
"      while (i >= 0 && !n(i) && s[1] <= max) { s[1]++; i--; }",
"      if (i < 0 || s[1] > max) return NaN;",
"      while (i >= 0 && n(i) && s[0] <= max) { s[0]++; i--; }",
"      if (s[0] > max) return NaN;",
"      i = cent + 1;",
"      while (i < lim && n(i)) { s[2]++; i++; }",
"      if (i === lim) return NaN;",
"      while (i < lim && !n(i) && s[3] < max) { s[3]++; i++; }",
"      if (i === lim || s[3] >= max) return NaN;",
"      while (i < lim && n(i) && s[4] < max) { s[4]++; i++; }",
"      if (s[4] >= max) return NaN;",
"      var t = s[0] + s[1] + s[2] + s[3] + s[4];",
"      if (5 * Math.abs(t - tot) >= 2 * tot) return NaN;",
"      return croce(s) ? daFine(s, i) : NaN;",
"    }",
"    function possibile(s, y, x) {",
"      var tot = s[0] + s[1] + s[2] + s[3] + s[4], cx = daFine(s, x);",
"      var cy = conferma(0, Math.floor(cx), y, s[2], tot, true);",
"      if (isNaN(cy)) return false;",
"      cx = conferma(0, Math.floor(cy), Math.floor(cx), s[2], tot, false);",
"      if (isNaN(cx)) return false;",
"      var mod = tot / 7;",
"      for (var i = 0; i < centri.length; i++) {",
"        var c = centri[i];",
"        if (Math.abs(cy - c.y) <= mod && Math.abs(cx - c.x) <= mod && (Math.abs(mod - c.mod) <= 1 || Math.abs(mod - c.mod) <= c.mod)) {",
"          var k = c.n + 1;",
"          c.x = (c.n * c.x + cx) / k; c.y = (c.n * c.y + cy) / k; c.mod = (c.n * c.mod + mod) / k; c.n = k;",
"          return true;",
"        }",
"      }",
"      centri.push({x: cx, y: cy, mod: mod, n: 1});",
"      return true;",
"    }",
"    var passo = Math.max(1, Math.floor(h / 360));",
"    for (var y = passo - 1; y < h; y += passo) {",
"      var s = [0, 0, 0, 0, 0], st = 0;",
"      for (var x = 0; x < w; x++) {",
"        if (nero(x, y)) { if (st & 1) st++; s[st]++; }",
"        else if (!(st & 1)) {",
"          if (st === 4) {",
"            if (croce(s) && possibile(s, y, x)) { s = [0, 0, 0, 0, 0]; st = 0; }",
"            else { s = [s[2], s[3], s[4], 1, 0]; st = 3; }",
"          } else s[++st]++;",
"        } else s[st]++;",
"      }",
"      if (croce(s)) possibile(s, y, w);",
"    }",
"    return centri;",
"  }",
"  function d2(a, b) { var x = a.x - b.x, y = a.y - b.y; return x * x + y * y; }",
"  // le terne più probabili: tre mirini simili ai vertici di un triangolo rettangolo isoscele",
"  function terne(c) {",
"    var buoni = c.filter(function (p) { return p.n >= 2; }), L = (buoni.length >= 3 ? buoni : c).slice().sort(function (a, b) { return b.n - a.n; }).slice(0, 12), r = [];",
"    for (var i = 0; i < L.length; i++) for (var j = i + 1; j < L.length; j++) for (var k = j + 1; k < L.length; k++) {",
"      var t = [L[i], L[j], L[k]], mods = t.map(function (p) { return p.mod; }), mx = Math.max.apply(null, mods), mn = Math.min.apply(null, mods);",
"      if (mx > mn * 1.5) continue;",
"      var d = [d2(t[0], t[1]), d2(t[1], t[2]), d2(t[0], t[2])].sort(function (a, b) { return a - b; });",
"      if (Math.sqrt(d[0]) < 10 * mn) continue;   // fra due mirini ci sono almeno 14 moduli",
"      r.push({s: Math.abs(d[0] - d[1]) / d[1] + Math.abs(d[2] - d[0] - d[1]) / d[2] + (mx - mn) / mn / 2, t: t});",
"    }",
"    return r.sort(function (a, b) { return a.s - b.s; }).slice(0, 6).map(function (x) { return x.t; });",
"  }",
"  function ordina(t) {   // in alto a sinistra quello opposto al lato più lungo; poi in senso orario",
"    var ab = d2(t[0], t[1]), bc = d2(t[1], t[2]), ac = d2(t[0], t[2]), tl, p, q;",
"    if (bc >= ab && bc >= ac) { tl = t[0]; p = t[1]; q = t[2]; }",
"    else if (ac >= ab && ac >= bc) { tl = t[1]; p = t[0]; q = t[2]; }",
"    else { tl = t[2]; p = t[0]; q = t[1]; }",
"    if ((p.x - tl.x) * (q.y - tl.y) - (p.y - tl.y) * (q.x - tl.x) < 0) { var z = p; p = q; q = z; }",
"    return {tl: tl, tr: p, bl: q};",
"  }",
"  // il segno di allineamento in basso a destra (5 x 5 moduli: scuro, chiaro, scuro al centro), cercato nella griglia dei",
"  // moduli che danno i tre mirini: spostando la griglia di qualche modulo, dove il disegno combacia meglio",
"  function cercaAllineamento(bn, w, h, H0, n) {",
"    var c = n - 6.5, meglio = null;",
"    for (var dv = -4; dv <= 4; dv += 0.25) for (var du = -4; du <= 4; du += 0.25) {",
"      var s = 0;",
"      for (var y = -2; y <= 2; y++) for (var x = -2; x <= 2; x++) {",
"        var p = H0(c + du + x, c + dv + y), px = Math.round(p[0]), py = Math.round(p[1]);",
"        if ((px >= 0 && py >= 0 && px < w && py < h ? bn[py * w + px] : 0) === (Math.max(Math.abs(x), Math.abs(y)) !== 1 ? 1 : 0)) s++;",
"      }",
"      var d = du * du + dv * dv;",
"      if (!meglio || s > meglio.s || s === meglio.s && d < meglio.d) meglio = {s: s, d: d, du: du, dv: dv};",
"    }",
"    if (meglio.s < 22) return null;",
"    var q = H0(c + meglio.du, c + meglio.dv);",
"    return {x: q[0], y: q[1]};",
"  }",
"  function omografia(src, dst) {   // da quattro coppie di punti: la prospettiva che porta i moduli sull'immagine",
"    var A = [], B = [], i, c, r, k;",
"    for (i = 0; i < 4; i++) {",
"      var x = src[i][0], y = src[i][1], u = dst[i][0], v = dst[i][1];",
"      A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); B.push(u);",
"      A.push([0, 0, 0, x, y, 1, -x * v, -y * v]); B.push(v);",
"    }",
"    for (c = 0; c < 8; c++) {",
"      var p = c;",
"      for (r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;",
"      var t = A[c]; A[c] = A[p]; A[p] = t; t = B[c]; B[c] = B[p]; B[p] = t;",
"      if (Math.abs(A[c][c]) < 1e-12) return null;",
"      for (r = 0; r < 8; r++) if (r !== c) { var f = A[r][c] / A[c][c]; for (k = c; k < 8; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }",
"    }",
"    var H = B.map(function (b, j) { return b / A[j][j]; });",
"    return function (x, y) { var d = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d]; };",
"  }",
"  function testo(dati, v) {   // i segmenti: byte, alfanumerico, numerico (ECI saltato: si legge in UTF-8)",
"    var p = 0, tot = dati.length * 8, out = [], ALFA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:', fuori = false;",
"    function bit(n) { var r = 0; for (var i = 0; i < n; i++) { if (p >= tot) { fuori = true; return 0; } r = r << 1 | (dati[p >>> 3] >>> (7 - (p & 7)) & 1); p++; } return r; }",
"    function cifre(x, n) { var s = String(x); while (s.length < n) s = '0' + s; for (var i = 0; i < n; i++) out.push(s.charCodeAt(i)); }",
"    while (p + 4 <= tot) {",
"      var modo = bit(4), n, i, x;",
"      if (modo === 0) break;",
"      if (modo === 4) { n = bit(v < 10 ? 8 : 16); for (i = 0; i < n && !fuori; i++) out.push(bit(8)); }",
"      else if (modo === 2) {",
"        n = bit(v < 10 ? 9 : v < 27 ? 11 : 13);",
"        for (; n >= 2 && !fuori; n -= 2) { x = bit(11); if (x >= 2025) return null; out.push(ALFA.charCodeAt(Math.floor(x / 45)), ALFA.charCodeAt(x % 45)); }",
"        if (n === 1) { x = bit(6); if (x >= 45) return null; out.push(ALFA.charCodeAt(x)); }",
"      } else if (modo === 1) {",
"        n = bit(v < 10 ? 10 : v < 27 ? 12 : 14);",
"        for (; n >= 3 && !fuori; n -= 3) { x = bit(10); if (x > 999) return null; cifre(x, 3); }",
"        if (n === 2) { x = bit(7); if (x > 99) return null; cifre(x, 2); } else if (n === 1) { x = bit(4); if (x > 9) return null; cifre(x, 1); }",
"      } else if (modo === 7) { x = bit(8); if ((x & 0xC0) === 0x80) bit(8); else if ((x & 0xE0) === 0xC0) bit(16); }",
"      else return null;",
"      if (fuori) return null;",
"    }",
"    return new TextDecoder('utf-8').decode(new Uint8Array(out));",
"  }",
"  // dalla matrice dei moduli (m[y][x], 1 = scuro) al testo, correggendo gli errori; null se non è un QR leggibile",
"  function decodifica(m, n) {",
"    var fmt = {dist: 99}, i, j, b;",
"    postiFormato(n).forEach(function (copia) {",
"      var x = 0;",
"      copia.forEach(function (p, k) { if (m[p[1]][p[0]]) x |= 1 << k; });",
"      for (var l = 0; l < 4; l++) for (var mk = 0; mk < 8; mk++) { var d = pop(x ^ bitsFormato(l, mk)); if (d < fmt.dist) fmt = {dist: d, l: l, mk: mk}; }",
"    });",
"    if (fmt.dist > 3) return null;",
"    var v = (n - 17) / 4;",
"    if (v >= 7) {",
"      var ver = {dist: 99};",
"      postiVersione(n).forEach(function (copia) {",
"        var x = 0;",
"        copia.forEach(function (p, k) { if (m[p[1]][p[0]]) x |= 1 << k; });",
"        for (var k = 7; k <= 40; k++) { var d = pop(x ^ bitsVersione(k)); if (d < ver.dist) ver = {dist: d, v: k}; }",
"      });",
"      if (ver.dist <= 3 && ver.v !== v) return null;   // la dimensione stimata è sbagliata",
"    }",
"    var s = schema(v), ord = ordine(n, s.funz), f = MASCHERE[fmt.mk], bl = blocchi(v, fmt.l), cw = new Array(bl.raw);",
"    for (i = 0; i < bl.raw; i++) cw[i] = 0;",
"    for (i = 0, j = 0; i < bl.raw * 8; i++, j += 2) {",
"      var x = ord[j], y = ord[j + 1];",
"      cw[i >>> 3] |= (m[y][x] ^ (f(x, y) ? 1 : 0)) << (7 - (i & 7));",
"    }",
"    var pieni = [], k = 0;",
"    for (j = 0; j < bl.nb; j++) pieni.push(new Array(bl.lung + 1));",
"    for (i = 0; i <= bl.lung; i++) for (j = 0; j < bl.nb; j++) { if (i === bl.lung - bl.ec && j < bl.corti) continue; pieni[j][i] = cw[k++]; }",
"    var dati = [];",
"    for (j = 0; j < bl.nb; j++) {",
"      b = pieni[j];",
"      if (j < bl.corti) b = b.slice(0, bl.lung - bl.ec).concat(b.slice(bl.lung - bl.ec + 1));",
"      if (!correggi(b, bl.ec)) return null;",
"      for (i = 0; i < b.length - bl.ec; i++) dati.push(b[i]);",
"    }",
"    return testo(dati, v);",
"  }",
"  // un modulo misurato lungo la retta da p verso q: dal centro del mirino al suo bordo esterno, nei due versi, sono",
"  // 7 moduli. Con il QR ruotato è più giusto della misura in orizzontale, che si allunga.",
"  function moduloVerso(bn, w, h, p, q) {",
"    var dx = q.x - p.x, dy = q.y - p.y, L = Math.sqrt(dx * dx + dy * dy);",
"    dx /= L; dy /= L;",
"    function bordo(sx, sy) {   // scuro (il centro), chiaro, scuro, e il primo chiaro dopo",
"      for (var t = 0, st = 0; t < 8 * p.mod; t += 0.5) {",
"        var x = Math.round(p.x + sx * t), y = Math.round(p.y + sy * t);",
"        if (x < 0 || y < 0 || x >= w || y >= h) return NaN;",
"        var nero = bn[y * w + x] === 1;",
"        if (st === 0 && !nero) st = 1; else if (st === 1 && nero) st = 2; else if (st === 2 && !nero) return t;",
"      }",
"      return NaN;",
"    }",
"    var a = bordo(dx, dy), b = bordo(-dx, -dy);",
"    return a + b > 0 ? (a + b) / 7 : NaN;",
"  }",
"  function media(l, riserva) { l = l.filter(function (x) { return x > 0; }); return l.length ? l.reduce(function (a, b) { return a + b; }) / l.length : riserva; }",
"  var PUNTI = [[0, 0], [-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]];",
"  function prova(bn, w, h, o) {   // con tre mirini in ordine: le dimensioni vicine alla stima, finché una si legge",
"    var m0 = (o.tl.mod + o.tr.mod + o.bl.mod) / 3;",
"    var mTR = media([moduloVerso(bn, w, h, o.tl, o.tr), moduloVerso(bn, w, h, o.tr, o.tl)], m0), mBL = media([moduloVerso(bn, w, h, o.tl, o.bl), moduloVerso(bn, w, h, o.bl, o.tl)], m0);",
"    var mod = (mTR + mBL) / 2, stima = (Math.sqrt(d2(o.tl, o.tr)) / mTR + Math.sqrt(d2(o.tl, o.bl)) / mBL) / 2 + 7, dims = [];",
"    for (var n = 21; n <= 177; n += 4) dims.push(n);",
"    dims.sort(function (a, b) { return Math.abs(a - stima) - Math.abs(b - stima); });",
"    for (var t = 0; t < 3; t++) {",
"      n = dims[t];",
"      if (Math.abs(n - stima) > 8) break;",
"      var brx = o.tr.x - o.tl.x + o.bl.x, bry = o.tr.y - o.tl.y + o.bl.y, al = null;",
"      if (n >= 25) {",
"        var H0 = omografia([[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [n - 3.5, n - 3.5]], [[o.tl.x, o.tl.y], [o.tr.x, o.tr.y], [o.bl.x, o.bl.y], [brx, bry]]);",
"        if (H0) al = cercaAllineamento(bn, w, h, H0, n);",
"      }",
"      var tentativi = al ? [[[n - 6.5, n - 6.5], [al.x, al.y]], [[n - 3.5, n - 3.5], [brx, bry]]] : [[[n - 3.5, n - 3.5], [brx, bry]]];",
"      for (var a = 0; a < tentativi.length; a++) {",
"        var H = omografia([[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], tentativi[a][0]], [[o.tl.x, o.tl.y], [o.tr.x, o.tr.y], [o.bl.x, o.bl.y], tentativi[a][1]]);",
"        if (!H) continue;",
"        var m = [];",
"        for (var y = 0; y < n; y++) {",
"          var riga = new Uint8Array(n);",
"          for (var x = 0; x < n; x++) {   // cinque punti nel modulo: vince la maggioranza",
"            var voti = 0;",
"            for (var q = 0; q < 5; q++) {",
"              var p = H(x + 0.5 + PUNTI[q][0], y + 0.5 + PUNTI[q][1]), px = Math.round(p[0]), py = Math.round(p[1]);",
"              if (px >= 0 && py >= 0 && px < w && py < h && bn[py * w + px]) voti++;",
"            }",
"            riga[x] = voti >= 3 ? 1 : 0;",
"          }",
"          m.push(riga);",
"        }",
"        var r = decodifica(m, n);",
"        if (r != null) return r;",
"      }",
"    }",
"    return null;",
"  }",
"  // il testo di un QR in un'immagine (RGBA come ImageData, o in grigi), o null",
"  function leggi(px, w, h) {",
"    var bn = binarizza(grigio(px, w, h), w, h), c = cercaMirini(bn, w, h);",
"    if (c.length < 3) return null;",
"    var T = terne(c);",
"    for (var i = 0; i < T.length; i++) { var r = prova(bn, w, h, ordina(T[i])); if (r != null) return r; }",
"    return null;",
"  }",
"",
"  return {crea: crea, svg: svg, leggi: leggi, decodifica: decodifica, correggi: correggi, _: {schema: schema, ordine: ordine, moduliDati: moduliDati, blocchi: blocchi, divisore: divisore, resto: resto, codewordDati: codewordDati, grigio: grigio, binarizza: binarizza, cercaMirini: cercaMirini, terne: terne, ordina: ordina, prova: prova, cercaAllineamento: cercaAllineamento, omografia: omografia, PUNTI: PUNTI, moduloVerso: moduloVerso, media: media}};",
"})();",
"if (typeof module !== 'undefined' && module.exports) module.exports = QR;",
"</script>",
"<script>",
"/* ---------- l'assistente di Cosmos (dal ponte 20) ----------",
"   Il titolare chiede e gestisce tutto parlando o scrivendo: chi è da seguire, quanto ha incassato, i dati di un cliente;",
"   e prepara le modifiche (clienti, servizio, pagamenti, interventi, avvisi, email di attivazione, codici, impostazioni,",
"   ponte, dispositivi). Ogni modifica è un riepilogo nella chat: si conferma con un tocco o dicendo «sì», e solo allora",
"   la console la fa, con le stesse azioni del pannello. Togliere, eliminare, cambiare codice e scollegare vogliono il",
"   tocco sul tasto rosso. Claude risponde passando dal ponte (azione «assistente»), con la chiave del ponte: la console",
"   manda le istruzioni, gli strumenti e la conversazione, ed esegue gli strumenti sui dati che ha già (lo stato del",
"   pannello). La chiave API e l'indirizzo del servizio restano fuori: si cambiano dalle impostazioni.",
"   Questo file entra nella pagina prima dello script della console: qui solo funzioni e costanti sue; quello che usa",
"   della console (ST, run, render, abb, euro…) lo trova quando le funzioni girano. */",
"const AS = {msg: [], vista: [], prop: [], note: [], busy: false, uso: null};",
"const AS_GIRI = 10, PONTE_ASS = 20;",
"const AS_PENSIERI = new Set(['thinking', 'redacted_thinking']);",
"const assPonteOk = () => !!ST && (+ST.versione || 0) >= PONTE_ASS;",
"const assChiaveOk = () => !!ST && !!(ST.chiave && ST.chiave.impostata);",
"// i nomi senza accenti, maiuscole e segni: «Caffè Roma» si trova anche scrivendo «caffe roma»",
"const normA = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9@.+]+/g, ' ').trim();",
"const lsA = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* solo per ora */ } }};",
"",
"/* --- le istruzioni della console: oggi, le app, come funzionano gli abbonamenti, come si lavora --- */",
"function assSistema() {",
"  const c = ST.imp, g = new Date(ST.oggi + 'T12:00:00').toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});",
"  const dopo = (n, cosa) => +n > 0 ? `${cosa} dopo ${n} giorni di ritardo` : `mai ${cosa} da solo`;",
"  return [",
"    `Oggi è ${g} (${ST.oggi}). La console è collegata al ponte dell’account Google ${ST.account}, versione ${ST.versione}.`,",
"    'Le app: Hestia, per i bar (codici BF-…), e Atlas, per le imprese edili (codici AT-…). Ogni cliente ha la sua app e il suo codice vale solo lì. Per attivare l’app il cliente scrive l’indirizzo del servizio e il suo codice; con l’email di attivazione li riceve, con il link dell’app.',",
"    `L’abbonamento: piano mensile, trimestrale, semestrale o annuale, con il canone; si paga in anticipo, e ogni pagamento registrato copre il cliente fino a una data. Fasi: in regola; in scadenza (promemoria ${+c.preavviso > 0 ? c.preavviso + ' giorni prima' : 'spento'}); in ritardo; limitato (${dopo(c.limitaDopo, 'limitato')}: in Hestia niente lettura con Claude, in Atlas l’avviso rosso); sospeso (${dopo(c.sospendiDopo, 'in sola lettura')}: l’app in sola lettura, i dati restano). Il servizio si può fissare a mano (attivo, limitato o sospeso); «automatico» segue l’abbonamento. «Da seguire»: in scadenza, in ritardo, limitato o sospeso. Con l’assistente nel piano il cliente ha l’assistente nella sua app; senza, la chat Aiuto.`,",
"    'Gli importi in euro si scrivono all’italiana (39,90 €); i costi di Claude sono in dollari. Le date per esteso (14 dicembre 2026); negli strumenti AAAA-MM-GG.',",
"    'Come lavori: trova i clienti con cerca_clienti o cliente (nome, parte del nome o codice); se ne corrispondono più di uno, chiedi quale. Gli strumenti che cambiano qualcosa preparano un riepilogo che il titolare vede nella chat e conferma: non ripeterlo, di’ in una frase cosa hai preparato e chiudi con «Confermi?». Prepara solo quello che chiede, e se manca un dato che non puoi ricavare (l’importo di un intervento, il testo di un avviso, a chi va) chiedilo prima. Per un pagamento senza importo né periodo la console propone il canone e il periodo che copre, come la scheda del cliente. Dopo le conferme la console ti scrive [Console] con l’esito. Per mostrare una schermata usa apri.',",
"  ].join('\\n\\n');",
"}",
"",
"/* --- gli strumenti: prima quelli che leggono, poi quelli che preparano una modifica --- */",
"const aT = d => ({type: 'string', description: d}), aN = d => ({type: 'number', description: d}), aB = d => ({type: 'boolean', description: d});",
"const aD = d => ({type: 'string', description: `${d}: data AAAA-MM-GG`});",
"const aE = (valori, d) => ({type: 'string', enum: valori, ...(d ? {description: d} : {})});",
"const A_CLIENTE = aT('Il cliente: il nome, una parte del nome o il codice (BF-… o AT-…)');",
"const A_APP = aE(['baristaflow', 'atlas'], 'baristaflow: Hestia (i bar); atlas: Atlas (le imprese edili)');",
"const A_PIANO = aE(['mensile', 'trimestrale', 'semestrale', 'annuale', 'nessuno'], 'nessuno: senza abbonamento');",
"const aS = (name, description, properties = {}, required = []) => ({name, description, input_schema: {type: 'object', properties, required}});",
"const A_ANAG = {email: aT('Email'), telefono: aT('Telefono'), referente: aT('Referente'), ragione_sociale: aT('Ragione sociale'), partita_iva: aT('Partita IVA o codice fiscale'), indirizzo: aT('Indirizzo'), note: aT('Note')};",
"const ASS_STRUMENTI = [",
"  aS('riepilogo', 'La situazione di oggi: clienti per app, chi è da seguire e perché, canoni e incassi del mese, interventi da fatturare, avvisi in corso, uso e costo di Claude nel mese, stato del ponte, problemi da sistemare.'),",
"  aS('cerca_clienti', 'Cerca i clienti per testo (nome, codice, ragione sociale, email, telefono, referente), app e stato dell’abbonamento. Senza filtri li elenca tutti.', {",
"    testo: aT('Testo da cercare'), app: A_APP, stato: aE(['tutti', 'da_seguire', 'in_regola', 'in_scadenza', 'in_ritardo', 'limitati', 'sospesi', 'senza_abbonamento', 'in_prova']),",
"    assistente: aB('true: solo i clienti con l’assistente nel piano; false: solo quelli senza')}),",
"  aS('cliente', 'Tutto di un cliente: anagrafica, abbonamento e scadenze, servizio, piano, il prossimo pagamento proposto, pagamenti, interventi, avvisi per lui, uso di Claude nel mese, ultimo collegamento della sua app, email di attivazione.', {cliente: A_CLIENTE}, ['cliente']),",
"  aS('pagamenti', 'I pagamenti registrati, dal più recente, con il totale: di un cliente e/o in un periodo. Ogni pagamento ha il suo id.', {cliente: A_CLIENTE, dal: aD('Dal'), al: aD('Al')}),",
"  aS('incassi', 'Incassi mese per mese di un anno, per app, con i canoni attesi al mese e il costo di Claude di ogni mese.', {anno: aN('L’anno, per esempio 2026; di partenza quello in corso')}),",
"  aS('interventi', 'Gli interventi (manutenzioni, installazioni, servizi extra), con il totale da fatturare. Ognuno ha il suo id.', {cliente: A_CLIENTE, stato: aE(['da fatturare', 'fatturato', 'pagato'])}),",
"  aS('avvisi', 'Gli avvisi nelle app dei clienti: in corso, in programma, finiti. Ognuno ha il suo id.', {quali: aE(['in_corso', 'in_programma', 'finiti', 'tutti'])}),",
"  aS('uso_claude', 'Claude questo mese: foto lette, domande agli assistenti e alla chat Aiuto, fatture controllate, costi; i clienti che lo usano di più; gli ultimi errori. Con un cliente: solo il suo.', {cliente: A_CLIENTE}),",
"  aS('impostazioni', 'Le impostazioni: regole degli abbonamenti, contatto, riepilogo per email, modello e limiti di Claude, prezzi e cambio, ponte (versione, aggiornamenti), dispositivi con l’app della console.'),",
"  aS('nuovo_cliente', 'Prepara un cliente nuovo, da confermare. Senza piano né canone è senza abbonamento.', {nome: aT('Nome del bar o dell’impresa'), app: A_APP, ...A_ANAG,",
"    piano: A_PIANO, canone: aN('Il canone in euro per ogni periodo del piano'), inizio: aD('Inizio dell’abbonamento (di partenza oggi)'), gratis_fino_al: aD('Prova gratuita fino al'),",
"    assistente: aB('Con l’assistente nel piano')}, ['nome', 'app']),",
"  aS('modifica_cliente', 'Prepara la modifica di un cliente, da confermare: solo i campi da cambiare.', {cliente: A_CLIENTE, nome: aT('Il nome nuovo'), ...A_ANAG, piano: A_PIANO,",
"    canone: aN('Euro per periodo'), inizio: aD('Inizio dell’abbonamento'), gratis_fino_al: aD('Prova gratuita fino al'), assistente: aB('Con l’assistente nel piano'),",
"    foto_al_mese: aN('Solo per i bar: foto al mese con Claude (0: quelle predefinite)')}, ['cliente']),",
"  aS('cambia_servizio', 'Prepara il servizio di un cliente scelto a mano, da confermare: automatico (segue l’abbonamento), attivo, limitato o sospeso.', {cliente: A_CLIENTE,",
"    modo: aE(['automatico', 'attivo', 'limitato', 'sospeso'])}, ['cliente', 'modo']),",
"  aS('registra_pagamento', 'Prepara un pagamento ricevuto, da confermare. Senza importo né copre_fino_al la console propone il canone e il periodo che copre.', {cliente: A_CLIENTE,",
"    importo: aN('Euro'), data: aD('Il giorno del pagamento (di partenza oggi)'), metodo: aE(['bonifico', 'contanti', 'carta', 'altro']), copre_fino_al: aD('Fino a quando copre il cliente'), note: aT('Note')}, ['cliente']),",
"  aS('togli_pagamento', 'Prepara la rimozione di un pagamento registrato per errore (l’id da pagamenti o cliente), da confermare.', {id: aT('L’id del pagamento')}, ['id']),",
"  aS('salva_intervento', 'Prepara un intervento da fatturare, nuovo o la modifica di uno (con id), da confermare.', {cliente: A_CLIENTE, descrizione: aT('Che cosa'), importo: aN('Euro'),",
"    data: aD('Il giorno (di partenza oggi)'), stato: aE(['da fatturare', 'fatturato', 'pagato']), note: aT('Note'), id: aT('Solo per modificarne uno: il suo id')}, ['cliente', 'descrizione']),",
"  aS('togli_intervento', 'Prepara la rimozione di un intervento, da confermare.', {id: aT('L’id dell’intervento')}, ['id']),",
"  aS('salva_avviso', 'Prepara un avviso nelle app dei clienti, nuovo o la modifica di uno (con id), da confermare. a: «tutti» o un cliente.', {testo: aT('Il testo: al massimo 280 caratteri'),",
"    a: aT('«tutti», oppure il cliente (nome o codice)'), app: aE(['baristaflow', 'atlas', 'tutte'], 'Con a «tutti»: i clienti di quale app (di partenza tutte)'),",
"    dal: aD('Da quando si vede (di partenza oggi)'), al: aD('Fino a quando (facoltativo)'), importante: aB('In rosso, in evidenza'), id: aT('Solo per modificarne uno: il suo id')}, ['testo', 'a']),",
"  aS('togli_avviso', 'Prepara la rimozione di un avviso, da confermare.', {id: aT('L’id dell’avviso')}, ['id']),",
"  aS('manda_email_attivazione', 'Prepara l’email al cliente con codice, indirizzo del servizio e link della sua app, da confermare. Se il cliente non ha un’email, passala: finisce nella sua anagrafica.', {cliente: A_CLIENTE, email: aT('Solo se il cliente non ne ha una')}, ['cliente']),",
"  aS('nuovo_codice', 'Prepara un codice nuovo per un cliente, da confermare: quello di prima smette subito di valere e il nuovo va mandato al cliente.', {cliente: A_CLIENTE}, ['cliente']),",
"  aS('elimina_cliente', 'Prepara l’eliminazione di un cliente, da confermare: sparisce dal foglio e il suo codice smette di valere; pagamenti, interventi e letture restano.', {cliente: A_CLIENTE}, ['cliente']),",
"  aS('cambia_impostazioni', 'Prepara la modifica delle impostazioni, da confermare: solo i campi da cambiare.', {promemoria_giorni: aN('Giorni prima della scadenza in cui il cliente vede il promemoria'),",
"    limita_dopo_giorni: aN('Giorni di ritardo dopo i quali il servizio si limita da solo (0: mai)'), sola_lettura_dopo_giorni: aN('Giorni di ritardo dopo i quali l’app va in sola lettura (0: mai)'),",
"    contatto: aT('Il contatto che i clienti vedono'), riepilogo_attivo: aB('Il riepilogo per email ogni mattina'), riepilogo_ora: aN('L’ora del riepilogo, da 0 a 23'),",
"    riepilogo_a: aT('A quale email va il riepilogo'), riepilogo_sempre: aB('Anche quando è tutto in regola'), modello: aT('Il modello di Claude, per esempio claude-haiku-5-5'),",
"    impegno: aE(['low', 'medium', 'high'], 'Basso, medio o alto'), foto_al_mese: aN('Foto al mese per bar, di partenza'), richieste_assistente_al_mese: aN('Richieste all’assistente al mese per cliente (0: spento)'),",
"    domande_aiuto_al_mese: aN('Domande alla chat Aiuto al mese per cliente (0: spenta)'), prezzo_entrata: aN('Dollari per milione di token in entrata'), prezzo_uscita: aN('Dollari per milione di token in uscita'),",
"    margine_sicurezza: aN('Percentuale in più sul costo stimato'), cambio: aN('Euro per un dollaro')}),",
"  aS('aggiorna_ponte', 'Prepara l’aggiornamento del ponte all’ultima versione su GitHub, da confermare.'),",
"  aS('scollega_dispositivo', 'Prepara lo scollegamento di un dispositivo con l’app della console, da confermare.', {dispositivo: aT('Il nome o l’id del dispositivo')}, ['dispositivo']),",
"  aS('manda_prova_riepilogo', 'Prepara l’invio subito del riepilogo del mattino al titolare, per prova, da confermare.'),",
"  aS('apri', 'Mostra una schermata della console: la scheda di un cliente, una sezione, o una parte delle impostazioni.', {schermata: aE(['cliente', 'app', 'clienti', 'incassi', 'claude', 'avvisi', 'impostazioni']),",
"    cliente: A_CLIENTE, scheda: aE(['abbonamento', 'interventi', 'cliente', 'claude'], 'La scheda del cliente da aprire'), app: A_APP,",
"    sezione: aE(['ponte', 'abbonamenti', 'claude', 'email', 'telefono', 'aspetto', 'sviluppo'], 'La sezione delle impostazioni (sviluppo: il codice sviluppatore per provare l’assistente di Atlas)')}, ['schermata']),",
"];",
"",
"/* --- trovare clienti, pagamenti, interventi, avvisi e dispositivi come li dice il titolare --- */",
"function trovaCliente(testo) {",
"  const t = normA(testo), c = String(testo == null ? '' : testo).trim().toUpperCase();",
"  if (!t) return {no: 'manca'};",
"  const per = ST.bar.find(b => b.codice === c);",
"  if (per) return {b: per};",
"  const n = b => normA(b.nome), r = b => normA(b.ragione);",
"  let xs = ST.bar.filter(b => n(b) === t || r(b) === t);",
"  if (!xs.length) xs = ST.bar.filter(b => n(b).startsWith(t) || r(b).startsWith(t));",
"  if (!xs.length) xs = ST.bar.filter(b => n(b).includes(t) || r(b).includes(t));",
"  if (!xs.length) { const p = t.split(' ').filter(w => w.length > 2); if (p.length) xs = ST.bar.filter(b => p.every(w => n(b).includes(w) || r(b).includes(w))); }",
"  if (xs.length === 1) return {b: xs[0]};",
"  return xs.length ? {no: 'ambiguo', tra: xs.slice(0, 8).map(b => `${b.nome} (${b.codice}, ${appB(b).nome})`)} : {no: 'nessuno'};",
"}",
"const clienteNo = (r, testo) => ({errore: r.no === 'ambiguo' ? `Più clienti corrispondono a «${testo}»: ${r.tra.join('; ')}. Chiedi quale.` : r.no === 'manca' ? 'Manca il cliente.' : `Nessun cliente corrisponde a «${testo}».`});",
"const nomeCliente = cod => { const b = ST.bar.find(x => x.codice === cod); return b ? b.nome : ''; };",
"const sommaDi = (xs, k) => xs.reduce((t, x) => t + (+x[k] || 0), 0);",
"const dataSi = v => /^\\d{4}-\\d{2}-\\d{2}$/.test(String(v || '')) ? String(v) : '';",
"",
"/* --- quello che legge Claude: un cliente in breve, o tutto --- */",
"function recCliente(b, tutto) {",
"  const s = abb(b), a = b.abb, A = appB(b);",
"  const r = {codice: b.codice, nome: b.nome, app: A.nome, stato: s.t, dettaglio: s.righe.join(' '),",
"    piano: b.piano ? `${PIANI[b.piano][0]}, ${euro(b.canone)}` : 'senza abbonamento', assistente: !!b.assistente && conAss(b.prodotto)};",
"  if (s.seguire) r.da_seguire = true;",
"  if (a.coperto) r.coperto_fino_al = a.coperto;",
"  if (a.entro && s.seguire) r.da_pagare_entro = a.entro;",
"  if (a.modo !== 'automatico') r.servizio_a_mano = a.modo;",
"  if (a.gratis && b.prova) r.in_prova_fino_al = b.prova;",
"  if (!tutto) return r;",
"  Object.assign(r, {ragione_sociale: b.ragione, partita_iva: b.piva, referente: b.referente, telefono: b.telefono, email: b.email, indirizzo: b.indirizzo, note: b.note,",
"    inizio: b.inizio, gratis_fino_al: b.prova});",
"  for (const k of Object.keys(r)) if (r[k] === '' || r[k] == null) delete r[k];",
"  if (b.prossimo) r.prossimo_pagamento_proposto = {importo: euro(b.prossimo.importo), copre_fino_al: b.prossimo.fino};",
"  r.app_del_cliente = b.visto && b.visto.t ? `collegata ${quando(b.visto.t)}${b.visto.v ? `, versione ${b.visto.v}` : ''}` : 'non si è ancora collegata';",
"  if (b.mail) r.email_di_attivazione = `mandata a ${b.mail.a} ${quando(b.mail.t)}`;",
"  const u = {};",
"  if (A.k === 'baristaflow') u.foto = `${b.usate || 0} di ${b.tetto || ST.imp.tetto}`;",
"  if (b.aiuto && b.aiuto.n) u[b.assistente ? 'richieste_assistente' : 'domande_aiuto'] = b.aiuto.n;",
"  if (b.fatture && b.fatture.n) u.fatture_controllate = b.fatture.n;",
"  u.costo = dollari((+b.costo || 0) + ((b.aiuto && b.aiuto.costo) || 0) + ((b.fatture && b.fatture.costo) || 0));",
"  r.claude_questo_mese = u;",
"  r.pagamenti = ST.pagamenti.filter(p => p.codice === b.codice).sort((x, y) => y.data.localeCompare(x.data)).slice(0, 8)",
"    .map(p => ({id: p.id, data: p.data, importo: euro(p.importo), metodo: p.metodo, copre_fino_al: p.fino, ...(p.note ? {note: p.note} : {})}));",
"  r.interventi = ST.interventi.filter(x => x.codice === b.codice).map(x => ({id: x.id, data: x.data, descrizione: x.descrizione, importo: euro(x.importo), stato: x.stato}));",
"  r.avvisi_per_lui = ST.avvisi.filter(x => x.a === b.codice).map(x => ({id: x.id, testo: x.testo, dal: x.dal, al: x.al || ''}));",
"  return r;",
"}",
"function assProblemi() {",
"  const r = [], ag = ST.aggiornamento;",
"  if (!ST.chiave.impostata) r.push('Manca la chiave API di Claude.');",
"  if (!ST.imp.indirizzo) r.push('Manca l’indirizzo del servizio: senza, i clienti non possono attivare le app.');",
"  if (ag && ag.rotto) r.push(`L’aggiornamento del ponte alla versione ${ag.v} non è partito: risponde la ${ST.versione}.`);",
"  const g = [...ST.letture, ...(ST.domande || []), ...(ST.fatture || [])].sort((x, y) => y.t - x.t)[0];",
"  if (g && /^crediti\\b/.test(g.esito)) r.push('I crediti di Claude sono finiti: le letture dei bar si fermano.');",
"  if (g && /^chiave_api\\b/.test(g.esito)) r.push('Claude rifiuta la chiave API.');",
"  return r;",
"}",
"",
"/* --- gli strumenti: leggono (dati per Claude) o preparano un riepilogo (proposta) --- */",
"function proposta(v, p) {",
"  const i = AS.prop.push(Object.assign({stato: 'attesa', msg: ''}, p)) - 1;",
"  v.prop.push(i);",
"  return {preparato: `${p.titolo}: la console mostra il riepilogo, il titolare conferma${p.pericolo ? ' con il tasto rosso' : ''}.`, riepilogo: p.righe.map(([k, x]) => `${k}: ${x}`).join('; ')};",
"}",
"const vede = v => x => (v.righe.includes(x) ? 0 : v.righe.push(x));",
"const SI_NO = x => x ? 'sì' : 'no';",
"const ASS_FARE = {",
"  riepilogo: () => {",
"    const tot = ST.mesi.find(m => m.mese === ST.mese) || {}, inc = ST.pagamenti.filter(p => p.data.slice(0, 7) === ST.mese), daF = ST.interventi.filter(x => x.stato === 'da fatturare');",
"    return {oggi: ST.oggi,",
"      app: chiaviApp().map(k => { const cl = ST.bar.filter(b => diApp(b, k)); return {app: appDi(k).nome, clienti: cl.length, canoni_al_mese: euro(cl.reduce((t, b) => t + mensile(b), 0))}; }),",
"      da_seguire: daSeguire().map(b => ({nome: b.nome, codice: b.codice, app: appB(b).nome, stato: abb(b).t, dettaglio: abb(b).righe.join(' ')})),",
"      incassato_questo_mese: euro(sommaDi(inc, 'importo')), pagamenti_questo_mese: inc.length,",
"      interventi_da_fatturare: {quanti: daF.length, totale: euro(sommaDi(daF, 'importo'))},",
"      avvisi_in_corso: ST.avvisi.filter(a => a.dal <= ST.oggi && (!a.al || a.al >= ST.oggi)).length,",
"      claude_questo_mese: {foto: tot.foto || 0, domande: tot.domande || 0, fatture: tot.fatture || 0, costo_clienti: dollari(tot.costo || 0), assistente_console: dollari((ST.console && ST.console.costo) || 0), codice_sviluppatore: dollari((ST.sviluppo && ST.sviluppo.uso && ST.sviluppo.uso.costo) || 0)},",
"      ponte: {versione: ST.versione, da_aggiornare: ULTIMO > (+ST.versione || 0) ? `c’è la ${ULTIMO}` : false}, problemi: assProblemi()};",
"  },",
"  cerca_clienti: (x, v) => {",
"    const t = normA(x.testo), st = x.stato || 'tutti', fase = b => b.abb.fase;",
"    let xs = ST.bar.filter(b => (!x.app || diApp(b, x.app)) && (x.assistente == null || !!b.assistente === !!x.assistente));",
"    if (t) xs = xs.filter(b => [b.nome, b.codice, b.ragione, b.email, b.telefono, b.referente, b.piva, b.indirizzo, b.note].some(s => normA(s).includes(t)));",
"    const F = {da_seguire: b => abb(b).seguire, in_regola: b => fase(b) === 'regola', in_scadenza: b => fase(b) === 'scadenza', in_ritardo: b => fase(b) === 'ritardo',",
"      limitati: b => b.abb.stato === 'limitato', sospesi: b => b.abb.stato === 'sospeso', senza_abbonamento: b => fase(b) === 'libero', in_prova: b => !!b.abb.gratis};",
"    if (F[st]) xs = xs.filter(F[st]);",
"    xs.sort((a, b) => a.nome.localeCompare(b.nome, 'it', {sensitivity: 'base'}));",
"    xs.slice(0, 30).forEach(b => vede(v)(b.codice));",
"    return {quanti: xs.length, clienti: xs.slice(0, 40).map(b => recCliente(b)), ...(xs.length > 40 ? {e_altri: xs.length - 40} : {})};",
"  },",
"  cliente: x => { const t = trovaCliente(x.cliente); return t.no ? clienteNo(t, x.cliente) : recCliente(t.b, true); },",
"  pagamenti: x => {",
"    let ps = ST.pagamenti.slice();",
"    if (x.cliente) { const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente); ps = ps.filter(p => p.codice === t.b.codice); }",
"    if (dataSi(x.dal)) ps = ps.filter(p => p.data >= x.dal);",
"    if (dataSi(x.al)) ps = ps.filter(p => p.data <= x.al);",
"    ps.sort((a, b) => b.data.localeCompare(a.data));",
"    return {quanti: ps.length, totale: euro(sommaDi(ps, 'importo')), pagamenti: ps.slice(0, 40).map(p => ({id: p.id, data: p.data, cliente: nomeCliente(p.codice) || p.bar,",
"      importo: euro(p.importo), metodo: p.metodo, copre_fino_al: p.fino, ...(p.note ? {note: p.note} : {})}))};",
"  },",
"  incassi: x => {",
"    const anno = String(Math.round(+x.anno) || ST.oggi.slice(0, 4)), ps = ST.pagamenti.filter(p => p.data.slice(0, 4) === anno), mesi = {};",
"    for (const p of ps) {",
"      const m = p.data.slice(0, 7), b = ST.bar.find(y => y.codice === p.codice), k = b ? appB(b).nome : 'clienti eliminati';",
"      if (!mesi[m]) mesi[m] = {incassato: 0, per_app: {}};",
"      mesi[m].incassato += p.importo; mesi[m].per_app[k] = (mesi[m].per_app[k] || 0) + p.importo;",
"    }",
"    return {anno, totale: euro(sommaDi(ps, 'importo')), canoni_attesi_al_mese: euro(ST.bar.reduce((t, b) => t + mensile(b), 0)), cambio_euro_per_dollaro: ST.imp.cambio,",
"      mesi: Object.keys(mesi).sort().map(m => ({mese: m, incassato: euro(mesi[m].incassato), per_app: Object.fromEntries(Object.entries(mesi[m].per_app).map(([k, y]) => [k, euro(y)]))})),",
"      claude_per_mese: ST.mesi.filter(m => m.mese.slice(0, 4) === anno).map(m => ({mese: m.mese, costo_clienti: dollari(m.costo), assistente_console: dollari(m.costoConsole || 0)}))};",
"  },",
"  interventi: x => {",
"    let xs = ST.interventi.slice();",
"    if (x.cliente) { const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente); xs = xs.filter(y => y.codice === t.b.codice); }",
"    if (x.stato) xs = xs.filter(y => y.stato === x.stato);",
"    xs.sort((a, b) => b.data.localeCompare(a.data));",
"    const daF = xs.filter(y => y.stato === 'da fatturare');",
"    return {quanti: xs.length, da_fatturare: euro(sommaDi(daF, 'importo')), interventi: xs.slice(0, 40).map(y => ({id: y.id, data: y.data, cliente: nomeCliente(y.codice) || y.bar, descrizione: y.descrizione, importo: euro(y.importo), stato: y.stato, ...(y.note ? {note: y.note} : {})}))};",
"  },",
"  avvisi: x => {",
"    const q = x.quali || 'tutti', o = ST.oggi, fase = a => a.dal > o ? 'in_programma' : a.al && a.al < o ? 'finiti' : 'in_corso';",
"    const chi = a => a.a === 'tutti' ? (a.app === 'tutte' ? 'tutti i clienti' : `tutti i clienti di ${appDi(a.app).nome}`) : nomeCliente(a.a) || a.a;",
"    const xs = ST.avvisi.filter(a => q === 'tutti' || fase(a) === q);",
"    return {quanti: xs.length, avvisi: xs.slice(0, 40).map(a => ({id: a.id, a: chi(a), testo: a.testo, dal: a.dal, al: a.al || '', importante: !!a.importante, fase: fase(a).replace('_', ' ')}))};",
"  },",
"  uso_claude: x => {",
"    const tot = ST.mesi.find(m => m.mese === ST.mese) || {}, errori = [...ST.letture, ...(ST.domande || []), ...(ST.fatture || [])].filter(l => !/^ok\\b/.test(l.esito)).sort((a, b) => b.t - a.t);",
"    const costo = b => (+b.costo || 0) + ((b.aiuto && b.aiuto.costo) || 0) + ((b.fatture && b.fatture.costo) || 0);",
"    if (x.cliente) {",
"      const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);",
"      return {cliente: t.b.nome, ...recCliente(t.b, true).claude_questo_mese, ultimi_errori: errori.filter(l => l.codice === t.b.codice).slice(0, 5).map(l => ({quando: quando(l.t), esito: l.esito}))};",
"    }",
"    return {mese: ST.mese, foto: tot.foto || 0, letture: tot.letture || 0, domande_agli_assistenti: tot.domande || 0, fatture_controllate: tot.fatture || 0, costo_clienti: dollari(tot.costo || 0),",
"      assistente_console: {richieste: (ST.console && ST.console.n) || 0, costo: dollari((ST.console && ST.console.costo) || 0)},",
"      codice_sviluppatore: ST.sviluppo ? {richieste: (ST.sviluppo.uso && ST.sviluppo.uso.n) || 0, costo: dollari((ST.sviluppo.uso && ST.sviluppo.uso.costo) || 0)} : 'serve il ponte 22',",
"      chi_lo_usa_di_piu: ST.bar.filter(b => costo(b) > 0).sort((a, b) => costo(b) - costo(a)).slice(0, 5).map(b => ({nome: b.nome, costo: dollari(costo(b))})),",
"      ultimi_errori: errori.slice(0, 5).map(l => ({quando: quando(l.t), cliente: l.bar, esito: l.esito}))};",
"  },",
"  impostazioni: () => {",
"    const c = ST.imp, cl = APP ? coll() : null;",
"    return {abbonamenti: {promemoria_giorni: c.preavviso, limita_dopo_giorni: c.limitaDopo, sola_lettura_dopo_giorni: c.sospendiDopo}, contatto: c.contatto,",
"      riepilogo: {attivo: !!c.emailAttiva, ora: `${String(c.emailOra).padStart(2, '0')}:00`, a: c.email || ST.account, anche_tutto_in_regola: !!c.emailSempre},",
"      claude: {chiave_api: ST.chiave.impostata ? `impostata, finisce con ${ST.chiave.fine}` : 'manca', modello: c.modello, impegno: c.impegno, foto_al_mese: c.tetto,",
"        richieste_assistente_al_mese: c.tettoAiuto, domande_aiuto_al_mese: c.tettoSoloAiuto, prezzo_entrata: c.prezzoEntrata, prezzo_uscita: c.prezzoUscita, margine_sicurezza: c.sicurezza, cambio: c.cambio},",
"      indirizzo_del_servizio: c.indirizzo ? 'impostato' : 'manca', account_del_ponte: ST.account,",
"      codice_sviluppatore: !ST.sviluppo ? 'serve il ponte 22' : ST.sviluppo.codice ? 'attivo: in Atlas fa provare l’assistente con i dati di esempio (Impostazioni → Sviluppatore)' : 'spento',",
"      ponte: {versione: ST.versione, incollata_su_google: ST.installata, ultima_conosciuta: Math.max(ULTIMO, +ST.versione || 0)},",
"      dispositivi: (ST.dispositivi || []).map(d => ({id: d.id, nome: d.nome + (cl && cl.disp === d.id ? ' (questo)' : ''), collegato: quando(d.creato), ultimo_uso: d.visto ? quando(d.visto) : ''}))};",
"  },",
"",
"  nuovo_cliente: (x, v) => {",
"    const app = x.app === 'atlas' || x.app === 'baristaflow' ? x.app : '', nome = String(x.nome || '').trim();",
"    if (!app) return {errore: 'Manca l’app: Hestia o Atlas?'};",
"    if (!nome) return {errore: 'Manca il nome.'};",
"    const piano = x.piano === 'nessuno' ? '' : PIANI[x.piano] ? x.piano : x.canone ? 'mensile' : '';",
"    if (piano && !(+x.canone > 0)) return {errore: 'Con un abbonamento serve il canone: chiedilo.'};",
"    const inizio = piano ? dataSi(x.inizio) || ST.oggi : '', prova = dataSi(x.gratis_fino_al), A = appDi(app);",
"    const dati = {nome, prodotto: app, email: x.email || '', telefono: x.telefono || '', referente: x.referente || '', ragione: x.ragione_sociale || '', piva: x.partita_iva || '',",
"      indirizzo: x.indirizzo || '', note: x.note || '', piano, canone: piano ? +x.canone : '', inizio, prova, assistente: x.assistente && conAss(app) ? 'si' : 'no'};",
"    const righe = [['Nome', nome], ['App', A.nome]];",
"    for (const [k, t] of [['email', 'Email'], ['telefono', 'Telefono'], ['referente', 'Referente'], ['ragione', 'Ragione sociale'], ['piva', 'Partita IVA'], ['indirizzo', 'Indirizzo'], ['note', 'Note']]) if (dati[k]) righe.push([t, dati[k]]);",
"    righe.push(['Abbonamento', piano ? `${PIANI[piano][0]}, ${euro(dati.canone)}, dal ${data(inizio)}` : 'Senza abbonamento']);",
"    if (prova) righe.push(['Gratis fino al', data(prova)]);",
"    if (conAss(app)) righe.push(['Piano', dati.assistente === 'si' ? 'Con assistente' : 'Solo gestionale']);",
"    return proposta(v, {titolo: `Nuovo cliente di ${A.nome}`, righe, azione: 'aggiungi', dati, fatto: r => `Aggiunto: il codice è ${r.codice}.`, apriDopo: r => r.codice});",
"  },",
"  modifica_cliente: (x, v) => {",
"    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);",
"    const b = t.b, prima = campi(b), dopo = Object.assign({}, prima);",
"    const M = {nome: 'nome', email: 'email', telefono: 'telefono', referente: 'referente', ragione_sociale: 'ragione', partita_iva: 'piva', indirizzo: 'indirizzo', note: 'note', canone: 'canone', inizio: 'inizio', gratis_fino_al: 'prova'};",
"    for (const [k, f] of Object.entries(M)) if (x[k] != null) dopo[f] = typeof x[k] === 'string' ? x[k].trim() : x[k];",
"    if (x.piano != null) { dopo.piano = x.piano === 'nessuno' ? '' : x.piano; if (!dopo.piano) dopo.canone = ''; }",
"    if (x.assistente != null) dopo.assistente = x.assistente && conAss(b.prodotto) ? 'si' : 'no';",
"    if (x.foto_al_mese != null) dopo.tetto = +x.foto_al_mese > 0 ? Math.round(+x.foto_al_mese) : '';",
"    if (dopo.piano && !(+dopo.canone > 0)) return {errore: 'Con un abbonamento serve il canone: chiedilo.'};",
"    const ET = {nome: 'Nome', email: 'Email', telefono: 'Telefono', referente: 'Referente', ragione: 'Ragione sociale', piva: 'Partita IVA', indirizzo: 'Indirizzo', note: 'Note',",
"      piano: 'Piano', canone: 'Canone', inizio: 'Inizio', prova: 'Gratis fino al', assistente: 'Assistente', tetto: 'Foto al mese'};",
"    const mostra = (f, val) => val === '' || val == null ? '—' : f === 'canone' ? euro(val) : f === 'inizio' || f === 'prova' ? data(val) : f === 'piano' ? PIANI[val][0] : f === 'assistente' ? (val === 'si' ? 'sì' : 'no') : String(val);",
"    const righe = [['Cliente', `${b.nome} (${b.codice})`]];",
"    for (const f of Object.keys(ET)) if (String(dopo[f] ?? '') !== String(prima[f] ?? '')) righe.push([ET[f], `${mostra(f, prima[f])} → ${mostra(f, dopo[f])}`]);",
"    if (righe.length === 1) return {errore: 'Non cambia niente: i dati sono già questi.'};",
"    return proposta(v, {titolo: `Modifica di ${b.nome}`, righe, azione: 'cliente', dati: dopo, fatto: () => 'Salvato.'});",
"  },",
"  cambia_servizio: (x, v) => {",
"    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);",
"    const b = t.b, A = appB(b), m = ['automatico', 'attivo', 'limitato', 'sospeso'].includes(x.modo) ? x.modo : '';",
"    if (!m) return {errore: 'Il servizio è automatico, attivo, limitato o sospeso.'};",
"    if (m === b.abb.modo) return {errore: `Il servizio di ${b.nome} è già ${m}.`};",
"    const cosa = {automatico: 'Segue l’abbonamento', attivo: 'Sempre attivo, anche in ritardo', limitato: `Limitato: ${A.limitato}`, sospeso: `Sospeso: l’app ${A.di} va in sola lettura`}[m];",
"    return proposta(v, {titolo: `Servizio di ${b.nome}`, righe: [['Cliente', `${b.nome} (${A.nome})`], ['Adesso', b.abb.modo], ['Dopo', cosa]], azione: 'servizio', dati: {codice: b.codice, modo: m}, fatto: () => 'Servizio cambiato.'});",
"  },",
"  registra_pagamento: (x, v) => {",
"    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);",
"    const b = t.b, pr = b.prossimo || {}, dato = x.importo != null && x.importo !== '';",
"    const importo = dato ? Math.round(+x.importo * 100) / 100 : +pr.importo || +b.canone || 0;",
"    if (!(importo > 0)) return {errore: `${b.nome} non ha un canone: chiedi l’importo.`};",
"    let fino = dataSi(x.copre_fino_al);",
"    if (!fino) {",
"      if (dato && pr.importo && Math.abs(importo - pr.importo) > 0.004) return {errore: `L’importo (${euro(importo)}) non è il canone (${euro(pr.importo)}): chiedi fino a quando copre, e passalo in copre_fino_al.`};",
"      fino = pr.fino || '';",
"    }",
"    const dg = dataSi(x.data) || ST.oggi, met = ['bonifico', 'contanti', 'carta', 'altro'].includes(x.metodo) ? x.metodo : 'bonifico', note = String(x.note || '').trim();",
"    const righe = [['Cliente', `${b.nome} (${appB(b).nome})`], ['Importo', euro(importo)], ['Giorno', data(dg, true)], ['Metodo', METODI[met]], ['Copre fino al', fino ? data(fino, true) : 'non allunga la copertura']];",
"    if (note) righe.push(['Note', note]);",
"    return proposta(v, {titolo: 'Pagamento ricevuto', righe, azione: 'pagamento', dati: {id: '', codice: b.codice, importo, data: dg, metodo: met, fino, note}, fatto: () => 'Pagamento registrato.'});",
"  },",
"  togli_pagamento: (x, v) => {",
"    const p = ST.pagamenti.find(y => y.id === String(x.id || '').trim());",
"    if (!p) return {errore: 'Nessun pagamento con questo id: cercalo con pagamenti.'};",
"    return proposta(v, {titolo: 'Togli un pagamento', righe: [['Cliente', nomeCliente(p.codice) || p.bar], ['Importo', euro(p.importo)], ['Giorno', data(p.data, true)], ['Copriva fino al', p.fino ? data(p.fino, true) : '—']],",
"      azione: 'togli-pagamento', dati: {id: p.id}, pericolo: 'Togli', fatto: () => 'Pagamento tolto.'});",
"  },",
"  salva_intervento: (x, v) => {",
"    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);",
"    const b = t.b, vec = x.id ? ST.interventi.find(y => y.id === String(x.id).trim()) : null;",
"    if (x.id && !vec) return {errore: 'Nessun intervento con questo id: cercalo con interventi.'};",
"    const descr = String(x.descrizione || (vec && vec.descrizione) || '').trim();",
"    if (!descr) return {errore: 'Manca che intervento è.'};",
"    const importo = x.importo != null && x.importo !== '' ? Math.round(+x.importo * 100) / 100 : vec ? vec.importo : 0, st = ['da fatturare', 'fatturato', 'pagato'].includes(x.stato) ? x.stato : vec ? vec.stato : 'da fatturare';",
"    const dg = dataSi(x.data) || (vec && vec.data) || ST.oggi, note = x.note != null ? String(x.note).trim() : vec ? vec.note : '';",
"    const righe = [['Cliente', b.nome], ['Che cosa', descr], ['Importo', euro(importo)], ['Giorno', data(dg, true)], ['Stato', st]];",
"    if (note) righe.push(['Note', note]);",
"    return proposta(v, {titolo: vec ? 'Modifica un intervento' : 'Nuovo intervento', righe, azione: 'intervento', dati: {id: vec ? vec.id : '', codice: b.codice, descrizione: descr, importo, data: dg, stato: st, note}, fatto: () => 'Intervento salvato.'});",
"  },",
"  togli_intervento: (x, v) => {",
"    const y = ST.interventi.find(z => z.id === String(x.id || '').trim());",
"    if (!y) return {errore: 'Nessun intervento con questo id: cercalo con interventi.'};",
"    return proposta(v, {titolo: 'Togli un intervento', righe: [['Cliente', nomeCliente(y.codice) || y.bar], ['Che cosa', y.descrizione], ['Importo', euro(y.importo)]], azione: 'togli-intervento', dati: {id: y.id}, pericolo: 'Togli', fatto: () => 'Intervento tolto.'});",
"  },",
"  salva_avviso: (x, v) => {",
"    const vec = x.id ? ST.avvisi.find(y => y.id === String(x.id).trim()) : null;",
"    if (x.id && !vec) return {errore: 'Nessun avviso con questo id: cercalo con avvisi.'};",
"    const testo = String(x.testo || (vec && vec.testo) || '').replace(/\\s+/g, ' ').trim();",
"    if (!testo) return {errore: 'Manca il testo dell’avviso.'};",
"    if (testo.length > 280) return {errore: `Il testo è di ${testo.length} caratteri: al massimo 280. Accorcialo.`};",
"    let a = 'tutti', app = '', chi;",
"    if (normA(x.a) !== 'tutti') {",
"      const t = trovaCliente(x.a); if (t.no) return clienteNo(t, x.a);",
"      a = t.b.codice; app = t.b.prodotto || 'baristaflow'; chi = `${t.b.nome} (${appB(t.b).nome})`;",
"    } else { app = ['baristaflow', 'atlas', 'tutte'].includes(x.app) ? x.app : vec && vec.a === 'tutti' ? vec.app : 'tutte'; chi = app === 'tutte' ? 'Tutti i clienti' : `I clienti di ${appDi(app).nome}`; }",
"    const dal = dataSi(x.dal) || (vec && vec.dal) || ST.oggi, al = x.al != null ? dataSi(x.al) : vec ? vec.al || '' : '', imp = x.importante != null ? !!x.importante : !!(vec && vec.importante);",
"    if (al && al < dal) return {errore: 'L’avviso deve finire dopo che comincia.'};",
"    const righe = [['A chi', chi], ['Testo', testo], ['Quando', al ? `dal ${data(dal, true)} al ${data(al, true)}` : `dal ${data(dal, true)}`], ['Importante', SI_NO(imp)]];",
"    return proposta(v, {titolo: vec ? 'Modifica un avviso' : 'Nuovo avviso', righe, azione: 'avviso', dati: {id: vec ? vec.id : '', testo, a, app, dal, al, importante: imp},",
"      fatto: () => vec ? 'Avviso salvato.' : 'Avviso pubblicato: i clienti lo vedono alla prossima apertura.'});",
"  },",
"  togli_avviso: (x, v) => {",
"    const y = ST.avvisi.find(z => z.id === String(x.id || '').trim());",
"    if (!y) return {errore: 'Nessun avviso con questo id: cercalo con avvisi.'};",
"    return proposta(v, {titolo: 'Togli un avviso', righe: [['Testo', y.testo], ['A chi', y.a === 'tutti' ? 'tutti' : nomeCliente(y.a) || y.a]], azione: 'togli-avviso', dati: {id: y.id}, pericolo: 'Togli', fatto: () => 'Avviso tolto.'});",
"  },",
"  manda_email_attivazione: (x, v) => {",
"    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);",
"    const b = t.b, A = appB(b), nuova = String(x.email || '').trim().toLowerCase();",
"    if (!ST.imp.indirizzo) return {errore: 'Manca l’indirizzo del servizio: va salvato nelle impostazioni (Il ponte) prima di mandare l’email.'};",
"    if (!b.email && !nuova) return {errore: `${b.nome} non ha un’email: chiedila.`};",
"    if (nuova && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(nuova)) return {errore: 'Questa email non sembra giusta: chiedila di nuovo.'};",
"    const a = b.email || nuova, righe = [['A', a + (b.email ? '' : ' (va anche nell’anagrafica)')], ['Cliente', `${b.nome} (${A.nome})`], ['Da', `${ST.account}, a nome di Cosmos Technology`], ['Dentro', `Il link di ${A.nome}, l’indirizzo del servizio e il codice ${b.codice}`]];",
"    if (b.mail) righe.push(['Già mandata', `a ${b.mail.a}, ${quando(b.mail.t)}`]);",
"    return proposta(v, {titolo: 'Email di attivazione', righe, azione: 'email-attivazione', dati: b.email ? {codice: b.codice} : {codice: b.codice, email: nuova}, bottone: 'Manda', fatto: r => `Email mandata a ${r.a}.`});",
"  },",
"  nuovo_codice: (x, v) => {",
"    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);",
"    const b = t.b;",
"    return proposta(v, {titolo: `Nuovo codice per ${b.nome}`, righe: [['Codice di adesso', b.codice], ['Dopo', 'smette subito di valere: nell’app del cliente andrà scritto il nuovo'], ['Restano', 'abbonamento, pagamenti, interventi e letture']],",
"      azione: 'codice', dati: {codice: b.codice}, pericolo: 'Cambia codice', fatto: r => `Il nuovo codice è ${r.codice}: mandalo al cliente.`});",
"  },",
"  elimina_cliente: (x, v) => {",
"    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);",
"    const b = t.b;",
"    return proposta(v, {titolo: `Elimina ${b.nome}`, righe: [['Cliente', `${b.nome} (${b.codice}, ${appB(b).nome})`], ['Dopo', 'sparisce dal foglio «Bar» e il codice smette di valere'], ['Restano', 'pagamenti, interventi e letture, nei loro fogli']],",
"      azione: 'elimina', dati: {codice: b.codice}, pericolo: 'Elimina', fatto: () => `${b.nome} eliminato.`});",
"  },",
"  cambia_impostazioni: (x, v) => {",
"    const c = ST.imp, M = {promemoria_giorni: ['preavviso', 'Promemoria, giorni prima'], limita_dopo_giorni: ['limitaDopo', 'Limitato dopo, giorni di ritardo'], sola_lettura_dopo_giorni: ['sospendiDopo', 'Sola lettura dopo, giorni di ritardo'],",
"      contatto: ['contatto', 'Contatto'], riepilogo_attivo: ['emailAttiva', 'Riepilogo ogni mattina'], riepilogo_ora: ['emailOra', 'Ora del riepilogo'], riepilogo_a: ['email', 'Riepilogo a'],",
"      riepilogo_sempre: ['emailSempre', 'Anche se è tutto in regola'], modello: ['modello', 'Modello'], impegno: ['impegno', 'Impegno'], foto_al_mese: ['tetto', 'Foto al mese per bar'],",
"      richieste_assistente_al_mese: ['tettoAiuto', 'Richieste all’assistente al mese'], domande_aiuto_al_mese: ['tettoSoloAiuto', 'Domande alla chat Aiuto al mese'],",
"      prezzo_entrata: ['prezzoEntrata', 'Prezzo in entrata ($/M token)'], prezzo_uscita: ['prezzoUscita', 'Prezzo in uscita ($/M token)'], margine_sicurezza: ['sicurezza', 'Margine di sicurezza (%)'], cambio: ['cambio', 'Cambio (€ per $)']};",
"    const dati = {}, righe = [], mostra = (k, val) => typeof val === 'boolean' ? SI_NO(val) : k === 'impegno' ? (IMPEGNI[val] || val) : k === 'emailOra' ? `${String(val).padStart(2, '0')}:00` : val === '' || val == null ? '—' : String(val);",
"    for (const [k, [f, t]] of Object.entries(M)) {",
"      if (x[k] == null) continue;",
"      let val = x[k];",
"      if (k === 'impegno') val = {basso: 'low', medio: 'medium', alto: 'high'}[normA(val)] || val;",
"      if (['emailAttiva', 'emailSempre'].includes(f)) val = !!val;",
"      if (String(val) === String(c[f] ?? '')) continue;",
"      dati[f] = val; righe.push([t, `${mostra(f, c[f])} → ${mostra(f, val)}`]);",
"    }",
"    if (!righe.length) return {errore: 'Non cambia niente: le impostazioni sono già così.'};",
"    return proposta(v, {titolo: 'Impostazioni', righe, azione: 'impostazioni', dati, fatto: r => r.avviso || 'Impostazioni salvate.'});",
"  },",
"  aggiorna_ponte: (x, v) => proposta(v, {titolo: 'Aggiorna il ponte', righe: [['Adesso', `versione ${ST.versione}`], ['Dopo', ULTIMO > (+ST.versione || 0) ? `versione ${ULTIMO}, scaricata da GitHub` : 'l’ultima su GitHub, se ce n’è una più nuova'], ['Su Google', 'niente da copiare']],",
"    azione: 'aggiorna-ponte', dati: {}, bottone: 'Aggiorna', fatto: r => r.nuova ? `Ponte aggiornato alla versione ${r.nuova}.` : 'Il ponte è già all’ultima versione.', poi: async r => { if (r.nuova) await fai(null, 'stato'); }}),",
"  scollega_dispositivo: (x, v) => {",
"    const ds = ST.dispositivi || [], q = String(x.dispositivo || '').trim(), cl = APP ? coll() : null;",
"    let xs = ds.filter(d => d.id === q);",
"    if (!xs.length) xs = ds.filter(d => normA(d.nome) === normA(q));",
"    if (!xs.length) xs = ds.filter(d => normA(d.nome).includes(normA(q)));",
"    if (!xs.length) return {errore: `Nessun dispositivo corrisponde a «${q}».`};",
"    if (xs.length > 1) return {errore: `Più dispositivi si chiamano così: ${xs.map(d => `${d.nome}${cl && cl.disp === d.id ? ' (questo)' : ''}, collegato ${quando(d.creato)}, id ${d.id}`).join('; ')}. Chiedi quale (per esempio quello collegato prima), e passa l’id.`};",
"    const d = xs[0], qui = cl && cl.disp === d.id;",
"    return proposta(v, {titolo: `Scollega ${d.nome}`, righe: [['Dispositivo', `${d.nome}${qui ? ' (questo)' : ''}`], ['Collegato', quando(d.creato)], ['Dopo', qui ? 'questo dispositivo smette di funzionare: andrà ricollegato' : 'smette subito di funzionare: per usarlo andrà ricollegato']],",
"      azione: 'scollega', dati: {id: d.id}, pericolo: 'Scollega', fatto: () => 'Dispositivo scollegato.'});",
"  },",
"  manda_prova_riepilogo: (x, v) => proposta(v, {titolo: 'Prova del riepilogo', righe: [['A', ST.imp.email || ST.account], ['Dentro', 'ritardi, scadenze, interventi da fatturare e problemi con Claude, come ogni mattina']],",
"    azione: 'riepilogo', dati: {}, bottone: 'Manda', fatto: r => `Mandato a ${r.a}: «${r.oggetto}».`}),",
"  apri: (x, v) => {",
"    const s = x.schermata;",
"    if (s === 'cliente') { const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente); v.apri = {cliente: t.b.codice, scheda: x.scheda}; return {aperta: `la scheda di ${t.b.nome}`}; }",
"    if (s === 'app') { const k = x.app === 'atlas' || x.app === 'baristaflow' ? x.app : ''; if (!k) return {errore: 'Quale app: Hestia o Atlas?'}; v.apri = {app: k}; return {aperta: appDi(k).nome}; }",
"    const tab = {clienti: 'clienti', incassi: 'incassi', claude: 'letture', avvisi: 'avvisi', impostazioni: 'impostazioni'}[s];",
"    if (!tab) return {errore: 'Questa schermata non c’è.'};",
"    v.apri = {tab, sezione: s === 'impostazioni' && SEZ_IMP.some(([k]) => k === x.sezione) ? x.sezione : ''};",
"    return {aperta: s};",
"  },",
"};",
"function assEsegui(nome, input, v) {",
"  const f = ASS_FARE[nome];",
"  if (!f) return {errore: 'Questo strumento non c’è.'};",
"  try { return f(input && typeof input === 'object' ? input : {}, v) || {}; } catch (e) { console.error(e); return {errore: 'Non è riuscito: riprova o chiedi in un altro modo.'}; }",
"}",
"",
"/* --- confermare, lasciare stare: con un tocco, o dicendo «sì» o «no» --- */",
"async function assConferma(i) {",
"  const p = AS.prop[i];",
"  if (!p || (p.stato !== 'attesa' && p.stato !== 'errore')) return '';",
"  p.stato = 'lavoro'; assDipingi();",
"  let r = null;",
"  try { r = await run(p.azione, p.dati); } catch (e) { r = {ok: false, messaggio: messaggioErrore(e)}; }",
"  if (r && r.stato) { ST = r.stato; render(); }",
"  if (r && r.ok) {",
"    p.stato = 'fatta'; p.msg = p.fatto ? p.fatto(r) : 'Fatto.';",
"    AS.note.push(`Confermato e fatto: ${p.titolo}${p.msg ? ` (${p.msg})` : ''}`);",
"    if (p.poi) { try { await p.poi(r); } catch (e) { /* lo stato si aggiorna alla prossima */ } }",
"    if (p.apriDopo) p.codice = p.apriDopo(r);",
"  } else {",
"    p.stato = 'errore'; p.msg = (r && r.messaggio) || 'Non è riuscito.';",
"    AS.note.push(`Non riuscito: ${p.titolo} (${p.msg})`);",
"  }",
"  assDipingi();",
"  return p.stato;",
"}",
"function assLascia(i) {",
"  const p = AS.prop[i];",
"  if (!p || p.stato !== 'attesa') return false;",
"  p.stato = 'lasciata'; AS.note.push(`Lasciato stare: ${p.titolo}`); assDipingi();",
"  return true;",
"}",
"const AS_SI = /^(si|sì|conferma|confermo|confermato|ok|okay|va bene|vai|procedi|fallo|fai pure|d'accordo|esatto|certo|perfetto|manda|registra|registralo|registrala|pubblica|pubblicalo)$/;",
"const AS_NO = /^(no|no grazie|lascia stare|lascia perdere|niente|non confermare|aspetta|annulla)$/;",
"function assComando(testo) {   // con un riepilogo in attesa, «sì» e «no» li fa la console, senza chiedere a Claude",
"  const t = normA(testo).replace(/[’`]/g, \"'\"), attesa = AS.prop.map((p, i) => [p, i]).filter(([p]) => p.stato === 'attesa');",
"  if (!attesa.length) return null;",
"  if (AS_SI.test(t) || AS_SI.test(t.replace(/'/g, ' '))) return async () => {",
"    const facili = attesa.filter(([p]) => !p.pericolo);",
"    if (!facili.length) return 'Per questo tocca il tasto rosso.';",
"    const esiti = [];",
"    for (const [, i] of facili) esiti.push(await assConferma(i));",
"    const ko = esiti.filter(e => e !== 'fatta').length;",
"    return ko ? (ko === esiti.length ? 'Non è riuscito: guarda il riepilogo.' : `Fatto in parte: ${esiti.length - ko} su ${esiti.length}. Guarda i riepiloghi.`) : facili.length < attesa.length ? 'Fatto. Per il resto tocca il tasto rosso.' : 'Fatto.';",
"  };",
"  if (AS_NO.test(t)) return async () => { for (const [, i] of attesa) assLascia(i); return 'Va bene, lascio stare.'; };",
"  return null;",
"}",
"",
"/* --- una domanda: giro per giro dal ponte; gli strumenti li esegue la console --- */",
"async function assChiedi(testo) {",
"  testo = String(testo || '').trim().slice(0, 4000);",
"  if (!testo || AS.busy) { if (VC.on && !AS.busy) vcDopo(); return; }",
"  if (!assPonteOk() || !assChiaveOk()) { assDipingi(true); return; }",
"  const cmd = assComando(testo);",
"  if (cmd) {",
"    AS.vista.push({tu: testo}); assDipingi(true);",
"    const r = await cmd();",
"    AS.vista.push({ai: r, prop: [], righe: []}); assDipingi(true); vcRisposta(r);",
"    return;",
"  }",
"  for (const p of AS.prop) if (p.stato === 'attesa') { p.stato = 'lasciata'; AS.note.push(`Non confermato, si è passati ad altro: ${p.titolo}`); }",
"  const note = AS.note.splice(0), parole = note.length ? `[Console] ${note.join('. ')}.\\n\\n${testo}` : testo;",
"  AS.vista.push({tu: testo}); AS.busy = true; assDipingi(true);",
"  if (VC.on) vcStato('penso');",
"  const voce = {ai: '', prop: [], righe: [], apri: null};",
"  let errore = '';",
"  try { await assGiri(parole, voce); } catch (e) {",
"    for (const k of voce.prop) AS.prop[k].stato = 'scartata';",
"    const i = AS.vista.indexOf(voce); if (i >= 0) AS.vista.splice(i, 1);",
"    AS.note.unshift(...note);",
"    errore = assErrore(e);",
"    AS.vista.push({err: errore, riprova: testo});",
"  } finally { AS.busy = false; assDipingi(true); }",
"  if (voce.apri && !errore) assApri(voce.apri);",
"  vcRisposta(errore || assDaLeggere(voce));",
"}",
"async function assGiri(parole, voce) {",
"  const prima = AS.msg.length, ultimo = AS.msg[prima - 1];",
"  // dopo una domanda rimasta senza risposta (troppi giri) l'ultimo messaggio è del titolare: la domanda nuova va lì",
"  if (ultimo && ultimo.role === 'user') ultimo.content = [...(typeof ultimo.content === 'string' ? [{type: 'text', text: ultimo.content}] : ultimo.content), {type: 'text', text: parole}];",
"  else AS.msg.push({role: 'user', content: parole});",
"  try {",
"    for (let giro = 0; giro < AS_GIRI; giro++) {",
"      const j = await run('assistente', {sistema: assSistema(), strumenti: ASS_STRUMENTI, messaggi: assStoria(), domanda: giro === 0});",
"      if (!j || j.ok !== true) throw Object.assign(new Error((j && j.messaggio) || 'errore'), {code: (j && j.errore) || 'errore', j: j || {}});",
"      if (j.uso) { AS.uso = j.uso; if (ST) ST.console = j.uso; }",
"      const cont = (Array.isArray(j.contenuto) ? j.contenuto : []).filter(b => b && (b.type === 'text' ? b.text : b.type === 'tool_use' || AS_PENSIERI.has(b.type)));",
"      const vis = cont.filter(b => !AS_PENSIERI.has(b.type));",
"      AS.msg.push({role: 'assistant', content: vis.length ? cont : [{type: 'text', text: '…'}]});",
"      const usi = vis.filter(b => b.type === 'tool_use'), t = vis.filter(b => b.type === 'text').map(b => b.text).join('\\n\\n').trim();",
"      if (t) voce.ai = voce.ai ? `${voce.ai}\\n\\n${t}` : t;",
"      if ((t || usi.length) && !AS.vista.includes(voce)) AS.vista.push(voce);",
"      if (!usi.length) break;",
"      AS.msg.push({role: 'user', content: usi.map(u => ({type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(assEsegui(u.name, u.input || {}, voce))}))});",
"      assDipingi(true);",
"    }",
"  } catch (e) {",
"    AS.msg.length = prima; if (ultimo && ultimo.role === 'user') ultimo.content.pop();   // la domanda non c'è stata: si può riprovare",
"    throw e;",
"  } finally { assSenzaPensieri(prima); }",
"}",
"// la conversazione mandata al ponte: dall'ultima domanda che ci sta, senza tagliare fra uno strumento e il suo risultato",
"function assStoria() {",
"  const m = AS.msg, domanda = x => x.role === 'user' && (typeof x.content === 'string' || !x.content.some(b => b.type === 'tool_result'));",
"  let da = Math.max(0, m.length - 40);",
"  while (da < m.length - 1 && !domanda(m[da])) da++;",
"  while (da < m.length - 1 && JSON.stringify(m.slice(da)).length > 150000) { da++; while (da < m.length - 1 && !domanda(m[da])) da++; }",
"  return m.slice(da);",
"}",
"function assSenzaPensieri(da) {   // il ragionamento serve fra i giri di una risposta; poi si toglie",
"  for (const x of AS.msg.slice(da)) if (x.role === 'assistant' && Array.isArray(x.content) && x.content.some(b => AS_PENSIERI.has(b.type))) x.content = x.content.filter(b => !AS_PENSIERI.has(b.type));",
"}",
"function assErrore(e) {",
"  const c = e && e.code, j = (e && e.j) || {};",
"  if (c === 'chiave_api') return j.messaggio && /non impostata|Manca/.test(j.messaggio) ? 'Manca la chiave API di Claude: impostala in Impostazioni → Claude.' : 'Claude non accetta la chiave API: controllala in Impostazioni → Claude.';",
"  if (c === 'crediti') return 'I crediti di Claude sono finiti: ricaricali dalla Console di Claude.';",
"  if (c === 'occupato') return 'Claude non risponde in questo momento: riprova tra un minuto.';",
"  if (c === 'richiesta') return 'La conversazione è diventata troppo lunga: tocca «Nuova conversazione» e chiedi di nuovo.';",
"  if (c === 'rifiuto') return 'A questa domanda l’assistente non risponde: chiedila in un altro modo.';",
"  if (e && e.gestito) return 'Questo dispositivo non è più collegato al ponte.';",
"  if (navigator.onLine === false) return 'Sei senza rete: l’assistente ha bisogno della connessione.';",
"  return 'L’assistente non ha risposto: riprova.';",
"}",
"function assDaLeggere(v) {   // a voce: la risposta, e cosa fare con il riepilogo se Claude non l'ha detto",
"  let t = String(v.ai || '').trim();",
"  const ps = (v.prop || []).map(i => AS.prop[i]).filter(p => p && p.stato === 'attesa');",
"  if (ps.some(p => !p.pericolo) && !/\\?\\s*$/.test(t)) t += (t ? ' ' : '') + 'Confermi?';",
"  if (ps.some(p => p.pericolo) && !/tasto rosso/i.test(t)) t += (t ? ' ' : '') + 'Per questo tocca il tasto rosso.';",
"  return t;",
"}",
"function assApri(a) {   // dopo la risposta: la scheda di un cliente, un'app, una sezione; sul telefono la chat si chiude",
"  if (a.cliente) { UI.daAss = true; UI.lett = null; UI.sub = a.scheda || 'abbonamento'; apri({tipo: 'cliente', codice: a.cliente}); if (UI.sub === 'claude') caricaLetture(a.cliente); return; }",
"  if (a.app) { UI.daAss = true; apri({tipo: 'app', k: a.app}); return; }",
"  UI.tab = a.tab; if (a.tab === 'impostazioni') UI.sez = a.sezione || '';",
"  if (!assAccanto()) chiudi();",
"  render(); window.scrollTo({top: 0});",
"}",
"const assAccanto = () => !!(window.matchMedia && matchMedia('(min-width:1100px)').matches);   // la chat sta accanto alla pagina",
"",
"/* --- la chat --- */",
"function assApriFoglio(ascolta) {",
"  if (!ST) return;",
"  if (!UI.sheet || UI.sheet.tipo !== 'assistente') apri({tipo: 'assistente'});",
"  const b = $('#sheet .sh-body'); if (b) b.scrollTop = b.scrollHeight;",
"  if (ascolta && assPronto()) vcTocco();",
"  else if (window.matchMedia && matchMedia('(pointer: fine)').matches) { const q = $('#ass-q'); if (q) q.focus({preventScroll: true}); }",
"}",
"const assPronto = () => assPonteOk() && assChiaveOk();",
"function foglioAssistente() {",
"  return {titolo: 'Assistente', tabs: assBarra(), corpo: assCorpo(), piede: assPronto() ? assPiede() : ''};",
"}",
"function assBarra() {",
"  const leggi = vcLeggeQui() ? `<button type=\"button\" class=\"lnk ass-leggi\" data-act=\"ass-leggi\" aria-pressed=\"${VC.leggi}\">${I.voce}<span>${VC.leggi ? 'Risposte a voce' : 'Risposte senza voce'}</span></button>` : '';",
"  return `<div class=\"ass-barra\">${AS.vista.length ? `<button type=\"button\" class=\"lnk\" data-act=\"ass-nuova\"${AS.busy ? ' disabled' : ''}>Nuova conversazione</button>` : '<span></span>'}${leggi}</div>`;",
"}",
"const assPiede = () => `<div class=\"ass-piede\"><div class=\"ass-voce\" id=\"ass-voce\" role=\"status\" hidden><span class=\"ass-onda\" aria-hidden=\"true\"><i></i><i></i><i></i><i></i></span><span class=\"t\"></span><button type=\"button\" class=\"lnk\" data-act=\"ass-basta\">Basta</button></div>",
"  <div class=\"ass-in\"><textarea id=\"ass-q\" data-k=\"ass.q\" rows=\"1\" maxlength=\"4000\" enterkeyhint=\"send\" placeholder=\"Chiedi, o di’ cosa fare…\" aria-label=\"Scrivi all’assistente\"></textarea>",
"  <button type=\"button\" class=\"btn icon ass-mic\" data-act=\"ass-mic\" aria-pressed=\"false\" aria-label=\"Parla\">${I.mic}</button><button type=\"button\" class=\"btn icon pri ass-go\" data-act=\"ass-invia\" aria-label=\"Invia\">${I.invia}</button></div></div>`;",
"function assSuggerimenti() {",
"  const s = ['Chi è da seguire oggi?', 'Quanto ho incassato questo mese?'];",
"  const scad = ST.bar.find(b => ['scadenza', 'ritardo'].includes(b.abb.fase) && b.prossimo);",
"  s.push(scad ? `Registra il pagamento di ${scad.nome}` : 'Registra un pagamento');",
"  const senza = ST.bar.find(b => !b.mail && b.email);",
"  s.push(senza ? `Manda l’email di attivazione a ${senza.nome}` : 'Crea un cliente nuovo di Atlas');",
"  s.push('Pubblica un avviso per tutti i clienti');",
"  return s;",
"}",
"function assCorpo() {",
"  if (!assPonteOk()) {",
"    const da14 = 'installata' in ST;",
"    return `<div class=\"ass-intro\"><p class=\"ass-big\">Per l’assistente serve il ponte ${PONTE_ASS}.</p><p class=\"hint\">${da14 ? 'Si aggiorna da qui, senza copiarlo su Google.' : 'Copialo a mano su Google un’ultima volta: dalla versione 14 si aggiorna da qui.'}</p>",
"      ${da14 ? '<button type=\"button\" class=\"btn pri\" data-act=\"aggiorna-ponte\">Aggiorna il ponte</button>' : ''}</div>`;",
"  }",
"  if (!assChiaveOk()) return `<div class=\"ass-intro\"><p class=\"ass-big\">Per l’assistente serve la chiave API di Claude.</p><p class=\"hint\">Risponde Claude, con la chiave del ponte: la stessa che usano i clienti.</p><button type=\"button\" class=\"btn pri\" data-act=\"chiave\">Imposta la chiave</button></div>`;",
"  const u = AS.uso || ST.console;",
"  if (!AS.vista.length) return `<div class=\"ass-intro\"><p class=\"ass-big\">Chiedimi dei clienti, degli incassi, di Claude. Oppure dimmi cosa fare: preparo il riepilogo e confermi tu.</p>",
"    <div class=\"ass-sugg\">${assSuggerimenti().map(s => `<button type=\"button\" class=\"dchip\" data-act=\"ass-sugg\" data-v=\"${esc(s)}\">${esc(s)}</button>`).join('')}</div>",
"    <p class=\"hint\">Risponde Claude, un’intelligenza artificiale: può sbagliare. Ogni modifica la confermi tu, con un tocco o dicendo «sì»; togliere ed eliminare solo con il tasto rosso.${u && u.n ? ` Questo mese: ${num(u.n)} ${u.n === 1 ? 'richiesta' : 'richieste'}, ${dollari(u.costo)}.` : ''}</p></div>`;",
"  return `<div class=\"ass-log\" role=\"log\" aria-live=\"polite\">${AS.vista.map(assVoce).join('')}${AS.busy ? '<div class=\"ass-ai ass-busy\" aria-label=\"Sto pensando\"><span class=\"ass-dots\" aria-hidden=\"true\"><i></i><i></i><i></i></span></div>' : ''}</div>`;",
"}",
"function assVoce(v, n) {",
"  if (v.tu) return `<div class=\"ass-tu\">${esc(v.tu)}</div>`;",
"  if (v.err) return `<div class=\"ass-ai ass-err\"><p>${esc(v.err)}</p>${v.riprova && n === AS.vista.length - 1 ? `<p><button type=\"button\" class=\"btn sm\" data-act=\"ass-riprova\" data-v=\"${esc(v.riprova)}\">Riprova</button></p>` : ''}</div>`;",
"  const carte = (v.prop || []).map(i => assCarta(AS.prop[i], i)).join('');",
"  const righe = !carte && v.righe && v.righe.length ? assRighe(v.righe) : '';",
"  return `<div class=\"ass-ai\">${v.ai ? assTesto(v.ai) : ''}${righe}${carte}</div>`;",
"}",
"function assRighe(codici) {   // i clienti trovati: le righe della console, si toccano per aprire la scheda",
"  const bs = codici.map(c => ST.bar.find(b => b.codice === c)).filter(Boolean);",
"  if (!bs.length) return '';",
"  const vis = bs.slice(0, 6).map(b => rigaCliente(b).replace('data-act=\"apri\"', 'data-act=\"ass-cliente\"')).join('');",
"  return `<div class=\"list ass-righe\">${vis}</div>${bs.length > 6 ? `<p class=\"hint\">E ${bs.length - 6 === 1 ? 'un altro' : `altri ${bs.length - 6}`}.</p>` : ''}`;",
"}",
"function assCarta(p, i) {",
"  if (!p) return '';",
"  const st = p.stato, rosso = !!p.pericolo;",
"  const testa = st === 'fatta' ? `${I.check}<span>Fatto</span>` : st === 'errore' ? `${I.alert}<span>Non è riuscito</span>` : st === 'lasciata' ? '<span>Lasciato stare</span>' : st === 'scartata' ? '<span>Non fatto</span>' : st === 'lavoro' ? '<span>Un attimo…</span>' : `<span>${rosso ? 'Da confermare con il tasto rosso' : 'Da confermare'}</span>`;",
"  const az = st === 'attesa' ? `<div class=\"ass-carta-az\"><button type=\"button\" class=\"btn\" data-act=\"ass-lascia\" data-v=\"${i}\">Lascia stare</button><button type=\"button\" class=\"btn ${rosso ? 'dan' : 'pri'}\" data-act=\"ass-conferma\" data-v=\"${i}\">${esc(rosso ? p.pericolo : p.bottone || 'Conferma')}</button></div>`",
"    : st === 'errore' ? `<div class=\"ass-carta-az\"><button type=\"button\" class=\"btn\" data-act=\"ass-conferma\" data-v=\"${i}\">Riprova</button></div>`",
"    : st === 'fatta' && p.codice ? `<div class=\"ass-carta-az\"><button type=\"button\" class=\"btn\" data-act=\"ass-cliente\" data-c=\"${esc(p.codice)}\">Apri la scheda</button></div>` : '';",
"  return `<div class=\"ass-carta s-${st}${rosso ? ' rossa' : ''}\"><p class=\"ass-carta-h\">${testa}</p><b class=\"ass-carta-t\">${esc(p.titolo)}</b>",
"    <dl>${p.righe.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>${p.msg && st !== 'attesa' ? `<p class=\"${st === 'errore' ? 'err' : 'ass-carta-esito'}\">${esc(p.msg)}</p>` : ''}${az}</div>`;",
"}",
"function assTesto(t) {   // il testo di Claude: paragrafi, elenchi e grassetto; tutto il resto è testo",
"  const out = []; let p = [], ul = null;",
"  const chiudiP = () => { if (p.length) { out.push(`<p>${p.join('<br>')}</p>`); p = []; } }, chiudiUl = () => { if (ul) { out.push(`<ul>${ul.join('')}</ul>`); ul = null; } };",
"  for (const riga of esc(String(t || '').trim()).replace(/\\*\\*(.+?)\\*\\*/g, '<b>$1</b>').split('\\n')) {",
"    const l = riga.replace(/^#{1,6}\\s+/, ''), m = /^\\s*(?:[-•*]|\\d+[.)])\\s+(.*)$/.exec(l);",
"    if (m) { chiudiP(); (ul = ul || []).push(`<li>${m[1]}</li>`); }",
"    else if (!l.trim()) { chiudiP(); chiudiUl(); }",
"    else { chiudiUl(); p.push(l); }",
"  }",
"  chiudiP(); chiudiUl();",
"  return out.join('');",
"}",
"function assDipingi(giu) {   // si ridisegna solo la conversazione: il campo tiene quello che si sta scrivendo o dettando",
"  if (!UI.sheet || UI.sheet.tipo !== 'assistente') return;",
"  const b = $('#sheet .sh-body'), bar = $('#sheet .sh-tabs');",
"  if (!b) return;",
"  const y = b.scrollTop;",
"  b.innerHTML = assCorpo();",
"  if (bar) bar.innerHTML = assBarra();",
"  b.scrollTop = giu ? b.scrollHeight : y;",
"}",
"function assAltezza(t) { t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight + 2) + 'px'; }",
"function assInvia() {",
"  const t = $('#ass-q'); if (!t || AS.busy) return;",
"  if (VC.ascolta) vcFerma();   // si manda quello che si è dettato fin qui",
"  const v = t.value.trim(); if (!v) { t.focus(); return; }",
"  t.value = ''; delete UI.bozza['ass.q']; assAltezza(t); assChiedi(v);",
"}",
"document.addEventListener('keydown', e => { if (e.target && e.target.id === 'ass-q' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); assInvia(); } });",
"document.addEventListener('input', e => { if (e.target && e.target.id === 'ass-q') assAltezza(e.target); });",
"const ACT_ASS = {",
"  'ass-apri': () => assApriFoglio(false),",
"  'ass-invia': () => assInvia(),",
"  'ass-mic': () => vcTocco(),",
"  'ass-basta': () => vcSpegni(),",
"  'ass-leggi': () => { VC.leggi = !VC.leggi; lsA.set('cosmos-voce-leggi', VC.leggi ? '1' : '0'); if (!VC.leggi) vcZitto(); assDipingi(); },",
"  'ass-sugg': el => assChiedi(el.dataset.v),",
"  'ass-riprova': el => { const i = AS.vista.findIndex(x => x.err && x.riprova === el.dataset.v); if (i >= 0) AS.vista.splice(i - 1, 2); assChiedi(el.dataset.v); },",
"  'ass-nuova': () => { if (AS.busy) return; vcZitto(); Object.assign(AS, {msg: [], vista: [], prop: [], note: []}); assDipingi(); },",
"  'ass-conferma': async el => { const r = await assConferma(+el.dataset.v); if (VC.on && r) vcRisposta(r === 'fatta' ? 'Fatto.' : 'Non è riuscito: guarda il riepilogo.'); },",
"  'ass-lascia': el => { if (assLascia(+el.dataset.v) && VC.on) vcRisposta('Va bene, lascio stare.'); },",
"  'ass-cliente': el => { UI.daAss = true; UI.lett = null; UI.sub = 'abbonamento'; vcSpegni(); apri({tipo: 'cliente', codice: el.dataset.c}); },",
"};",
"",
"/* ---------- la voce: si parla con l'assistente, e lui risponde a voce ----------",
"   Un tocco sul microfono e Cosmos ascolta (il riconoscimento vocale del dispositivo, in italiano); a fine frase manda la",
"   richiesta, legge la risposta ad alta voce (se le risposte a voce sono accese) e si rimette ad ascoltare. «Sì»",
"   conferma i riepiloghi, «no» li lascia stare, «basta» chiude. Toccando il microfono mentre ascolta si manda subito;",
"   mentre parla, la si interrompe. Dove il riconoscimento vocale non c'è, il microfono porta alla tastiera, che ha la",
"   sua dettatura. */",
"const VC = {on: false, rec: null, stato: '', ascolta: false, zitti: 0, manuale: false, dice: 0, err: '', base: '', detto: '', timer: 0, leggi: lsA.get('cosmos-voce-leggi') !== '0'};",
"const VC_TESTI = {ascolto: 'Ti ascolto…', penso: 'Ci penso…', parlo: 'Ti rispondo: tocca il microfono per interrompere', tocca: 'Tocca il microfono e parla'};",
"const vcSR = () => window.SpeechRecognition || window.webkitSpeechRecognition;",
"const vcLeggeQui = () => !!window.speechSynthesis;",
"const VC_TASTIERA = 'Per dettare tocca il microfono della tastiera. Se non c’è: impostazioni del dispositivo → Tastiera → Dettatura.';",
"const VC_BASTA = /^(basta|chiudi|fine|stop|ho finito|grazie basta|basta grazie)$/;",
"function vcTocco() {",
"  if (!vcSR()) { const t = $('#ass-q'); if (t) t.focus(); toast(VC_TASTIERA); return; }",
"  if (!VC.on) { vcAccendi(); return; }",
"  if (VC.stato === 'parlo') { vcZitto(); vcAscolta(true); return; }",
"  if (VC.stato === 'ascolto') { vcFerma(); return; }",
"  if (VC.stato !== 'penso') vcAscolta(true);",
"}",
"function vcAccendi() {",
"  VC.on = true; VC.zitti = 0; VC.manuale = false;",
"  try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) { /* senza voce */ }   // su iPhone la voce si sblocca dentro un tocco",
"  vcAscolta(true);",
"}",
"function vcSpegni(msg) {",
"  if (!VC.on && !VC.rec && !VC.ascolta && VC.stato !== 'parlo') return;",
"  VC.on = false; clearTimeout(VC.timer); vcFerma(true); vcZitto(); VC.stato = ''; vcMostra();",
"  if (msg) toast(msg);",
"}",
"function vcZitto() { VC.dice++; try { speechSynthesis.cancel(); } catch (e) { /* senza voce */ } if (VC.stato === 'parlo') VC.stato = ''; }",
"function vcStato(s) { VC.stato = s; vcMostra(); }",
"function vcMostra() {",
"  const box = $('#ass-voce'), b = $('.ass-mic'), t = $('#ass-q');",
"  if (box) { box.hidden = !VC.on; box.dataset.stato = VC.stato; const x = box.querySelector('.t'); if (x) x.textContent = VC_TESTI[VC.stato] || 'A mani libere'; }",
"  if (b) { b.classList.toggle('on', VC.ascolta); b.setAttribute('aria-pressed', String(VC.ascolta)); b.setAttribute('aria-label', VC.ascolta ? 'Manda quello che hai detto' : VC.stato === 'parlo' ? 'Interrompi e parla' : 'Parla'); }",
"  if (t) t.placeholder = VC.ascolta ? 'Ti ascolto…' : 'Chiedi, o di’ cosa fare…';",
"}",
"function vcAscolta(tocco) {",
"  if (!VC.on || VC.ascolta) return;",
"  if (AS.busy) { vcStato('penso'); return; }",
"  const t = $('#ass-q'), R = vcSR(); VC.base = t ? t.value.trim() : ''; VC.detto = ''; VC.err = '';",
"  let r = null; try { r = new R(); } catch (e) { r = null; }",
"  if (!r) { vcSpegni(); if (t) t.focus(); toast(VC_TASTIERA); return; }",
"  r.lang = 'it-IT'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;",
"  VC.rec = r; VC.ascolta = true; let partito = false;",
"  r.onstart = () => { partito = true; };",
"  r.onresult = e => {",
"    let fin = '', ora = '';",
"    for (const x of e.results) { if (x.isFinal) fin += (x[0] && x[0].transcript) || ''; else ora += (x[0] && x[0].transcript) || ''; }",
"    VC.detto = (fin || ora).trim();",
"    vcCampo([VC.base, fin, ora].map(s => String(s || '').trim()).filter(Boolean).join(' '));",
"  };",
"  r.onerror = e => { VC.err = (e && e.error) || 'errore'; };",
"  r.onend = () => { if (VC.rec === r) vcFine(); };",
"  vcStato('ascolto');",
"  try { r.start(); } catch (e) { VC.rec = null; VC.ascolta = false; VC.manuale = true; vcStato('tocca'); return; }",
"  clearTimeout(VC.timer);",
"  VC.timer = setTimeout(() => { if (VC.rec === r && !partito) { VC.err = 'non-parte'; try { r.abort(); } catch (e) { vcFine(); } } }, tocco ? 15000 : 6000);",
"}",
"function vcCampo(v) { const q = $('#ass-q'); if (q) { q.value = v; UI.bozza['ass.q'] = v; assAltezza(q); } }",
"function vcFerma(muto) {",
"  if (muto) VC.detto = '';",
"  const r = VC.rec; if (!r) return;",
"  if (muto) { VC.rec = null; VC.ascolta = false; try { r.abort(); } catch (e) { /* già fermo */ } vcMostra(); return; }",
"  try { r.stop(); } catch (e) { vcFine(); }",
"}",
"function vcFine() {",
"  clearTimeout(VC.timer);",
"  const err = VC.err, detto = VC.detto.trim(), base = VC.base;",
"  Object.assign(VC, {rec: null, ascolta: false, err: '', detto: '', base: ''});",
"  if (['not-allowed', 'service-not-allowed'].includes(err)) { vcSpegni(); toast('Per parlare serve il permesso del microfono. Intanto puoi scrivere, o usare il microfono della tastiera.', true); return; }",
"  if (err === 'non-parte' && !detto) { VC.manuale = true; if (VC.on) vcStato('tocca'); return; }",
"  if (!detto) {",
"    vcCampo(base);",
"    if (!VC.on) { vcMostra(); return; }",
"    if (++VC.zitti >= 2 || VC.manuale || ['audio-capture', 'network', 'language-not-supported'].includes(err)) { vcStato('tocca'); if (err && !['no-speech', 'aborted'].includes(err)) toast(vcErr(err), true); return; }",
"    vcAscolta(false); return;",
"  }",
"  VC.zitti = 0;",
"  if (VC_BASTA.test(normA(detto))) { vcCampo(base); vcSpegni('A dopo.'); return; }",
"  vcCampo(''); delete UI.bozza['ass.q'];",
"  vcStato('penso');",
"  assChiedi([base, detto].filter(Boolean).join(' '));",
"}",
"function vcErr(e) {",
"  if (e === 'audio-capture') return 'Il microfono non è disponibile.';",
"  if (e === 'network') return 'Per capire la voce serve la rete.';",
"  if (e === 'language-not-supported') return 'La voce in italiano non c’è su questo dispositivo: usa il microfono della tastiera.';",
"  return 'Non ho capito: riprova, o scrivi.';",
"}",
"const vcPulito = t => String(t || '').replace(/\\*\\*(.+?)\\*\\*/g, '$1').replace(/^\\s*(?:[-•*]|\\d+[.)])\\s+/gm, '').replace(/[#_`>]/g, '').replace(/\\s*\\n+\\s*/g, '. ').replace(/\\.\\s*\\./g, '.').replace(/\\s{2,}/g, ' ').trim();",
"function vcRisposta(testo) {",
"  if (!VC.on) return;",
"  const t = vcPulito(testo);",
"  if (!t || !VC.leggi || !vcLeggeQui()) { vcDopo(); return; }",
"  vcParla(t).then(() => vcDopo(), () => vcDopo());",
"}",
"function vcDopo() {",
"  if (!VC.on || VC.ascolta) return;",
"  if (AS.busy) { vcStato('penso'); return; }",
"  if (VC.manuale) vcStato('tocca'); else vcAscolta(false);",
"}",
"let VC_VOCE;",
"function vcVoce() {",
"  if (VC_VOCE !== undefined) return VC_VOCE;",
"  let vs = []; try { vs = speechSynthesis.getVoices(); } catch (e) { vs = []; }",
"  vs = vs.filter(v => /^it(-|_|$)/i.test(v.lang));",
"  if (!vs.length) return null;   // le voci arrivano dopo: si riprova la volta dopo",
"  VC_VOCE = vs.find(v => /it-IT/i.test(v.lang) && /premium|enhanced|natural|neural/i.test(v.name)) || vs.find(v => /it-IT/i.test(v.lang) && v.localService) || vs[0];",
"  return VC_VOCE;",
"}",
"function vcParla(t) {",
"  const mio = ++VC.dice; vcStato('parlo');",
"  return new Promise(res => {",
"    let u;",
"    try { u = new SpeechSynthesisUtterance(t.slice(0, 2000)); } catch (e) { res(); return; }",
"    u.lang = 'it-IT'; const v = vcVoce(); if (v) { try { u.voice = v; } catch (e) { /* resta quella di partenza */ } }",
"    const fine = () => { clearInterval(tic); if (VC.dice === mio) { if (VC.stato === 'parlo') VC.stato = ''; res(); } };",
"    u.onend = fine; u.onerror = fine;",
"    const tic = setInterval(() => { try { if (!speechSynthesis.speaking && !speechSynthesis.pending) fine(); else if (speechSynthesis.paused) speechSynthesis.resume(); } catch (e) { fine(); } }, 800);",
"    try { speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { fine(); }",
"  });",
"}",
"</script>",
"<script>",
"\"use strict\";",
"/* Attenzione: prima di servire la pagina Google toglie i commenti dagli script, con un lettore che non conosce i template",
"   (le stringhe fra apici inversi). Due barre di fila dentro un template, fuori da virgolette, per lui aprono un commento:",
"   il resto della riga sparisce e lo script non parte più. Quindi gli indirizzi web vanno in stringhe normali, o dentro",
"   le virgolette di un attributo, e nelle regex le due barre si scrivono \\/{2}. La prova è test/check_pagina_google.js. */",
"window.__parte = 1;   // per il guardiano: lo script è partito",
"let ST = /*STATO*/null;   // lo stato arriva già dentro la pagina; dopo ogni azione lo rimanda il ponte",
"const ULTIMO = 22;   // l'ultima versione del ponte pubblicata con questa console",
"const ERRORE_PONTE = /*ERRORE*/'';   // se il ponte non è riuscito a preparare lo stato, il perché (lo scrive il ponte)",
"const UI = {tab: 'app', sez: '', filtro: 'tutti', app: '', cerca: '', fLett: 'tutte', claude: 'letture', sheet: null, sub: 'abbonamento', form: null, conferma: null, lett: null, imp: null, bozza: {}};",
"",
"/* ---------- aiuti ---------- */",
"const $ = (s, r = document) => r.querySelector(s);",
"const esc = s => String(s == null ? '' : s).replace(/[&<>\"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;'}[c]));",
"const nf = (a, b, g = true) => new Intl.NumberFormat('it-IT', {minimumFractionDigits: a, maximumFractionDigits: b, useGrouping: g});   // 2.496 €: il punto delle migliaia anche con quattro cifre",
"const num = v => nf(0, 0).format(+v || 0);",
"const euro = v => { v = +v || 0; return (Number.isInteger(Math.round(v * 100) / 100) ? nf(0, 0).format(v) : nf(2, 2).format(v)) + ' €'; };",
"const euro2 = v => nf(2, 2, false).format(+v || 0);   // nei campi: 39,90, e 12000,00 senza punti, che il ponte non leggerebbe",
"const dollari = v => { v = +v || 0; return (v === 0 ? '0' : v < 0.01 ? nf(2, 4).format(v) : nf(2, 2).format(v)) + ' $'; };",
"const prezzo = v => nf(2, 4).format(+v || 0);",
"const stessoGiorno = (a, b) => a.toDateString() === b.toDateString();",
"function quando(t) {",
"  if (!t) return '';",
"  const d = new Date(t), oggi = new Date(), ora = d.toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'});",
"  if (stessoGiorno(d, oggi)) return 'oggi ' + ora;",
"  if (stessoGiorno(d, new Date(oggi.getTime() - 864e5))) return 'ieri ' + ora;",
"  return d.toLocaleDateString('it-IT', d.getFullYear() === oggi.getFullYear() ? {day: 'numeric', month: 'short'} : {day: 'numeric', month: 'short', year: 'numeric'}) + ', ' + ora;",
"}",
"const dIso = s => { const [y, m, g] = String(s).split('-').map(Number); return new Date(y, m - 1, g); };",
"const isoD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;",
"const piuGiorni = (s, n) => { const d = dIso(s); d.setDate(d.getDate() + n); return isoD(d); };",
"const giorni = (a, b) => Math.round((dIso(b) - dIso(a)) / 864e5);",
"function data(s, anno) {   // 31 dic (2027 se non è quest'anno)",
"  if (!s) return '';",
"  const d = dIso(s), y = ST && ST.oggi ? +ST.oggi.slice(0, 4) : new Date().getFullYear();",
"  return primo(d.toLocaleDateString('it-IT', anno || d.getFullYear() !== y ? {day: 'numeric', month: 'short', year: 'numeric'} : {day: 'numeric', month: 'short'}));",
"}",
"const primo = s => s.replace(/^1 /, '1° ');   // il primo del mese si scrive 1°",
"const dataLunga = s => s ? primo(dIso(s).toLocaleDateString('it-IT', {day: 'numeric', month: 'long', year: 'numeric'})) : '';",
"function nomeMese(m) {",
"  const [y, mo] = String(m).split('-').map(Number), s = new Date(y, mo - 1, 1).toLocaleDateString('it-IT', {month: 'long', year: 'numeric'});",
"  return s.charAt(0).toUpperCase() + s.slice(1);",
"}",
"const PIANI = {mensile: ['Mensile', 1, 'mese'], trimestrale: ['Trimestrale', 3, 'trimestre'], semestrale: ['Semestrale', 6, 'semestre'], annuale: ['Annuale', 12, 'anno']};",
"const METODI = {bonifico: 'Bonifico', contanti: 'Contanti', carta: 'Carta', altro: 'Altro'};",
"const STATI_INT = {'da fatturare': ['amb', 'Da fatturare'], fatturato: ['', 'Fatturato'], pagato: ['okk', 'Pagato']};",
"const IMPEGNI = {low: 'Basso', medium: 'Medio', high: 'Alto'};",
"const mensile = b => b.piano && b.canone ? b.canone / PIANI[b.piano][1] : 0;",
"const I = {",
"  plus: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M12 5v14M5 12h14\"/></svg>',",
"  aggiorna: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7\"/></svg>',",
"  qr: '<svg class=\"i\" viewBox=\"0 0 24 24\"><rect x=\"4\" y=\"4\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"14\" y=\"4\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"4\" y=\"14\" width=\"6\" height=\"6\" rx=\"1\"/><path d=\"M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 19.5V20M20 14v.5\"/></svg>',",
"  check: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg>',",
"  chev: '<svg class=\"i chev\" viewBox=\"0 0 24 24\"><path d=\"M9 5l7 7-7 7\"/></svg>',",
"  x: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M6 6l12 12M18 6L6 18\"/></svg>',",
"  copy: '<svg class=\"i\" viewBox=\"0 0 24 24\"><rect x=\"8\" y=\"8\" width=\"12\" height=\"12\" rx=\"2.5\"/><path d=\"M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8\"/></svg>',",
"  chat: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M20 11.5a7.5 7.5 0 0 1-11.1 6.6L4 19.5l1.4-4.6A7.5 7.5 0 1 1 20 11.5z\"/></svg>',",
"  alert: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M12 4l9 16H3l9-16zM12 10v4.5M12 17.5v.01\"/></svg>',",
"  tel: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z\"/></svg>',",
"  mail: '<svg class=\"i\" viewBox=\"0 0 24 24\"><rect x=\"3.5\" y=\"5.5\" width=\"17\" height=\"13\" rx=\"2.5\"/><path d=\"M4 7l8 6 8-6\"/></svg>',",
"  clienti: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M4 10.5h16M5 10.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8.5M3.5 10.5l2-5.5h13l2 5.5M10 20v-5h4v5\"/></svg>',",
"  incassi: '<svg class=\"i\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M15 8.6a4 4 0 1 0 0 6.8M7.5 11h6M7.5 13.2h6\"/></svg>',",
"  letture: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M10 5.5c.8 4.8 2.7 6.7 7.5 7.5-4.8.8-6.7 2.7-7.5 7.5-.8-4.8-2.7-6.7-7.5-7.5 4.8-.8 6.7-2.7 7.5-7.5zM18 3c.3 1.9 1.1 2.7 3 3-1.9.3-2.7 1.1-3 3-.3-1.9-1.1-2.7-3-3 1.9-.3 2.7-1.1 3-3z\"/></svg>',   // la sezione Claude: le scintille dell'IA (letture, assistente, fatture)",
"  avvisi: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M4 10v4h3l6 4V6L7 10H4zM16.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11\"/></svg>',",
"  impostazioni: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M4 7h9M17 7h3M4 17h3M11 17h9\"/><circle cx=\"15\" cy=\"7\" r=\"2\"/><circle cx=\"9\" cy=\"17\" r=\"2\"/></svg>',",
"  app: '<svg class=\"i\" viewBox=\"0 0 24 24\"><rect x=\"4\" y=\"4\" width=\"7\" height=\"7\" rx=\"2.2\"/><rect x=\"13\" y=\"4\" width=\"7\" height=\"7\" rx=\"2.2\"/><rect x=\"4\" y=\"13\" width=\"7\" height=\"7\" rx=\"2.2\"/><circle cx=\"16.5\" cy=\"16.5\" r=\"3.5\"/></svg>',",
"  apri: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4\"/></svg>',",
"  indietro: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M15 5l-7 7 7 7\"/></svg>',",
"  ass: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M20 11.5a7.5 7.5 0 0 1-11.1 6.6L4 19.5l1.4-4.6A7.5 7.5 0 1 1 20 11.5z\"/><path d=\"M12.5 7.6c.3 1.8 1 2.5 2.8 2.8-1.8.3-2.5 1-2.8 2.8-.3-1.8-1-2.5-2.8-2.8 1.8-.3 2.5-1 2.8-2.8z\"/></svg>',   // l'assistente: un fumetto con la scintilla",
"  mic: '<svg class=\"i\" viewBox=\"0 0 24 24\"><rect x=\"9\" y=\"3.5\" width=\"6\" height=\"11\" rx=\"3\"/><path d=\"M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21\"/></svg>',",
"  invia: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M12 19V5M6 11l6-6 6 6\"/></svg>',",
"  voce: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M4 10v4h3l5 4V6L7 10H4zM15.5 9.5a3.5 3.5 0 0 1 0 5M17.8 7a7 7 0 0 1 0 10\"/></svg>',",
"  ponte: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M2.5 15.5h19M4 15.5C6 10.5 8.8 8 12 8s6 2.5 8 7.5M8 10.6v4.9M12 8v7.5M16 10.6v4.9M5.5 15.5V19M18.5 15.5V19\"/></svg>',",
"  abb: '<svg class=\"i\" viewBox=\"0 0 24 24\"><rect x=\"4\" y=\"5.5\" width=\"16\" height=\"14\" rx=\"2.5\"/><path d=\"M4 10h16M8.5 3.5v4M15.5 3.5v4M9 14.6l2 2 4-4\"/></svg>',",
"  telefono: '<svg class=\"i\" viewBox=\"0 0 24 24\"><rect x=\"3.5\" y=\"4\" width=\"11\" height=\"16\" rx=\"2.2\"/><rect x=\"16.5\" y=\"9\" width=\"4.5\" height=\"11\" rx=\"1.4\"/><path d=\"M8 17h2\"/></svg>',",
"  tema: '<svg class=\"i\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M12 4a8 8 0 0 1 0 16z\" fill=\"currentColor\"/></svg>',",
"  codice: '<svg class=\"i\" viewBox=\"0 0 24 24\"><path d=\"M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15\"/></svg>'",
"};",
"/* le app della linea Cosmos: il ponte conosce le chiavi (colonna «App» del foglio «Bar»), qui il marchio, dove si apre e",
"   come si chiamano i suoi clienti. Un'app nuova si aggiunge qui e in PRODOTTI del ponte. */",
"const MARCHIO = {",
"  baristaflow: '<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 9.8c-1.48 0 -2.53 -1.1 -2.53 -2.53 0 -1.48 1.1 -2.36 1.73 -3.5 .17 .68 .55 1.1 1.01 1.31 .08 -1.1 .38 -2.07 .21 -2.87 1.39 1.01 2.11 2.62 2.11 4.26 0 1.98 -1.06 3.34 -2.53 3.34z\"/><path d=\"M6.5 21V12M17.5 21V12M6.5 16.5h11\"/></svg>',   // Hestia: la H con la fiamma",
"  atlas: '<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"6.2\" r=\"3.2\"/><path d=\"M4.5 20.5 12 10l7.5 10.5M8 15.6h8\"/></svg>',",
"  altra: '<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"3.6\"/><ellipse cx=\"12\" cy=\"12\" rx=\"10\" ry=\"4.2\" transform=\"rotate(-24 12 12)\"/></svg>'",
"};",
"const APPS = {",
"  baristaflow: {nome: 'Hestia', sito: 'https://blfrlrnz.github.io/BaristaFlow/', cosa: 'Il gestionale del bar: magazzino, produzione, lotti, HACCP',",
"    uno: 'bar', al: 'al bar', di: 'del bar', dal: 'dal bar', tutti: 'Tutti i bar', nomeCampo: 'Nome del bar', esempio: 'Es. Bar Centrale', codice: 'Codice del bar',",
"    dove: 'Impostazioni → Servizio e collegamenti → Attiva il servizio', limitato: 'niente lettura con Claude né fatture dalla posta'},",
"  atlas: {nome: 'Atlas', sito: 'https://blfrlrnz.github.io/Atlas/', cosa: 'Il magazzino materiali dell’impresa edile: magazzino, officine e cantieri',",
"    uno: 'impresa', al: 'all’impresa', di: 'dell’impresa', dal: 'dall’impresa', tutti: 'Tutte le imprese', nomeCampo: 'Nome dell’impresa', esempio: 'Es. Edilizia Rossi', codice: 'Codice dell’impresa',",
"    dove: 'Impostazioni → Servizio → Attiva il servizio', limitato: 'l’app funziona, con l’avviso rosso in Oggi'}",
"};",
"const chiaviApp = () => Object.keys(ST && ST.prodotti ? ST.prodotti : {baristaflow: 1});   // le app che il ponte conosce: uno di prima della 17 solo Hestia",
"const conAss = k => (k || 'baristaflow') === 'baristaflow' || !!(ST && ST.prodotti && ST.prodotti[k] && ST.prodotti[k].assistente);   // l'assistente: i bar, e Atlas dal ponte 18",
"function appDi(k) {",
"  const a = APPS[k], n = (ST && ST.prodotti && ST.prodotti[k] && ST.prodotti[k].nome) || (a && a.nome) || 'App';",
"  return Object.assign({uno: 'cliente', al: 'al cliente', di: 'del cliente', dal: 'dal cliente', tutti: 'Tutti i clienti', nomeCampo: 'Nome del cliente', esempio: '', codice: 'Codice del cliente',",
"    dove: 'Impostazioni → Attiva il servizio', limitato: 'l’app funziona, con l’avviso rosso', sito: '', cosa: ''}, a || {}, {k, nome: n, marchio: MARCHIO[k] || MARCHIO.altra});",
"}",
"const appB = b => appDi(b.prodotto || 'baristaflow');",
"const diApp = (b, k) => (b.prodotto || 'baristaflow') === k;",
"const appConClienti = () => [...new Set(ST.bar.map(b => b.prodotto || 'baristaflow'))];",
"const piuApp = () => appConClienti().length > 1;",
"const tagApp = b => { const A = appB(b); return `<span class=\"app-tag\">${A.marchio}${esc(A.nome)}</span>`; };",
"/* l'aspetto: grafite (scuro) di serie, chiaro o come il dispositivo; resta su questo dispositivo */",
"const TEMI = {dark: 'Grafite', light: 'Chiaro', auto: 'Come il dispositivo'};",
"const temaScelto = () => { try { const t = localStorage.getItem('cosmos-tema'); return t === 'light' || t === 'auto' ? t : 'dark'; } catch (e) { return 'dark'; } };",
"function applicaTema(t) {",
"  document.documentElement.setAttribute('data-theme', t);",
"  const scuro = t === 'dark' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);",
"  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = scuro ? '#0e1114' : '#f2f3f5'; });",
"}",
"",
"/* ---------- il ponte ----------",
"   Su Google la pagina chiama lo script con google.script.run. Come app (Cosmos, su GitHub Pages) manda le",
"   stesse azioni all'app web del ponte con la chiave di questo dispositivo, avuta una volta con il codice di 6 cifre. */",
"const GOOGLE = /*GOOGLE*/false || !!(window.google && google.script && google.script.run), APP = !GOOGLE;   // su Google il ponte scrive true",
"const COLL = 'bf-admin';   // il collegamento di questo dispositivo: indirizzo del ponte, id e chiave",
"const leggiColl = () => { try { const x = JSON.parse(localStorage.getItem(COLL) || 'null'); return x && typeof x === 'object' ? x : null; } catch (e) { return null; } };",
"const coll = () => { const x = leggiColl(); return x && x.url && x.disp && x.chiave ? x : null; };",
"const salvaColl = x => { try { localStorage.setItem(COLL, JSON.stringify(x)); return true; } catch (e) { return false; } };",
"const dimentica = () => { const x = leggiColl(); salvaColl(x && x.url ? {url: x.url} : null); };   // l'indirizzo resta, per ricollegarsi",
"const gestito = m => Object.assign(new Error(m), {gestito: true});   // già spiegato a schermo: niente messaggio in più",
"async function alPonte(url, corpo) {   // una richiesta all'app web del ponte, come fanno le app Hestia dei bar",
"  let r;",
"  try { r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(corpo), redirect: 'follow', cache: 'no-store'}); }",
"  catch (e) { throw new Error(navigator.onLine === false ? 'Sei senza rete: riprova quando torna.' : 'Il ponte non risponde: controlla la rete e riprova.'); }",
"  if (!r.ok) throw new Error(`Il ponte non risponde (errore ${r.status}): riprova fra poco.`);",
"  try { return await r.json(); } catch (e) { throw new Error('Il ponte ha risposto in modo strano: controlla l’indirizzo.'); }",
"}",
"const run = (azione, dati = {}) => GOOGLE ? viaGoogle(azione, dati) : viaApp(azione, dati);",
"async function viaGoogle(azione, dati) {   // google.script.run lo mette Google nella pagina: se tarda, lo si aspetta un poco",
"  for (let i = 0; i < 30 && !(window.google && google.script && google.script.run); i++) await new Promise(r => setTimeout(r, 100));",
"  if (!(window.google && google.script && google.script.run)) throw new Error('La pagina di Google non è pronta: ricaricala.');",
"  return new Promise((ok, ko) => { google.script.run.withSuccessHandler(ok).withFailureHandler(ko).pannello(azione, dati); });",
"}",
"async function viaApp(azione, dati) {",
"  const c = coll();",
"  if (!c) { schermataCodice(); throw gestito('Questo dispositivo non è collegato al ponte.'); }",
"  const j = await alPonte(c.url, {cosa: 'pannello', disp: c.disp, chiave: c.chiave, azione, dati});",
"  if (j && j.errore === 'dispositivo') { dimentica(); schermataCodice(j.messaggio); throw gestito(j.messaggio); }",
"  if (j && j.errore && !('versione' in j) && !j.messaggio) throw new Error('Il ponte è di una versione di prima: aggiorna lo script su Google.');",
"  return j;",
"}",
"// l'indirizzo dell'app web del ponte, ripulito come fa il ponte (/u/1/ e parametri via); vuoto se non lo è",
"function pulisciPonte(u) {",
"  u = String(u || '').trim();",
"  const m = /^https:\\/\\/script\\.google\\.com\\/(macros|a\\/macros\\/[a-z0-9.-]+)(?:\\/u\\/\\d+)?\\/s\\/([\\w-]{20,})\\/(exec|dev)\\/?(?:[?#].*)?$/i.exec(u);",
"  if (m) return m[3].toLowerCase() === 'dev' ? 'dev' : 'https://script.google.com/' + m[1] + '/s/' + m[2] + '/exec';",
"  return /^http:\\/\\/(127\\.0\\.0\\.1|localhost)(:\\d+)?\\/\\S+$/i.test(u) ? u : '';   // il ponte finto delle prove",
"}",
"function nomeDispositivo() {",
"  const u = navigator.userAgent || '';",
"  if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'iPad';",
"  if (/iPhone/.test(u)) return 'iPhone';",
"  if (/Android/.test(u)) return /Mobile/.test(u) ? 'Telefono Android' : 'Tablet Android';",
"  if (/Macintosh/.test(u)) return 'Mac';",
"  if (/Windows/.test(u)) return 'Computer';",
"  return 'Dispositivo';",
"}",
"// iPhone e iPad (anche quando l'iPad si presenta come Mac); l'app della schermata Home ha i dati separati da Safari",
"const IOS = /iP(hone|ad|od)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);",
"const STANDALONE = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);",
"const TOCCO = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);   // telefono o tablet: niente tastiera aperta da sola",
"const FOTOCAMERA = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);",
"// il link del collegamento, nel QR: l'app con codice e ponte dopo il #, così non passano dal sito dell'app.",
"// Il ponte di Google si scrive corto (solo l'ID del deployment): il QR resta piccolo e si legge meglio.",
"// dove si apre l'app della console: nell'app il suo stesso indirizzo (il ponte può ricordarne uno di prima: il repository ha",
"// cambiato nome, da Barista-administration- a Cosmos-tecnology-admin), sulla pagina di Google quello che dice il ponte",
"const indirizzoApp = () => APP ? location.origin + location.pathname : String((ST && ST.app) || '').split('#')[0];",
"const nomeIndirizzo = u => String(u).replace(/^https?:\\/{2}/, '').replace(/index\\.html$/, '').replace(/\\/$/, '');",
"function linkAbbina(codice, ponte) {",
"  const m = /^https:\\/{2}script\\.google\\.com\\/(?:a\\/macros\\/([a-z0-9.-]+)|macros)\\/s\\/([\\w-]{20,})\\/exec$/i.exec(ponte);",
"  const base = indirizzoApp();",
"  return base + '#abbina=' + codice + (m ? '.' + m[2] + (m[1] ? '.' + m[1] : '') : '&ponte=' + encodeURIComponent(ponte));",
"}",
"// dal testo di un QR (o dall'indirizzo con cui si apre l'app): {codice, url} del ponte, o null se non è un collegamento",
"function letturaAbbina(testo) {",
"  const h = String(testo || '').split('#')[1] || '', q = new URLSearchParams(h), a = q.get('abbina') || '';",
"  const m = /^(\\d{6})(?:\\.([\\w-]{20,})(?:\\.([a-z0-9.-]+))?)?$/i.exec(a);",
"  if (!m) return null;",
"  const url = m[2] ? 'https://script.google.com/' + (m[3] ? 'a/macros/' + m[3] : 'macros') + '/s/' + m[2] + '/exec' : pulisciPonte(q.get('ponte') || '');",
"  return url && url !== 'dev' ? {codice: m[1], url} : null;",
"}",
"const messaggioErrore = e => String((e && e.message) || e || 'Errore').replace(/^(Error|Exception|ScriptError):\\s*/i, '');",
"function toast(t, ko) {",
"  const box = $('#toast'), el = document.createElement('div');",
"  el.className = 'toast' + (ko ? ' ko' : ''); el.setAttribute('role', ko ? 'alert' : 'status'); el.textContent = t;",
"  box.appendChild(el);",
"  setTimeout(() => el.remove(), ko ? 6500 : Math.min(7000, 2600 + t.length * 25));",
"}",
"// esegue un'azione: il pulsante gira finché il ponte risponde; lo stato nuovo ridisegna la pagina",
"async function fai(btn, azione, dati, errEl) {",
"  if (btn) { btn.disabled = true; btn.classList.add('busy'); }",
"  if (errEl) errEl.textContent = '';",
"  try {",
"    const r = await run(azione, dati);",
"    if (r && r.stato) { ST = r.stato; render(); }",
"    if (r && r.ok === false) { const e = errEl && errEl.isConnected ? errEl : null; if (e) e.textContent = r.messaggio; else toast(r.messaggio, true); }",
"    return r;",
"  } catch (e) {",
"    if (e && e.gestito) return null;",
"    const m = messaggioErrore(e);",
"    if (/si apre solo con l.account/i.test(m)) bloccato(m); else if (errEl && errEl.isConnected) errEl.textContent = m; else toast(m, true);",
"    return null;",
"  } finally {",
"    if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('busy'); }",
"  }",
"}",
"// l'app non ancora collegata (o scollegata dal pannello): il QR della console, o il codice di 6 cifre a mano",
"function schermataCodice(msg) {",
"  fermaScanner();",
"  UI.sheet = null; renderSheet(); $('#tabs').hidden = true; ST = null; document.body.classList.remove('con-nav');",
"  const pr = leggiColl(), url = (pr && pr.url) || '';",
"  $('#app').innerHTML = `${hero('Primo avvio', 'Collega questo dispositivo', 'Una volta sola: poi l’app resta collegata al tuo ponte.')}",
"    ${msg ? `<div class=\"alert amb\">${I.alert}<div><p>${esc(msg)}</p></div></div>` : ''}",
"    <section class=\"card\" id=\"abbina\">",
"      <label class=\"fld\"><span>Nome di questo dispositivo</span><input type=\"text\" id=\"ab-nome\" maxlength=\"40\" value=\"${esc(nomeDispositivo())}\" autocomplete=\"off\"></label>",
"      ${FOTOCAMERA ? `<button type=\"button\" class=\"btn pri w grande\" data-act=\"scansiona\">${I.qr}Inquadra il QR</button>",
"      <p class=\"hint\">Il QR compare nella console, sul computer o su un dispositivo già collegato: Impostazioni → «App sul telefono» → <b>Collega un dispositivo</b>.</p>",
"      <p class=\"err\" id=\"sc-err\" role=\"alert\" hidden></p>",
"      <p class=\"oppure\"><span>oppure con il codice</span></p>` : `<ol class=\"passi\">",
"        <li>Apri la console del ponte: su Google con l’account del ponte, o su un dispositivo già collegato.</li>",
"        <li>In Impostazioni, sotto «App sul telefono», premi <b>Collega un dispositivo</b>: compare un codice di 6 cifre.</li>",
"        <li>Scrivilo qui sotto${url ? '' : ', con l’indirizzo del ponte (dalla stessa finestra lo copi con un tocco)'}.</li>",
"      </ol>`}",
"      <label class=\"fld\"${url ? ' hidden' : ''} id=\"ab-url-f\"><span>Indirizzo del ponte</span><input type=\"url\" id=\"ab-url\" value=\"${esc(url)}\" placeholder=\"https://script.google.com/macros/s/…/exec\" autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\"></label>",
"      ${url ? `<p class=\"hint\">Ponte: <span class=\"url\">${esc(url)}</span> <button type=\"button\" class=\"lnk\" data-act=\"ab-cambia\">Cambia</button></p>` : ''}",
"      <label class=\"fld\"><span>Codice</span><input type=\"text\" id=\"ab-codice\" class=\"codice-in\" inputmode=\"numeric\" maxlength=\"7\" autocomplete=\"one-time-code\" placeholder=\"000 000\"></label>",
"      <p class=\"err\" id=\"ab-err\" role=\"alert\" hidden></p>",
"      <button type=\"button\" class=\"btn w${FOTOCAMERA ? '' : ' pri'}\" data-act=\"abbina-qui\">Collega con il codice</button>",
"    </section>`;",
"  if (!TOCCO) { const f = $(url ? '#ab-codice' : '#ab-url'); if (f) f.focus({preventScroll: true}); }   // sul telefono la tastiera coprirebbe il QR",
"}",
"// aperta da un QR inquadrato con la Fotocamera di iPhone o iPad: si è in Safari, non nell'app della schermata Home.",
"// Il codice vale una volta sola: prima di usarlo si chiede dove serve la console.",
"function schermataSafari(a) {",
"  UI.link = a; $('#tabs').hidden = true; document.body.classList.remove('con-nav');",
"  $('#app').innerHTML = `${hero('Collegamento', 'Dove vuoi la console?', 'Il QR collega una volta sola.')}",
"    <section class=\"card\" id=\"dove\">",
"      <h3>Come app, con l’icona sulla schermata Home</h3>",
"      <ol class=\"passi\"><li>Qui in Safari: Condividi → <b>Aggiungi alla schermata Home</b>.</li><li>Apri l’app dall’icona e premi <b>Inquadra il QR</b>: inquadra lo stesso QR, che vale ancora qualche minuto.</li></ol>",
"      <h3 style=\"margin-top:18px\">Qui in Safari</h3>",
"      <p class=\"hint\" style=\"margin-top:0\">La console resta in Safari; l’app della schermata Home ha i suoi dati e andrebbe collegata a parte.</p>",
"      <p class=\"err\" id=\"ab-err\" role=\"alert\" hidden></p>",
"      <button type=\"button\" class=\"btn w\" data-act=\"collega-safari\">Usa la console in Safari</button>",
"    </section>`;",
"}",
"// collegarsi al ponte: dal QR, dal link o dal codice scritto a mano",
"async function abbinaCon(a, nome, el) {",
"  const err = $('#ab-err'), errore = m => { if (err && err.isConnected) { err.textContent = m; err.hidden = false; } else schermataCodice(m); };",
"  if (err) err.hidden = true;",
"  if (el) { el.disabled = true; el.classList.add('busy'); }",
"  try {",
"    const j = await alPonte(a.url, {cosa: 'abbina', codice: a.codice, nome: (nome || nomeDispositivo()).slice(0, 40)});",
"    if (!j || !('versione' in j)) throw new Error('Il ponte è di una versione di prima: aggiorna lo script su Google, poi chiedi un codice nuovo.');",
"    if (!j.ok) throw new Error(j.messaggio || 'Non riesco a collegarmi al ponte.');",
"    if (!salvaColl({url: a.url, disp: j.disp, chiave: j.chiave, nome: j.nome})) throw new Error('Questo browser non lascia salvare dati: consenti ai siti di salvare dati e riprova.');",
"    $('#app').innerHTML = '<p class=\"load\">Un attimo…</p>';",
"    await fai(null, 'stato');",
"    if (ST) toast(IOS && !STANDALONE ? 'Collegato qui in Safari. L’app della schermata Home si collega a parte, dall’app.' : 'Collegato: questo dispositivo ora usa la console.');",
"    return true;",
"  } catch (e) { errore(messaggioErrore(e)); return false; }",
"  finally { if (el && el.isConnected) { el.disabled = false; el.classList.remove('busy'); } }",
"}",
"// la fotocamera: un fotogramma ogni 120 ms, ridotto a 800 punti, finché non c'è il QR della console",
"const SCAN = {stream: null, timer: 0};",
"async function scansiona() {",
"  const err = $('#sc-err'), nome = ($('#ab-nome') || {}).value || '';",
"  if (err) err.hidden = true;",
"  let stream;",
"  try { stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}}, audio: false}); }",
"  catch (e) {",
"    const m = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'La fotocamera non è permessa: quando l’app la chiede, consentila. Oppure scrivi il codice qui sotto.'",
"      : e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'Non trovo una fotocamera: scrivi il codice qui sotto.' : 'La fotocamera non si apre: scrivi il codice qui sotto.';",
"    if (err) { err.textContent = m; err.hidden = false; } else toast(m, true);",
"    return;",
"  }",
"  fermaScanner();",
"  SCAN.stream = stream;",
"  document.body.insertAdjacentHTML('beforeend', `<div id=\"scanner\" role=\"dialog\" aria-modal=\"true\" aria-label=\"Inquadra il QR\"><video id=\"sc-video\" playsinline muted autoplay></video>",
"    <div class=\"sc-mirino\" aria-hidden=\"true\"></div><div class=\"sc-sotto\"><p id=\"sc-testo\">Inquadra il QR che compare nella console.</p><button type=\"button\" class=\"btn\" data-act=\"scan-annulla\">Annulla</button></div></div>`);",
"  document.body.classList.add('lock');",
"  const v = $('#sc-video'), c = document.createElement('canvas'), ctx = c.getContext('2d', {willReadFrequently: true});",
"  v.srcObject = stream;",
"  try { await v.play(); } catch (e) { /* parte da sé con autoplay */ }",
"  const giro = () => {",
"    if (!SCAN.stream) return;",
"    if (v.readyState >= 2 && v.videoWidth) {",
"      const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);",
"      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }",
"      ctx.drawImage(v, 0, 0, w, h);",
"      let t = null;",
"      try { t = QR.leggi(ctx.getImageData(0, 0, w, h).data, w, h); } catch (e) { t = null; }",
"      if (t) {",
"        const a = letturaAbbina(t);",
"        if (a) { fermaScanner(); schermataCodice(); $('#ab-nome').value = nome; abbinaCon(a, nome); return; }",
"        $('#sc-testo').textContent = 'Questo QR non è quello della console: inquadra quello di «Collega un dispositivo».';",
"      }",
"    }",
"    SCAN.timer = setTimeout(giro, 120);",
"  };",
"  giro();",
"}",
"function fermaScanner() {",
"  if (SCAN.stream) SCAN.stream.getTracks().forEach(t => t.stop());",
"  SCAN.stream = null; clearTimeout(SCAN.timer);",
"  const sc = $('#scanner');",
"  if (sc) { sc.remove(); if (!UI.sheet) document.body.classList.remove('lock'); }",
"}",
"function bloccato(m) {",
"  UI.sheet = null; renderSheet(); $('#tabs').hidden = true; document.body.classList.remove('con-nav');",
"  $('#app').innerHTML = `<div class=\"blocco\"><h1>Pannello chiuso</h1><p class=\"muted\">${esc(m)}</p><p class=\"hint\">Se nel browser usi più account Google, apri la pagina con quello del ponte: per esempio da una finestra in incognito, entrando solo con quell’account.</p></div>`;",
"}",
"",
"/* ---------- lo stato di un abbonamento, come lo legge il gestore ---------- */",
"function abb(b) {",
"  const a = b.abb, cop = a.coperto, entro = a.entro, pr = a.prossimo, A = appB(b), bf = A.k === 'baristaflow';",
"  // nelle altre app limitato è solo l'avviso rosso: conta di più il giorno della sola lettura",
"  const sola = !bf && a.modo === 'automatico' && entro && ST.imp.sospendiDopo > 0 ? piuGiorni(entro, ST.imp.sospendiDopo + 1) : '';",
"  const poi = pr && pr.fase === 'limitato' ? (bf ? `Dal ${data(pr.data)} si limita da solo: niente lettura con Claude.` : `Dal ${data(pr.data)} l’avviso in ${A.nome} diventa rosso${sola ? `, dal ${data(sola)} va in sola lettura` : ''}.`)",
"    : pr && pr.fase === 'sospeso' ? `Dal ${data(pr.data)} va in sola lettura.` : '';",
"  let r;",
"  if (a.fase === 'libero') r = {cls: '', chip: 'Senza abbonamento', t: 'Senza abbonamento', righe: ['Il servizio è sempre attivo.'], seguire: false};",
"  else if (a.fase === 'regola') r = {cls: 'okk', chip: 'In regola', t: 'In regola', righe: [cop ? `Coperto fino al ${dataLunga(cop)}.` : 'Ancora nessuna scadenza.'], seguire: false};",
"  else if (a.fase === 'scadenza') r = a.primo",
"    ? {cls: 'amb', chip: 'Primo canone', t: 'Primo canone da pagare', righe: [a.giorni === 0 ? 'Va pagato oggi.' : `Va pagato entro il ${dataLunga(entro)}.`], seguire: true}",
"    : {cls: 'amb', chip: a.giorni === 0 ? 'Da pagare oggi' : 'In scadenza', t: a.giorni === 0 ? 'Rinnovo da pagare oggi' : `Scade il ${dataLunga(cop)}`,",
"      righe: [a.giorni === 0 ? `Coperto fino a ieri, ${dataLunga(cop)}.` : `Il rinnovo va pagato entro il ${dataLunga(entro)}.`], seguire: true};",
"  else if (a.fase === 'ritardo') r = {cls: 'amb', chip: `In ritardo · ${a.giorni} gg`, t: `In ritardo di ${a.giorni} ${a.giorni === 1 ? 'giorno' : 'giorni'}`, righe: [`${a.primo ? 'Il primo canone' : 'Il rinnovo'} andava pagato entro il ${dataLunga(entro)}.`, poi], seguire: true};",
"  else if (a.fase === 'limitato') r = {cls: 'red', chip: 'Limitato', t: 'Limitato', righe: [`In ritardo di ${a.giorni} giorni: ${A.limitato}.`, poi], seguire: true};",
"  else r = {cls: 'red', chip: 'Sospeso', t: 'Sospeso', righe: [`In ritardo di ${a.giorni} giorni: l’app ${A.di} è in sola lettura.`], seguire: true};",
"  if (a.modo === 'attivo') { r.chip = 'Attivo a mano'; r.cls = 'okk'; r.righe = r.righe.filter(x => !/^Dal /.test(x)).concat('Attivo a mano: l’abbonamento non lo ferma.'); }",
"  if (a.modo === 'limitato') { r = {cls: 'red', chip: 'Limitato a mano', t: 'Limitato a mano', righe: [`${A.limitato.charAt(0).toUpperCase() + A.limitato.slice(1)}, finché non lo cambi.`], seguire: true}; }",
"  if (a.modo === 'sospeso') { r = {cls: 'red', chip: 'Sospeso a mano', t: 'Sospeso a mano', righe: [`L’app ${A.di} è in sola lettura, finché non lo cambi.`], seguire: true}; }",
"  r.righe = r.righe.filter(Boolean);",
"  return r;",
"}",
"const pianoTesto = b => (b.piano ? `${PIANI[b.piano][0]} · ${euro(b.canone)}` : 'Senza abbonamento') + (b.assistente && conAss(b.prodotto) ? ' · con assistente' : '');",
"const daSeguire = () => ST.bar.filter(b => abb(b).seguire);",
"",
"/* ---------- la pagina ---------- */",
"const SEZIONI = [['app', 'App'], ['clienti', 'Clienti'], ['incassi', 'Incassi'], ['letture', 'Claude'], ['avvisi', 'Avvisi'], ['impostazioni', 'Impostazioni']];",
"function render() {",
"  const app = $('#app');",
"  if (!ST) { app.innerHTML = '<p class=\"load\">Un attimo…</p>'; return; }",
"  const V = {app: vistaApp, clienti: vistaClienti, incassi: vistaIncassi, letture: vistaClaude, avvisi: vistaAvvisi, impostazioni: vistaImpostazioni}[UI.tab] || vistaApp;",
"  const c = APP ? coll() : null;",
"  app.innerHTML = `${V()}<p class=\"foot\">${c ? `${esc(c.nome || 'Questo dispositivo')} collegato al ponte di ${esc(ST.account)}` : `Entrato come ${esc(ST.account)}`} · ponte versione ${esc(ST.versione)}</p>`;",
"  const n = daSeguire().length, tabs = $('#tabs'), logo = $('.top .logo');",
"  tabs.hidden = false; document.body.classList.add('con-nav');",
"  const ab = $('.top .ass-btn'); if (ab) ab.hidden = false;",
"  tabs.innerHTML = `<div class=\"nav-top\">${logo ? logo.outerHTML : ''}<span class=\"names\"><b>Cosmos</b><small>Cosmos Technology</small></span></div>` +",
"    SEZIONI.map(([k, t]) => `<button type=\"button\" data-act=\"tab\" data-v=\"${k}\"${k === 'impostazioni' ? ' class=\"side-only\"' : ''}${UI.tab === k ? ' aria-current=\"page\"' : ''}>${I[k]}<span>${t}</span>${k === 'clienti' && n ? `<span class=\"n\">${n}</span>` : ''}</button>`).join('') +",
"    `<button type=\"button\" class=\"nav-ass\" data-act=\"ass-apri\"${UI.sheet && UI.sheet.tipo === 'assistente' ? ' aria-current=\"true\"' : ''}>${I.ass}<span>Assistente</span></button>` +",
"    `<div class=\"nav-piede\"><button type=\"button\" class=\"btn sm\" data-act=\"aggiorna\">${I.aggiorna}Aggiorna</button><small>${c ? `${esc(c.nome || 'Questo dispositivo')}, collegato al ponte di ${esc(ST.account)}` : `Entrato come ${esc(ST.account)}`}</small><small>Ponte versione ${esc(ST.versione)}</small></div>`;",
"  if (UI.sheet) renderSheet();",
"}",
"function avvisiGravi() {",
"  if (!ST.chiave.impostata) return ST.bar.some(b => diApp(b, 'baristaflow')) ? `<div class=\"alert\">${I.alert}<div><b>Manca la chiave API</b><p>Senza chiave i bar di Hestia non possono leggere le etichette con Claude.</p><button type=\"button\" class=\"btn sm dan\" data-act=\"chiave\">Imposta la chiave</button></div></div>` : '';",
"  for (const x of [...ST.letture, ...(ST.domande || []), ...(ST.fatture || [])].sort((a, b) => b.t - a.t)) {   // dalla più recente: un errore grave conta solo se dopo non c'è stata una lettura riuscita",
"    const k = x.esito.split(' · ')[0];",
"    if (k === 'ok' || k === 'etichetta non leggibile') break;",
"    if (k === 'crediti') return `<div class=\"alert\">${I.alert}<div><b>I crediti di Claude sono finiti</b><p>Le letture si fermano per tutti i bar finché non ricarichi dalla Console di Claude. Ultimo tentativo: ${esc(quando(x.t))}.</p></div></div>`;",
"    if (k === 'chiave_api') return `<div class=\"alert\">${I.alert}<div><b>Claude rifiuta la chiave API</b><p>Le letture si fermano per tutti i bar: prova la chiave o sostituiscila. Ultimo tentativo: ${esc(quando(x.t))}.</p><button type=\"button\" class=\"btn sm dan\" data-act=\"tab\" data-v=\"impostazioni\">Vai alla chiave</button></div></div>`;",
"  }",
"  return '';",
"}",
"const hero = (kick, h1, sub) => `<section class=\"hero\"><p class=\"kick\">${kick}</p><h1>${h1}</h1>${sub ? `<p class=\"sub\">${sub}</p>` : ''}</section>`;",
"",
"/* la casa delle app: quanto rendono i canoni, gli incassi mese per mese, chi va seguito e le app con i loro clienti */",
"function passiGuida() {",
"  return [",
"    {ok: ST.chiave.impostata, t: 'Chiave API di Claude', d: 'Per la lettura con Claude dei bar: si crea su platform.claude.com.', act: 'chiave', b: 'Imposta'},",
"    {ok: !!ST.imp.indirizzo, t: 'Indirizzo del servizio', d: 'L’URL di questa pagina, che finisce con /exec: va ai clienti con il codice.', act: 'indirizzo', b: 'Incolla'},",
"    {ok: ST.bar.length > 0, t: 'Il primo cliente', d: `${chiaviApp().length > 1 ? `Di ${chiaviApp().map(k => appDi(k).nome).join(' o di ')}: il` : 'Il'} ponte gli crea il codice.`, act: 'nuovo', b: 'Aggiungi'}",
"  ];",
"}",
"function guidaHtml() {",
"  const passi = passiGuida();",
"  return passi.every(p => p.ok) ? '' : `<section class=\"card guida\"><h2>Per cominciare</h2><ol>${passi.map((p, i) => `<li class=\"${p.ok ? 'ok' : ''}\"><span class=\"n\">${p.ok ? I.check : i + 1}</span><span class=\"m\"><b>${p.t}</b><small>${p.d}</small></span>${p.ok ? '' : `<button type=\"button\" class=\"btn sm${i === passi.findIndex(x => !x.ok) ? ' pri' : ''}\" data-act=\"${p.act}\">${p.b}</button>`}</li>`).join('')}</ol></section>`;",
"}",
"function mesiIncassi(lista) {   // gli ultimi 12 mesi, dal più vecchio: [mese, incassato]",
"  const r = [];",
"  for (let i = 11; i >= 0; i--) { const d = dIso(ST.oggi.slice(0, 7) + '-01'); d.setMonth(d.getMonth() - i); const m = isoD(d).slice(0, 7); r.push([m, lista.filter(p => p.data.slice(0, 7) === m).reduce((t, p) => t + p.importo, 0)]); }",
"  return r;",
"}",
"const elenco = xs => xs.length > 3 ? `${xs.slice(0, 2).join(', ')} e altri ${xs.length - 2}` : xs.length > 1 ? `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}` : xs.join('');",
"function vistaApp() {",
"  const n = ST.bar.length, seg = daSeguire(), canoni = ST.bar.reduce((t, b) => t + mensile(b), 0), ks = chiaviApp();",
"  const mesi = mesiIncassi(ST.pagamenti), max = Math.max(1, ...mesi.map(x => x[1])), qui = mesi[11][1], inApp = appConClienti().length;",
"  const sub = n ? `<b>${num(n)}</b> ${n === 1 ? 'cliente' : 'clienti'} in ${inApp === 1 ? '1 app' : inApp + ' app'} · incassati ${euro(qui)} a ${nomeMese(ST.mese).split(' ')[0].toLowerCase()}` : 'Ancora nessun cliente: comincia dal primo.';",
"  const grafico = ST.pagamenti.length ? `<div class=\"mesi12\" role=\"img\" aria-label=\"Incassi degli ultimi 12 mesi\">${mesi.map(([m, v], i) => `<i class=\"${i === 11 ? 'ora' : ''}\" style=\"height:${Math.max(4, Math.round(v / max * 100))}%\" title=\"${esc(nomeMese(m))}: ${esc(euro(v))}\"></i>`).join('')}</div>",
"    <div class=\"mesi12-x\"><span>${esc(nomeMese(mesi[0][0]))}</span><span>Incassi, mese per mese · <b>${esc(euro(mesi.reduce((t, x) => t + x[1], 0)))}</b> in un anno</span></div>` : '';",
"  const ritardo = seg.filter(b => ['ritardo', 'limitato', 'sospeso'].includes(b.abb.fase) || (b.abb.modo !== 'automatico' && b.abb.modo !== 'attivo'));",
"  const banner = seg.length ? `<button type=\"button\" class=\"alb\" data-act=\"vai-seguire\"><span class=\"ai\">${I.alert}</span><span class=\"m\"><b>${seg.length === 1 ? '1 cliente da seguire' : seg.length + ' clienti da seguire'}</b><span>${esc(elenco(seg.map(b => b.nome || 'Senza nome')))}${ritardo.length ? ` · ${ritardo.length} in ritardo` : ''}</span></span>${I.chev}</button>`",
"    : n ? `<div class=\"alb ok\"><span class=\"ai\">${I.check}</span><span class=\"m\"><b>Tutti in regola</b><span>Nessun canone in ritardo né in scadenza.</span></span></div>` : '';",
"  const riga = k => {",
"    const A = appDi(k), cl = ST.bar.filter(b => diApp(b, k)), sg = cl.filter(b => abb(b).seguire).length, c = cl.reduce((t, b) => t + mensile(b), 0);",
"    return `<button type=\"button\" class=\"row app-row\" data-act=\"app\" data-v=\"${esc(k)}\"><span class=\"appi\">${A.marchio}</span><span class=\"m\"><b>${esc(A.nome)}</b><span>${cl.length ? `${num(cl.length)} ${cl.length === 1 ? 'cliente' : 'clienti'}${sg ? ` · <span class=\"rosso\">${sg} da seguire</span>` : ''}` : 'Ancora nessun cliente'}</span></span><span class=\"s\">${c ? `<b>${euro(c)}</b><small>al mese</small>` : ''}</span>${I.chev}</button>`;",
"  };",
"  return `<div class=\"colonne casa\"><div class=\"col\">${hero(esc(nomeMese(ST.mese)), `${euro(canoni)} <span>di canoni al mese</span>`, sub)}${grafico}",
"    <div style=\"margin-top:18px\">${banner}</div>${avvisiGravi()}${guidaHtml()}</div>",
"    <div class=\"col\"><div class=\"hd le-app-hd\"><h2>Le app</h2><button type=\"button\" class=\"btn sm pri\" data-act=\"nuovo\">${I.plus}Nuovo cliente</button></div>",
"    <div class=\"list\" id=\"le-app\">${ks.map(riga).join('')}</div>",
"    <p class=\"hint\" style=\"margin-top:14px\">${ks.length > 1 ? `Ogni cliente ha la sua app e un codice che vale solo lì: con l’indirizzo del servizio lo scrive nella sua app, in ${ks.map(k => `${esc(appDi(k).dove)} (${esc(appDi(k).nome)})`).join(' o ')}.`",
"      : `Il cliente scrive l’indirizzo del servizio e il suo codice in ${esc(appDi(ks[0]).dove)}.${ST.prodotti ? '' : ' Per i clienti di Atlas aggiorna il ponte: Impostazioni → Il ponte.'}`}</p></div></div>`;",
"}",
"/* clienti */",
"function vistaClienti() {",
"  const n = ST.bar.length, seg = daSeguire(), canoni = ST.bar.reduce((t, b) => t + mensile(b), 0);",
"  const ritardo = seg.filter(b => ['ritardo', 'limitato', 'sospeso'].includes(b.abb.fase) || b.abb.modo !== 'automatico' && b.abb.modo !== 'attivo').length, scad = seg.length - ritardo;",
"  const sub = n ? [ritardo ? `<b>${ritardo}</b> in ritardo` : '', scad ? `<b>${scad}</b> in scadenza` : '', canoni ? `canoni ${euro(canoni)} al mese` : ''].filter(Boolean).join(' · ') || 'tutti in regola' : 'ancora nessun cliente';",
"  const top = hero(esc(nomeMese(ST.mese)), `${num(n)} <span>${n === 1 ? 'cliente' : 'clienti'}</span>`, sub) + avvisiGravi();",
"  if (!n) return `${top}<div class=\"hd\"><h2>Clienti</h2><button type=\"button\" class=\"btn sm pri\" data-act=\"nuovo\">${I.plus}Nuovo cliente</button></div><p class=\"empty\">Ancora nessun cliente. Con «Nuovo cliente» scegli l’app, e il ponte gli crea il codice.</p>`;",
"  const f = (v, t, c) => `<button type=\"button\" class=\"fch\" data-act=\"filtro\" data-v=\"${v}\" aria-pressed=\"${UI.filtro === v}\">${t}${c != null ? ` · ${c}` : ''}</button>`;",
"  const ka = appConClienti(), fa = k => { const A = appDi(k); return `<button type=\"button\" class=\"fch\" data-act=\"filtro-app\" data-v=\"${esc(k)}\" aria-pressed=\"${UI.app === k}\">${A.marchio}${esc(A.nome)} · ${ST.bar.filter(b => diApp(b, k)).length}</button>`; };",
"  if (UI.app && !ka.includes(UI.app)) UI.app = '';",
"  return `${top}<div class=\"hd\"><h2>Clienti</h2><button type=\"button\" class=\"btn sm pri\" data-act=\"nuovo\">${I.plus}Nuovo cliente</button></div>",
"    ${ka.length > 1 ? `<div class=\"filtri\" id=\"filtri-app\"><button type=\"button\" class=\"fch\" data-act=\"filtro-app\" data-v=\"\" aria-pressed=\"${!UI.app}\">Tutte le app</button>${ka.map(fa).join('')}</div>` : ''}",
"    <div class=\"filtri\">${f('tutti', 'Tutti', n)}${f('seguire', 'Da seguire', seg.length)}${f('regola', 'In regola', n - seg.length)}</div>",
"    ${n > 6 ? `<div class=\"srch\"><input type=\"search\" data-k=\"cerca\" value=\"${esc(UI.cerca)}\" placeholder=\"Cerca un cliente\" aria-label=\"Cerca un cliente\"></div>` : ''}",
"    <div id=\"lista\">${listaClienti()}</div>`;",
"}",
"function listaClienti() {",
"  const q = UI.cerca.trim().toLowerCase();",
"  const peso = b => ({sospeso: 0, limitato: 1, ritardo: 2, scadenza: 3}[b.abb.fase] ?? 9);",
"  const bar = ST.bar.filter(b => !UI.app || diApp(b, UI.app)).filter(b => UI.filtro === 'tutti' || (UI.filtro === 'seguire') === abb(b).seguire)",
"    .filter(b => !q || [b.nome, b.codice, b.note, b.ragione, b.referente, b.telefono, b.email].join(' ').toLowerCase().includes(q))",
"    .sort((a, b) => UI.filtro === 'seguire' ? peso(a) - peso(b) || a.nome.localeCompare(b.nome, 'it', {sensitivity: 'base'}) : a.nome.localeCompare(b.nome, 'it', {sensitivity: 'base'}));",
"  if (!bar.length) return `<p class=\"empty\">${q ? 'Nessun cliente con questo nome.' : UI.filtro === 'seguire' ? 'Nessuno da seguire: tutti in regola.' : 'Nessun cliente qui.'}</p>`;",
"  return `<div class=\"list clienti\">${bar.map(rigaCliente).join('')}</div>`;",
"}",
"function rigaCliente(b) {",
"  const s = abb(b), a = b.abb, tetto = b.tetto || ST.imp.tetto;",
"  const cop = a.fase === 'libero' ? '' : a.primo ? ` · entro il ${data(a.entro)}` : a.coperto ? ` · fino al ${data(a.coperto)}` : '';",
"  const visto = b.visto && b.visto.t ? `visto ${quando(b.visto.t)}` : 'mai collegato', nuovi = diversiDalBar(b).length, A = appB(b);",
"  const sel = UI.sheet && UI.sheet.tipo === 'cliente' && UI.sheet.codice === b.codice;",
"  return `<button type=\"button\" class=\"row${sel ? ' sel' : ''}\" data-act=\"apri\" data-c=\"${esc(b.codice)}\">",
"    <span class=\"m\"><span class=\"tit\"><b>${esc(b.nome || 'Senza nome')}</b><span class=\"chip ${s.cls}\">${esc(s.chip)}</span></span>",
"      <span>${piuApp() ? tagApp(b) + ' · ' : ''}${esc(pianoTesto(b))}${esc(cop)}</span><small>${A.k === 'baristaflow' ? `Claude ${num(b.usate)}/${num(tetto)} · ` : ''}${esc(visto)}${nuovi ? ` · <b>${nuovi === 1 ? 'un dato' : nuovi + ' dati'} ${esc(A.dal)} da guardare</b>` : ''}</small></span>",
"    <span class=\"s\">${I.chev}</span></button>`;",
"}",
"",
"/* incassi */",
"function vistaIncassi() {",
"  const anno = ST.oggi.slice(0, 4), pag = ST.pagamenti;",
"  const delMese = pag.filter(p => p.data.slice(0, 7) === ST.mese).reduce((t, p) => t + p.importo, 0), dellAnno = pag.filter(p => p.data.slice(0, 4) === anno).reduce((t, p) => t + p.importo, 0);",
"  const canoni = ST.bar.reduce((t, b) => t + mensile(b), 0), claudeEur = ST.bar.reduce((t, b) => t + b.costo, 0) * ST.imp.cambio;",
"  const inRitardo = ST.bar.filter(b => b.piano && ['ritardo', 'limitato', 'sospeso'].includes(b.abb.fase)).sort((a, b) => b.abb.giorni - a.abb.giorni);",
"  const fra30 = piuGiorni(ST.oggi, 30), prossimi = ST.bar.filter(b => b.piano && b.abb.entro && ['regola', 'scadenza'].includes(b.abb.fase) && b.abb.entro <= fra30).sort((a, b) => a.abb.entro < b.abb.entro ? -1 : 1);",
"  const daFatt = ST.interventi.filter(x => x.stato === 'da fatturare'), fatt = ST.interventi.filter(x => x.stato === 'fatturato');",
"  const somma = l => l.reduce((t, x) => t + (x.importo != null ? x.importo : x.canone), 0);",
"  const riga = (b, dx, sx) => `<button type=\"button\" class=\"row\" data-act=\"apri\" data-c=\"${esc(b.codice)}\"><span class=\"m\"><b>${esc(b.nome)}</b><span>${sx}</span></span><span class=\"s\"><b>${dx}</b></span></button>`;",
"  const mesi = [];",
"  for (let i = 0; i < 12; i++) { const d = dIso(ST.oggi.slice(0, 7) + '-01'); d.setMonth(d.getMonth() - i); const m = isoD(d).slice(0, 7); mesi.push([m, pag.filter(p => p.data.slice(0, 7) === m).reduce((t, p) => t + p.importo, 0)]); }",
"  const max = Math.max(1, ...mesi.map(x => x[1])), primo = mesi.findIndex((x, i) => mesi.slice(i).every(y => !y[1]));",
"  const mesiVisti = primo > 0 ? mesi.slice(0, primo) : primo === 0 ? [] : mesi;",
"  return `${hero(esc(nomeMese(ST.mese)), `${euro(delMese)} <span>incassati</span>`, `<b>${euro(dellAnno)}</b> nel ${anno} · canoni ${euro(canoni)} al mese`)}",
"    <div class=\"cifre\">",
"      <div class=\"cifra\"><span>Canoni al mese</span><b>${euro(canoni)}</b><small>${euro(canoni * 12)} l’anno</small></div>",
"      <div class=\"cifra\"><span>Margine al mese</span><b>${euro(canoni - claudeEur)}</b><small>Claude ${euro(claudeEur)} (${dollari(claudeEur / ST.imp.cambio)})</small></div>",
"      <div class=\"cifra\"><span>In ritardo</span><b>${euro(somma(inRitardo))}</b><small>${inRitardo.length} ${inRitardo.length === 1 ? 'cliente' : 'clienti'}, almeno un canone</small></div>",
"      <div class=\"cifra\"><span>Da fatturare</span><b>${euro(somma(daFatt))}</b><small>${daFatt.length} ${daFatt.length === 1 ? 'intervento' : 'interventi'}${fatt.length ? ` · ${euro(somma(fatt))} fatturati` : ''}</small></div>",
"    </div>",
"    ${piuApp() ? `<h2>Per app</h2><div class=\"list\" id=\"per-app\" style=\"margin-bottom:28px\">${appConClienti().map(k => { const A = appDi(k), cl = ST.bar.filter(b => diApp(b, k)), cod = new Set(cl.map(b => b.codice)), c = cl.reduce((t, b) => t + mensile(b), 0), m = pag.filter(p => cod.has(p.codice) && p.data.slice(0, 7) === ST.mese).reduce((t, p) => t + p.importo, 0);",
"      return `<button type=\"button\" class=\"row\" data-act=\"app\" data-v=\"${esc(k)}\"><span class=\"appi\">${A.marchio}</span><span class=\"m\"><b>${esc(A.nome)}</b><span>${num(cl.length)} ${cl.length === 1 ? 'cliente' : 'clienti'} · incassati ${euro(m)} questo mese</span></span><span class=\"s\"><b>${euro(c)}</b><small>al mese</small></span></button>`; }).join('')}</div>` : ''}",
"    <div class=\"colonne\"><div class=\"col\">",
"    ${inRitardo.length ? `<h2>In ritardo</h2><div class=\"list\">${inRitardo.map(b => riga(b, euro(b.canone), `${b.abb.giorni} ${b.abb.giorni === 1 ? 'giorno' : 'giorni'} · ${esc(b.abb.modo === 'attivo' ? 'attivo a mano' : b.abb.fase === 'sospeso' ? 'in sola lettura' : b.abb.fase === 'limitato' ? 'limitato' : b.abb.prossimo ? `si limita il ${data(b.abb.prossimo.data)}` : 'promemoria')}`)).join('')}</div>` : ''}",
"    <h2>Prossimi 30 giorni</h2>${prossimi.length ? `<div class=\"list\">${prossimi.map(b => riga(b, euro(b.canone), `${b.abb.primo ? 'primo canone' : 'rinnovo'} entro il ${data(b.abb.entro)}`)).join('')}</div>` : '<p class=\"empty\">Nessun canone in scadenza nei prossimi 30 giorni.</p>'}",
"    ${daFatt.length ? `<h2>Interventi da fatturare</h2><div class=\"list\">${daFatt.map(x => { const b = ST.bar.find(y => y.codice === x.codice); return `<button type=\"button\" class=\"row\" ${b ? `data-act=\"apri\" data-c=\"${esc(b.codice)}\" data-sub=\"interventi\"` : 'disabled'}><span class=\"m\"><b>${esc(x.descrizione)}</b><span>${esc(b ? b.nome : x.bar)} · ${data(x.data)}</span></span><span class=\"s\"><b>${euro(x.importo)}</b></span></button>`; }).join('')}</div>` : ''}",
"    </div><div class=\"col\">",
"    <h2>Canoni incassati, mese per mese</h2>${mesiVisti.length ? `<div class=\"list\">${mesiVisti.map(([m, v]) => `<div class=\"row ro\"><span class=\"m\"><b>${esc(nomeMese(m))}</b><span class=\"barra\"><i style=\"width:${Math.round(v / max * 100)}%\"></i></span></span><span class=\"s\"><b>${euro(v)}</b></span></div>`).join('')}</div>` : '<p class=\"empty\">Ancora nessun pagamento registrato.</p>'}",
"    ${pag.length ? `<h2>Ultimi pagamenti</h2><div class=\"list\">${pag.slice(0, 15).map(p => { const b = ST.bar.find(y => y.codice === p.codice); return `<button type=\"button\" class=\"row\" ${b ? `data-act=\"apri\" data-c=\"${esc(b.codice)}\"` : 'disabled'}><span class=\"m\"><b>${esc(b ? b.nome : p.bar)}</b><span>${data(p.data)} · ${esc(METODI[p.metodo] || p.metodo)}${p.fino ? ` · fino al ${data(p.fino)}` : ''}</span></span><span class=\"s\"><b>${euro(p.importo)}</b></span></button>`; }).join('')}</div>` : ''}",
"    </div></div>",
"    <p class=\"hint\" style=\"margin-top:14px\">Il margine toglie dai canoni il costo di Claude del mese, in euro al cambio delle Impostazioni (${esc(prezzo(ST.imp.cambio))} € per dollaro).</p>`;",
"}",
"",
"/* letture */",
"const ESITI = {ok: ['okk', 'Letta'], 'etichetta non leggibile': ['amb', 'Illeggibile'], 'chiusura non leggibile': ['amb', 'Illeggibile'], rifiuto: ['amb', 'Rifiutata'], 'risposta troncata': ['amb', 'Risposta troncata'],",
"  'risposta non leggibile': ['amb', 'Risposta non valida'], chiave_api: ['red', 'Chiave API'], crediti: ['red', 'Crediti finiti'], occupato: ['amb', 'Claude occupato'],",
"  foto: ['amb', 'Foto rifiutata'], claude: ['amb', 'Errore di Claude']};",
"function esito(e) {",
"  e = String(e || ''); const i = e.indexOf(' · '), k = i >= 0 ? e.slice(0, i) : e, [cls, lbl] = ESITI[k] || ['amb', k || '—'];",
"  return {cls, lbl, det: i >= 0 ? e.slice(i + 3) : '', ok: k === 'ok'};",
"}",
"function righeLetture(L, conBar) {",
"  return `<div class=\"list\">${L.map(x => { const e = esito(x.esito), ass = x.cosa === 'assistente' || x.cosa === 'aiuto' || x.cosa === 'sviluppo', aiu = x.cosa === 'aiuto', fz = x.cosa === 'fatture' || x.cosa === 'riordino', cosa = x.cosa === 'riordino' ? 'Riordino degli articoli' : fz ? 'Fattura controllata' : x.cosa; return `<div class=\"row ro\">",
"    <span class=\"m\"><b>${esc(conBar ? x.bar || x.codice : ass ? (aiu ? 'Chat Aiuto' : 'Assistente') : cosa)}</b><span>${ass ? (conBar ? (aiu ? 'Chat Aiuto' : 'Assistente') : 'Un giro') : fz ? (conBar ? esc(cosa) : 'Con Claude') : `${conBar ? esc(x.cosa) + ' · ' : ''}${num(x.foto)} foto`}${x.costo ? ' · ' + dollari(x.costo) : ''}</span>${e.det ? `<small>${esc(e.det)}</small>` : ''}</span>",
"    <span class=\"s\"><span class=\"t\">${esc(quando(x.t))}</span><span class=\"chip ${e.cls}\">${esc((ass || fz) && e.ok ? (ass ? 'Risposta' : 'Fatto') : e.lbl)}</span></span></div>`; }).join('')}</div>`;",
"}",
"/* Claude: le letture delle etichette, l'assistente e le fatture dei bar, divise con i pulsanti in alto */",
"const segClaude = () => `<div class=\"seg claude-seg\" role=\"group\" aria-label=\"Claude\">${[['letture', 'Letture'], ['assistente', 'Assistente'], ['fatture', 'Fatture']].map(([v, t]) => `<button type=\"button\" data-act=\"claudeVista\" data-v=\"${v}\" aria-pressed=\"${UI.claude === v}\">${t}</button>`).join('')}</div>`;",
"function vistaClaude() { return UI.claude === 'assistente' ? vistaAssistente() : UI.claude === 'fatture' ? vistaFatture() : vistaLetture(); }",
"function vistaFatture() {",
"  const tot = ST.mesi.find(m => m.mese === ST.mese) || {}, Z = ST.fatture || [];",
"  const usati = ST.bar.filter(b => b.fatture && b.fatture.n).sort((a, b) => b.fatture.n - a.fatture.n || b.fatture.costo - a.fatture.costo);",
"  const riga = b => `<button type=\"button\" class=\"row\" data-act=\"apri\" data-c=\"${esc(b.codice)}\" data-sub=\"claude\"><span class=\"m\"><b>${esc(b.nome || b.codice)}</b><span>${num(b.fatture.n)} ${b.fatture.n === 1 ? 'controllo' : 'controlli'} · ${dollari(b.fatture.costo)}</span></span><span class=\"s\">${I.chev}</span></button>`;",
"  const mesi = ST.mesi.filter(m => m.fatture || m.costoFatture);",
"  return `${hero(esc(nomeMese(ST.mese)), `${num(tot.fatture || 0)} <span>${tot.fatture === 1 ? 'fattura controllata' : 'controlli di fatture'}</span>`, `<b>${dollari(tot.costoFatture || 0)}</b> stimati, circa ${euro((tot.costoFatture || 0) * ST.imp.cambio)}`)}${segClaude()}${avvisiGravi()}",
"    <section class=\"card ass-stato\"><h3>Come funziona</h3><p class=\"spieg\">Quando un bar apre una fattura da importare, Claude abbina le righe nuove agli articoli, propone gli articoli che mancano e le conversioni per il magazzino, segnala prezzi e quantità che non tornano e rilegge i PDF che l’app non ha letto bene. Su richiesta del bar propone anche come riordinare gli articoli. Il bar conferma sempre prima di importare. Questi controlli non tolgono niente alle foto del bar: si contano qui, con il costo.</p></section>",
"    <div class=\"colonne largo\"><div class=\"col\"><h2>Questo mese, bar per bar</h2>${usati.length ? `<div class=\"list\">${usati.map(riga).join('')}</div>` : '<p class=\"empty\">Nessun bar ha ancora controllato fatture questo mese.</p>'}",
"      ${mesi.length ? `<h2>Mese per mese</h2><div class=\"list\">${mesi.map(m => `<div class=\"row ro\"><span class=\"m\"><b>${esc(nomeMese(m.mese))}</b><span>${num(m.fatture)} ${m.fatture === 1 ? 'controllo' : 'controlli'}</span></span><span class=\"s\"><b>${dollari(m.costoFatture)}</b></span></div>`).join('')}</div>` : ''}</div>",
"      <div class=\"col\"><h2>Ultimi controlli</h2>${Z.length ? righeLetture(Z, true) : '<p class=\"empty\">Ancora niente. Compariranno qui appena un bar apre una fattura da importare.</p>'}</div></div>",
"    <p class=\"hint\" style=\"margin-top:14px\">Le fatture non si salvano qui: nel foglio «Letture» restano solo il bar, quante righe, i token e il costo stimato.</p>`;",
"}",
"function vistaAssistente() {",
"  const tot = ST.mesi.find(m => m.mese === ST.mese) || {}, tetto = ST.tettoAiuto ?? ST.imp.tettoAiuto ?? 100, tettoA = ST.tettoSoloAiuto ?? ST.imp.tettoSoloAiuto ?? 30, D = ST.domande || [];",
"  const usati = ST.bar.filter(b => b.aiuto && (b.aiuto.n || b.aiuto.chiamate)).sort((a, b) => b.aiuto.n - a.aiuto.n || b.aiuto.costo - a.aiuto.costo);",
"  const conAss = ST.bar.filter(b => b.assistente).length;",
"  const riga = b => { const t = b.assistente ? tetto : tettoA, n = b.aiuto.n, pct = t > 0 ? Math.min(100, Math.round(n / t * 100)) : 0, cls = n >= t ? 'red' : pct >= 80 ? 'amb' : '';",
"    return `<button type=\"button\" class=\"row\" data-act=\"apri\" data-c=\"${esc(b.codice)}\" data-sub=\"claude\"><span class=\"m\"><b>${esc(b.nome || b.codice)}</b><span>${b.assistente ? 'Assistente' : 'Chat Aiuto'} · ${num(n)} di ${num(t)} · ${dollari(b.aiuto.costo)}</span><span class=\"meter ${cls}\"><i style=\"width:${pct}%\"></i></span></span><span class=\"s\">${I.chev}</span></button>`; };",
"  const mesi = ST.mesi.filter(m => m.domande || m.costoAssistente);",
"  return `${hero(esc(nomeMese(ST.mese)), `${num(tot.domande || 0)} <span>${tot.domande === 1 ? 'domanda all’assistente' : 'domande all’assistente'}</span>`, `<b>${dollari(tot.costoAssistente || 0)}</b> stimati, circa ${euro((tot.costoAssistente || 0) * ST.imp.cambio)}`)}${segClaude()}${avvisiGravi()}",
"    <section class=\"card ass-stato\"><h3>${conAss === 1 ? '1 bar con l’assistente' : `${num(conAss)} bar con l’assistente`}</h3><p class=\"spieg\">${tetto > 0 ? `Nei bar che lo hanno nel piano l’assistente gestisce l’app parlando: cerca nei dati, prepara registrazioni, modifiche ed eliminazioni, e il bar conferma con un tocco. ${num(tetto)} richieste al mese per bar.` : 'Le richieste al mese sono 0: nell’app dei bar l’assistente non compare.'}",
"      ${tettoA > 0 ? ` Gli altri bar hanno la chat Aiuto, che risponde solo su come si usa l’app: ${num(tettoA)} domande al mese.` : ' La chat Aiuto è spenta.'}</p>",
"      ${ST.sviluppo && ST.sviluppo.uso && ST.sviluppo.uso.n ? `<p class=\"spieg\">Con il codice sviluppatore, questo mese: <b>${num(ST.sviluppo.uso.n)}</b> ${ST.sviluppo.uso.n === 1 ? 'richiesta' : 'richieste'}, <b>${dollari(ST.sviluppo.uso.costo)}</b>, a parte.</p>` : ''}",
"      <button type=\"button\" class=\"btn sm\" data-act=\"vai-cfg\">Cambia le richieste al mese</button></section>",
"    <div class=\"colonne largo\"><div class=\"col\"><h2>Questo mese, bar per bar</h2>${usati.length ? `<div class=\"list\">${usati.map(riga).join('')}</div>` : '<p class=\"empty\">Nessun bar ha ancora usato l’assistente questo mese.</p>'}",
"      ${mesi.length ? `<h2>Mese per mese</h2><div class=\"list\">${mesi.map(m => `<div class=\"row ro\"><span class=\"m\"><b>${esc(nomeMese(m.mese))}</b><span>${num(m.domande)} ${m.domande === 1 ? 'domanda' : 'domande'}</span></span><span class=\"s\"><b>${dollari(m.costoAssistente)}</b></span></div>`).join('')}</div>` : ''}</div>",
"      <div class=\"col\"><h2>Ultimi giri</h2>${D.length ? righeLetture(D, true) : '<p class=\"empty\">Ancora niente. Compariranno qui appena un bar fa una domanda.</p>'}</div></div>",
"    <p class=\"hint\" style=\"margin-top:14px\">Le domande e le risposte non si salvano da nessuna parte: nel foglio «Letture» restano solo il bar, gli strumenti usati, i token e il costo stimato. Una domanda può fare più giri, uno per ogni gruppo di strumenti; conta una volta.</p>`;",
"}",
"function vistaLetture() {",
"  const tot = ST.mesi.find(m => m.mese === ST.mese) || {foto: 0, costo: 0, letture: 0};",
"  const L = ST.letture.filter(x => UI.fLett !== 'errori' || !esito(x.esito).ok);",
"  const f = (v, t) => `<button type=\"button\" data-act=\"fLett\" data-v=\"${v}\" aria-pressed=\"${UI.fLett === v}\">${t}</button>`;",
"  const mesi = ST.mesi.length ? `<h2>Mese per mese</h2><div class=\"list\">${ST.mesi.map(m => `<div class=\"row ro\"><span class=\"m\"><b>${esc(nomeMese(m.mese))}</b><span>${num(m.foto)} foto in ${num(m.letture)} ${m.letture === 1 ? 'lettura' : 'letture'}</span></span><span class=\"s\"><b>${dollari(Math.max(0, m.costo - (m.costoAssistente || 0) - (m.costoFatture || 0)))}</b></span></div>`).join('')}</div>` : '';",
"  const cf = Math.max(0, (tot.costo || 0) - (tot.costoAssistente || 0) - (tot.costoFatture || 0));   // il costo delle sole foto: assistente e fatture sono nelle altre viste",
"  return `${hero(esc(nomeMese(ST.mese)), `${num(tot.foto)} <span>${tot.foto === 1 ? 'foto letta' : 'foto lette'}</span>`, `<b>${dollari(cf)}</b> stimati, circa ${euro(cf * ST.imp.cambio)}`)}${segClaude()}${avvisiGravi()}",
"    <div class=\"colonne largo${mesi ? '' : ' uno'}\"><div class=\"col\"><div class=\"hd\"><h2>Ultime letture</h2><div class=\"seg sm\">${f('tutte', 'Tutte')}${f('errori', 'Errori')}</div></div>",
"    ${L.length ? righeLetture(L, true) : `<p class=\"empty\">${UI.fLett === 'errori' ? 'Nessun errore fra le ultime letture.' : 'Ancora nessuna lettura. Compariranno qui appena un bar fotografa un’etichetta.'}</p>`}</div>",
"    ${mesi ? `<div class=\"col\">${mesi}</div>` : ''}</div>",
"    <p class=\"hint\" style=\"margin-top:14px\">Il costo è una stima: il ponte lo calcola dai token di ogni lettura con i prezzi delle Impostazioni. Il saldo dei crediti è nella Console di Claude. Tutte le letture restano nel foglio «Letture».</p>`;",
"}",
"",
"/* avvisi */",
"function vistaAvvisi() {",
"  const o = ST.oggi, inCorso = ST.avvisi.filter(a => (!a.dal || a.dal <= o) && (!a.al || a.al >= o)), futuri = ST.avvisi.filter(a => a.dal > o), finiti = ST.avvisi.filter(a => a.al && a.al < o);",
"  const chi = a => a.a === 'tutti' ? (a.app === 'tutte' ? 'Tutti i clienti, in tutte le app' : `${appDi(a.app || 'baristaflow').tutti} · ${appDi(a.app || 'baristaflow').nome}`) : (ST.bar.find(b => b.codice === a.a) || {}).nome || 'Un cliente tolto';",
"  const quandoAv = a => a.al ? `dal ${data(a.dal)} al ${data(a.al)}` : `dal ${data(a.dal)}`;",
"  const righe = l => `<div class=\"list\">${l.map(a => `<button type=\"button\" class=\"row\" data-act=\"avviso\" data-id=\"${esc(a.id)}\"><span class=\"m\"><span class=\"tit\"><b>${esc(chi(a))}</b>${a.importante ? '<span class=\"chip red\">Importante</span>' : ''}</span><span>${esc(a.testo.length > 140 ? a.testo.slice(0, 140) + '…' : a.testo)}</span><small>${esc(quandoAv(a))}</small></span><span class=\"s\">${I.chev}</span></button>`).join('')}</div>`;",
"  return `${hero('Nelle app dei clienti', `${num(inCorso.length)} <span>${inCorso.length === 1 ? 'avviso in corso' : 'avvisi in corso'}</span>`, 'Compaiono in «Oggi», in cima alla pagina, finché non scadono.')}",
"    <div class=\"colonne${futuri.length || finiti.length ? '' : ' uno'}\"><div class=\"col\"><div class=\"hd\"><h2>In corso</h2><button type=\"button\" class=\"btn sm pri\" data-act=\"avviso\">${I.plus}Nuovo avviso</button></div>",
"    ${inCorso.length ? righe(inCorso) : '<p class=\"empty\">Nessun avviso in corso.</p>'}</div>",
"    ${futuri.length || finiti.length ? `<div class=\"col\">${futuri.length ? `<h2>Programmati</h2>${righe(futuri)}` : ''}${finiti.length ? `<h2>Finiti</h2>${righe(finiti.slice(0, 10))}` : ''}</div>` : ''}</div>",
"    <p class=\"hint\" style=\"margin-top:14px\">Promemoria e ritardi dell’abbonamento i clienti li vedono da soli: questi sono per tutto il resto, come una manutenzione o una novità. Un avviso va ai clienti di un’app, di tutte, o a uno solo.</p>`;",
"}",
"",
"/* impostazioni */",
"// il ponte: la versione che risponde e, dalla 14, l'aggiornamento da qui (lo scarica lui da GitHub, senza copiarlo su Google)",
"function cardPonte() {",
"  const v = +ST.versione || 0, nuova = ULTIMO > v, ag = ST.aggiornamento, da14 = 'installata' in ST, inst = +ST.installata || 0;",
"  // due versioni, che si confondono: quella incollata a mano nello script su Google (ha i permessi e fa partire il ponte)",
"  // e quella che il ponte ha scaricato da GitHub con il tasto qui sotto, che è quella che risponde",
"  const q = ag && ag.v === v && ag.t ? quando(ag.t) : '', il = q ? (/^\\d/.test(q) ? ' il ' : ' ') + q : '';",
"  const sotto = da14 && inst && inst !== v ? `Nello script su Google è rimasta la ${inst}, quella che hai incollato a mano, ed è normale: il ponte parte da lì e usa la ${v}, scaricata da GitHub${il}.` : '';",
"  return `<section class=\"card\" id=\"cfg-ponte\"><h3>Il ponte</h3>",
"    <p class=\"ver\"><b>Versione ${esc(v)}</b>${da14 ? `<span class=\"chip ${nuova ? 'amb' : 'okk'}\">${nuova ? `C’è la ${esc(ULTIMO)}` : 'Aggiornato'}</span>` : ''}</p>",
"    ${sotto ? `<p class=\"spieg\">${esc(sotto)}</p>` : ''}",
"    ${da14 ? '<p class=\"spieg\">Non serve ricopiare niente su Google: le versioni nuove arrivano con il tasto qui sotto. Se un giorno servirà, te lo dice la console.</p>' : ''}",
"    ${!da14 ? `<div class=\"alert amb\">${I.alert}<div><p style=\"margin:0\">${nuova ? `C’è la versione ${ULTIMO}. ` : ''}Copialo a mano su Google un’ultima volta: dalla versione 14 il ponte si aggiorna da qui.</p></div></div>` : ''}",
"    ${ag && ag.rotto ? `<div class=\"alert amb\">${I.alert}<div><p style=\"margin:0\">La versione ${esc(ag.v)} non è partita (${esc(ag.rotto)}): risponde la ${esc(v)}.</p></div></div>` : ''}",
"    ${da14 ? `<button type=\"button\" class=\"btn${nuova ? ' pri' : ''} w\" data-act=\"aggiorna-ponte\">${nuova ? `Aggiorna alla versione ${ULTIMO}` : 'Controlla se c’è una versione nuova'}</button>` : ''}</section>`;",
"}",
"/* le impostazioni in sezioni: sul telefono l'elenco e poi una sezione alla volta, con «Impostazioni» per tornare;",
"   con più posto (iPad, computer) l'elenco a sinistra e la sezione scelta accanto */",
"const SEZ_IMP = [['ponte', 'Il ponte'], ['abbonamenti', 'Abbonamenti'], ['claude', 'Claude'], ['email', 'Email'], ['telefono', 'App sul telefono'], ['aspetto', 'Aspetto'], ['sviluppo', 'Sviluppatore']];",
"function riassuntoImp(k) {   // [la riga sotto il nome, «red» o «amb» per l'icona quando c'è da fare]",
"  const c = ST.imp, v = +ST.versione || 0, ag = ST.aggiornamento;",
"  if (k === 'ponte') {",
"    if (ag && ag.rotto) return [`Versione ${v}: la ${ag.v} non è partita`, 'red'];",
"    if (!c.indirizzo) return [`Versione ${v}: manca l’indirizzo del servizio`, 'red'];",
"    return ULTIMO > v ? [`Versione ${v}: c’è la ${ULTIMO}`, 'amb'] : [`Versione ${v}, aggiornato`, ''];",
"  }",
"  if (k === 'abbonamenti') return [+c.limitaDopo > 0 || +c.sospendiDopo > 0 ? [+c.limitaDopo > 0 ? `Limitato dopo ${c.limitaDopo} giorni` : '', +c.sospendiDopo > 0 ? `sola lettura dopo ${c.sospendiDopo}` : '']",
"    .filter(Boolean).join(', ').replace(/^s/, 'S') : 'Limiti e sola lettura solo a mano', ''];",
"  if (k === 'claude') return ST.chiave.impostata ? [`${c.modello}, impegno ${(IMPEGNI[c.impegno] || '').toLowerCase()}`, ''] : ['Manca la chiave API', 'red'];",
"  if (k === 'email') return [c.emailAttiva ? `Riepilogo ogni mattina alle ${String(c.emailOra).padStart(2, '0')}:00` : 'Riepilogo del mattino spento', ''];",
"  if (k === 'telefono') { const n = (ST.dispositivi || []).length; return [n ? `${n} ${n === 1 ? 'dispositivo collegato' : 'dispositivi collegati'}` : 'Nessun dispositivo collegato', '']; }",
"  if (k === 'aspetto') return [TEMI[temaScelto()] || '', ''];",
"  if (k === 'sviluppo') {",
"    if ((+ST.versione || 0) < PONTE_SVIL) return [`Codice per le prove: serve il ponte ${PONTE_SVIL}`, ''];",
"    const u = ST.sviluppo.uso || {};",
"    return ST.sviluppo.codice ? [`Codice attivo${u.n ? ` · ${u.n} ${u.n === 1 ? 'richiesta' : 'richieste'} questo mese` : ''}`, ''] : ['Nessun codice per le prove', ''];",
"  }",
"  return ['', ''];",
"}",
"const ICO_IMP = {ponte: 'ponte', abbonamenti: 'abb', claude: 'letture', email: 'mail', telefono: 'telefono', aspetto: 'tema', sviluppo: 'codice'};",
"function vistaImpostazioni() {",
"  const z = SEZ_IMP.some(([k]) => k === UI.sez) ? UI.sez : '', d = z || SEZ_IMP[0][0], tit = SEZ_IMP.find(([k]) => k === d)[1];",
"  const righe = SEZ_IMP.map(([k, x]) => {",
"    const [r, al] = riassuntoImp(k);",
"    return `<button type=\"button\" class=\"row${k === d ? ' sel' : ''}\" data-act=\"sez\" data-v=\"${k}\"${k === d ? ' aria-current=\"true\"' : ''}><span class=\"ico${al ? ' ' + al : ''}\">${I[ICO_IMP[k]]}</span><span class=\"m\"><b>${esc(x)}</b><span>${esc(r)}</span></span>${I.chev}</button>`;",
"  }).join('');",
"  return `<div class=\"imp${z ? ' aperta' : ''}\" data-sez=\"${d}\">${hero(esc(ST.account), 'Impostazioni', '')}",
"    <div class=\"imp-corpo\"><nav class=\"list setidx\" aria-label=\"Sezioni delle impostazioni\">${righe}</nav>",
"      <div class=\"imp-sez\" id=\"v-imp\"><button type=\"button\" class=\"indietro\" data-act=\"sez\" data-v=\"\">${I.indietro}<span>Impostazioni</span></button>",
"        <h2 class=\"sez-tit\">${esc(tit)}</h2>${SEZ_VISTE_IMP[d]()}</div></div></div>`;",
"}",
"function sezPonte() {",
"  const c = ST.imp;",
"  return `${cardPonte()}",
"    <section class=\"card\" id=\"cfg-ind\"><h3>Indirizzo del servizio</h3>",
"      ${c.indirizzo ? `<p class=\"url\">${esc(c.indirizzo)}</p><p class=\"hint\" style=\"margin-bottom:12px\">Lo stesso per i clienti di tutte le app, con il loro codice.</p>` : '<p class=\"muted\">Non ancora impostato. È l’URL di questa pagina, che finisce con /exec: va ai clienti insieme al codice.</p>'}",
"      <button type=\"button\" class=\"btn${c.indirizzo ? '' : ' pri'} w\" data-act=\"indirizzo\">${c.indirizzo ? 'Cambia' : 'Incolla l’indirizzo'}</button></section>`;",
"}",
"function sezAbbonamenti() {",
"  const c = ST.imp;",
"  return `<section class=\"card\" id=\"cfg-abb\"><h3>Canoni non pagati</h3>",
"      <p class=\"hint\" style=\"margin-top:0\">Valgono per tutte le app. Quando un canone scade senza pagamento, il cliente vede un promemoria; poi il servizio si limita da solo (in Hestia niente lettura con Claude né fatture dalla posta, in Atlas l’avviso rosso) e infine l’app va in sola lettura. I dati restano sempre visibili ed esportabili.</p>",
"      <div class=\"g2\"><label class=\"fld\"><span>Promemoria, giorni prima</span><input type=\"text\" inputmode=\"numeric\" data-k=\"abb.preavviso\" value=\"${esc(c.preavviso)}\"></label>",
"        <label class=\"fld\"><span>Limita dopo, giorni di ritardo</span><input type=\"text\" inputmode=\"numeric\" data-k=\"abb.limitaDopo\" value=\"${esc(c.limitaDopo)}\"></label></div>",
"      <label class=\"fld\"><span>Sola lettura dopo, giorni di ritardo</span><input type=\"text\" inputmode=\"numeric\" data-k=\"abb.sospendiDopo\" value=\"${esc(c.sospendiDopo)}\"></label>",
"      <p class=\"hint\" style=\"margin-top:-6px\">0 vuol dire mai: decidi tu, a mano, dalla scheda del cliente.</p>",
"      <h3 class=\"sotto\">Il tuo contatto</h3>",
"      <label class=\"fld\"><span>Lo vedono i clienti nei promemoria, nell’Aiuto e nelle email di attivazione</span><input type=\"text\" data-k=\"abb.contatto\" value=\"${esc(c.contatto)}\" placeholder=\"Es. Luca · 333 1234567\" autocomplete=\"off\"></label>",
"      <p class=\"err\" id=\"abb-err\" role=\"alert\"></p>",
"      <button type=\"button\" class=\"btn pri w\" data-act=\"salva-abb\">Salva</button></section>`;",
"}",
"function sezClaude() {",
"  const c = ST.imp, p = ST.predefinite, v = UI.imp || (UI.imp = {impegno: c.impegno});",
"  const imp = k => `<button type=\"button\" data-act=\"impegno\" data-v=\"${k}\" aria-pressed=\"${v.impegno === k}\">${IMPEGNI[k]}</button>`;",
"  return `<section class=\"card\" id=\"cfg-chiave\"><h3>Chiave API</h3>",
"      ${ST.chiave.impostata ? `<p class=\"muted\">Impostata: finisce con <b style=\"font-family:var(--mono);color:var(--ink)\">…${esc(ST.chiave.fine)}</b>. Resta nelle proprietà dello script.</p>",
"        <div class=\"acts\"><button type=\"button\" class=\"btn\" data-act=\"prova\">Prova</button><button type=\"button\" class=\"btn\" data-act=\"chiave\">Sostituisci</button></div>`",
"      : `<p class=\"muted\">Non ancora impostata: senza, i bar di Hestia non possono leggere e gli assistenti non rispondono.</p><button type=\"button\" class=\"btn pri w\" data-act=\"chiave\">Imposta la chiave</button>`}</section>",
"    <section class=\"card\" id=\"cfg-ass\"><h3>Assistente di Cosmos</h3>",
"      <p class=\"spieg\" style=\"margin-top:0\">Con il fumetto in alto chiedi o fai tutto parlando: risponde Claude con questa chiave, e ogni modifica la confermi tu.${ST.console ? ` Questo mese: <b>${num(ST.console.n)}</b> ${ST.console.n === 1 ? 'richiesta' : 'richieste'}, <b>${dollari(ST.console.costo)}</b>, a parte dal costo dei clienti.` : ' Arriva con il ponte 20.'}</p></section>",
"    <section class=\"card\" id=\"cfg\"><h3>Modello</h3>",
"      <label class=\"fld\"><span>Nome del modello</span><input type=\"text\" data-k=\"cl.modello\" value=\"${esc(c.modello)}\" placeholder=\"${esc(p.modello)}\" autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\"></label>",
"      <div class=\"fld\"><span>Impegno</span><div class=\"seg sm\" role=\"group\" aria-label=\"Impegno\">${imp('low')}${imp('medium')}${imp('high')}</div></div>",
"      <p class=\"hint\">Medio è quello consigliato: Claude ragiona quanto serve su fatture, etichette e richieste agli assistenti. Basso è più veloce ma salta più facilmente un controllo; alto è più lento. Il prezzo per token è lo stesso: cambia quanti ne usa.</p>",
"      <h3 class=\"sotto\">Ai clienti, ogni mese</h3>",
"      <label class=\"fld\"><span>Foto per bar, se nella sua scheda non ne scrivi altre</span><input type=\"text\" inputmode=\"numeric\" data-k=\"cl.tetto\" value=\"${esc(c.tetto)}\" placeholder=\"${esc(p.tetto)}\" autocomplete=\"off\"></label>",
"      <label class=\"fld\"><span>Richieste all’assistente, per i clienti con l’assistente</span><input type=\"text\" inputmode=\"numeric\" data-k=\"cl.tettoAiuto\" value=\"${esc(c.tettoAiuto ?? '')}\" placeholder=\"${esc(p.tettoAiuto ?? 100)}\" autocomplete=\"off\"></label>",
"      <p class=\"hint\" style=\"margin-top:-6px\">L’assistente gestisce l’app del cliente parlando, in Hestia e in Atlas: legge i dati, prepara registrazioni e modifiche che il cliente conferma con un tocco o con un «sì». 0 lo spegne per tutti.</p>",
"      <label class=\"fld\"><span>Domande alla chat Aiuto, per i clienti senza assistente</span><input type=\"text\" inputmode=\"numeric\" data-k=\"cl.tettoSoloAiuto\" value=\"${esc(c.tettoSoloAiuto ?? '')}\" placeholder=\"${esc(p.tettoSoloAiuto ?? 30)}\" autocomplete=\"off\"></label>",
"      <p class=\"hint\" style=\"margin-top:-6px\">La chat Aiuto risponde solo su come si usa l’app, senza vedere i dati del cliente. Ogni domanda finisce nel foglio «Letture» con il suo costo; 0 la spegne.</p>",
"      <h3 class=\"sotto\">Costo stimato</h3>",
"      <div class=\"g2\"><label class=\"fld\"><span>Entrata ($ per milione di token)</span><input type=\"text\" inputmode=\"decimal\" data-k=\"cl.prezzoEntrata\" value=\"${esc(prezzo(c.prezzoEntrata))}\" autocomplete=\"off\"></label>",
"        <label class=\"fld\"><span>Uscita ($ per milione di token)</span><input type=\"text\" inputmode=\"decimal\" data-k=\"cl.prezzoUscita\" value=\"${esc(prezzo(c.prezzoUscita))}\" autocomplete=\"off\"></label></div>",
"      <p class=\"hint\">Di partenza quelli di ${esc(p.modello)}: ${esc(prezzo(p.prezzoEntrata))} $ in entrata e ${esc(prezzo(p.prezzoUscita))} $ in uscita. Se cambi modello, aggiornali.</p>",
"      <label class=\"fld\"><span>Margine di sicurezza sul costo (%)</span><input type=\"text\" inputmode=\"decimal\" data-k=\"cl.sicurezza\" value=\"${esc(String(c.sicurezza ?? p.sicurezza ?? 10).replace('.', ','))}\" placeholder=\"${esc(p.sicurezza ?? 10)}\" autocomplete=\"off\"></label>",
"      <p class=\"hint\" style=\"margin-top:-6px\">Ogni costo stimato (foto, assistenti, fatture) si aumenta di questa percentuale, perché il conto di Claude esce di solito un po’ più alto della stima. Vale dalle prossime richieste; se il conto non torna ancora, alzala.</p>",
"      <label class=\"fld\"><span>Cambio: euro per un dollaro</span><input type=\"text\" inputmode=\"decimal\" data-k=\"cl.cambio\" value=\"${esc(prezzo(c.cambio))}\" autocomplete=\"off\"></label>",
"      <p class=\"hint\" style=\"margin-top:-6px\">Per i margini, perché Claude costa in dollari.</p>",
"      <p class=\"err\" id=\"cfg-err\" role=\"alert\"></p>",
"      <button type=\"button\" class=\"btn pri w\" data-act=\"salva-imp\">Salva</button></section>`;",
"}",
"function sezEmail() {",
"  const c = ST.imp;",
"  const ore = Array.from({length: 24}, (_, h) => `<option value=\"${h}\"${c.emailOra === h ? ' selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('');",
"  return `<section class=\"card\" id=\"cfg-email\"><h3>Riepilogo del mattino</h3>",
"      <label class=\"chk\"><input type=\"checkbox\" data-k=\"em.emailAttiva\"${c.emailAttiva ? ' checked' : ''}><span>Ogni mattina mandami ritardi, scadenze e problemi con Claude</span></label>",
"      <div class=\"g2\"><label class=\"fld\"><span>Ora</span><select data-k=\"em.emailOra\">${ore}</select></label>",
"        <label class=\"fld\"><span>A chi</span><input type=\"email\" data-k=\"em.email\" value=\"${esc(c.email)}\" placeholder=\"${esc(ST.account)}\" autocomplete=\"off\" autocapitalize=\"off\"></label></div>",
"      <label class=\"chk\"><input type=\"checkbox\" data-k=\"em.emailSempre\"${c.emailSempre ? ' checked' : ''}><span>Anche quando è tutto in regola</span></label>",
"      <p class=\"err\" id=\"em-err\" role=\"alert\"></p>",
"      <div class=\"acts\"><button type=\"button\" class=\"btn pri\" data-act=\"salva-email\">Salva</button><button type=\"button\" class=\"btn\" data-act=\"prova-email\">Mandami una prova</button></div></section>",
"    <section class=\"card\" id=\"cfg-email-clienti\"><h3>Email ai clienti</h3>",
"      <p class=\"spieg\" style=\"margin-top:0\">Dalla scheda del cliente, «Manda per email» gli manda codice e indirizzo per attivare la sua app. Partono da <b>${esc(ST.account)}</b>, l’account del ponte, a nome di Cosmos Technology: le risposte arrivano lì.</p>",
"      <p class=\"spieg\">Da un account Gmail gli script di Google mandano email a 100 destinatari al giorno, riepilogo compreso.</p></section>`;",
"}",
"/* Sviluppatore (dal ponte 22): il codice per provare l'assistente di Atlas con i dati di esempio, senza registrare",
"   un'impresa e senza un cliente qui. In Atlas si scrive nella modalità sviluppatore: sette tocchi sulla versione. */",
"const PONTE_SVIL = 22;",
"function sezSviluppo() {",
"  if ((+ST.versione || 0) < PONTE_SVIL) {",
"    const da14 = 'installata' in ST;",
"    return `<section class=\"card\" id=\"cfg-svil\"><h3>Codice sviluppatore</h3>",
"      <p class=\"spieg\" style=\"margin-top:0\">Serve a provare l’assistente di Atlas con i dati di esempio, senza registrare un’impresa.</p>",
"      <div class=\"alert amb\">${I.alert}<div><p style=\"margin:0\">Per il codice sviluppatore serve il ponte ${PONTE_SVIL}. ${da14 ? 'Si aggiorna da Il ponte, senza copiarlo su Google.' : 'Copialo a mano su Google un’ultima volta: dalla versione 14 si aggiorna da qui.'}</p></div></div>",
"      ${da14 ? '<button type=\"button\" class=\"btn pri w\" data-act=\"aggiorna-ponte\">Aggiorna il ponte</button>' : ''}</section>`;",
"  }",
"  const sv = ST.sviluppo, cod = sv.codice, u = sv.uso || {}, ind = ST.imp.indirizzo;",
"  return `<section class=\"card\" id=\"cfg-svil\"><h3>Codice sviluppatore</h3>",
"      <p class=\"spieg\" style=\"margin-top:0\">Per provare l’assistente di Atlas con i dati di esempio, senza registrare un’impresa e senza un cliente qui. Vale solo per l’assistente, e le richieste si contano a parte, come quelle dell’assistente di Cosmos.</p>",
"      ${cod ? `<div class=\"kv\" style=\"margin-top:14px\"><span>Codice</span><div class=\"val\"><b class=\"code\" id=\"svil-codice\">${esc(cod)}</b><button type=\"button\" class=\"btn icon\" data-act=\"copia\" data-v=\"${esc(cod)}\" aria-label=\"Copia il codice\">${I.copy}</button></div></div>",
"      ${ind ? `<div class=\"kv\"><span>Indirizzo del servizio</span><div class=\"val\"><span class=\"url\">${esc(ind)}</span><button type=\"button\" class=\"btn icon\" data-act=\"copia\" data-v=\"${esc(ind)}\" aria-label=\"Copia l’indirizzo\">${I.copy}</button></div></div>",
"        <p class=\"hint\">«Copia tutti e due» li copia insieme: in Atlas si incollano nel campo dell’indirizzo e si dividono da soli.</p>`",
"        : '<p class=\"hint\">Manca l’indirizzo del servizio: salvalo in Il ponte, perché in Atlas serve anche quello.</p>'}",
"      <p class=\"spieg\">Questo mese: <b>${num(u.n || 0)}</b> ${u.n === 1 ? 'richiesta' : 'richieste'}, <b>${dollari(u.costo || 0)}</b>.</p>",
"      <div class=\"acts\">${ind ? `<button type=\"button\" class=\"btn pri\" data-act=\"copia\" data-v=\"${esc(ind + ' ' + cod)}\">${I.copy}Copia tutti e due</button>` : ''}<button type=\"button\" class=\"btn\" data-act=\"svil-cambia\">Cambia codice</button><button type=\"button\" class=\"btn\" data-act=\"svil-spegni\">Spegni</button></div>`",
"      : '<button type=\"button\" class=\"btn pri w\" data-act=\"svil-crea\">Crea il codice</button>'}</section>",
"    <section class=\"card\" id=\"cfg-svil-come\"><h3>In Atlas</h3>",
"      <ol class=\"passi\"><li>In Impostazioni, in fondo, tocca <b>sette volte</b> il numero della versione.</li>",
"        <li>Si accende la modalità sviluppatore: i dati di esempio e due persone, <b>Dirigenza</b> e <b>Dipendente</b>, con il PIN <b>1234</b> per tutti e due.</li>",
"        <li>Entra come Dirigenza, apri Impostazioni → <b>Sviluppatore</b> e scrivi indirizzo e codice.</li></ol>",
"      <p class=\"hint\" style=\"margin-bottom:0\">L’assistente risponde solo con i dati di esempio: registrando l’impresa torna quello del suo piano. Se cambi o spegni il codice, smette su tutti i dispositivi che lo avevano.</p></section>`;",
"}",
"const SEZ_VISTE_IMP = {ponte: sezPonte, abbonamenti: sezAbbonamenti, claude: sezClaude, email: sezEmail, telefono: cardApp, aspetto: cardAspetto, sviluppo: sezSviluppo};",
"",
"// l'aspetto della console: grafite di serie, su questo dispositivo",
"function cardAspetto() {",
"  const t = temaScelto();",
"  return `<section class=\"card\" id=\"cfg-tema\"><h3>Tema</h3><div class=\"seg\" role=\"group\" aria-label=\"Aspetto\">${Object.entries(TEMI).map(([k, x]) => `<button type=\"button\" data-act=\"tema\" data-v=\"${k}\" aria-pressed=\"${t === k}\">${x}</button>`).join('')}</div>",
"    <p class=\"hint\" style=\"margin:10px 0 0\">${t === 'dark' ? 'Grafite: scuro, come Atlas.' : t === 'light' ? 'Sempre chiaro.' : 'Chiaro o scuro come il telefono o il computer.'} Vale su questo dispositivo.</p></section>`;",
"}",
"// i dispositivi con l'app della console: ognuno si collega con un codice e si scollega da qui",
"function cardApp() {",
"  const ds = ST.dispositivi || [], c = APP ? coll() : null, qui = c ? c.disp : '';",
"  const u = indirizzoApp(), link = u ? `<a href=\"${esc(u)}\" target=\"_blank\" rel=\"noopener\">${esc(nomeIndirizzo(u))}</a>` : 'l’indirizzo dell’app';",
"  const righe = ds.map(d => `<div class=\"row ro disp\"><span class=\"m\"><b>${esc(d.nome)}${d.id === qui ? ' (questo)' : ''}</b><span>Collegato ${esc(quando(d.creato))}${d.visto && d.visto - d.creato > 60000 ? ` · ultimo uso ${esc(quando(d.visto))}` : ''}</span></span>",
"      <span class=\"s\"><button type=\"button\" class=\"btn sm\" data-act=\"scollega-disp\" data-id=\"${esc(d.id)}\">Scollega</button></span></div>`).join('');",
"  return `<section class=\"card\" id=\"cfg-app\"><h3>Dispositivi collegati</h3>",
"      <p class=\"hint\" style=\"margin-top:0\">La console anche come app, sul telefono e sull’iPad: apri ${link} e aggiungila alla schermata Home. Ogni dispositivo si collega una volta: premi qui «Collega un dispositivo» e dall’app inquadra il QR.</p>",
"      ${righe ? `<div class=\"list\" style=\"margin:4px 0 14px\">${righe}</div>` : ''}",
"      <button type=\"button\" class=\"btn pri w\" data-act=\"abbina-nuovo\">Collega un dispositivo</button></section>`;",
"}",
"const ora2 = t => new Date(t).toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'});",
"// mentre il codice è a schermo, ogni 3 secondi si guarda se un dispositivo nuovo si è collegato: il foglio lo dice da sé",
"function giroAbbina(prima, scade) {",
"  fermaGiro();",
"  UI.giro = setInterval(async () => {",
"    if (!UI.sheet || UI.sheet.tipo !== 'abbina' || UI.sheet.fatto || Date.now() > scade + 5000) return fermaGiro();",
"    let r = null;",
"    try { r = await run('dispositivi'); } catch (e) { return; }",
"    const nuovo = r && r.ok && (r.dispositivi || []).find(d => !prima.has(d.id));",
"    if (nuovo && UI.sheet && UI.sheet.tipo === 'abbina') { fermaGiro(); UI.sheet.fatto = nuovo.nome; ST.dispositivi = r.dispositivi; renderSheet(); }",
"  }, 3000);",
"}",
"function fermaGiro() { if (UI.giro) { clearInterval(UI.giro); UI.giro = 0; } }",
"",
"/* ---------- fogli in basso ---------- */",
"function apri(s) { UI.sheet = s; UI.conferma = null; UI.form = null; UI.bozza = {}; renderSheet(); const f = $('#sheet .sh-body input:not([type=hidden]):not([type=checkbox]),#sheet .sh-body textarea'); if (f && s.tipo !== 'cliente') f.focus(); }",
"function chiudi() { fermaGiro(); UI.sheet = null; UI.conferma = null; UI.form = null; UI.bozza = {}; renderSheet(); }",
"function renderSheet() {",
"  const box = $('#sheet');",
"  const scelto = UI.sheet && UI.sheet.tipo === 'cliente' ? UI.sheet.codice : '';",
"  document.querySelectorAll('#app .row[data-c]').forEach(r => r.classList.toggle('sel', r.dataset.c === scelto));",
"  if (!UI.sheet) { box.hidden = true; box.classList.remove('fermo', 'dock'); box.innerHTML = ''; document.body.classList.remove('lock', 'dock'); return; }",
"  const f = FOGLI[UI.sheet.tipo](UI.sheet);",
"  if (!f) { chiudi(); return; }",
"  const prima = box.querySelector('.sh-body'), top = prima ? prima.scrollTop : 0;",
"  box.classList.toggle('fermo', !!prima);   // già aperto: niente animazione, cambia solo il contenuto",
"  const dock = UI.sheet.tipo === 'cliente' || UI.sheet.tipo === 'assistente';",
"  if (box.classList.contains('dock') !== dock) box.classList.remove('fermo');   // da finestra a pannello: si rifà l'entrata",
"  box.classList.toggle('dock', dock); document.body.classList.toggle('dock', dock);",
"  box.hidden = false; document.body.classList.add('lock');",
"  box.innerHTML = `<div class=\"scrim\" data-act=\"chiudi\"></div><section class=\"sheet\" role=\"dialog\" aria-modal=\"true\" aria-label=\"${esc(f.titolo)}\">",
"    <header class=\"sh-head\"><h2>${esc(f.titolo)}</h2><button type=\"button\" class=\"btn icon\" data-act=\"chiudi\" aria-label=\"Chiudi\">${I.x}</button></header>",
"    ${f.tabs ? `<div class=\"sh-tabs\">${f.tabs}</div>` : ''}<div class=\"sh-body\">${f.corpo}</div>${f.piede ? `<footer class=\"sh-foot\">${f.piede}</footer>` : ''}</section>`;",
"  for (const [k, v] of Object.entries(UI.bozza)) {   // quello che stavi scrivendo resta",
"    const el = box.querySelector(`[data-k=\"${k}\"]`);",
"    if (!el) continue;",
"    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;",
"    const seg = box.querySelector(`[data-seg=\"${k}\"]`);",
"    if (seg) for (const x of seg.children) x.setAttribute('aria-pressed', x.dataset.v === v);",
"  }",
"  box.querySelector('.sh-body').scrollTop = top;",
"}",
"const seg = (k, voci, val) => `<div class=\"seg\" data-seg=\"${k}\" role=\"group\">${Object.entries(voci).map(([v, t]) => `<button type=\"button\" data-act=\"seg\" data-v=\"${esc(v)}\" aria-pressed=\"${v === val}\">${esc(t)}</button>`).join('')}</div><input type=\"hidden\" data-k=\"${k}\" value=\"${esc(val)}\">`;",
"const FOGLI = {",
"  assistente: () => foglioAssistente(),",
"  abbina: s => {",
"    const ind = APP ? (coll() || {}).url || '' : ST.imp.indirizzo;",
"    if (s.fatto) return {titolo: 'Collega un dispositivo', corpo: `<div class=\"ok-banner\">${I.check}<span>Collegato: <b>${esc(s.fatto)}</b>. Da adesso usa la console.</span></div>`,",
"      piede: '<button type=\"button\" class=\"btn pri\" data-act=\"abbina-fatto\">Fatto</button>'};",
"    const link = ind ? linkAbbina(s.codice, ind) : '', dove = indirizzoApp(), sito = dove ? nomeIndirizzo(dove) : '';",
"    return {titolo: 'Collega un dispositivo',",
"      corpo: `${link ? `<div class=\"qr-box\"><div class=\"qr\" id=\"ab-qr\">${QR.svg(link, {titolo: 'QR per collegare un dispositivo'})}</div>",
"          <p class=\"qr-testo\">Nell’app sul telefono o sull’iPad premi <b>Inquadra il QR</b> e inquadra questo.</p></div>",
"        <p class=\"oppure\"><span>oppure scrivi il codice</span></p>` : '<p class=\"muted\">Nell’app sul telefono o sull’iPad scrivi questo codice.</p>'}",
"        <p class=\"codice-grande${link ? ' medio' : ''}\" id=\"ab-codice-nuovo\" aria-label=\"Codice ${esc(s.codice.split('').join(' '))}\">${esc(s.codice.slice(0, 3))}<span> </span>${esc(s.codice.slice(3))}</p>",
"        <p class=\"hint\" style=\"text-align:center\">Vale ${esc(s.minuti)} minuti, una volta sola: scade alle ${esc(ora2(s.scade))}.</p>",
"        ${ind ? `<div class=\"kv\"><span>Indirizzo del ponte, se scrivi il codice a mano la prima volta</span><div class=\"val\"><span class=\"url\">${esc(ind)}</span><button type=\"button\" class=\"btn icon\" data-act=\"copia\" data-v=\"${esc(ind)}\" aria-label=\"Copia l’indirizzo\">${I.copy}</button></div></div>`",
"          : '<p class=\"hint\">Per il QR serve l’indirizzo del ponte: è quello di questa pagina, che finisce con /exec. Salvalo in «Indirizzo del servizio» e qui comparirà il QR.</p>'}",
"        ${sito ? `<p class=\"hint\">L’app non c’è ancora? Si apre da <a href=\"${esc(dove)}\" target=\"_blank\" rel=\"noopener\">${esc(sito)}</a>: su iPhone e iPad in Safari, poi Condividi → «Aggiungi alla schermata Home».</p>` : ''}`,",
"      piede: '<button type=\"button\" class=\"btn pri\" data-act=\"abbina-fatto\">Fatto</button>'};",
"  },",
"  chiave: () => ({titolo: 'Chiave API di Claude',",
"    corpo: `<p>La crei su <a href=\"https://platform.claude.com/\" target=\"_blank\" rel=\"noopener\">platform.claude.com</a>, in Impostazioni → Chiavi API. Se usi i crediti del piano Max, creala nell’organizzazione collegata al piano.</p>",
"      <label class=\"fld\"><span>Chiave API</span><input type=\"password\" data-k=\"chiave\" placeholder=\"sk-ant-…\" autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\"></label>",
"      <p class=\"hint\">Prima di salvarla il ponte la prova con Claude. Poi resta nelle proprietà dello script: qui ne vedrai solo le ultime quattro cifre.</p>",
"      <p class=\"err\" id=\"ferr\" role=\"alert\"></p>`,",
"    piede: '<button type=\"button\" class=\"btn pri\" data-act=\"salva-chiave\">Prova e salva</button>'}),",
"  indirizzo: () => ({titolo: 'Indirizzo del servizio',",
"    corpo: `<p>È l’URL dell’app web del ponte, quello di questa pagina: finisce con <b>/exec</b>. Lo trovi anche nell’editor di Apps Script, in Esegui il deployment → Gestisci deployment.</p>",
"      <label class=\"fld\"><span>URL dell’app web</span><input type=\"url\" data-k=\"indirizzo\" value=\"${esc(ST.imp.indirizzo)}\" placeholder=\"https://script.google.com/macros/s/…/exec\" autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\"></label>",
"      <p class=\"hint\">Va ai clienti insieme al codice: nella loro app (Hestia, Atlas) è l’«Indirizzo del servizio».</p>",
"      <p class=\"err\" id=\"ferr\" role=\"alert\"></p>`,",
"    piede: '<button type=\"button\" class=\"btn pri\" data-act=\"salva-indirizzo\">Salva</button>'}),",
"  nuovo: s => {",
"    const ks = chiaviApp(), pk = ks.includes(UI.bozza.prodotto) ? UI.bozza.prodotto : ks.includes(s.prodotto) ? s.prodotto : ks.includes(UI.app) ? UI.app : 'baristaflow', A = appDi(pk), bf = pk === 'baristaflow';",
"    return {titolo: 'Nuovo cliente',",
"    corpo: `${ks.length > 1 ? `<div class=\"fld\"><span>App</span><div class=\"seg\" data-seg=\"prodotto\" role=\"group\">${ks.map(k => `<button type=\"button\" data-act=\"seg-app\" data-v=\"${esc(k)}\" aria-pressed=\"${k === pk}\">${esc(appDi(k).nome)}</button>`).join('')}</div><input type=\"hidden\" data-k=\"prodotto\" value=\"${esc(pk)}\"></div>",
"      ${A.cosa ? `<p class=\"hint\" style=\"margin-top:-6px\">${esc(A.cosa)}.</p>` : ''}` : ''}",
"      <label class=\"fld\"><span>${esc(A.nomeCampo)}</span><input type=\"text\" data-k=\"nome\" maxlength=\"80\" autocomplete=\"off\" placeholder=\"${esc(A.esempio)}\"></label>",
"      <label class=\"fld\"><span>Email (facoltativa)</span><input type=\"email\" data-k=\"email\" maxlength=\"120\" autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\" placeholder=\"Per mandare codice e indirizzo\"></label>",
"      <div class=\"fld\"><span>Abbonamento</span>${seg('piano', {'': 'Nessuno', mensile: 'Mensile', trimestrale: 'Trimestr.', annuale: 'Annuale'}, UI.bozza.piano != null ? UI.bozza.piano : 'mensile')}</div>",
"      ${conAss(pk) ? `<div class=\"fld\"><span>Assistente</span>${seg('assistente', {no: 'Solo gestionale', si: 'Con assistente'}, UI.bozza.assistente || 'no')}</div>",
"      <p class=\"hint\" style=\"margin-top:-6px\">${bf ? 'Con l’assistente Claude gestisce l’app parlando: cerca nei dati, registra e modifica con la conferma del bar. Senza, Claude legge etichette e fatture e risponde nella chat Aiuto su come si usa l’app.'",
"        : `Con l’assistente Claude gestisce ${esc(A.nome)} parlando, anche a voce dal cantiere: cerca nei dati, registra e modifica con la conferma ${esc(A.di)}. Senza, risponde la chat Aiuto su come si usa l’app.`}</p>` : ''}",
"      <div class=\"g2\"><label class=\"fld\"><span>Canone (€)</span><input type=\"text\" inputmode=\"decimal\" data-k=\"canone\" autocomplete=\"off\" placeholder=\"Es. 39,90\"></label>",
"        <label class=\"fld\"><span>Inizio</span><input type=\"date\" data-k=\"inizio\" value=\"${esc(ST.oggi)}\"></label></div>",
"      <label class=\"fld\"><span>Gratis fino al (facoltativo)</span><input type=\"date\" data-k=\"prova\"></label>",
"      <p class=\"hint\" style=\"margin-top:-6px\">Si paga in anticipo: il primo canone va pagato all’inizio, o finita la prova. Il semestrale si sceglie poi dalla scheda.</p>",
"      <label class=\"fld\"><span>Note</span><input type=\"text\" data-k=\"note\" maxlength=\"300\" autocomplete=\"off\" placeholder=\"Facoltative: referente, telefono…\"></label>",
"      <p class=\"err\" id=\"ferr\" role=\"alert\"></p>`,",
"    piede: '<button type=\"button\" class=\"btn pri\" data-act=\"crea-cliente\">Crea il cliente</button>'};",
"  },",
"  // un'app: i suoi clienti, quanto rende, dove si apre e come si attiva",
"  app: s => {",
"    const A = appDi(s.k), cl = ST.bar.filter(b => diApp(b, s.k)).sort((x, y) => x.nome.localeCompare(y.nome, 'it', {sensitivity: 'base'}));",
"    const cod = new Set(cl.map(b => b.codice)), canoni = cl.reduce((t, b) => t + mensile(b), 0), sg = cl.filter(b => abb(b).seguire).length;",
"    const anno = ST.oggi.slice(0, 4), inc = ST.pagamenti.filter(p => cod.has(p.codice) && p.data.slice(0, 4) === anno).reduce((t, p) => t + p.importo, 0);",
"    const tm = ST.mesi.find(m => m.mese === ST.mese) || {};",
"    return {titolo: A.nome,",
"      corpo: `<div class=\"hd\" style=\"justify-content:flex-start;gap:14px;margin:4px 0 16px\"><span class=\"appi grande\">${A.marchio}</span><span><b style=\"display:block;font-size:20px;font-weight:600\">${esc(A.nome)}</b><span class=\"muted\" style=\"font-size:14px\">${esc(A.cosa || 'Un’app di Cosmos')}</span></span></div>",
"        ${A.sito ? `<a class=\"btn w\" href=\"${esc(A.sito)}\" target=\"_blank\" rel=\"noopener\" style=\"margin:0 0 14px\">${I.apri}Apri ${esc(A.nome)}</a>` : ''}",
"        <div class=\"cifre\"><div class=\"cifra\"><span>Clienti</span><b>${num(cl.length)}</b><small>${sg ? `${sg} da seguire` : 'tutti in regola'}</small></div>",
"          <div class=\"cifra\"><span>Canoni al mese</span><b>${euro(canoni)}</b><small>${euro(canoni * 12)} l’anno</small></div>",
"          <div class=\"cifra\"><span>Incassati nel ${esc(anno)}</span><b>${euro(inc)}</b><small>dai suoi clienti</small></div>",
"          ${s.k === 'baristaflow' ? `<div class=\"cifra\"><span>Claude questo mese</span><b>${dollari(tm.costo || 0)}</b><small>${num(tm.foto || 0)} foto, ${num(tm.domande || 0)} domande</small></div>`",
"            : `<div class=\"cifra\"><span>Incassati a ${esc(nomeMese(ST.mese).split(' ')[0].toLowerCase())}</span><b>${euro(ST.pagamenti.filter(p => cod.has(p.codice) && p.data.slice(0, 7) === ST.mese).reduce((t, p) => t + p.importo, 0))}</b><small>questo mese</small></div>`}</div>",
"        <h3 style=\"margin-top:6px\">Clienti di ${esc(A.nome)}</h3>",
"        ${cl.length ? `<div class=\"list\">${cl.map(rigaCliente).join('')}</div>` : `<p class=\"empty\">Ancora nessun cliente di ${esc(A.nome)}.</p>`}",
"        <p class=\"hint\" style=\"margin-top:12px\">Il cliente scrive nella sua app (${esc(A.dove)}) l’indirizzo del servizio e il suo codice, che comincia con ${esc(((ST.prodotti || {})[s.k] || {}).sigla || '')}-: vale solo in ${esc(A.nome)}.</p>`,",
"      piede: `<button type=\"button\" class=\"btn\" data-act=\"avviso\" data-a=\"tutti:${esc(s.k)}\">${I.avvisi}Avviso</button><button type=\"button\" class=\"btn pri\" data-act=\"nuovo\" data-v=\"${esc(s.k)}\">${I.plus}Nuovo cliente</button>`};",
"  },",
"  avviso: s => {",
"    const a = s.id ? ST.avvisi.find(x => x.id === s.id) : null;",
"    if (s.id && !a) return null;",
"    // a chi: i clienti di un'app, di tutte, o uno solo (raggruppati per app)",
"    const ks = chiaviApp(), conCl = appConClienti();",
"    const val = a ? (a.a === 'tutti' ? 'tutti:' + (a.app || 'baristaflow') : a.a) : s.a || (conCl.length > 1 ? 'tutti:tutte' : 'tutti:' + (conCl[0] || 'baristaflow'));",
"    const o = (v, t) => `<option value=\"${esc(v)}\"${val === v ? ' selected' : ''}>${esc(t)}</option>`;",
"    const opz = ks.map(k => o('tutti:' + k, `${appDi(k).tutti} · ${appDi(k).nome}`)).join('') + (ks.length > 1 ? o('tutti:tutte', 'Tutti i clienti, in tutte le app') : '') +",
"      ks.filter(k => conCl.includes(k)).map(k => `<optgroup label=\"${esc(appDi(k).nome)}\">${ST.bar.filter(b => diApp(b, k)).sort((x, y) => x.nome.localeCompare(y.nome, 'it')).map(b => o(b.codice, b.nome)).join('')}</optgroup>`).join('');",
"    return {titolo: a ? 'Avviso' : 'Nuovo avviso',",
"      corpo: `<label class=\"fld\"><span>Testo <span class=\"conta\" id=\"conta\">${a ? a.testo.length : 0}/280</span></span><textarea data-k=\"testo\" maxlength=\"280\" placeholder=\"Es. Domenica dalle 8 alle 9 aggiorno l’app: se si ricarica da sola, è normale.\">${esc(a ? a.testo : '')}</textarea></label>",
"        <label class=\"fld\"><span>A chi</span><select data-k=\"a\">${opz}</select></label>",
"        <div class=\"g2\"><label class=\"fld\"><span>Dal</span><input type=\"date\" data-k=\"dal\" value=\"${esc(a ? a.dal : ST.oggi)}\"></label><label class=\"fld\"><span>Al (facoltativo)</span><input type=\"date\" data-k=\"al\" value=\"${esc(a ? a.al : '')}\"></label></div>",
"        <label class=\"chk\"><input type=\"checkbox\" data-k=\"importante\"${a && a.importante ? ' checked' : ''}><span>Importante: si vede in rosso</span></label>",
"        <p class=\"err\" id=\"ferr\" role=\"alert\"></p>`,",
"      piede: `${a ? '<button type=\"button\" class=\"btn dan\" data-act=\"togli-avviso\">Togli</button>' : ''}<button type=\"button\" class=\"btn pri\" data-act=\"salva-avviso\">${a ? 'Salva' : 'Pubblica'}</button>`};",
"  },",
"  cliente: s => {",
"    const b = ST.bar.find(x => x.codice === s.codice);",
"    if (!b) return null;",
"    const A = appB(b), bf = A.k === 'baristaflow';",
"    if (!conAss(A.k) && UI.sub === 'claude') UI.sub = 'abbonamento';   // Claude: nei bar, e in Atlas per l'assistente (ponte 18)",
"    const t = (v, txt) => `<button type=\"button\" data-act=\"sub\" data-v=\"${v}\" aria-pressed=\"${UI.sub === v}\">${txt}</button>`;",
"    const nInt = ST.interventi.filter(x => x.codice === b.codice && x.stato === 'da fatturare').length;",
"    const corpo = {abbonamento: subAbbonamento, interventi: subInterventi, cliente: subCliente, claude: subClaude}[UI.sub] || subAbbonamento;",
"    return {titolo: b.nome || 'Cliente', tabs: `<p class=\"sh-app\">${A.marchio}<span>${esc(A.nome)} · <b>${esc(b.codice)}</b></span></p><div class=\"seg\">${t('abbonamento', 'Abbonamento')}${t('interventi', 'Interventi' + (nInt ? ` · ${nInt}` : ''))}${t('cliente', 'Cliente')}${conAss(A.k) ? t('claude', 'Claude') : ''}</div>`,",
"      corpo: (UI.daAss ? `<button type=\"button\" class=\"lnk ass-torna\" data-act=\"ass-apri\">${I.indietro}<span>Assistente</span></button>` : '') + (s.appena ? `<p class=\"ok-banner\">${I.check}Cliente aggiunto: manda codice e indirizzo.</p>` : '') + corpo(b)};",
"  }",
"};",
"function subAbbonamento(b) {",
"  const s = abb(b), pag = ST.pagamenti.filter(p => p.codice === b.codice), tot = pag.reduce((t, p) => t + p.importo, 0), f = UI.form && UI.form.tipo === 'pagamento' ? UI.form : null;",
"  const modi = {automatico: 'Automatico', attivo: 'Attivo', limitato: 'Limitato', sospeso: 'Sospeso'}, A = appB(b), bf = A.k === 'baristaflow';",
"  const spiega = {automatico: `Segue l’abbonamento: promemoria ${ST.imp.preavviso} giorni prima, ${ST.imp.limitaDopo ? `limitato dopo ${ST.imp.limitaDopo} giorni di ritardo` : 'mai limitato da solo'}, ${ST.imp.sospendiDopo ? `in sola lettura dopo ${ST.imp.sospendiDopo}` : 'mai in sola lettura da solo'}.`,",
"    attivo: 'Sempre attivo, anche se è in ritardo.', limitato: bf ? 'L’app funziona, ma senza lettura con Claude né fatture dalla posta.' : `In ${A.nome} ${A.limitato}.`,",
"    sospeso: `L’app va in sola lettura: ${A.uno === 'bar' ? 'il bar vede' : 'l’' + A.uno + ' vede'} ed esporta i suoi dati, ma non ne registra di nuovi.`};",
"  const modulo = f ? modPagamento(b, f) : '';",
"  return `<section class=\"stato ${s.cls}\"><b class=\"t\">${esc(s.t)}</b>${s.righe.map(r => `<p>${esc(r)}</p>`).join('')}<p class=\"piano\">${esc(pianoTesto(b))}${b.piano ? ` · dal ${esc(data(b.inizio, true))}` : ''}${b.prova ? ` · gratis fino al ${esc(data(b.prova))}` : ''}</p>",
"      ${b.piano && !f ? `<button type=\"button\" class=\"btn pri w\" data-act=\"nuovo-pagamento\">${I.plus}Registra un pagamento</button>` : ''}</section>",
"    ${modulo}",
"    <section class=\"card\"><h3>Servizio</h3>${seg('modo', modi, b.abb.modo).replace(/data-act=\"seg\"/g, 'data-act=\"modo\"')}<p class=\"spieg\">${esc(spiega[b.abb.modo])}</p></section>",
"    <section class=\"card\" id=\"piano\"><h3>Abbonamento</h3>",
"      <div class=\"fld\"><span>Piano</span>${seg('pi.piano', {'': 'Nessuno', mensile: 'Mensile', trimestrale: 'Trim.', semestrale: 'Sem.', annuale: 'Annuale'}, b.piano)}</div>",
"      ${conAss(A.k) ? `<div class=\"fld\"><span>Assistente</span>${seg('pi.assistente', {no: 'Solo gestionale', si: 'Con assistente'}, b.assistente ? 'si' : 'no')}</div>` : ''}",
"      <div class=\"g2\"><label class=\"fld\"><span>Canone (€)</span><input type=\"text\" inputmode=\"decimal\" data-k=\"pi.canone\" value=\"${b.canone ? esc(euro2(b.canone)) : ''}\" autocomplete=\"off\"></label>",
"        <label class=\"fld\"><span>Inizio</span><input type=\"date\" data-k=\"pi.inizio\" value=\"${esc(b.inizio)}\"></label></div>",
"      <label class=\"fld\"><span>Gratis fino al</span><input type=\"date\" data-k=\"pi.prova\" value=\"${esc(b.prova)}\"></label>",
"      <p class=\"err\" id=\"pi-err\" role=\"alert\"></p>",
"      <button type=\"button\" class=\"btn w\" data-act=\"salva-piano\">Salva l’abbonamento</button></section>",
"    <h2 style=\"margin-top:22px\">Pagamenti${pag.length ? `<span class=\"muted\" style=\"font-size:15px;font-weight:550\">${euro(tot)} in tutto</span>` : ''}</h2>",
"    ${pag.length ? `<div class=\"list\">${pag.map(p => `<button type=\"button\" class=\"row\" data-act=\"mod-pagamento\" data-id=\"${esc(p.id)}\"><span class=\"m\"><b>${euro(p.importo)}</b><span>${data(p.data, true)} · ${esc(METODI[p.metodo] || p.metodo)}${p.note ? ' · ' + esc(p.note) : ''}</span></span><span class=\"s\">${p.fino ? `<span class=\"t\">fino al ${data(p.fino)}</span>` : ''}${I.chev}</span></button>`).join('')}</div>` : '<p class=\"empty\">Ancora nessun pagamento.</p>'}`;",
"}",
"function modPagamento(b, f) {",
"  const p = f.id ? ST.pagamenti.find(x => x.id === f.id) : null, sug = b.prossimo || {};",
"  return `<section class=\"modulo\" id=\"mod-pag\"><h3>${p ? 'Pagamento' : 'Nuovo pagamento'}</h3>",
"    <div class=\"g2\"><label class=\"fld\"><span>Importo (€)</span><input type=\"text\" inputmode=\"decimal\" data-k=\"pg.importo\" value=\"${esc(p ? euro2(p.importo) : sug.importo ? euro2(sug.importo) : '')}\" autocomplete=\"off\"></label>",
"      <label class=\"fld\"><span>Data</span><input type=\"date\" data-k=\"pg.data\" value=\"${esc(p ? p.data : ST.oggi)}\"></label></div>",
"    <div class=\"fld\"><span>Metodo</span>${seg('pg.metodo', METODI, p ? p.metodo : 'bonifico')}</div>",
"    <label class=\"fld\"><span>Copre fino al</span><input type=\"date\" data-k=\"pg.fino\" value=\"${esc(p ? p.fino : sug.fino || '')}\"></label>",
"    <p class=\"hint\" style=\"margin-top:-6px\">${p ? 'L’ultimo giorno pagato da questo canone.' : `Un ${b.piano ? PIANI[b.piano][2] : 'periodo'} dopo l’ultimo giorno pagato: è già scritto, cambialo se serve.`}</p>",
"    <label class=\"fld\"><span>Note</span><input type=\"text\" data-k=\"pg.note\" maxlength=\"200\" value=\"${esc(p ? p.note : '')}\" autocomplete=\"off\" placeholder=\"Es. CRO del bonifico\"></label>",
"    <p class=\"err\" id=\"pg-err\" role=\"alert\"></p>",
"    <div class=\"acts\">${p ? '<button type=\"button\" class=\"btn dan\" data-act=\"togli-pagamento\">Togli</button>' : ''}<button type=\"button\" class=\"btn\" data-act=\"annulla-form\">Annulla</button><button type=\"button\" class=\"btn pri\" data-act=\"salva-pagamento\">Salva</button></div></section>`;",
"}",
"function subInterventi(b) {",
"  const L = ST.interventi.filter(x => x.codice === b.codice), f = UI.form && UI.form.tipo === 'intervento' ? UI.form : null;",
"  const daf = L.filter(x => x.stato === 'da fatturare').reduce((t, x) => t + x.importo, 0);",
"  const x = f && f.id ? L.find(y => y.id === f.id) : null;",
"  const modulo = f ? `<section class=\"modulo\" id=\"mod-int\"><h3>${x ? 'Intervento' : 'Nuovo intervento'}</h3>",
"      <label class=\"fld\"><span>Che cosa</span><input type=\"text\" data-k=\"in.descrizione\" maxlength=\"200\" value=\"${esc(x ? x.descrizione : '')}\" autocomplete=\"off\" placeholder=\"Es. Installazione e formazione\"></label>",
"      <div class=\"g2\"><label class=\"fld\"><span>Importo (€)</span><input type=\"text\" inputmode=\"decimal\" data-k=\"in.importo\" value=\"${esc(x && x.importo ? euro2(x.importo) : '')}\" autocomplete=\"off\"></label>",
"        <label class=\"fld\"><span>Data</span><input type=\"date\" data-k=\"in.data\" value=\"${esc(x ? x.data : ST.oggi)}\"></label></div>",
"      <div class=\"fld\"><span>Stato</span>${seg('in.stato', {'da fatturare': 'Da fatturare', fatturato: 'Fatturato', pagato: 'Pagato'}, x ? x.stato : 'da fatturare')}</div>",
"      <label class=\"fld\"><span>Note</span><input type=\"text\" data-k=\"in.note\" maxlength=\"200\" value=\"${esc(x ? x.note : '')}\" autocomplete=\"off\"></label>",
"      <p class=\"err\" id=\"in-err\" role=\"alert\"></p>",
"      <div class=\"acts\">${x ? '<button type=\"button\" class=\"btn dan\" data-act=\"togli-intervento\">Togli</button>' : ''}<button type=\"button\" class=\"btn\" data-act=\"annulla-form\">Annulla</button><button type=\"button\" class=\"btn pri\" data-act=\"salva-intervento\">Salva</button></div></section>` : '';",
"  return `${modulo || `<button type=\"button\" class=\"btn pri w\" style=\"margin:0 0 14px\" data-act=\"nuovo-intervento\">${I.plus}Nuovo intervento</button>`}",
"    ${L.length ? `<p class=\"muted\">${daf ? `Da fatturare: <b style=\"color:var(--ink)\">${euro(daf)}</b>.` : 'Niente da fatturare.'} Manutenzioni, installazioni e servizi extra.</p>",
"      <div class=\"list\">${L.map(y => { const [c, t] = STATI_INT[y.stato]; return `<button type=\"button\" class=\"row\" data-act=\"mod-intervento\" data-id=\"${esc(y.id)}\"><span class=\"m\"><b>${esc(y.descrizione)}</b><span>${data(y.data, true)}${y.note ? ' · ' + esc(y.note) : ''}</span></span><span class=\"s\"><b>${euro(y.importo)}</b><span class=\"chip ${c}\">${t}</span></span></button>`; }).join('')}</div>`",
"      : (modulo ? '' : '<p class=\"empty\">Nessun intervento. Qui segni manutenzioni, installazioni e servizi extra da fatturare.</p>')}`;",
"}",
"function subCliente(b) {",
"  const ind = ST.imp.indirizzo, cf = UI.conferma, wa = 'https://wa.me/?text=' + encodeURIComponent(messaggio(b)), A = appB(b);",
"  const v = b.visto && b.visto.t ? (Date.now() - b.visto.t > 7 * 864e5 ? `Non si collega da ${Math.floor((Date.now() - b.visto.t) / 864e5)} giorni (ultima volta ${quando(b.visto.t)})` : `Collegato ${quando(b.visto.t)}`) + (b.visto.v ? ` · versione ${b.visto.v}` : '') : `Il suo ${A.nome} non si è ancora collegato`;",
"  const confBox = cf === 'codice' ? `<div class=\"conf\"><p><b>Nuovo codice?</b> Quello attuale smette subito di funzionare: andrà scritto il nuovo nell’app ${esc(A.di)}. Abbonamento, pagamenti e letture restano.</p><div class=\"acts\"><button type=\"button\" class=\"btn\" data-act=\"annulla\">Annulla</button><button type=\"button\" class=\"btn pri\" data-act=\"cambia-codice\">Cambia codice</button></div></div>`",
"    : cf === 'elimina' ? `<div class=\"conf\"><p><b>Eliminare ${esc(b.nome || 'questo cliente')}?</b> Sparisce dal foglio «Bar» e il suo codice smette di funzionare. Se ora è limitato o sospeso, la sua app resta così; altrimenti resta libera${A.k === 'baristaflow' ? ', senza lettura con Claude' : ''}. Pagamenti, interventi e letture restano nei loro fogli.</p><div class=\"acts\"><button type=\"button\" class=\"btn\" data-act=\"annulla\">Annulla</button><button type=\"button\" class=\"btn dan\" data-act=\"elimina\">Elimina</button></div></div>` : '';",
"  return `<section class=\"card conn\">",
"      <div class=\"kv\"><span>${esc(A.codice)}</span><div class=\"val\"><b class=\"code\">${esc(b.codice)}</b><button type=\"button\" class=\"btn icon\" data-act=\"copia\" data-v=\"${esc(b.codice)}\" aria-label=\"Copia il codice\">${I.copy}</button></div></div>",
"      ${ind ? `<div class=\"kv\"><span>Indirizzo del servizio</span><div class=\"val\"><span class=\"url\">${esc(ind)}</span><button type=\"button\" class=\"btn icon\" data-act=\"copia\" data-v=\"${esc(ind)}\" aria-label=\"Copia l’indirizzo\">${I.copy}</button></div></div>",
"        <div class=\"acts\"><a class=\"btn pri\" href=\"${esc(wa)}\" target=\"_blank\" rel=\"noopener\">${I.chat}WhatsApp</a><button type=\"button\" class=\"btn\" data-act=\"chiedi\" data-v=\"email\">${I.mail}Manda per email</button><button type=\"button\" class=\"btn\" data-act=\"copia-msg\">${I.copy}Copia il messaggio</button></div>",
"        ${b.mail ? `<p class=\"hint mandata\">${I.mail}<span>Email mandata a ${esc(b.mail.a)}, ${esc(quando(b.mail.t))}.</span></p>` : ''}${cf === 'email' ? confEmail(b) : ''}`",
"      : `<p class=\"muted\">Per mandarli ${esc(A.al)} serve anche l’indirizzo del servizio.</p><button type=\"button\" class=\"btn pri w\" data-act=\"indirizzo\">Incolla l’indirizzo</button>`}",
"      <p class=\"hint\" style=\"margin:12px 0 0\">In ${esc(A.nome)}: ${esc(A.dove)}. ${esc(v)}.</p></section>",
"    <section class=\"card\" id=\"ana\"><h3>Anagrafica</h3>",
"      ${b.dalBar && b.dalBar.il ? `<p class=\"hint\">Dati mandati ${esc(A.dal)} ${esc(quando(Date.parse(b.dalBar.il)))}: i campi vuoti si riempiono da soli, quelli diversi te li propongo qui sotto.</p>` : ''}",
"      ${b.telefono || b.email ? `<div class=\"contatti\">${b.telefono ? `<a class=\"btn sm\" href=\"tel:${esc(b.telefono.replace(/[^+0-9]/g, ''))}\">${I.tel}${esc(b.telefono)}</a>` : ''}${b.email ? `<a class=\"btn sm\" href=\"mailto:${esc(b.email)}\">${I.mail}Email</a>` : ''}</div>` : ''}",
"      <label class=\"fld\"><span>${esc(A.nomeCampo)}</span><input type=\"text\" data-k=\"an.nome\" maxlength=\"80\" value=\"${esc(b.nome)}\" autocomplete=\"off\"></label>${notaDalBar(b, 'nome')}",
"      <label class=\"fld\"><span>Ragione sociale</span><input type=\"text\" data-k=\"an.ragione\" maxlength=\"120\" value=\"${esc(b.ragione)}\" autocomplete=\"off\"></label>${notaDalBar(b, 'ragione')}",
"      <div class=\"g2\"><label class=\"fld\"><span>Partita IVA</span><input type=\"text\" inputmode=\"numeric\" data-k=\"an.piva\" maxlength=\"20\" value=\"${esc(b.piva)}\" autocomplete=\"off\"></label>",
"        <label class=\"fld\"><span>Referente</span><input type=\"text\" data-k=\"an.referente\" maxlength=\"80\" value=\"${esc(b.referente)}\" autocomplete=\"off\"></label></div>${notaDalBar(b, 'piva')}${notaDalBar(b, 'referente')}",
"      <div class=\"g2\"><label class=\"fld\"><span>Telefono</span><input type=\"tel\" data-k=\"an.telefono\" maxlength=\"30\" value=\"${esc(b.telefono)}\" autocomplete=\"off\"></label>",
"        <label class=\"fld\"><span>Email</span><input type=\"email\" data-k=\"an.email\" maxlength=\"120\" value=\"${esc(b.email)}\" autocomplete=\"off\" autocapitalize=\"off\"></label></div>${notaDalBar(b, 'telefono')}${notaDalBar(b, 'email')}",
"      <label class=\"fld\"><span>Indirizzo</span><input type=\"text\" data-k=\"an.indirizzo\" maxlength=\"200\" value=\"${esc(b.indirizzo)}\" autocomplete=\"off\"></label>${notaDalBar(b, 'indirizzo')}",
"      <label class=\"fld\"><span>Note</span><input type=\"text\" data-k=\"an.note\" maxlength=\"300\" value=\"${esc(b.note)}\" autocomplete=\"off\"></label>",
"      <p class=\"err\" id=\"an-err\" role=\"alert\"></p>",
"      <button type=\"button\" class=\"btn pri w\" data-act=\"salva-anagrafica\">Salva</button></section>",
"    <section class=\"card\"><h3>Codice e cliente</h3>",
"      <div class=\"acts\"><button type=\"button\" class=\"btn\" data-act=\"chiedi\" data-v=\"codice\">Nuovo codice</button><button type=\"button\" class=\"btn dan\" data-act=\"chiedi\" data-v=\"elimina\">Elimina</button></div>",
"      ${confBox}</section>`;",
"}",
"const PONTE_EMAIL = 19;   // dal ponte 19 il ponte manda ai clienti l'email di attivazione",
"function confEmail(b) {   // prima dell'email al cliente: a chi va e da quale account parte; se manca, l'email si scrive qui",
"  const A = appB(b), annulla = '<button type=\"button\" class=\"btn\" data-act=\"annulla\">Annulla</button>';",
"  if ((+ST.versione || 0) < PONTE_EMAIL) {",
"    const da14 = 'installata' in ST;",
"    return `<div class=\"conf\"><p><b>Per mandare l’email serve il ponte ${PONTE_EMAIL}.</b> ${da14 ? 'Si aggiorna da qui, senza copiarlo su Google.' : 'Copialo a mano su Google un’ultima volta: dalla versione 14 si aggiorna da qui.'}</p>",
"      <div class=\"acts\">${annulla}${da14 ? '<button type=\"button\" class=\"btn pri\" data-act=\"aggiorna-ponte\">Aggiorna il ponte</button>' : ''}</div></div>`;",
"  }",
"  const da = `Parte da ${esc(ST.account)}, a nome di Cosmos Technology.`;",
"  if (!b.email) return `<div class=\"conf\"><p><b>Manca l’email ${esc(A.di)}.</b> Scrivila qui: la salvo nell’anagrafica e mando codice e indirizzo. ${da}</p>",
"      <label class=\"fld\"><span>Email ${esc(A.di)}</span><input type=\"email\" data-k=\"ml.email\" maxlength=\"120\" autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\" placeholder=\"nome@esempio.it\"></label>",
"      <p class=\"err\" id=\"ml-err\" role=\"alert\"></p>",
"      <div class=\"acts\">${annulla}<button type=\"button\" class=\"btn pri\" data-act=\"manda-email\">Salva e manda</button></div></div>`;",
"  return `<div class=\"conf\"><p><b>Mandare codice e indirizzo a ${esc(b.email)}?</b> ${da}</p>",
"      <p class=\"err\" id=\"ml-err\" role=\"alert\"></p>",
"      <div class=\"acts\">${annulla}<button type=\"button\" class=\"btn pri\" data-act=\"manda-email\">Manda</button></div></div>`;",
"}",
"function subClaude(b) {",
"  if (!diApp(b, 'baristaflow')) return `<section class=\"card\" id=\"ass-bar\">${assBar(b)}</section>`;   // le altre app: solo l'assistente",
"  return `<section class=\"card\" id=\"mese-bar\">${meseBar(b)}</section>",
"    <section class=\"card\" id=\"ass-bar\">${assBar(b)}</section>",
"    <section class=\"card\" id=\"fatt-bar\">${fattBar(b)}</section>",
"    <section class=\"card\" id=\"cl\"><h3>Foto al mese</h3>",
"      <label class=\"fld\"><span>Tetto di questo bar</span><input type=\"text\" inputmode=\"numeric\" data-k=\"cl.tetto\" value=\"${esc(b.tetto || '')}\" placeholder=\"${esc(ST.imp.tetto)}, il predefinito\" autocomplete=\"off\"></label>",
"      <p class=\"err\" id=\"cl-err\" role=\"alert\"></p>",
"      <button type=\"button\" class=\"btn pri w\" data-act=\"salva-tetto\">Salva</button></section>",
"    <h2 style=\"margin-top:22px\">Ultime letture</h2><div id=\"lett-bar\">${lettureBar(b.codice)}</div>`;",
"}",
"function meseBar(b) {",
"  const tetto = b.tetto || ST.imp.tetto, pct = Math.min(100, Math.round(b.usate / tetto * 100)), cls = b.usate >= tetto ? 'red' : pct >= 80 ? 'amb' : '';",
"  return `<h3>Questo mese</h3><span class=\"meter big ${cls}\"><i style=\"width:${pct}%\"></i></span>",
"      <div class=\"nums\"><span><b>${num(b.usate)}</b> di ${num(tetto)} foto${b.tetto ? '' : ' (predefinito)'}</span><span><b>${dollari(b.costo)}</b> stimati</span>${b.ultima ? `<span>ultima lettura ${esc(quando(b.ultima))}</span>` : ''}</div>",
"      ${b.abb.stato !== 'attivo' ? `<p class=\"spieg\" style=\"color:var(--red)\">Con il servizio ${b.abb.stato} la lettura con Claude è ferma.</p>` : ''}`;",
"}",
"function assBar(b) {   // l'assistente (o, senza nel piano, la chat Aiuto) del bar nel mese: domande rispetto al tetto e costo",
"  const ass = !!b.assistente, t = ass ? ST.tettoAiuto ?? ST.imp.tettoAiuto ?? 100 : ST.tettoSoloAiuto ?? ST.imp.tettoSoloAiuto ?? 30, u = b.aiuto || {n: 0, costo: 0};",
"  const nome = ass ? 'Assistente' : 'Chat Aiuto', cosa = ass ? ['richiesta', 'richieste'] : ['domanda', 'domande'];",
"  if (!(t > 0)) return `<h3>${nome}</h3><p class=\"spieg\">Spento per tutti i clienti ${ass ? 'con l’assistente' : 'senza assistente'}: le ${cosa[1]} al mese sono 0 (Impostazioni).</p>`;",
"  const pct = Math.min(100, Math.round(u.n / t * 100)), cls = u.n >= t ? 'red' : pct >= 80 ? 'amb' : '';",
"  return `<h3>${nome}, questo mese</h3><span class=\"meter ${cls}\"><i style=\"width:${pct}%\"></i></span>",
"      <div class=\"nums\"><span><b>${num(u.n)}</b> di ${num(t)} ${t === 1 ? cosa[0] : cosa[1]}</span><span><b>${dollari(u.costo)}</b> stimati</span></div>",
"      <p class=\"spieg\">${ass ? `Nel piano c’è l’assistente: gestisce l’app parlando, con la conferma ${esc(appB(b).di)}.` : diApp(b, 'baristaflow') ? 'Solo gestionale: Claude legge etichette e fatture e risponde nella chat Aiuto. L’assistente si accende in Abbonamento.' : 'Solo gestionale: risponde la chat Aiuto, su come si usa l’app. L’assistente si accende in Abbonamento.'}</p>",
"      ${b.abb.stato !== 'attivo' ? `<p class=\"spieg\" style=\"color:var(--red)\">Con il servizio ${esc(b.abb.stato)} ${ass ? 'l’assistente è fermo' : 'la chat Aiuto è ferma'}.</p>` : ''}`;",
"}",
"function fattBar(b) {   // i controlli delle fatture del bar nel mese: non hanno un tetto, contano il costo",
"  const u = b.fatture || {n: 0, costo: 0};",
"  return `<h3>Fatture controllate, questo mese</h3>",
"      <div class=\"nums\"><span><b>${num(u.n)}</b> ${u.n === 1 ? 'controllo' : 'controlli'}</span><span><b>${dollari(u.costo)}</b> stimati</span></div>",
"      <p class=\"spieg\">Abbinamenti, articoli nuovi, PDF riletti e riordini degli articoli: non tolgono niente alle foto del bar.${b.abb.stato !== 'attivo' ? ` Con il servizio ${esc(b.abb.stato)} sono fermi.` : ''}</p>`;",
"}",
"function lettureBar(codice) {",
"  if (!UI.lett || UI.lett.codice !== codice) return '<p class=\"load\" style=\"margin:16px 0\">Carico le letture…</p>';",
"  return UI.lett.items.length ? righeLetture(UI.lett.items, false) : '<p class=\"empty\">Ancora nessuna lettura per questo bar.</p>';",
"}",
"function messaggio(b) {   // il messaggio per attivare l'app del cliente: indirizzo e codice, con dove si scrivono",
"  const A = appB(b);",
"  if (A.k === 'baristaflow') return ['Hestia · Attivazione del servizio', 'In Hestia apri Impostazioni → Servizio e collegamenti → Attiva il servizio e scrivi:', '', 'Indirizzo del servizio:', ST.imp.indirizzo, '', 'Codice del bar:', b.codice, '', 'Il codice vale solo per il tuo bar: non condividerlo.'].join('\\n');",
"  return [`${A.nome} · Attivazione del servizio`, ...(A.sito ? [`L’app: ${A.sito}`, ''] : []), `In ${A.nome} apri ${A.dove} e scrivi:`, '', 'Indirizzo del servizio:', ST.imp.indirizzo, '', A.codice + ':', b.codice, '', `Il codice vale solo per la tua ${A.uno}: non condividerlo.`].join('\\n');",
"}",
"async function copia(t) {",
"  try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* nella pagina di Google a volte non si può: si prova alla vecchia maniera */ }",
"  const ta = document.createElement('textarea');",
"  ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';",
"  document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);",
"  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }",
"  ta.remove(); return ok;",
"}",
"async function caricaLetture(codice) {",
"  try {",
"    const r = await run('letture', {codice});",
"    UI.lett = {codice, items: (r && r.letture) || []};",
"    const b = ST.bar.find(x => x.codice === codice);   // le foto del mese, fresche: intanto il bar può aver letto altre etichette",
"    if (b && r && r.uso) { b.usate = r.uso.n; b.costo = r.uso.costo; const m = $('#mese-bar'); if (m && UI.sheet && UI.sheet.codice === codice) m.innerHTML = meseBar(b); }",
"    if (b && r && r.aiuto) { b.aiuto = r.aiuto; const m = $('#ass-bar'); if (m && UI.sheet && UI.sheet.codice === codice) m.innerHTML = assBar(b); }",
"    if (b && r && r.fatture) { b.fatture = r.fatture; const m = $('#fatt-bar'); if (m && UI.sheet && UI.sheet.codice === codice) m.innerHTML = fattBar(b); }",
"  } catch (e) { UI.lett = {codice, items: []}; toast(messaggioErrore(e), true); }",
"  const box = $('#lett-bar');   // solo l'elenco: il resto del foglio, e quello che stai scrivendo, non si tocca",
"  if (box && UI.sheet && UI.sheet.tipo === 'cliente' && UI.sheet.codice === codice) box.innerHTML = lettureBar(codice);",
"}",
"// i valori di un modulo: data-k=\"pg.importo\" → {importo}; le caselle danno vero o falso",
"const valori = (root, pre) => Object.fromEntries([...root.querySelectorAll('[data-k]')].filter(el => !pre || el.dataset.k.startsWith(pre + '.')).map(el => [pre ? el.dataset.k.slice(pre.length + 1) : el.dataset.k, el.type === 'checkbox' ? el.checked : el.value]));",
"const cliente = () => ST.bar.find(x => x.codice === UI.sheet.codice);",
"/* i dati che il bar ha mandato (ponte 16) diversi da quelli del cliente: non contano spazi, maiuscole, il modo di scrivere",
"   un telefono; uno che hai già tenuto («Tieni il mio») non si ripropone finché il bar non ne manda un altro */",
"const CAMPI_BAR = {nome: 'Nome del bar', ragione: 'Ragione sociale', piva: 'Partita IVA', referente: 'Referente', telefono: 'Telefono', email: 'Email', indirizzo: 'Indirizzo'};",
"const normaBar = (k, v) => { v = String(v || '').trim(); return k === 'telefono' ? v.replace(/[^+0-9]/g, '') : k === 'piva' ? v.replace(/\\s/g, '').toUpperCase() : v.toLowerCase().replace(/\\s+/g, ' '); };",
"const daBar = (b, k) => { const d = b.dalBar, v = d && d.dati[k]; return v && normaBar(k, v) !== normaBar(k, b[k]) && normaBar(k, v) !== normaBar(k, d.tieni[k]) ? v : ''; };",
"const diversiDalBar = b => Object.keys(CAMPI_BAR).filter(k => daBar(b, k));",
"const notaDalBar = (b, k) => { const v = daBar(b, k), A = appB(b); return v ? `<div class=\"dalbar\" data-dalbar=\"${k}\"><span>${esc(k === 'nome' ? A.nomeCampo : CAMPI_BAR[k])} ${esc(A.dal)}: <b>${esc(v)}</b></span><span class=\"acts\"><button type=\"button\" class=\"btn sm\" data-act=\"usa-dal-bar\" data-k=\"${k}\">Usa</button><button type=\"button\" class=\"btn sm\" data-act=\"tieni-mio\" data-k=\"${k}\">Tieni il mio</button></span></div>` : ''; };",
"const campi = b => ({codice: b.codice, nome: b.nome, tetto: b.tetto || '', note: b.note, ragione: b.ragione, piva: b.piva, referente: b.referente, telefono: b.telefono, email: b.email, indirizzo: b.indirizzo, piano: b.piano, canone: b.canone || '', inizio: b.inizio, prova: b.prova, assistente: b.assistente ? 'si' : 'no'});",
"const svuota = pre => { for (const k of Object.keys(UI.bozza)) if (k.startsWith(pre + '.')) delete UI.bozza[k]; };",
"",
"/* ---------- azioni ---------- */",
"// le azioni che non si possono disfare: il primo tocco chiede conferma sul pulsante stesso, il secondo (entro 4 secondi) la fa",
"function sicuro(el) {",
"  if (el.dataset.sicuro) return true;",
"  const prima = el.textContent;",
"  el.dataset.sicuro = '1'; el.classList.add('dan'); el.textContent = 'Sicuro?';",
"  setTimeout(() => { if (el.isConnected && el.dataset.sicuro) { delete el.dataset.sicuro; el.classList.remove('dan'); el.textContent = prima; } }, 4000);",
"  return false;",
"}",
"const AZ = {",
"  'abbina-nuovo': async el => {",
"    const prima = new Set((ST.dispositivi || []).map(d => d.id)), r = await fai(el, 'abbina');",
"    if (r && r.ok && r.abbina) { apri({tipo: 'abbina', ...r.abbina}); giroAbbina(prima, r.abbina.scade); }",
"  },",
"  'abbina-fatto': async () => { chiudi(); await fai(null, 'stato'); },   // il dispositivo nuovo compare nell'elenco",
"  'ab-cambia': () => { $('#ab-url-f').hidden = false; const f = $('#ab-url'); f.focus(); f.select(); },",
"  'abbina-qui': async el => {",
"    const err = $('#ab-err'), u = pulisciPonte($('#ab-url').value), codice = $('#ab-codice').value.replace(/\\D/g, ''), nome = $('#ab-nome').value.trim().slice(0, 40);",
"    const errore = m => { err.textContent = m; err.hidden = false; };",
"    err.hidden = true;",
"    if (u === 'dev') { $('#ab-url-f').hidden = false; return errore('Questo è l’indirizzo di prova del ponte (finisce con /dev): usa quello che finisce con /exec.'); }",
"    if (!u) { $('#ab-url-f').hidden = false; return errore('Incolla l’indirizzo del ponte: comincia con https://script.google.com/macros/s/ e finisce con /exec.'); }",
"    if (codice.length !== 6) return errore('Il codice ha 6 cifre: lo trovi nella console, in Impostazioni → App sul telefono.');",
"    await abbinaCon({codice, url: u}, nome, el);",
"  },",
"  scansiona: () => scansiona(),",
"  'scan-annulla': () => fermaScanner(),",
"  'collega-safari': el => { const a = UI.link; UI.link = null; if (a) abbinaCon(a, nomeDispositivo(), el); else schermataCodice(); },",
"  'scollega-disp': async el => {   // primo tocco: chiede conferma sul pulsante stesso; secondo tocco: scollega",
"    if (!el.dataset.sicuro) {",
"      el.dataset.sicuro = '1'; el.classList.add('dan'); el.textContent = 'Sicuro?';",
"      setTimeout(() => { if (el.isConnected && el.dataset.sicuro) { delete el.dataset.sicuro; el.classList.remove('dan'); el.textContent = 'Scollega'; } }, 4000);",
"      return;",
"    }",
"    const id = el.dataset.id, c = APP ? coll() : null, qui = !!(c && c.disp === id);",
"    const r = await fai(el, 'scollega', {id});",
"    if (!r || !r.ok) return;",
"    if (qui) { dimentica(); schermataCodice('Questo dispositivo è scollegato dal ponte. Per usarlo di nuovo, chiedi un codice nella console.'); }",
"    else toast('Dispositivo scollegato: alla prossima apertura chiederà un codice nuovo.');",
"  },",
"  'svil-crea': async el => { const r = await fai(el, 'sviluppo', {fai: 'crea'}); if (r && r.ok) toast('Codice sviluppatore creato.'); },",
"  'svil-cambia': async el => {",
"    if (!sicuro(el)) return;",
"    const r = await fai(el, 'sviluppo', {fai: 'crea'}); if (r && r.ok) toast('Codice cambiato: quello di prima non vale più.');",
"  },",
"  'svil-spegni': async el => {",
"    if (!sicuro(el)) return;",
"    const r = await fai(el, 'sviluppo', {fai: 'spegni'}); if (r && r.ok) toast('Codice sviluppatore spento.');",
"  },",
"  tab: el => { UI.tab = el.dataset.v; if (UI.tab === 'impostazioni') UI.sez = ''; render(); window.scrollTo({top: 0}); },",
"  sez: el => { UI.sez = el.dataset.v; render(); window.scrollTo({top: 0}); },",
"  filtro: el => { UI.filtro = el.dataset.v; render(); },",
"  'filtro-app': el => { UI.app = el.dataset.v; render(); },",
"  'vai-seguire': () => { UI.tab = 'clienti'; UI.filtro = 'seguire'; UI.app = ''; render(); window.scrollTo({top: 0}); },",
"  app: el => apri({tipo: 'app', k: el.dataset.v}),",
"  'seg-app': el => { UI.bozza.prodotto = el.dataset.v; renderSheet(); },",
"  tema: el => { const t = TEMI[el.dataset.v] ? el.dataset.v : 'dark'; try { localStorage.setItem('cosmos-tema', t); } catch (e) { /* solo per questa volta */ } applicaTema(t); render(); },",
"  fLett: el => { UI.fLett = el.dataset.v; render(); },",
"  claudeVista: el => { UI.claude = ['assistente', 'fatture'].includes(el.dataset.v) ? el.dataset.v : 'letture'; render(); },",
"  'vai-cfg': () => { UI.tab = 'impostazioni'; UI.sez = 'claude'; render(); requestAnimationFrame(() => { const f = document.querySelector(\"[data-k='cl.tettoAiuto']\"); if (f) { f.scrollIntoView({block: 'center'}); f.focus({preventScroll: true}); } }); },",
"  aggiorna: async el => { el.classList.add('busy'); await fai(null, 'stato'); el.classList.remove('busy'); if (UI.sheet && UI.sheet.tipo === 'cliente' && UI.sub === 'claude') caricaLetture(UI.sheet.codice); },",
"  chiave: () => apri({tipo: 'chiave'}),",
"  indirizzo: () => apri({tipo: 'indirizzo'}),",
"  nuovo: el => apri({tipo: 'nuovo', prodotto: (el && el.dataset.v) || ''}),",
"  avviso: el => apri({tipo: 'avviso', id: el.dataset.id || '', a: el.dataset.a || ''}),",
"  apri: el => { UI.daAss = false; UI.lett = null; UI.sub = el.dataset.sub || 'abbonamento'; apri({tipo: 'cliente', codice: el.dataset.c}); if (UI.sub === 'claude') caricaLetture(el.dataset.c); },",
"  sub: el => { UI.sub = el.dataset.v; UI.form = null; UI.conferma = null; renderSheet(); $('#sheet .sh-body').scrollTop = 0; if (UI.sub === 'claude') caricaLetture(UI.sheet.codice); },",
"  chiudi: () => chiudi(),",
"  annulla: () => { UI.conferma = null; renderSheet(); },",
"  chiedi: el => {",
"    UI.conferma = el.dataset.v; renderSheet();",
"    const c = $('#sheet .conf'); if (!c) return;",
"    c.scrollIntoView({block: 'nearest', behavior: 'smooth'});",
"    const f = c.querySelector('input'); if (f) f.focus({preventScroll: true});   // l'email che manca: si scrive subito",
"  },",
"  seg: el => {   // un segmento dentro un modulo: il valore va nel campo nascosto accanto",
"    const box = el.parentNode, k = box.dataset.seg, inp = box.parentNode.querySelector(`input[data-k=\"${k}\"]`);",
"    for (const x of box.children) x.setAttribute('aria-pressed', x === el);",
"    if (inp) inp.value = el.dataset.v;",
"    if (el.closest('#sheet')) UI.bozza[k] = el.dataset.v;",
"  },",
"  'salva-chiave': async el => {",
"    const r = await fai(el, 'chiave', valori($('#sheet')), $('#ferr'));",
"    if (!r || !r.ok) return;",
"    chiudi(); esitoProva(r.prova, true);",
"  },",
"  prova: async el => { const r = await fai(el, 'prova'); if (r && r.ok) esitoProva(r.prova, false); },",
"  'salva-indirizzo': async el => {",
"    const r = await fai(el, 'impostazioni', {indirizzo: valori($('#sheet')).indirizzo}, $('#ferr'));",
"    if (r && r.ok) { chiudi(); toast(ST.imp.indirizzo ? 'Indirizzo salvato.' : 'Indirizzo tolto.'); }",
"  },",
"  'crea-cliente': async el => {",
"    const r = await fai(el, 'aggiungi', valori($('#sheet')), $('#ferr'));",
"    if (r && r.ok) { UI.lett = {codice: r.codice, items: []}; UI.sub = 'cliente'; apri({tipo: 'cliente', codice: r.codice, appena: true}); }",
"  },",
"  modo: async el => {",
"    const b = cliente(), m = el.dataset.v;",
"    if (m === b.abb.modo) return;",
"    const r = await fai(el, 'servizio', {codice: b.codice, modo: m});",
"    const A = appB(b);",
"    if (r && r.ok) toast({automatico: 'Il servizio segue l’abbonamento.', attivo: 'Sempre attivo.', limitato: A.k === 'baristaflow' ? 'Limitato: niente lettura con Claude né fatture dalla posta.' : `Limitato: in ${A.nome} compare l’avviso rosso.`, sospeso: `Sospeso: l’app ${A.di} va in sola lettura.`}[m]);",
"  },",
"  'salva-piano': async el => {",
"    const b = cliente(), v = valori($('#piano'), 'pi');",
"    const r = await fai(el, 'cliente', {...campi(b), ...v}, $('#pi-err'));",
"    if (r && r.ok) { svuota('pi'); toast('Abbonamento salvato.'); }",
"  },",
"  'salva-anagrafica': async el => {",
"    const b = cliente(), v = valori($('#ana'), 'an');",
"    const r = await fai(el, 'cliente', {...campi(b), ...v}, $('#an-err'));",
"    if (r && r.ok) { svuota('an'); toast('Salvato.'); }",
"  },",
"  // un dato mandato dal bar: «Usa» lo salva al posto del tuo (con il resto della scheda com'è a schermo), «Tieni il mio» lo mette da parte",
"  'usa-dal-bar': async el => {",
"    const b = cliente(), k = el.dataset.k, v = b.dalBar && b.dalBar.dati[k];",
"    if (!v) return;",
"    const r = await fai(el, 'cliente', {...campi(b), ...valori($('#ana'), 'an'), [k]: v}, $('#an-err'));",
"    if (r && r.ok) { svuota('an'); toast(`Preso ${appB(b).dal}.`); }",
"  },",
"  'tieni-mio': async el => {",
"    const b = cliente(), r = await fai(el, 'tieni-dal-bar', {codice: b.codice, campo: el.dataset.k}, $('#an-err'));",
"    if (r && r.ok) toast('Tenuto il tuo.');",
"  },",
"  'salva-tetto': async el => {",
"    const b = cliente(), r = await fai(el, 'cliente', {...campi(b), tetto: valori($('#cl'), 'cl').tetto}, $('#cl-err'));",
"    if (r && r.ok) { svuota('cl'); toast('Salvato.'); }",
"  },",
"  'nuovo-pagamento': () => { UI.form = {tipo: 'pagamento'}; svuota('pg'); renderSheet(); const m = $('#mod-pag'); if (m) { m.scrollIntoView({block: 'nearest'}); $('#mod-pag input').focus(); } },",
"  'mod-pagamento': el => { UI.form = {tipo: 'pagamento', id: el.dataset.id}; svuota('pg'); renderSheet(); $('#sheet .sh-body').scrollTop = 0; },",
"  'annulla-form': () => { UI.form = null; svuota('pg'); svuota('in'); renderSheet(); },",
"  'salva-pagamento': async el => {",
"    const b = cliente(), v = valori($('#mod-pag'), 'pg');",
"    const r = await fai(el, 'pagamento', {...v, id: UI.form.id || '', codice: b.codice}, $('#pg-err'));",
"    if (r && r.ok) { UI.form = null; svuota('pg'); renderSheet(); toast('Pagamento registrato.'); }",
"  },",
"  'togli-pagamento': async el => {",
"    const r = await fai(el, 'togli-pagamento', {id: UI.form.id}, $('#pg-err'));",
"    if (r && r.ok) { UI.form = null; svuota('pg'); renderSheet(); toast('Pagamento tolto.'); }",
"  },",
"  'nuovo-intervento': () => { UI.form = {tipo: 'intervento'}; svuota('in'); renderSheet(); const f = $('#mod-int input'); if (f) f.focus(); },",
"  'mod-intervento': el => { UI.form = {tipo: 'intervento', id: el.dataset.id}; svuota('in'); renderSheet(); $('#sheet .sh-body').scrollTop = 0; },",
"  'salva-intervento': async el => {",
"    const b = cliente(), v = valori($('#mod-int'), 'in');",
"    const r = await fai(el, 'intervento', {...v, id: UI.form.id || '', codice: b.codice}, $('#in-err'));",
"    if (r && r.ok) { UI.form = null; svuota('in'); renderSheet(); toast('Intervento salvato.'); }",
"  },",
"  'togli-intervento': async el => {",
"    const r = await fai(el, 'togli-intervento', {id: UI.form.id}, $('#in-err'));",
"    if (r && r.ok) { UI.form = null; svuota('in'); renderSheet(); toast('Intervento tolto.'); }",
"  },",
"  'salva-avviso': async el => {",
"    const v = valori($('#sheet'));",
"    if (/^tutti:/.test(v.a || '')) { v.app = v.a.slice(6); v.a = 'tutti'; }   // i clienti di un'app, o di tutte",
"    const r = await fai(el, 'avviso', {...v, id: UI.sheet.id || ''}, $('#ferr'));",
"    if (r && r.ok) { const nuovo = !UI.sheet.id; chiudi(); toast(nuovo ? 'Avviso pubblicato: i clienti lo vedono alla prossima apertura.' : 'Avviso salvato.'); }",
"  },",
"  'togli-avviso': async el => {",
"    const r = await fai(el, 'togli-avviso', {id: UI.sheet.id}, $('#ferr'));",
"    if (r && r.ok) { chiudi(); toast('Avviso tolto.'); }",
"  },",
"  'cambia-codice': async el => {",
"    const vecchio = UI.sheet.codice, r = await fai(el, 'codice', {codice: vecchio});",
"    if (r && r.ok) { UI.conferma = null; UI.sheet = {tipo: 'cliente', codice: r.codice}; if (UI.lett) UI.lett.codice = r.codice; renderSheet(); toast('Nuovo codice: ' + r.codice + '. Il vecchio non vale più.'); }",
"  },",
"  elimina: async el => {",
"    const b = cliente(), r = await fai(el, 'elimina', {codice: b.codice});",
"    if (r && r.ok) { chiudi(); toast((b.nome || 'Il cliente') + ' eliminato.'); }",
"  },",
"  copia: async el => toast(await copia(el.dataset.v) ? 'Copiato.' : 'Non riesco a copiare: tieni premuto sul testo per selezionarlo.'),",
"  'copia-msg': async () => toast(await copia(messaggio(cliente())) ? 'Messaggio copiato: incollalo dove vuoi.' : 'Non riesco a copiare: usa WhatsApp o copia codice e indirizzo uno alla volta.'),",
"  'manda-email': async el => {   // il ponte manda codice e indirizzo all'email del cliente; quella scritta nella conferma va prima nell'anagrafica",
"    const b = cliente(), inp = $('#sheet [data-k=\"ml.email\"]'), email = inp ? inp.value.trim() : '';",
"    if (inp && !email) { $('#ml-err').textContent = `Scrivi l’email ${appB(b).di}.`; inp.focus(); return; }",
"    const r = await fai(el, 'email-attivazione', email ? {codice: b.codice, email} : {codice: b.codice}, $('#ml-err'));",
"    if (r && (r.ok || r.stato)) svuota('ml');   // l'email scritta è nell'anagrafica, anche se Google non l'ha mandata",
"    if (r && r.ok) { UI.conferma = null; renderSheet(); toast(`Email mandata a ${r.a}.`); }",
"  },",
"  impegno: el => { UI.imp.impegno = el.dataset.v; for (const x of el.parentNode.children) x.setAttribute('aria-pressed', x === el); },",
"  'salva-imp': async el => {",
"    const r = await fai(el, 'impostazioni', {...valori($('#cfg'), 'cl'), impegno: UI.imp.impegno}, $('#cfg-err'));",
"    if (r && r.ok) { UI.imp = null; render(); toast(r.avviso || 'Impostazioni salvate.', !!r.avviso); }",
"  },",
"  'salva-abb': async el => {",
"    const r = await fai(el, 'impostazioni', valori($('#cfg-abb'), 'abb'), $('#abb-err'));",
"    if (r && r.ok) toast('Regole degli abbonamenti salvate.');",
"  },",
"  'salva-email': async el => {",
"    const r = await fai(el, 'impostazioni', valori($('#cfg-email'), 'em'), $('#em-err'));",
"    if (r && r.ok) toast(ST.imp.emailAttiva ? `Riepilogo acceso: ogni mattina alle ${String(ST.imp.emailOra).padStart(2, '0')}:00.` : 'Riepilogo spento.');",
"  },",
"  'aggiorna-ponte': async el => {",
"    const r = await fai(el, 'aggiorna-ponte');",
"    if (r && r.ok && r.nuova) { await fai(null, 'stato'); toast(`Ponte aggiornato alla versione ${r.nuova}.`); }",
"    else if (r && r.ok) toast('Il ponte è già all’ultima versione.');",
"  },",
"  'prova-email': async el => { const r = await fai(el, 'riepilogo', {}, $('#em-err')); if (r && r.ok) toast(`Mandato a ${r.a}: «${r.oggetto}».`); }",
"};",
"Object.assign(AZ, ACT_ASS);   // l'assistente (apps-script/assistente.js): aprire, chiedere, parlare, confermare",
"function esitoProva(p, salvata) {",
"  const pre = salvata ? 'Chiave salvata. ' : '';",
"  if (!p || p.ok) return toast(pre + 'Funziona: ' + ((p && p.modello) || ST.imp.modello) + ' risponde.');",
"  const m = {crediti: 'la chiave va, ma i crediti sono finiti: ricarica dalla Console.', occupato: 'Claude ora non risponde (occupato o senza rete): riprova fra poco.', chiave_api: 'Claude non accetta la chiave.'}[p.errore];",
"  toast(pre + 'Prova non riuscita: ' + (m || p.messaggio), true);",
"}",
"document.addEventListener('click', e => {",
"  const el = e.target.closest('[data-act]');",
"  if (!el || el.disabled) return;",
"  const f = AZ[el.dataset.act];",
"  if (f) { if (el.tagName !== 'A') e.preventDefault(); f(el); }",
"});",
"document.addEventListener('input', e => {",
"  const k = e.target.dataset.k;",
"  if (k === 'cerca') { UI.cerca = e.target.value; $('#lista').innerHTML = listaClienti(); }",
"  else if (k && e.target.closest('#sheet')) UI.bozza[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;",
"  if (k === 'testo') { const c = $('#conta'); if (c) c.textContent = `${e.target.value.length}/280`; }",
"});",
"document.addEventListener('change', e => { const k = e.target.dataset.k; if (k && e.target.closest('#sheet')) UI.bozza[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });",
"document.addEventListener('keydown', e => {",
"  if (e.key === 'Escape' && SCAN.stream) { fermaScanner(); return; }",
"  if (e.key === 'Escape' && UI.sheet) chiudi();",
"  if (e.key === 'Enter' && e.target.matches('input:not([type=checkbox])')) {   // Invio in un campo: come il pulsante principale del suo modulo",
"    const box = e.target.closest('.conf, .modulo, .card, #sheet .sh-body') || document;   // .conf: l'email da scrivere nella conferma",
"    const b = (e.target.closest('#sheet') && !e.target.closest('.modulo, .card') && $('#sheet .sh-foot .btn.pri')) || box.querySelector('.btn.pri');",
"    if (b) { e.preventDefault(); b.click(); }",
"  }",
"});",
"// un link di collegamento aperto con l'app già aperta (cambia solo il #): come all'avvio",
"addEventListener('hashchange', () => {",
"  const a = APP ? letturaAbbina(location.hash) : null;",
"  if (!a) return;",
"  history.replaceState(null, '', location.pathname + location.search);",
"  if (coll()) toast('Questo dispositivo è già collegato al ponte: il QR non serve.');",
"  else if (IOS && !STANDALONE) schermataSafari(a);",
"  else { schermataCodice(); abbinaCon(a, nomeDispositivo()); }",
"});",
"// tornando sulla pagina dopo un po', i numeri si aggiornano da soli",
"let nascosta = 0;",
"document.addEventListener('visibilitychange', () => {",
"  if (document.hidden) { nascosta = Date.now(); fermaScanner(); return; }   // uscendo dall'app la fotocamera si chiude",
"  if (nascosta && Date.now() - nascosta > 30000 && !UI.sheet) fai(null, 'stato');",
"});",
"",
"// un intoppo all'avvio: a schermo, al posto di «Un attimo…», con il punto del codice dove è successo",
"function guasto(titolo, msg, e) {",
"  const dove = e && e.stack ? String(e.stack).split('\\n').map(r => r.trim()).find(r => r && !r.startsWith(String(e.name || 'Error'))) || '' : '';",
"  $('#app').innerHTML = `<div class=\"blocco\" id=\"guasto\"><h1>${esc(titolo)}</h1><p class=\"muted\">${esc(msg)}</p>${dove ? `<p class=\"hint\">${esc(dove.slice(0, 160))}</p>` : ''}",
"    <p class=\"hint\">Ricarica la pagina; se si ripete, manda una foto di questa schermata.</p></div>`;",
"}",
"window.__parte = 2;",
"applicaTema(temaScelto());   // anche il colore della barra del telefono",
"if (window.matchMedia) { const mq = matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', () => { if (temaScelto() === 'auto') applicaTema('auto'); }); }",
"const DAL_LINK = APP ? letturaAbbina(location.hash) : null;",
"if (DAL_LINK) history.replaceState(null, '', location.pathname + location.search);   // il codice non resta nell'indirizzo",
"try {",
"  if (ST) render();",
"  else if (ERRORE_PONTE) guasto('Il ponte ha dato un errore', ERRORE_PONTE);",
"  else if (DAL_LINK && !coll()) { if (IOS && !STANDALONE) schermataSafari(DAL_LINK); else { schermataCodice(); abbinaCon(DAL_LINK, nomeDispositivo()); } }",
"  else if (APP && !coll()) schermataCodice();",
"  else {",
"    if (DAL_LINK) toast('Questo dispositivo è già collegato al ponte: il QR non serve.');",
"    fai(null, 'stato').then(() => { if (!ST && !$('.blocco') && !$('#abbina')) $('#app').innerHTML = '<div class=\"blocco\"><h1>Il ponte non risponde</h1><p class=\"muted\">Ricarica la pagina fra poco.</p></div>'; });",
"  }",
"} catch (e) { guasto('La console si è fermata all’avvio', (e && e.message) || String(e), e); }",
"window.__parte = 3;",
"</script>",
"</body>",
"</html>"
].join('\n');
