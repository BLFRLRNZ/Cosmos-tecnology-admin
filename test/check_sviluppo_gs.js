// Il codice sviluppatore nel ponte (apps-script/claude-ponte.gs, dalla versione 22), fuori da Google: foglio, proprietà e
// API di Claude finti. Serve a provare l'assistente di Atlas con i dati di esempio senza registrare un'impresa: la console
// crea un codice DEV-…, che Atlas usa al posto del codice di un cliente. Controlla: crearlo, cambiarlo e spegnerlo; il
// controllo del servizio di Atlas («attivo, con l'assistente»), e niente per Hestia; l'assistente con le regole di Atlas
// (e la chat Aiuto con le sue), senza tetto del cliente; richieste e costo contati a parte (le richieste solo alla domanda),
// fuori dai clienti; il foglio «Letture» con «Sviluppo · Atlas», senza codice, fra le domande e non fra le foto; il vecchio
// codice che non vale più; la sicura del mese; un cliente vero che funziona come prima; solo il proprietario.
const fs = require('fs'), path = require('path');
const {crea, foglioFinto} = require('./gs_sandbox');
const src = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'claude-ponte.gs'), 'utf8');

let fails = 0;
const check = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };

const api = {calls: [], reply: null};
const UrlFetchApp = {fetch: (url, o) => {
  const body = JSON.parse(o.payload); api.calls.push({url, o, body});
  const r = api.reply(body);
  return {getResponseCode: () => r.code, getContentText: () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body))};
}};
const risposta = (content, stop = 'end_turn', usage = {input_tokens: 7000, output_tokens: 240, cache_read_input_tokens: 5000}) => ({code: 200, body: {id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: stop, content, usage}});

const OWNER = 'cosmos.servizio@gmail.com';
let now = Date.parse('2026-12-16T22:40:00+01:00');
const F = foglioFinto();
const s = crea(src, {now: () => now, SpreadsheetApp: F.app, UrlFetchApp, attivo: () => OWNER, email: OWNER});
const P = (a, d) => s.pannello(a, d || {});
const GET = q => JSON.parse(s.doGet({parameter: q}).t);
const POST = b => JSON.parse(s.doPost({postData: {contents: JSON.stringify(b)}}).t);
const STRUMENTI = [{name: 'giacenza', description: 'La giacenza di un articolo', input_schema: {type: 'object', properties: {articolo: {type: 'string'}}, required: ['articolo']}}];
const SISTEMA = 'Oggi è mercoledì 16 dicembre 2026. Questi sono i dati di esempio dell’app: si può provare tutto.';
const giro = (codice, testo, extra) => Object.assign({cosa: 'assistente', codice, prodotto: 'atlas', sistema: SISTEMA, strumenti: STRUMENTI, messaggi: [{role: 'user', content: testo}], domanda: true}, extra || {});
s.props.set('CHIAVE_API', 'sk-ant-api03-prova-0123456789abcdefghij');
P('impostazioni', {modello: 'claude-haiku-5-5', impegno: 'medium'});

// senza codice sviluppatore: un DEV-… è un codice qualsiasi, che il ponte non conosce
let st = P('stato').stato;
check(st.versione === 22 && st.sviluppo && st.sviluppo.codice === '' && st.sviluppo.uso.n === 0, 'ponte 22: nello stato il codice sviluppatore, ancora da creare');
check(GET({codice: 'DEV-AAAA-BBBB', prodotto: 'atlas'}).errore === 'codice', 'prima di crearlo, un codice DEV-… non vale');

// la console lo crea
let r = P('sviluppo', {fai: 'crea'});
const DEV = r.ok && r.stato.sviluppo.codice;
check(/^DEV-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(DEV || ''), `la console crea il codice: ${DEV}`);
check(P('sviluppo', {fai: 'boh'}).ok === false, 'un’azione che non c’è: niente');

// Atlas controlla il servizio con il codice sviluppatore
let g = GET({codice: DEV.toLowerCase().replace('-', ' - '), prodotto: 'atlas', app: 'abc123'});
check(g.ok === true && g.prodotto === 'atlas' && g.sviluppo === true && g.assistente === true && g.aiuto === false && g.servizio.stato === 'attivo' && g.avvisi.length === 0 && g.versione === 22,
  'il controllo di Atlas: attivo, con l’assistente (anche scritto minuscolo e con gli spazi)');
check(g.assistenteRimaste === undefined && g.tetto === undefined, 'senza tetto del mese: niente richieste rimaste da mostrare');
check(GET({codice: DEV}).errore === 'codice' && GET({codice: DEV, prodotto: 'baristaflow'}).errore === 'codice', 'in Hestia il codice sviluppatore non vale');
check(!(F.sheets.Bar && F.sheets.Bar.rows.length > 1) && ![...s.props.keys()].some(k => /^visto\|/.test(k)), 'nessun cliente nel foglio, e nessun «visto» registrato');

// l'assistente di Atlas con il codice sviluppatore
api.reply = () => risposta([{type: 'thinking', thinking: 'Guardo la giacenza.', signature: 'firma-1'}, {type: 'tool_use', id: 'tu_1', name: 'giacenza', input: {articolo: 'cemento'}}], 'tool_use');
r = POST(giro(DEV, 'Quanto cemento c’è?'));
let b = api.calls[0] && api.calls[0].body;
check(r.ok && r.fine === 'tool_use' && r.contenuto[0].signature === 'firma-1' && r.contenuto[1].name === 'giacenza' && r.tetto === undefined && r.rimaste === undefined,
  'risponde come all’assistente di un’impresa, senza tetto e senza richieste rimaste');
check(b && /^Sei l’assistente di Atlas/.test(b.system[0].text) && b.system[1].text === SISTEMA && b.system[1].cache_control.type === 'ephemeral' && b.tools[0].name === 'giacenza' && b.max_tokens === 8000 && b.output_config.effort === 'medium',
  'davanti le regole di Atlas, poi le istruzioni dell’app, i suoi strumenti, modello e impegno delle impostazioni');
api.reply = () => risposta([{type: 'text', text: 'In magazzino ci sono 120 sacchi di cemento.'}]);
r = POST(giro(DEV, '', {domanda: false, messaggi: [{role: 'user', content: 'Quanto cemento c’è?'},
  {role: 'assistant', content: [{type: 'thinking', thinking: 'Guardo la giacenza.', signature: 'firma-1'}, {type: 'tool_use', id: 'tu_1', name: 'giacenza', input: {articolo: 'cemento'}}]},
  {role: 'user', content: [{type: 'tool_result', tool_use_id: 'tu_1', content: '{"giacenza":120}'}]}]}));
check(r.ok && r.contenuto[0].text === 'In magazzino ci sono 120 sacchi di cemento.', 'il giro dopo, con il risultato dello strumento: la risposta');
st = P('stato').stato;
let u = st.sviluppo.uso, m = st.mesi.find(x => x.mese === '2026-12');
check(u.n === 1 && u.chiamate === 2 && u.costo > 0, `una domanda, due giri, con il costo (${JSON.stringify(u)})`);
check(m && m.sviluppo === 1 && m.costoSviluppo === u.costo && m.costo === 0 && m.domande === 0 && m.costoAssistente === 0 && m.console === 0, 'nel mese: richieste e costo a parte, fuori dai clienti e dalla console');
check(![...s.props.keys()].some(k => /^(aiuto|uso)\|/.test(k)), 'nessun conto di un cliente toccato');
const righe = F.sheets.Letture.rows.slice(1);
check(righe.length === 2 && righe.every(x => x[1] === 'Sviluppo · Atlas' && x[2] === '' && x[3] === 'sviluppo' && x[4] === 0) && /strumenti: giacenza/.test(righe[0][8]) && righe[1][8] === 'ok',
  'nel foglio «Letture» ogni giro come «Sviluppo · Atlas», senza il codice');
check(st.domande.length === 2 && st.domande[0].cosa === 'sviluppo' && st.letture.length === 0 && st.fatture.length === 0, 'nella console fra le domande agli assistenti, non fra le foto');

// la chat Aiuto, richieste sbagliate, errori di Claude
api.reply = () => risposta([{type: 'text', text: 'Da Documenti → Nuovo.'}]);
r = POST(giro(DEV, 'Come registro un DDT?', {modo: 'aiuto', strumenti: []}));
b = api.calls[api.calls.length - 1].body;
check(r.ok && /^Sei la chat Aiuto di Atlas/.test(b.system[0].text) && b.max_tokens === 4000 && !b.tools, 'con modo «aiuto»: le regole della chat Aiuto di Atlas, senza strumenti');
check(POST(giro(DEV, 'ciao', {messaggi: [{role: 'assistant', content: 'ciao'}]})).errore === 'richiesta', 'una conversazione che non comincia dalla persona: rifiutata');
check(POST(giro(DEV, 'ciao', {prodotto: 'baristaflow'})).errore === 'codice' && POST(giro(DEV, 'ciao', {prodotto: ''})).errore === 'codice', 'dall’assistente di Hestia il codice sviluppatore non vale');
api.reply = () => ({code: 400, body: {type: 'error', error: {type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.'}}});
r = POST(giro(DEV, 'Quanto ferro c’è?'));
check(r.ok === false && r.errore === 'crediti' && /^crediti/.test(F.sheets.Letture.rows.slice(-1)[0][8]), 'crediti finiti: l’errore torna ad Atlas e finisce nel registro');

// la sicura del mese
s.props.set('sviluppo|uso', JSON.stringify({mese: '2026-12', n: 2000, chiamate: 2100, costo: 3}));
const prima = api.calls.length;
r = POST(giro(DEV, 'Ancora una?'));
check(r.ok === false && r.errore === 'tetto' && r.tetto === 2000 && api.calls.length === prima, 'oltre 2000 richieste nel mese si ferma, senza chiamare Claude (è solo una sicura)');
now = Date.parse('2027-01-02T09:00:00+01:00');
check(P('stato').stato.sviluppo.uso.n === 0, 'il mese dopo si riparte da zero');

// un cliente vero funziona come prima
const AT = P('aggiungi', {nome: 'Edilizia Morabito', prodotto: 'atlas', piano: 'mensile', canone: '89', inizio: '2027-01-02'}).codice;
g = GET({codice: AT, prodotto: 'atlas'});
check(g.ok && g.cliente === 'Edilizia Morabito' && g.sviluppo === undefined && g.servizio.fase === 'scadenza', 'il codice di un’impresa vera risponde come prima');

// cambiarlo: il vecchio non vale più; spegnerlo
r = P('sviluppo', {fai: 'crea'});
const DEV2 = r.stato.sviluppo.codice;
check(DEV2 && DEV2 !== DEV && GET({codice: DEV, prodotto: 'atlas'}).errore === 'codice' && POST(giro(DEV, 'ciao')).errore === 'codice', 'cambiato: il codice di prima non vale più, né per il servizio né per l’assistente');
check(GET({codice: DEV2, prodotto: 'atlas'}).ok === true, 'il codice nuovo sì');
r = P('sviluppo', {fai: 'spegni'});
check(r.ok && r.stato.sviluppo.codice === '' && GET({codice: DEV2, prodotto: 'atlas'}).errore === 'codice', 'spento: nessun codice sviluppatore vale');

// solo il proprietario
const altro = crea(src, {now: () => now, SpreadsheetApp: F.app, UrlFetchApp, attivo: () => 'qualcuno@gmail.com', email: OWNER});
let errore = '';
try { altro.pannello('sviluppo', {fai: 'crea'}); } catch (e) { errore = e.message; }
check(/account Google/.test(errore) && s.props.get('sviluppo|codice') == null, 'chi non è il proprietario non crea il codice');

console.log(fails ? `\n${fails} controlli falliti` : '\nTutto a posto.');
process.exit(fails ? 1 : 0);
