// L'anagrafica dal bar nel ponte (apps-script/claude-ponte.gs, dalla versione 16), fuori da Google con il foglio finto.
// Il Barista Flow del bar manda i dati con cui si è registrato: i campi vuoti del cliente si riempiono, quelli già
// scritti nella console restano; tutto quello che è arrivato resta in «Dati dal bar» per la console («Dal bar: …»).
// Campi che non vanno lasciati fuori, niente formule nel foglio, codice sconosciuto, «Tieni il mio», bar sospeso.
const fs = require('fs'), path = require('path');
const {crea, foglioFinto} = require('./gs_sandbox');
const src = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'claude-ponte.gs'), 'utf8');

let fails = 0;
const check = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const OWNER = 'ponte.bar@gmail.com';
const F = foglioFinto();
const s = crea(src, {now: () => Date.parse('2026-12-04T21:30:00+01:00'), SpreadsheetApp: F.app, attivo: () => OWNER, email: OWNER});
const P = (a, d) => s.pannello(a, d || {});
const post = b => JSON.parse(s.doPost({postData: {contents: JSON.stringify(b)}}).t);
const riga = c => F.sheets.Bar.rows.find(r => r[1] === c);
const cliente = c => P('stato').stato.bar.find(b => b.codice === c);
const COL = {nome: 0, ragione: 7, piva: 8, referente: 9, telefono: 10, email: 11, indirizzo: 12, dalbar: 18};

// il cliente come lo scrive chi gestisce il servizio: nome, telefono ed email; il resto vuoto
let r = P('aggiungi', {nome: 'Bar Centrale', telefono: '0965 123456', email: 'info@vecchio.it'});
const C = r.codice;
r = P('aggiungi', {nome: 'Bar Aurora'});
const A = r.codice;
check(F.sheets.Bar.rows[0][18] === 'Dati dal bar' && riga(C).length >= 18, 'il foglio «Bar» ha la colonna «Dati dal bar»');

// il bar si registra: arrivano i suoi dati
const DATI = {nome: 'Bar Centrale', ragione: 'Centrale s.r.l.', piva: '012 345 678 90', referente: 'Anna Rossi', telefono: '0965123456', email: 'Bar@Centrale.it', indirizzo: 'Via Roma 1, Cittanova'};
r = post({cosa: 'anagrafica', codice: C.toLowerCase(), dati: DATI});
check(r.ok && JSON.stringify(r.riempiti) === JSON.stringify(['ragione', 'piva', 'referente', 'indirizzo']), `i campi vuoti si riempiono dai dati del bar (${JSON.stringify(r)})`);
const x = riga(C);
check(x[COL.ragione] === 'Centrale s.r.l.' && x[COL.piva] === "'01234567890" && x[COL.referente] === 'Anna Rossi' && x[COL.indirizzo] === 'Via Roma 1, Cittanova',
      'nel foglio: ragione sociale, partita IVA (come testo, senza spazi), referente e indirizzo');
check(x[COL.email] === 'info@vecchio.it' && x[COL.telefono] === "'0965 123456" && x[COL.nome] === 'Bar Centrale', 'quelli già scritti nella console restano come sono (email, telefono, nome)');
let b = cliente(C);
check(b.dalBar && b.dalBar.dati.email === 'bar@centrale.it' && b.dalBar.dati.telefono === '0965123456' && b.dalBar.dati.piva === '01234567890' && /^2026-12-04T20:30:00/.test(b.dalBar.il),
      `alla console arriva tutto quello che ha mandato il bar, con quando (${JSON.stringify(b.dalBar)})`);
check(b.ragione === 'Centrale s.r.l.' && b.piva === '01234567890' && b.email === 'info@vecchio.it', 'e la scheda del cliente con i campi riempiti');

// «Tieni il mio»: quel dato del bar si mette da parte; un dato nuovo del bar si ripropone
r = P('tieni-dal-bar', {codice: C, campo: 'email'});
check(r.ok && cliente(C).dalBar.tieni.email === 'bar@centrale.it', '«Tieni il mio»: l’email del bar resta da parte');
r = P('tieni-dal-bar', {codice: C, campo: 'note'});
check(!r.ok && /non arriva dal bar/.test(r.messaggio), 'un campo che non arriva dal bar non si tiene');
r = post({cosa: 'anagrafica', codice: C, dati: {...DATI, email: 'nuova@centrale.it'}});
b = cliente(C);
check(r.ok && r.riempiti.length === 0 && b.dalBar.dati.email === 'nuova@centrale.it' && b.dalBar.tieni.email === 'bar@centrale.it' && b.email === 'info@vecchio.it',
      'il bar cambia l’email: arriva quella nuova (da proporre), quella tenuta resta da parte, la console non cambia');

// la console salva la scheda: i dati del bar restano
r = P('cliente', {codice: C, nome: 'Bar Centrale', note: 'buon cliente', ragione: b.ragione, piva: b.piva, referente: b.referente, telefono: b.telefono, email: b.email, indirizzo: b.indirizzo});
check(r.ok && cliente(C).dalBar && cliente(C).dalBar.dati.email === 'nuova@centrale.it' && cliente(C).note === 'buon cliente', 'salvando la scheda nella console, i dati del bar restano');
// «Usa» nella console è un salvataggio normale con il dato del bar
r = P('cliente', {codice: C, nome: 'Bar Centrale', note: 'buon cliente', ragione: b.ragione, piva: b.piva, referente: b.referente, telefono: b.telefono, email: cliente(C).dalBar.dati.email, indirizzo: b.indirizzo});
check(r.ok && cliente(C).email === 'nuova@centrale.it', '«Usa»: l’email del bar va nella scheda');

// campi che non vanno: restano fuori, il resto si prende; niente formule nel foglio
r = post({cosa: 'anagrafica', codice: A, dati: {nome: 'Bar Aurora', ragione: '=HYPERLINK("http://x.it","clic")', piva: 'IT 01', telefono: 'chiamami', email: 'non-una-email', referente: '+39 Luca', indirizzo: 'Corso Italia 3'}});
const y = riga(A);
check(r.ok && y[COL.ragione] === '\'=HYPERLINK("http://x.it","clic")' && y[COL.referente] === "'+39 Luca", 'un testo che comincia con = o + entra come testo, non come formula');
check(y[COL.piva] === '' && y[COL.telefono] === '' && y[COL.email] === '' && y[COL.indirizzo] === 'Corso Italia 3' && cliente(A).dalBar.dati.telefono === '',
      'partita IVA, telefono ed email che non vanno restano fuori; l’indirizzo sì');

// richieste che non vanno
check(post({cosa: 'anagrafica', codice: 'BF-NONE-XIST', dati: DATI}).errore === 'codice', 'codice sconosciuto: errore «codice»');
check(post({cosa: 'anagrafica', codice: '??', dati: DATI}).errore === 'codice', 'codice non valido: errore «codice»');
check(post({cosa: 'anagrafica', codice: C}).errore === 'richiesta', 'senza dati: errore «richiesta»');
check(post({cosa: 'anagrafica', codice: C, dati: {nome: 'x'.repeat(6000)}}).errore === 'richiesta', 'dati troppo lunghi: errore «richiesta»');

// un bar sospeso i suoi dati li manda lo stesso: non costano niente
P('servizio', {codice: A, modo: 'sospeso'});
r = post({cosa: 'anagrafica', codice: A, dati: {nome: 'Bar Aurora', email: 'aurora@bar.it'}});
check(r.ok && cliente(A).email === 'aurora@bar.it', 'anche da sospeso: l’email vuota si riempie');

// una cella «Dati dal bar» rovinata a mano nel foglio: niente dati del bar, la scheda si apre lo stesso
riga(A)[COL.dalbar] = '{non json';
check(cliente(A).dalBar === null && cliente(A).nome === 'Bar Aurora', 'una cella rovinata a mano: la scheda c’è, senza dati del bar');

console.log(fails ? `\n${fails} controlli falliti` : '\nAnagrafica dal bar: tutto a posto');
process.exit(fails ? 1 : 0);
