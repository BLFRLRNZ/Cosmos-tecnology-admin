// L'assistente di Cosmos nel ponte (apps-script/claude-ponte.gs, dalla versione 20), fuori da Google: foglio, proprietà e
// API di Claude finti. Nella console il titolare chiede e gestisce tutto parlando: gli strumenti li ha la console, il
// ponte chiama Claude con la sua chiave e le regole di Cosmos davanti. Controlla: senza chiave lo dice; regole del ponte
// e istruzioni della console, strumenti e conversazione passati a Claude con il segno della cache; modello e impegno
// delle impostazioni; testo, strumenti e ragionamento che tornano alla console; richieste e costo del mese contati a
// parte (le richieste solo alla domanda, i giri no), fuori dal costo dei clienti; il registro «Letture» con «Console»,
// che non finisce fra le foto; richieste malformate; errori di Claude; solo il proprietario.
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
const risposta = (content, stop = 'end_turn', usage = {input_tokens: 6000, output_tokens: 300}) => ({code: 200, body: {id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: stop, content, usage}});

const OWNER = 'cosmos.servizio@gmail.com';
let now = Date.parse('2026-12-14T11:30:00+01:00');
const F = foglioFinto();
const s = crea(src, {now: () => now, SpreadsheetApp: F.app, UrlFetchApp, attivo: () => OWNER, email: OWNER});
const P = (a, d) => s.pannello(a, d || {});
const STRUMENTI = [
  {name: 'cerca_clienti', description: 'Cerca i clienti', input_schema: {type: 'object', properties: {testo: {type: 'string'}}}},
  {name: 'registra_pagamento', description: 'Prepara un pagamento da confermare', input_schema: {type: 'object', properties: {cliente: {type: 'string'}, importo: {type: 'number'}}, required: ['cliente']}},
];
const SISTEMA = 'Oggi è lunedì 14 dicembre 2026. Account del ponte: cosmos.servizio@gmail.com.';
const domanda = (testo, extra) => Object.assign({sistema: SISTEMA, strumenti: STRUMENTI, messaggi: [{role: 'user', content: testo}], domanda: true}, extra || {});

// senza chiave: lo dice, senza chiamare Claude
let r = P('assistente', domanda('Chi è in ritardo?'));
check(r.ok === false && r.errore === 'chiave_api' && /Impostazioni → Claude/.test(r.messaggio) && api.calls.length === 0, 'senza la chiave API lo dice, e non chiama Claude');
s.props.set('CHIAVE_API', 'sk-ant-api03-prova-0123456789abcdefghij');
P('impostazioni', {modello: 'claude-haiku-5-5', impegno: 'medium'});
api.calls.length = 0;

// primo giro: Claude chiede uno strumento
api.reply = () => risposta([{type: 'thinking', thinking: 'Cerco i clienti in ritardo.', signature: 'firma-1'}, {type: 'text', text: 'Guardo.'},
  {type: 'tool_use', id: 'tu_1', name: 'cerca_clienti', input: {testo: 'ritardo'}}], 'tool_use', {input_tokens: 5000, output_tokens: 120, cache_creation_input_tokens: 3000});
r = P('assistente', domanda('Chi è in ritardo?'));
const b = api.calls[0] && api.calls[0].body;
check(r.ok && r.fine === 'tool_use' && r.contenuto.length === 3 && r.contenuto[0].type === 'thinking' && r.contenuto[0].signature === 'firma-1' && r.contenuto[2].type === 'tool_use' && r.contenuto[2].input.testo === 'ritardo',
  'alla console tornano ragionamento, testo e lo strumento chiesto');
check(b && b.model === 'claude-haiku-5-5' && b.output_config && b.output_config.effort === 'medium' && b.max_tokens === 8000, 'modello e impegno delle impostazioni');
check(b && b.system.length === 2 && /^Sei l’assistente di Cosmos/.test(b.system[0].text) && /Confermi\?/.test(b.system[0].text) && b.system[1].text === SISTEMA && !b.system[0].cache_control && b.system[1].cache_control.type === 'ephemeral',
  'davanti le regole di Cosmos, poi le istruzioni della console, con il segno della cache in fondo');
check(b && b.tools.length === 2 && b.tools[1].name === 'registra_pagamento' && b.messages[0].content[0].cache_control.type === 'ephemeral', 'strumenti della console e conversazione, con il segno della cache sull’ultimo messaggio');
check(/chiave API di Claude e l’indirizzo del servizio non li tocchi/.test(b.system[0].text), 'le regole dicono che chiave e indirizzo del servizio non si toccano');
let u = P('stato').stato.console;
check(u.n === 1 && u.chiamate === 1 && u.costo > 0 && r.uso.n === 1, `la domanda contata nel mese, con il costo (${JSON.stringify(u)})`);

// secondo giro: il risultato dello strumento, la risposta finale
api.reply = () => risposta([{type: 'text', text: 'È in ritardo Bar Stazione.'}]);
r = P('assistente', {sistema: SISTEMA, strumenti: STRUMENTI, domanda: false, messaggi: [{role: 'user', content: 'Chi è in ritardo?'},
  {role: 'assistant', content: [{type: 'thinking', thinking: 'Cerco i clienti in ritardo.', signature: 'firma-1'}, {type: 'tool_use', id: 'tu_1', name: 'cerca_clienti', input: {testo: 'ritardo'}}]},
  {role: 'user', content: [{type: 'tool_result', tool_use_id: 'tu_1', content: '{"clienti":[{"nome":"Bar Stazione"}]}'}]}]});
const b2 = api.calls[1].body;
check(r.ok && r.fine === 'end_turn' && r.contenuto[0].text === 'È in ritardo Bar Stazione.' && b2.messages[1].content[0].type === 'thinking' && b2.messages[1].content[0].signature === 'firma-1', 'il ragionamento torna a Claude uguale, con la firma; la risposta arriva');
u = P('stato').stato.console;
check(u.n === 1 && u.chiamate === 2, 'un giro degli strumenti non è una domanda in più');
const st = P('stato').stato, m = st.mesi.find(x => x.mese === '2026-12');
check(m && m.console === 1 && m.costoConsole === u.costo && m.costo === 0 && m.costoAssistente === 0, 'nel mese: richieste e costo della console a parte, fuori dal costo dei clienti');
const righe = F.sheets.Letture.rows.slice(1);
check(righe.length === 2 && righe.every(x => x[1] === 'Console' && x[2] === '' && x[3] === 'console') && /strumenti: cerca_clienti/.test(righe[0][8]) && righe[1][8] === 'ok', 'nel foglio «Letture» ogni giro come «Console», con gli strumenti usati');
check(st.letture.length === 0 && st.domande.length === 0 && st.fatture.length === 0, 'le domande della console non finiscono fra le letture delle foto né fra quelle dei clienti');

// richieste che non vanno, errori di Claude
r = P('assistente', {sistema: SISTEMA, strumenti: STRUMENTI, messaggi: [{role: 'assistant', content: 'ciao'}]});
check(r.ok === false && r.errore === 'richiesta', 'una conversazione che non comincia dalla persona: rifiutata');
r = P('assistente', domanda('ciao', {strumenti: [{name: 'Strano Nome', description: 'x', input_schema: {}}]}));
check(r.ok === false && r.errore === 'richiesta', 'uno strumento con un nome non valido: rifiutato');
r = P('assistente', domanda('x'.repeat(20001)));
check(r.ok === false && r.errore === 'richiesta', 'un messaggio troppo lungo: rifiutato');
const prima = api.calls.length;
api.reply = () => ({code: 401, body: {type: 'error', error: {type: 'authentication_error', message: 'invalid x-api-key'}}});
r = P('assistente', domanda('Chi è in ritardo?'));
check(r.ok === false && r.errore === 'chiave_api' && api.calls.length === prima + 1 && /chiave_api/.test(F.sheets.Letture.rows.slice(-1)[0][8]), 'Claude rifiuta la chiave: l’errore torna alla console e finisce nel registro');
api.reply = () => risposta([{type: 'text', text: ''}], 'refusal');
r = P('assistente', domanda('…'));
check(r.ok === false && r.errore === 'rifiuto', 'un rifiuto di Claude: errore «rifiuto»');

// il mese dopo si riparte; solo il proprietario
now = Date.parse('2027-01-02T09:00:00+01:00');
check(P('stato').stato.console.n === 0, 'il mese dopo le richieste ripartono da zero');
const altro = crea(src, {now: () => now, SpreadsheetApp: F.app, UrlFetchApp, attivo: () => 'qualcuno@gmail.com', email: OWNER});
let errore = '';
try { altro.pannello('assistente', domanda('Chi è in ritardo?')); } catch (e) { errore = e.message; }
check(/account Google/.test(errore), 'chi non è il proprietario non parla con l’assistente');
const viaApp = JSON.parse(altro.doPost({postData: {contents: JSON.stringify({cosa: 'pannello', disp: 'x', chiave: 'y', azione: 'assistente', dati: domanda('ciao')})}}).t);
check(viaApp.ok === false && viaApp.errore === 'dispositivo', 'dall’app senza un dispositivo collegato: niente');

console.log(fails ? `\n${fails} controlli falliti` : '\nTutto a posto.');
process.exit(fails ? 1 : 0);
