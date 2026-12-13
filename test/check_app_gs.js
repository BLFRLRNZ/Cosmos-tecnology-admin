// Le app di Cosmos nel ponte (apps-script/claude-ponte.gs, dalla versione 17), fuori da Google con il foglio finto.
// Ogni cliente ha la sua app (Barista Flow o Atlas) nella colonna «App» del foglio «Bar»; i clienti di prima, con la
// colonna vuota, sono di Barista Flow. Il codice comincia con la sigla dell'app (BF-, AT-) e vale solo lì: dall'altra
// app il ponte risponde errore «app». Atlas riceve abbonamento, avvisi e contatto, senza i campi di Claude. Gli avvisi
// «a tutti» sono per i clienti di un'app (o di tutte); quelli di prima, senza app, restano dei bar. L'anagrafica arriva
// anche da Atlas; il riepilogo del mattino dice l'app accanto al nome.
const fs = require('fs'), path = require('path');
const {crea, foglioFinto} = require('./gs_sandbox');
const src = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'claude-ponte.gs'), 'utf8');

let fails = 0;
const check = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const OWNER = 'ponte.bar@gmail.com';
const F = foglioFinto();
// un foglio dei ponti di prima: «Bar» senza la colonna «App», «Avvisi» senza la sua, un bar e un avviso per tutti
const bar0 = F.app.getActiveSpreadsheet().insertSheet('Bar');
bar0.appendRow(['Bar', 'Codice', 'Servizio', 'Foto al mese', 'Foto nel mese', 'Ultima lettura', 'Note', 'Ragione sociale', 'Partita IVA', 'Referente', 'Telefono', 'Email', 'Indirizzo', 'Piano', 'Canone (€)', 'Inizio', 'Gratis fino al', 'Assistente', 'Dati dal bar']);
bar0.appendRow(['Bar Vecchio', 'BF-VECC-HIO2', 'automatico', '', 0, '', '', '', '', '', '', '', '', '', '', '', '', 'no', '']);
const av0 = F.app.getActiveSpreadsheet().insertSheet('Avvisi');
av0.appendRow(['ID', 'Testo', 'A chi', 'Dal', 'Al', 'Importante', 'Creato']);
av0.appendRow(['A-VECCHIO', 'Domenica aggiorno Barista Flow', 'tutti', "'2026-12-01", '', false, "'2026-12-01"]);
let adesso = Date.parse('2026-12-12T10:00:00+01:00');
const chiamate = [];   // l'API di Claude finta: risponde un testo e si segna cosa le arriva
const UrlFetchApp = {fetch: (url, o) => {
  const body = JSON.parse(o.payload); chiamate.push(body);
  return {getResponseCode: () => 200, getContentText: () => JSON.stringify({id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn',
    content: [{type: 'text', text: 'In magazzino ci sono 40 sacchi.'}], usage: {input_tokens: 900, output_tokens: 40}})};
}};
const s = crea(src, {now: () => adesso, SpreadsheetApp: F.app, UrlFetchApp, attivo: () => OWNER, email: OWNER});
s.props.set('CHIAVE_API', 'sk-ant-api03-prova-0123456789abcdefghij');
const P = (a, d) => s.pannello(a, d || {});
const get = q => JSON.parse(s.doGet({parameter: q}).t);
const post = b => JSON.parse(s.doPost({postData: {contents: JSON.stringify(b)}}).t);
const riga = c => F.sheets.Bar.rows.find(r => r[1] === c);

let st = P('stato').stato;
check(F.sheets.Bar.rows[0][19] === 'App' && F.sheets.Avvisi.rows[0][7] === 'App', 'i fogli «Bar» e «Avvisi» di prima prendono la colonna «App»');
check(st.prodotti && st.prodotti.baristaflow.nome === 'Barista Flow' && st.prodotti.atlas.nome === 'Atlas' && st.prodotti.atlas.sigla === 'AT', 'la console riceve le app con nome e sigla');
const vecchio = st.bar.find(b => b.codice === 'BF-VECC-HIO2');
check(vecchio && vecchio.prodotto === 'baristaflow', 'il bar di prima, con la colonna vuota, è di Barista Flow');

// clienti nuovi delle due app
let r = P('aggiungi', {nome: 'Bar Centrale', piano: 'mensile', canone: '39', inizio: '2026-12-10'});
const BF = r.codice;
r = P('aggiungi', {nome: 'Edilizia Morabito', prodotto: 'atlas', piano: 'mensile', canone: '89', inizio: '2026-12-10', assistente: 'si'});
const AT = r.codice;
check(/^BF-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(BF) && /^AT-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(AT), `i codici cominciano con la sigla dell'app (${BF}, ${AT})`);
check(riga(BF)[19] === 'baristaflow' && riga(AT)[19] === 'atlas' && riga(AT)[17] === 'sì', 'nel foglio la colonna «App»; Atlas con l\'assistente, come chiesto (dalla versione 18)');
r = P('aggiungi', {nome: 'Strano', prodotto: 'tostapane'});
check(r.ok === false && /app del cliente/.test(r.messaggio), 'un\'app che non c\'è si rifiuta');
r = P('aggiungi', {prodotto: 'atlas'});
check(r.ok === false && /nome del cliente/.test(r.messaggio), 'senza nome: per Atlas «Scrivi il nome del cliente»');

// salvare la scheda non cambia l'app
r = P('cliente', {codice: AT, nome: 'Edilizia Morabito srl', piano: 'mensile', canone: '89', inizio: '2026-12-10', prodotto: 'baristaflow', assistente: 'si'});
check(r.ok && riga(AT)[19] === 'atlas' && riga(AT)[0] === 'Edilizia Morabito srl' && riga(AT)[17] === 'sì', 'la scheda salvata: il nome cambia, l\'app resta Atlas (con l\'assistente)');

// le richieste delle app: il codice vale solo nella sua
let j = get({codice: AT, app: 'abc123', prodotto: 'atlas'});
check(j.ok && j.cliente === 'Edilizia Morabito srl' && j.prodotto === 'atlas' && j.servizio && j.servizio.stato === 'attivo' && j.servizio.fase === 'ritardo' && Array.isArray(j.avvisi) && 'contatto' in j && j.versione >= 17,
  `Atlas: abbonamento, avvisi, contatto e versione (${JSON.stringify(j).slice(0, 160)})`);
check(!('tetto' in j) && !('lettura' in j) && !('fatture' in j) && !('chiusura' in j), 'ad Atlas niente letture con Claude né fatture');
check(j.assistente === true && j.assistenteTetto > 0 && j.assistenteRimaste === j.assistenteTetto && j.aiuto === false, 'ad Atlas l\'assistente, con il tetto del mese (dalla versione 18)');
check(j.servizio.entro === '2026-12-10' && j.servizio.sola === '2027-01-10', `ad Atlas anche il giorno della sola lettura, ${j.servizio.sola} (entro il 10 dicembre, sola lettura dopo 30 giorni)`);
check(JSON.parse(s.props.get('visto|' + AT)).v === 'abc123', 'il ponte segna quando Atlas si è fatto vivo e con quale versione');
j = get({codice: AT, app: '1'});
check(j.ok === false && j.errore === 'app' && j.app === 'Atlas' && j.prodotto === 'atlas', 'il codice di Atlas da Barista Flow (che non manda l\'app): errore «app», con il nome di quella giusta');
j = get({codice: BF, app: '1', prodotto: 'atlas'});
check(j.ok === false && j.errore === 'app' && j.app === 'Barista Flow', 'il codice di un bar da Atlas: errore «app»');
j = get({codice: BF, app: '1'});
check(j.ok && j.bar === 'Bar Centrale' && 'tetto' in j && 'assistente' in j && j.servizio.stato === 'attivo', 'Barista Flow come prima: con tetto, assistente e il resto');
j = get({codice: BF, app: '1', prodotto: 'baristaflow'});
check(j.ok && j.bar === 'Bar Centrale', 'Barista Flow anche se un giorno manda l\'app');
j = get({codice: 'AT-NONC-ESTE', prodotto: 'atlas'});
check(j.ok === false && j.errore === 'codice', 'un codice che non c\'è: errore «codice»');
j = post({codice: AT, prodotto: 'atlas', cosa: 'lotto', foto: [{tipo: 'image/jpeg', dati: 'AAAA'}]});
check(j.ok === false && j.errore === 'app', 'Claude non legge con il codice di Atlas');
j = post({codice: AT, cosa: 'assistente', messaggi: [{role: 'user', content: 'ciao'}]});
check(j.ok === false && j.errore === 'app', 'l\'assistente con il codice di Atlas ma da Barista Flow (senza l\'app): errore «app»');
// l'assistente di Atlas (dalla versione 18): le regole di Atlas davanti, le domande contate nel mese dell'impresa
j = post({codice: AT, prodotto: 'atlas', cosa: 'assistente', sistema: 'Oggi è sabato 12 dicembre 2026.', strumenti: [{name: 'giacenze', description: 'Le giacenze', input_schema: {type: 'object', properties: {}}}],
  messaggi: [{role: 'user', content: 'Quanto cemento abbiamo?'}], domanda: true});
let ch = chiamate[chiamate.length - 1];
check(j.ok && j.contenuto[0].text === 'In magazzino ci sono 40 sacchi.' && j.rimaste === j.tetto - 1, 'Atlas chiede all\'assistente: risponde, e resta una domanda in meno');
check(/assistente di Atlas/.test(ch.system[0].text) && !/Barista Flow/.test(ch.system[0].text) && ch.system[1].text.startsWith('Oggi è') && ch.tools[0].name === 'giacenze', 'a Claude le regole di Atlas, poi le istruzioni e gli strumenti dell\'app');
check(get({codice: AT, app: '1', prodotto: 'atlas'}).assistenteRimaste === j.tetto - 1, 'Atlas sa quante richieste gli restano');
j = post({codice: BF, prodotto: 'atlas', cosa: 'assistente', messaggi: [{role: 'user', content: 'ciao'}]});
check(j.ok === false && j.errore === 'app', 'il codice di un bar non usa l\'assistente da Atlas');
r = P('cliente', {codice: AT, nome: 'Edilizia Morabito srl', piano: 'mensile', canone: '89', inizio: '2026-12-10', assistente: 'no'});
j = post({codice: AT, prodotto: 'atlas', cosa: 'assistente', messaggi: [{role: 'user', content: 'ciao'}]});
let g = get({codice: AT, app: '1', prodotto: 'atlas'});
check(j.ok === false && j.errore === 'piano' && g.assistente === false && g.aiuto === true, 'senza l\'assistente nel piano: niente assistente, c\'è la chat Aiuto');
j = post({codice: AT, prodotto: 'atlas', cosa: 'assistente', modo: 'aiuto', sistema: 'Guida di Atlas', strumenti: [], messaggi: [{role: 'user', content: 'Come registro un DDT?'}], domanda: true});
ch = chiamate[chiamate.length - 1];
check(j.ok && /chat Aiuto di Atlas/.test(ch.system[0].text) && !ch.tools, 'la chat Aiuto di Atlas: le sue regole, senza strumenti');
P('cliente', {codice: AT, nome: 'Edilizia Morabito srl', piano: 'mensile', canone: '89', inizio: '2026-12-10', assistente: 'si'});

// gli avvisi per app
r = P('avviso', {testo: 'Nuova versione di Atlas', a: 'tutti', app: 'atlas'});
const AV_AT = r.id;
r = P('avviso', {testo: 'Per tutti i clienti', a: 'tutti', app: 'tutte', importante: true});
r = P('avviso', {testo: 'Solo per Edilizia Morabito', a: AT});
const AV_UNO = r.id;
r = P('avviso', {testo: 'Per i bar', a: 'tutti'});
check(r.ok, 'un avviso senza app (una console di prima) si salva per i bar');
r = P('avviso', {testo: 'x', a: 'tutti', app: 'tostapane'});
check(r.ok === false, 'un\'app che non c\'è negli avvisi si rifiuta');
const testi = c => get(c).avvisi.map(a => a.testo).sort();
check(JSON.stringify(testi({codice: AT, prodotto: 'atlas'})) === JSON.stringify(['Nuova versione di Atlas', 'Per tutti i clienti', 'Solo per Edilizia Morabito']), `Atlas vede i suoi, quelli per tutte le app e quelli per lui (${JSON.stringify(testi({codice: AT, prodotto: 'atlas'}))})`);
check(JSON.stringify(testi({codice: BF})) === JSON.stringify(['Domenica aggiorno Barista Flow', 'Per i bar', 'Per tutti i clienti']), `il bar vede quelli di Barista Flow, compreso quello di prima, e quelli per tutte (${JSON.stringify(testi({codice: BF}))})`);
st = P('stato').stato;
const av = id => st.avvisi.find(a => a.id === id);
check(av('A-VECCHIO').app === 'baristaflow' && av(AV_AT).app === 'atlas' && av(AV_UNO).app === 'atlas' && st.avvisi.some(a => a.app === 'tutte'), 'alla console ogni avviso con la sua app (a un cliente: la sua)');
check(F.sheets.Avvisi.rows.find(x => x[0] === AV_UNO)[7] === 'atlas', 'nel foglio l\'app anche per l\'avviso a un cliente');

// l'anagrafica arriva anche da Atlas, con il codice della sua app
j = post({cosa: 'anagrafica', codice: AT, prodotto: 'atlas', dati: {nome: 'Edilizia Morabito', ragione: 'Morabito Costruzioni s.r.l.', piva: '01234567890', telefono: '0966 112233', email: 'info@morabito.it', indirizzo: 'Contrada Lupia, Cittanova'}});
check(j.ok && j.riempiti.join() === 'ragione,piva,telefono,email,indirizzo' && riga(AT)[7] === 'Morabito Costruzioni s.r.l.', `Atlas manda l'anagrafica e riempie i campi vuoti (${JSON.stringify(j)})`);
j = post({cosa: 'anagrafica', codice: AT, dati: {nome: 'X'}});
check(j.ok === false && j.errore === 'app', 'l\'anagrafica con il codice di Atlas ma senza l\'app: errore «app»');

// nuovo codice: la sigla resta quella dell'app
r = P('codice', {codice: AT});
check(r.ok && /^AT-/.test(r.codice) && riga(r.codice)[19] === 'atlas', `nuovo codice per Atlas: ${r.codice}`);
const AT2 = r.codice;

// il riepilogo del mattino: con clienti di più app, l'app accanto al nome
adesso = Date.parse('2027-01-20T08:00:00+01:00');
s.props.delete('IMPOSTAZIONI');
P('impostazioni', {emailAttiva: true});
r = P('riepilogo');
const m = s.inviate[s.inviate.length - 1];
check(r.ok && /^Cosmos · /.test(m.subject) && m.name === 'Cosmos', `l'email si chiama Cosmos («${m && m.subject}»)`);
check(/Edilizia Morabito srl \(Atlas\)/.test(m.body) && /Bar Centrale \(Barista Flow\)/.test(m.body), 'accanto al nome, l\'app del cliente');
check(!/senza lettura con Claude/.test(m.body.split('\n').filter(x => /Atlas/.test(x)).join('\n')), 'per Atlas non si parla di lettura con Claude');
const ultimo = get({codice: AT2, prodotto: 'atlas'});
check(ultimo.ok && ['limitato', 'sospeso'].includes(ultimo.servizio.stato), `Atlas in ritardo da più di 10 giorni: ${ultimo.servizio.stato}`);

console.log(fails ? `\n${fails} controlli falliti` : '\nLe app nel ponte: tutto a posto');
process.exit(fails ? 1 : 0);
