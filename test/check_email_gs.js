// L'email di attivazione (apps-script/claude-ponte.gs, dalla versione 19), fuori da Google con il foglio finto.
// Dalla scheda del cliente la console chiede al ponte di mandare codice e indirizzo: il ponte li manda solo all'email del
// foglio «Bar» (se mancava, arriva dalla console e finisce prima nel foglio), a nome di Cosmos Technology, con il link
// dell'app e dove si scrivono; segna a chi e quando. Un codice nuovo cancella il segno: l'email di prima ha quello vecchio.
const fs = require('fs'), path = require('path');
const {crea, foglioFinto} = require('./gs_sandbox');
const src = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'claude-ponte.gs'), 'utf8');

let fails = 0;
const check = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const OWNER = 'cosmos.servizio@gmail.com';
const F = foglioFinto();
let adesso = Date.parse('2026-12-14T09:12:00+01:00');
const s = crea(src, {now: () => adesso, SpreadsheetApp: F.app, attivo: () => OWNER, email: OWNER});
const P = (a, d) => s.pannello(a, d || {});
const riga = c => F.sheets.Bar.rows.find(r => r[1] === c);
const cl = c => P('stato').stato.bar.find(b => b.codice === c);
const IND = 'https://script.google.com/macros/s/AKfycbPROVA0123456789abcdefghij/exec';

// senza l'indirizzo del servizio l'email non avrebbe senso
let r = P('aggiungi', {nome: 'Edil Sud', prodotto: 'atlas', referente: 'Mario Rossi', email: 'Info@EdilSud.it', piano: 'mensile', canone: '89', inizio: '2026-12-14'});
const AT = r.codice;
r = P('email-attivazione', {codice: AT});
check(r.ok === false && /indirizzo del servizio/.test(r.messaggio) && s.inviate.length === 0, 'senza l’indirizzo del servizio non parte niente');
P('impostazioni', {indirizzo: IND, contatto: 'Lorenzo, 333 1234567'});

// Atlas: all'email dell'impresa, con referente, link dell'app e dove si scrive
r = P('email-attivazione', {codice: AT});
let m = s.inviate[0] || {};
check(r.ok && r.a === 'info@edilsud.it' && s.inviate.length === 1 && m.to === 'info@edilsud.it', `parte una email sola, all’email del foglio (${m.to})`);
check(m.name === 'Cosmos Technology' && m.subject === 'Atlas · Attivazione del servizio', `a nome di Cosmos Technology, oggetto «${m.subject}»`);
check(m.htmlBody.includes('href="https://blfrlrnz.github.io/Atlas/"') && m.htmlBody.includes('>Apri Atlas</a>'), 'il pulsante «Apri Atlas» porta all’app');
check(m.htmlBody.includes(IND) && m.htmlBody.includes(AT) && m.htmlBody.includes('Codice dell’impresa') && m.htmlBody.includes('Impostazioni → Servizio → Attiva il servizio'),
  'nell’email indirizzo, codice dell’impresa e dove si scrivono');
check(m.htmlBody.includes('Buongiorno Mario Rossi,<br>ecco i dati per attivare il servizio di Atlas per Edil Sud.') && m.htmlBody.includes('Per qualsiasi cosa: Lorenzo, 333 1234567'),
  'saluta il referente, dice per quale impresa, e dà il contatto delle impostazioni');
check(m.htmlBody.includes('Il codice vale solo per la tua impresa: non condividerlo.') && m.htmlBody.includes('schermata Home, aprilo da lì'), 'ricorda di non condividere il codice e di aprire l’app dalla schermata Home');
const righe = m.body.split('\n');
check(righe[0] === 'Buongiorno Mario Rossi,' && righe.includes('L’app: https://blfrlrnz.github.io/Atlas/') && righe.includes(IND) && righe.includes('Codice dell’impresa:') && righe.includes(AT) && righe[righe.length - 1] === 'Cosmos Technology',
  'c’è anche il testo semplice, per chi non vede l’HTML');
let b = cl(AT);
check(b.mail && b.mail.a === 'info@edilsud.it' && b.mail.t === adesso && r.stato && r.stato.bar.find(x => x.codice === AT).mail.t === adesso, 'la console sa a chi e quando è partita');

// Barista Flow, senza email: la console la manda insieme, il ponte la scrive nel foglio e poi manda
r = P('aggiungi', {nome: 'Bar <Centrale> & co', piano: 'mensile', canone: '39', inizio: '2026-12-14'});
const BF = r.codice;
r = P('email-attivazione', {codice: BF});
check(r.ok === false && /Manca l’email/.test(r.messaggio) && s.inviate.length === 1 && !cl(BF).mail, 'senza email del cliente: lo dice, e non parte niente');
r = P('email-attivazione', {codice: BF, email: 'non-una-email'});
check(r.ok === false && /non sembra giusta/.test(r.messaggio) && riga(BF)[11] === '', 'un’email sbagliata non si salva e non parte');
r = P('email-attivazione', {codice: BF, email: '  Bar@Centrale.it '});
m = s.inviate[1] || {};
check(r.ok && riga(BF)[11] === 'bar@centrale.it' && r.stato.bar.find(x => x.codice === BF).email === 'bar@centrale.it' && m.to === 'bar@centrale.it', 'l’email che mancava va nel foglio, e lì parte');
check(m.subject === 'Barista Flow · Attivazione del servizio' && m.htmlBody.includes('href="https://blfrlrnz.github.io/BaristaFlow/"') && m.htmlBody.includes('Impostazioni → Servizio e collegamenti → Attiva il servizio') && m.htmlBody.includes('Codice del bar'),
  'Barista Flow: il suo link, il suo percorso, «Codice del bar»');
check(m.htmlBody.includes('Buongiorno,<br>') && m.htmlBody.includes('per Bar &lt;Centrale&gt; &amp; co.') && !m.htmlBody.includes('<Centrale>') && m.body.includes('per Bar <Centrale> & co.'),
  'senza referente «Buongiorno,»; il nome nell’HTML non diventa codice, nel testo resta com’è');

// quando Google non la manda
s.quotaMail = 0;
r = P('email-attivazione', {codice: AT});
check(r.ok === false && /Per oggi Google/.test(r.messaggio) && s.inviate.length === 2, 'finite le email del giorno: lo dice e non prova');
s.quotaMail = 100; s.mailErrore = 'Service invoked too many times for one day: email.';
adesso += 60000;
r = P('email-attivazione', {codice: AT});
check(r.ok === false && /^Google non ha mandato l’email: Service invoked/.test(r.messaggio) && cl(AT).mail.t === adesso - 60000, 'se Google la rifiuta: il motivo, e il segno resta quello dell’ultima partita');
r = P('aggiungi', {nome: 'Ferro e Legno', prodotto: 'atlas'});
const AT2 = r.codice;
r = P('email-attivazione', {codice: AT2, email: 'ufficio@ferroelegno.it'});
check(r.ok === false && r.stato && r.stato.bar.find(x => x.codice === AT2).email === 'ufficio@ferroelegno.it' && riga(AT2)[11] === 'ufficio@ferroelegno.it',
  'anche se non parte, l’email scritta resta nel foglio e la console la vede');
s.mailErrore = '';

// codici sbagliati, codice nuovo, cliente eliminato
r = P('email-attivazione', {codice: 'AT-NONC-ESTE'});
check(r.ok === false && /non c’è più/.test(r.messaggio), 'un cliente che non c’è: lo dice');
r = P('codice', {codice: AT});
const AT3 = r.codice;
check(r.ok && !cl(AT3).mail && s.props.get('mail|' + AT) == null && s.props.get('mail|' + AT3) == null, 'con il codice nuovo il segno sparisce: l’email partita ha quello vecchio');
r = P('email-attivazione', {codice: AT3});
check(r.ok && s.inviate[2].htmlBody.includes(AT3) && !s.inviate[2].htmlBody.includes(AT) && cl(AT3).mail, 'si rimanda con il codice nuovo');
P('elimina', {codice: AT3});
check(s.props.get('mail|' + AT3) == null, 'eliminando il cliente il segno se ne va');

// la console dal telefono passa dalla stessa azione; il pannello resta del proprietario
let rifiuto = '';
try { s.pannello.call(null, 'email-attivazione', {codice: BF}); } catch (e) { rifiuto = e.message; }
check(!rifiuto, 'il proprietario la manda dal pannello');
const altro = crea(src, {now: () => adesso, SpreadsheetApp: F.app, attivo: () => 'qualcuno@gmail.com', email: OWNER});
try { altro.pannello('email-attivazione', {codice: BF}); rifiuto = ''; } catch (e) { rifiuto = e.message; }
check(/proprietario|account Google/.test(rifiuto) && altro.inviate.length === 0, 'chi non è il proprietario non manda niente');
const vecchia = JSON.parse(altro.doPost({postData: {contents: JSON.stringify({cosa: 'pannello', disp: 'x', chiave: 'y', azione: 'email-attivazione', dati: {codice: BF}})}}).t);
check(vecchia.ok === false && altro.inviate.length === 0, 'dall’app senza un dispositivo collegato: niente');

console.log(fails ? `\n${fails} controlli falliti` : '\nTutto a posto.');
process.exit(fails ? 1 : 0);
