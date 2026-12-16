/* ---------- l'assistente di Cosmos (dal ponte 20) ----------
   Il titolare chiede e gestisce tutto parlando o scrivendo: chi è da seguire, quanto ha incassato, i dati di un cliente;
   e prepara le modifiche (clienti, servizio, pagamenti, interventi, avvisi, email di attivazione, codici, impostazioni,
   ponte, dispositivi). Ogni modifica è un riepilogo nella chat: si conferma con un tocco o dicendo «sì», e solo allora
   la console la fa, con le stesse azioni del pannello. Togliere, eliminare, cambiare codice e scollegare vogliono il
   tocco sul tasto rosso. Claude risponde passando dal ponte (azione «assistente»), con la chiave del ponte: la console
   manda le istruzioni, gli strumenti e la conversazione, ed esegue gli strumenti sui dati che ha già (lo stato del
   pannello). La chiave API e l'indirizzo del servizio restano fuori: si cambiano dalle impostazioni.
   Questo file entra nella pagina prima dello script della console: qui solo funzioni e costanti sue; quello che usa
   della console (ST, run, render, abb, euro…) lo trova quando le funzioni girano. */
const AS = {msg: [], vista: [], prop: [], note: [], busy: false, uso: null};
const AS_GIRI = 10, PONTE_ASS = 20;
const AS_PENSIERI = new Set(['thinking', 'redacted_thinking']);
const assPonteOk = () => !!ST && (+ST.versione || 0) >= PONTE_ASS;
const assChiaveOk = () => !!ST && !!(ST.chiave && ST.chiave.impostata);
// i nomi senza accenti, maiuscole e segni: «Caffè Roma» si trova anche scrivendo «caffe roma»
const normA = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9@.+]+/g, ' ').trim();
const lsA = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* solo per ora */ } }};

/* --- le istruzioni della console: oggi, le app, come funzionano gli abbonamenti, come si lavora --- */
function assSistema() {
  const c = ST.imp, g = new Date(ST.oggi + 'T12:00:00').toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});
  const dopo = (n, cosa) => +n > 0 ? `${cosa} dopo ${n} giorni di ritardo` : `mai ${cosa} da solo`;
  return [
    `Oggi è ${g} (${ST.oggi}). La console è collegata al ponte dell’account Google ${ST.account}, versione ${ST.versione}.`,
    'Le app: Hestia, per i bar (codici BF-…), e Atlas, per le imprese edili (codici AT-…). Ogni cliente ha la sua app e il suo codice vale solo lì. Per attivare l’app il cliente scrive l’indirizzo del servizio e il suo codice; con l’email di attivazione li riceve, con il link dell’app.',
    `L’abbonamento: piano mensile, trimestrale, semestrale o annuale, con il canone; si paga in anticipo, e ogni pagamento registrato copre il cliente fino a una data. Fasi: in regola; in scadenza (promemoria ${+c.preavviso > 0 ? c.preavviso + ' giorni prima' : 'spento'}); in ritardo; limitato (${dopo(c.limitaDopo, 'limitato')}: in Hestia niente lettura con Claude, in Atlas l’avviso rosso); sospeso (${dopo(c.sospendiDopo, 'in sola lettura')}: l’app in sola lettura, i dati restano). Il servizio si può fissare a mano (attivo, limitato o sospeso); «automatico» segue l’abbonamento. «Da seguire»: in scadenza, in ritardo, limitato o sospeso. Con l’assistente nel piano il cliente ha l’assistente nella sua app; senza, la chat Aiuto.`,
    'Gli importi in euro si scrivono all’italiana (39,90 €); i costi di Claude sono in dollari. Le date per esteso (14 dicembre 2026); negli strumenti AAAA-MM-GG.',
    'Come lavori: trova i clienti con cerca_clienti o cliente (nome, parte del nome o codice); se ne corrispondono più di uno, chiedi quale. Gli strumenti che cambiano qualcosa preparano un riepilogo che il titolare vede nella chat e conferma: non ripeterlo, di’ in una frase cosa hai preparato e chiudi con «Confermi?». Prepara solo quello che chiede, e se manca un dato che non puoi ricavare (l’importo di un intervento, il testo di un avviso, a chi va) chiedilo prima. Per un pagamento senza importo né periodo la console propone il canone e il periodo che copre, come la scheda del cliente. Dopo le conferme la console ti scrive [Console] con l’esito. Per mostrare una schermata usa apri.',
  ].join('\n\n');
}

/* --- gli strumenti: prima quelli che leggono, poi quelli che preparano una modifica --- */
const aT = d => ({type: 'string', description: d}), aN = d => ({type: 'number', description: d}), aB = d => ({type: 'boolean', description: d});
const aD = d => ({type: 'string', description: `${d}: data AAAA-MM-GG`});
const aE = (valori, d) => ({type: 'string', enum: valori, ...(d ? {description: d} : {})});
const A_CLIENTE = aT('Il cliente: il nome, una parte del nome o il codice (BF-… o AT-…)');
const A_APP = aE(['baristaflow', 'atlas'], 'baristaflow: Hestia (i bar); atlas: Atlas (le imprese edili)');
const A_PIANO = aE(['mensile', 'trimestrale', 'semestrale', 'annuale', 'nessuno'], 'nessuno: senza abbonamento');
const aS = (name, description, properties = {}, required = []) => ({name, description, input_schema: {type: 'object', properties, required}});
const A_ANAG = {email: aT('Email'), telefono: aT('Telefono'), referente: aT('Referente'), ragione_sociale: aT('Ragione sociale'), partita_iva: aT('Partita IVA o codice fiscale'), indirizzo: aT('Indirizzo'), note: aT('Note')};
const ASS_STRUMENTI = [
  aS('riepilogo', 'La situazione di oggi: clienti per app, chi è da seguire e perché, canoni e incassi del mese, interventi da fatturare, avvisi in corso, uso e costo di Claude nel mese, stato del ponte, problemi da sistemare.'),
  aS('cerca_clienti', 'Cerca i clienti per testo (nome, codice, ragione sociale, email, telefono, referente), app e stato dell’abbonamento. Senza filtri li elenca tutti.', {
    testo: aT('Testo da cercare'), app: A_APP, stato: aE(['tutti', 'da_seguire', 'in_regola', 'in_scadenza', 'in_ritardo', 'limitati', 'sospesi', 'senza_abbonamento', 'in_prova']),
    assistente: aB('true: solo i clienti con l’assistente nel piano; false: solo quelli senza')}),
  aS('cliente', 'Tutto di un cliente: anagrafica, abbonamento e scadenze, servizio, piano, il prossimo pagamento proposto, pagamenti, interventi, avvisi per lui, uso di Claude nel mese, ultimo collegamento della sua app, email di attivazione.', {cliente: A_CLIENTE}, ['cliente']),
  aS('pagamenti', 'I pagamenti registrati, dal più recente, con il totale: di un cliente e/o in un periodo. Ogni pagamento ha il suo id.', {cliente: A_CLIENTE, dal: aD('Dal'), al: aD('Al')}),
  aS('incassi', 'Incassi mese per mese di un anno, per app, con i canoni attesi al mese e il costo di Claude di ogni mese.', {anno: aN('L’anno, per esempio 2026; di partenza quello in corso')}),
  aS('interventi', 'Gli interventi (manutenzioni, installazioni, servizi extra), con il totale da fatturare. Ognuno ha il suo id.', {cliente: A_CLIENTE, stato: aE(['da fatturare', 'fatturato', 'pagato'])}),
  aS('avvisi', 'Gli avvisi nelle app dei clienti: in corso, in programma, finiti. Ognuno ha il suo id.', {quali: aE(['in_corso', 'in_programma', 'finiti', 'tutti'])}),
  aS('uso_claude', 'Claude questo mese: foto lette, domande agli assistenti e alla chat Aiuto, fatture controllate, costi; i clienti che lo usano di più; gli ultimi errori. Con un cliente: solo il suo.', {cliente: A_CLIENTE}),
  aS('impostazioni', 'Le impostazioni: regole degli abbonamenti, contatto, riepilogo per email, modello e limiti di Claude, prezzi e cambio, ponte (versione, aggiornamenti), dispositivi con l’app della console.'),
  aS('nuovo_cliente', 'Prepara un cliente nuovo, da confermare. Senza piano né canone è senza abbonamento.', {nome: aT('Nome del bar o dell’impresa'), app: A_APP, ...A_ANAG,
    piano: A_PIANO, canone: aN('Il canone in euro per ogni periodo del piano'), inizio: aD('Inizio dell’abbonamento (di partenza oggi)'), gratis_fino_al: aD('Prova gratuita fino al'),
    assistente: aB('Con l’assistente nel piano')}, ['nome', 'app']),
  aS('modifica_cliente', 'Prepara la modifica di un cliente, da confermare: solo i campi da cambiare.', {cliente: A_CLIENTE, nome: aT('Il nome nuovo'), ...A_ANAG, piano: A_PIANO,
    canone: aN('Euro per periodo'), inizio: aD('Inizio dell’abbonamento'), gratis_fino_al: aD('Prova gratuita fino al'), assistente: aB('Con l’assistente nel piano'),
    foto_al_mese: aN('Solo per i bar: foto al mese con Claude (0: quelle predefinite)')}, ['cliente']),
  aS('cambia_servizio', 'Prepara il servizio di un cliente scelto a mano, da confermare: automatico (segue l’abbonamento), attivo, limitato o sospeso.', {cliente: A_CLIENTE,
    modo: aE(['automatico', 'attivo', 'limitato', 'sospeso'])}, ['cliente', 'modo']),
  aS('registra_pagamento', 'Prepara un pagamento ricevuto, da confermare. Senza importo né copre_fino_al la console propone il canone e il periodo che copre.', {cliente: A_CLIENTE,
    importo: aN('Euro'), data: aD('Il giorno del pagamento (di partenza oggi)'), metodo: aE(['bonifico', 'contanti', 'carta', 'altro']), copre_fino_al: aD('Fino a quando copre il cliente'), note: aT('Note')}, ['cliente']),
  aS('togli_pagamento', 'Prepara la rimozione di un pagamento registrato per errore (l’id da pagamenti o cliente), da confermare.', {id: aT('L’id del pagamento')}, ['id']),
  aS('salva_intervento', 'Prepara un intervento da fatturare, nuovo o la modifica di uno (con id), da confermare.', {cliente: A_CLIENTE, descrizione: aT('Che cosa'), importo: aN('Euro'),
    data: aD('Il giorno (di partenza oggi)'), stato: aE(['da fatturare', 'fatturato', 'pagato']), note: aT('Note'), id: aT('Solo per modificarne uno: il suo id')}, ['cliente', 'descrizione']),
  aS('togli_intervento', 'Prepara la rimozione di un intervento, da confermare.', {id: aT('L’id dell’intervento')}, ['id']),
  aS('salva_avviso', 'Prepara un avviso nelle app dei clienti, nuovo o la modifica di uno (con id), da confermare. a: «tutti» o un cliente.', {testo: aT('Il testo: al massimo 280 caratteri'),
    a: aT('«tutti», oppure il cliente (nome o codice)'), app: aE(['baristaflow', 'atlas', 'tutte'], 'Con a «tutti»: i clienti di quale app (di partenza tutte)'),
    dal: aD('Da quando si vede (di partenza oggi)'), al: aD('Fino a quando (facoltativo)'), importante: aB('In rosso, in evidenza'), id: aT('Solo per modificarne uno: il suo id')}, ['testo', 'a']),
  aS('togli_avviso', 'Prepara la rimozione di un avviso, da confermare.', {id: aT('L’id dell’avviso')}, ['id']),
  aS('manda_email_attivazione', 'Prepara l’email al cliente con codice, indirizzo del servizio e link della sua app, da confermare. Se il cliente non ha un’email, passala: finisce nella sua anagrafica.', {cliente: A_CLIENTE, email: aT('Solo se il cliente non ne ha una')}, ['cliente']),
  aS('nuovo_codice', 'Prepara un codice nuovo per un cliente, da confermare: quello di prima smette subito di valere e il nuovo va mandato al cliente.', {cliente: A_CLIENTE}, ['cliente']),
  aS('elimina_cliente', 'Prepara l’eliminazione di un cliente, da confermare: sparisce dal foglio e il suo codice smette di valere; pagamenti, interventi e letture restano.', {cliente: A_CLIENTE}, ['cliente']),
  aS('cambia_impostazioni', 'Prepara la modifica delle impostazioni, da confermare: solo i campi da cambiare.', {promemoria_giorni: aN('Giorni prima della scadenza in cui il cliente vede il promemoria'),
    limita_dopo_giorni: aN('Giorni di ritardo dopo i quali il servizio si limita da solo (0: mai)'), sola_lettura_dopo_giorni: aN('Giorni di ritardo dopo i quali l’app va in sola lettura (0: mai)'),
    contatto: aT('Il contatto che i clienti vedono'), riepilogo_attivo: aB('Il riepilogo per email ogni mattina'), riepilogo_ora: aN('L’ora del riepilogo, da 0 a 23'),
    riepilogo_a: aT('A quale email va il riepilogo'), riepilogo_sempre: aB('Anche quando è tutto in regola'), modello: aT('Il modello di Claude, per esempio claude-haiku-5-5'),
    impegno: aE(['low', 'medium', 'high'], 'Basso, medio o alto'), foto_al_mese: aN('Foto al mese per bar, di partenza'), richieste_assistente_al_mese: aN('Richieste all’assistente al mese per cliente (0: spento)'),
    domande_aiuto_al_mese: aN('Domande alla chat Aiuto al mese per cliente (0: spenta)'), prezzo_entrata: aN('Dollari per milione di token in entrata'), prezzo_uscita: aN('Dollari per milione di token in uscita'),
    margine_sicurezza: aN('Percentuale in più sul costo stimato'), cambio: aN('Euro per un dollaro')}),
  aS('aggiorna_ponte', 'Prepara l’aggiornamento del ponte all’ultima versione su GitHub, da confermare.'),
  aS('scollega_dispositivo', 'Prepara lo scollegamento di un dispositivo con l’app della console, da confermare.', {dispositivo: aT('Il nome o l’id del dispositivo')}, ['dispositivo']),
  aS('manda_prova_riepilogo', 'Prepara l’invio subito del riepilogo del mattino al titolare, per prova, da confermare.'),
  aS('apri', 'Mostra una schermata della console: la scheda di un cliente, una sezione, o una parte delle impostazioni.', {schermata: aE(['cliente', 'app', 'clienti', 'incassi', 'claude', 'avvisi', 'impostazioni']),
    cliente: A_CLIENTE, scheda: aE(['abbonamento', 'interventi', 'cliente', 'claude'], 'La scheda del cliente da aprire'), app: A_APP,
    sezione: aE(['ponte', 'abbonamenti', 'claude', 'email', 'telefono', 'aspetto', 'sviluppo'], 'La sezione delle impostazioni (sviluppo: il codice sviluppatore per provare l’assistente di Atlas)')}, ['schermata']),
];

/* --- trovare clienti, pagamenti, interventi, avvisi e dispositivi come li dice il titolare --- */
function trovaCliente(testo) {
  const t = normA(testo), c = String(testo == null ? '' : testo).trim().toUpperCase();
  if (!t) return {no: 'manca'};
  const per = ST.bar.find(b => b.codice === c);
  if (per) return {b: per};
  const n = b => normA(b.nome), r = b => normA(b.ragione);
  let xs = ST.bar.filter(b => n(b) === t || r(b) === t);
  if (!xs.length) xs = ST.bar.filter(b => n(b).startsWith(t) || r(b).startsWith(t));
  if (!xs.length) xs = ST.bar.filter(b => n(b).includes(t) || r(b).includes(t));
  if (!xs.length) { const p = t.split(' ').filter(w => w.length > 2); if (p.length) xs = ST.bar.filter(b => p.every(w => n(b).includes(w) || r(b).includes(w))); }
  if (xs.length === 1) return {b: xs[0]};
  return xs.length ? {no: 'ambiguo', tra: xs.slice(0, 8).map(b => `${b.nome} (${b.codice}, ${appB(b).nome})`)} : {no: 'nessuno'};
}
const clienteNo = (r, testo) => ({errore: r.no === 'ambiguo' ? `Più clienti corrispondono a «${testo}»: ${r.tra.join('; ')}. Chiedi quale.` : r.no === 'manca' ? 'Manca il cliente.' : `Nessun cliente corrisponde a «${testo}».`});
const nomeCliente = cod => { const b = ST.bar.find(x => x.codice === cod); return b ? b.nome : ''; };
const sommaDi = (xs, k) => xs.reduce((t, x) => t + (+x[k] || 0), 0);
const dataSi = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';

/* --- quello che legge Claude: un cliente in breve, o tutto --- */
function recCliente(b, tutto) {
  const s = abb(b), a = b.abb, A = appB(b);
  const r = {codice: b.codice, nome: b.nome, app: A.nome, stato: s.t, dettaglio: s.righe.join(' '),
    piano: b.piano ? `${PIANI[b.piano][0]}, ${euro(b.canone)}` : 'senza abbonamento', assistente: !!b.assistente && conAss(b.prodotto)};
  if (s.seguire) r.da_seguire = true;
  if (a.coperto) r.coperto_fino_al = a.coperto;
  if (a.entro && s.seguire) r.da_pagare_entro = a.entro;
  if (a.modo !== 'automatico') r.servizio_a_mano = a.modo;
  if (a.gratis && b.prova) r.in_prova_fino_al = b.prova;
  if (!tutto) return r;
  Object.assign(r, {ragione_sociale: b.ragione, partita_iva: b.piva, referente: b.referente, telefono: b.telefono, email: b.email, indirizzo: b.indirizzo, note: b.note,
    inizio: b.inizio, gratis_fino_al: b.prova});
  for (const k of Object.keys(r)) if (r[k] === '' || r[k] == null) delete r[k];
  if (b.prossimo) r.prossimo_pagamento_proposto = {importo: euro(b.prossimo.importo), copre_fino_al: b.prossimo.fino};
  r.app_del_cliente = b.visto && b.visto.t ? `collegata ${quando(b.visto.t)}${b.visto.v ? `, versione ${b.visto.v}` : ''}` : 'non si è ancora collegata';
  if (b.mail) r.email_di_attivazione = `mandata a ${b.mail.a} ${quando(b.mail.t)}`;
  const u = {};
  if (A.k === 'baristaflow') u.foto = `${b.usate || 0} di ${b.tetto || ST.imp.tetto}`;
  if (b.aiuto && b.aiuto.n) u[b.assistente ? 'richieste_assistente' : 'domande_aiuto'] = b.aiuto.n;
  if (b.fatture && b.fatture.n) u.fatture_controllate = b.fatture.n;
  u.costo = dollari((+b.costo || 0) + ((b.aiuto && b.aiuto.costo) || 0) + ((b.fatture && b.fatture.costo) || 0));
  r.claude_questo_mese = u;
  r.pagamenti = ST.pagamenti.filter(p => p.codice === b.codice).sort((x, y) => y.data.localeCompare(x.data)).slice(0, 8)
    .map(p => ({id: p.id, data: p.data, importo: euro(p.importo), metodo: p.metodo, copre_fino_al: p.fino, ...(p.note ? {note: p.note} : {})}));
  r.interventi = ST.interventi.filter(x => x.codice === b.codice).map(x => ({id: x.id, data: x.data, descrizione: x.descrizione, importo: euro(x.importo), stato: x.stato}));
  r.avvisi_per_lui = ST.avvisi.filter(x => x.a === b.codice).map(x => ({id: x.id, testo: x.testo, dal: x.dal, al: x.al || ''}));
  return r;
}
function assProblemi() {
  const r = [], ag = ST.aggiornamento;
  if (!ST.chiave.impostata) r.push('Manca la chiave API di Claude.');
  if (!ST.imp.indirizzo) r.push('Manca l’indirizzo del servizio: senza, i clienti non possono attivare le app.');
  if (ag && ag.rotto) r.push(`L’aggiornamento del ponte alla versione ${ag.v} non è partito: risponde la ${ST.versione}.`);
  const g = [...ST.letture, ...(ST.domande || []), ...(ST.fatture || [])].sort((x, y) => y.t - x.t)[0];
  if (g && /^crediti\b/.test(g.esito)) r.push('I crediti di Claude sono finiti: le letture dei bar si fermano.');
  if (g && /^chiave_api\b/.test(g.esito)) r.push('Claude rifiuta la chiave API.');
  return r;
}

/* --- gli strumenti: leggono (dati per Claude) o preparano un riepilogo (proposta) --- */
function proposta(v, p) {
  const i = AS.prop.push(Object.assign({stato: 'attesa', msg: ''}, p)) - 1;
  v.prop.push(i);
  return {preparato: `${p.titolo}: la console mostra il riepilogo, il titolare conferma${p.pericolo ? ' con il tasto rosso' : ''}.`, riepilogo: p.righe.map(([k, x]) => `${k}: ${x}`).join('; ')};
}
const vede = v => x => (v.righe.includes(x) ? 0 : v.righe.push(x));
const SI_NO = x => x ? 'sì' : 'no';
const ASS_FARE = {
  riepilogo: () => {
    const tot = ST.mesi.find(m => m.mese === ST.mese) || {}, inc = ST.pagamenti.filter(p => p.data.slice(0, 7) === ST.mese), daF = ST.interventi.filter(x => x.stato === 'da fatturare');
    return {oggi: ST.oggi,
      app: chiaviApp().map(k => { const cl = ST.bar.filter(b => diApp(b, k)); return {app: appDi(k).nome, clienti: cl.length, canoni_al_mese: euro(cl.reduce((t, b) => t + mensile(b), 0))}; }),
      da_seguire: daSeguire().map(b => ({nome: b.nome, codice: b.codice, app: appB(b).nome, stato: abb(b).t, dettaglio: abb(b).righe.join(' ')})),
      incassato_questo_mese: euro(sommaDi(inc, 'importo')), pagamenti_questo_mese: inc.length,
      interventi_da_fatturare: {quanti: daF.length, totale: euro(sommaDi(daF, 'importo'))},
      avvisi_in_corso: ST.avvisi.filter(a => a.dal <= ST.oggi && (!a.al || a.al >= ST.oggi)).length,
      claude_questo_mese: {foto: tot.foto || 0, domande: tot.domande || 0, fatture: tot.fatture || 0, costo_clienti: dollari(tot.costo || 0), assistente_console: dollari((ST.console && ST.console.costo) || 0), codice_sviluppatore: dollari((ST.sviluppo && ST.sviluppo.uso && ST.sviluppo.uso.costo) || 0)},
      ponte: {versione: ST.versione, da_aggiornare: ULTIMO > (+ST.versione || 0) ? `c’è la ${ULTIMO}` : false}, problemi: assProblemi()};
  },
  cerca_clienti: (x, v) => {
    const t = normA(x.testo), st = x.stato || 'tutti', fase = b => b.abb.fase;
    let xs = ST.bar.filter(b => (!x.app || diApp(b, x.app)) && (x.assistente == null || !!b.assistente === !!x.assistente));
    if (t) xs = xs.filter(b => [b.nome, b.codice, b.ragione, b.email, b.telefono, b.referente, b.piva, b.indirizzo, b.note].some(s => normA(s).includes(t)));
    const F = {da_seguire: b => abb(b).seguire, in_regola: b => fase(b) === 'regola', in_scadenza: b => fase(b) === 'scadenza', in_ritardo: b => fase(b) === 'ritardo',
      limitati: b => b.abb.stato === 'limitato', sospesi: b => b.abb.stato === 'sospeso', senza_abbonamento: b => fase(b) === 'libero', in_prova: b => !!b.abb.gratis};
    if (F[st]) xs = xs.filter(F[st]);
    xs.sort((a, b) => a.nome.localeCompare(b.nome, 'it', {sensitivity: 'base'}));
    xs.slice(0, 30).forEach(b => vede(v)(b.codice));
    return {quanti: xs.length, clienti: xs.slice(0, 40).map(b => recCliente(b)), ...(xs.length > 40 ? {e_altri: xs.length - 40} : {})};
  },
  cliente: x => { const t = trovaCliente(x.cliente); return t.no ? clienteNo(t, x.cliente) : recCliente(t.b, true); },
  pagamenti: x => {
    let ps = ST.pagamenti.slice();
    if (x.cliente) { const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente); ps = ps.filter(p => p.codice === t.b.codice); }
    if (dataSi(x.dal)) ps = ps.filter(p => p.data >= x.dal);
    if (dataSi(x.al)) ps = ps.filter(p => p.data <= x.al);
    ps.sort((a, b) => b.data.localeCompare(a.data));
    return {quanti: ps.length, totale: euro(sommaDi(ps, 'importo')), pagamenti: ps.slice(0, 40).map(p => ({id: p.id, data: p.data, cliente: nomeCliente(p.codice) || p.bar,
      importo: euro(p.importo), metodo: p.metodo, copre_fino_al: p.fino, ...(p.note ? {note: p.note} : {})}))};
  },
  incassi: x => {
    const anno = String(Math.round(+x.anno) || ST.oggi.slice(0, 4)), ps = ST.pagamenti.filter(p => p.data.slice(0, 4) === anno), mesi = {};
    for (const p of ps) {
      const m = p.data.slice(0, 7), b = ST.bar.find(y => y.codice === p.codice), k = b ? appB(b).nome : 'clienti eliminati';
      if (!mesi[m]) mesi[m] = {incassato: 0, per_app: {}};
      mesi[m].incassato += p.importo; mesi[m].per_app[k] = (mesi[m].per_app[k] || 0) + p.importo;
    }
    return {anno, totale: euro(sommaDi(ps, 'importo')), canoni_attesi_al_mese: euro(ST.bar.reduce((t, b) => t + mensile(b), 0)), cambio_euro_per_dollaro: ST.imp.cambio,
      mesi: Object.keys(mesi).sort().map(m => ({mese: m, incassato: euro(mesi[m].incassato), per_app: Object.fromEntries(Object.entries(mesi[m].per_app).map(([k, y]) => [k, euro(y)]))})),
      claude_per_mese: ST.mesi.filter(m => m.mese.slice(0, 4) === anno).map(m => ({mese: m.mese, costo_clienti: dollari(m.costo), assistente_console: dollari(m.costoConsole || 0)}))};
  },
  interventi: x => {
    let xs = ST.interventi.slice();
    if (x.cliente) { const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente); xs = xs.filter(y => y.codice === t.b.codice); }
    if (x.stato) xs = xs.filter(y => y.stato === x.stato);
    xs.sort((a, b) => b.data.localeCompare(a.data));
    const daF = xs.filter(y => y.stato === 'da fatturare');
    return {quanti: xs.length, da_fatturare: euro(sommaDi(daF, 'importo')), interventi: xs.slice(0, 40).map(y => ({id: y.id, data: y.data, cliente: nomeCliente(y.codice) || y.bar, descrizione: y.descrizione, importo: euro(y.importo), stato: y.stato, ...(y.note ? {note: y.note} : {})}))};
  },
  avvisi: x => {
    const q = x.quali || 'tutti', o = ST.oggi, fase = a => a.dal > o ? 'in_programma' : a.al && a.al < o ? 'finiti' : 'in_corso';
    const chi = a => a.a === 'tutti' ? (a.app === 'tutte' ? 'tutti i clienti' : `tutti i clienti di ${appDi(a.app).nome}`) : nomeCliente(a.a) || a.a;
    const xs = ST.avvisi.filter(a => q === 'tutti' || fase(a) === q);
    return {quanti: xs.length, avvisi: xs.slice(0, 40).map(a => ({id: a.id, a: chi(a), testo: a.testo, dal: a.dal, al: a.al || '', importante: !!a.importante, fase: fase(a).replace('_', ' ')}))};
  },
  uso_claude: x => {
    const tot = ST.mesi.find(m => m.mese === ST.mese) || {}, errori = [...ST.letture, ...(ST.domande || []), ...(ST.fatture || [])].filter(l => !/^ok\b/.test(l.esito)).sort((a, b) => b.t - a.t);
    const costo = b => (+b.costo || 0) + ((b.aiuto && b.aiuto.costo) || 0) + ((b.fatture && b.fatture.costo) || 0);
    if (x.cliente) {
      const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);
      return {cliente: t.b.nome, ...recCliente(t.b, true).claude_questo_mese, ultimi_errori: errori.filter(l => l.codice === t.b.codice).slice(0, 5).map(l => ({quando: quando(l.t), esito: l.esito}))};
    }
    return {mese: ST.mese, foto: tot.foto || 0, letture: tot.letture || 0, domande_agli_assistenti: tot.domande || 0, fatture_controllate: tot.fatture || 0, costo_clienti: dollari(tot.costo || 0),
      assistente_console: {richieste: (ST.console && ST.console.n) || 0, costo: dollari((ST.console && ST.console.costo) || 0)},
      codice_sviluppatore: ST.sviluppo ? {richieste: (ST.sviluppo.uso && ST.sviluppo.uso.n) || 0, costo: dollari((ST.sviluppo.uso && ST.sviluppo.uso.costo) || 0)} : 'serve il ponte 22',
      chi_lo_usa_di_piu: ST.bar.filter(b => costo(b) > 0).sort((a, b) => costo(b) - costo(a)).slice(0, 5).map(b => ({nome: b.nome, costo: dollari(costo(b))})),
      ultimi_errori: errori.slice(0, 5).map(l => ({quando: quando(l.t), cliente: l.bar, esito: l.esito}))};
  },
  impostazioni: () => {
    const c = ST.imp, cl = APP ? coll() : null;
    return {abbonamenti: {promemoria_giorni: c.preavviso, limita_dopo_giorni: c.limitaDopo, sola_lettura_dopo_giorni: c.sospendiDopo}, contatto: c.contatto,
      riepilogo: {attivo: !!c.emailAttiva, ora: `${String(c.emailOra).padStart(2, '0')}:00`, a: c.email || ST.account, anche_tutto_in_regola: !!c.emailSempre},
      claude: {chiave_api: ST.chiave.impostata ? `impostata, finisce con ${ST.chiave.fine}` : 'manca', modello: c.modello, impegno: c.impegno, foto_al_mese: c.tetto,
        richieste_assistente_al_mese: c.tettoAiuto, domande_aiuto_al_mese: c.tettoSoloAiuto, prezzo_entrata: c.prezzoEntrata, prezzo_uscita: c.prezzoUscita, margine_sicurezza: c.sicurezza, cambio: c.cambio},
      indirizzo_del_servizio: c.indirizzo ? 'impostato' : 'manca', account_del_ponte: ST.account,
      codice_sviluppatore: !ST.sviluppo ? 'serve il ponte 22' : ST.sviluppo.codice ? 'attivo: in Atlas fa provare l’assistente con i dati di esempio (Impostazioni → Sviluppatore)' : 'spento',
      ponte: {versione: ST.versione, incollata_su_google: ST.installata, ultima_conosciuta: Math.max(ULTIMO, +ST.versione || 0)},
      dispositivi: (ST.dispositivi || []).map(d => ({id: d.id, nome: d.nome + (cl && cl.disp === d.id ? ' (questo)' : ''), collegato: quando(d.creato), ultimo_uso: d.visto ? quando(d.visto) : ''}))};
  },

  nuovo_cliente: (x, v) => {
    const app = x.app === 'atlas' || x.app === 'baristaflow' ? x.app : '', nome = String(x.nome || '').trim();
    if (!app) return {errore: 'Manca l’app: Hestia o Atlas?'};
    if (!nome) return {errore: 'Manca il nome.'};
    const piano = x.piano === 'nessuno' ? '' : PIANI[x.piano] ? x.piano : x.canone ? 'mensile' : '';
    if (piano && !(+x.canone > 0)) return {errore: 'Con un abbonamento serve il canone: chiedilo.'};
    const inizio = piano ? dataSi(x.inizio) || ST.oggi : '', prova = dataSi(x.gratis_fino_al), A = appDi(app);
    const dati = {nome, prodotto: app, email: x.email || '', telefono: x.telefono || '', referente: x.referente || '', ragione: x.ragione_sociale || '', piva: x.partita_iva || '',
      indirizzo: x.indirizzo || '', note: x.note || '', piano, canone: piano ? +x.canone : '', inizio, prova, assistente: x.assistente && conAss(app) ? 'si' : 'no'};
    const righe = [['Nome', nome], ['App', A.nome]];
    for (const [k, t] of [['email', 'Email'], ['telefono', 'Telefono'], ['referente', 'Referente'], ['ragione', 'Ragione sociale'], ['piva', 'Partita IVA'], ['indirizzo', 'Indirizzo'], ['note', 'Note']]) if (dati[k]) righe.push([t, dati[k]]);
    righe.push(['Abbonamento', piano ? `${PIANI[piano][0]}, ${euro(dati.canone)}, dal ${data(inizio)}` : 'Senza abbonamento']);
    if (prova) righe.push(['Gratis fino al', data(prova)]);
    if (conAss(app)) righe.push(['Piano', dati.assistente === 'si' ? 'Con assistente' : 'Solo gestionale']);
    return proposta(v, {titolo: `Nuovo cliente di ${A.nome}`, righe, azione: 'aggiungi', dati, fatto: r => `Aggiunto: il codice è ${r.codice}.`, apriDopo: r => r.codice});
  },
  modifica_cliente: (x, v) => {
    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);
    const b = t.b, prima = campi(b), dopo = Object.assign({}, prima);
    const M = {nome: 'nome', email: 'email', telefono: 'telefono', referente: 'referente', ragione_sociale: 'ragione', partita_iva: 'piva', indirizzo: 'indirizzo', note: 'note', canone: 'canone', inizio: 'inizio', gratis_fino_al: 'prova'};
    for (const [k, f] of Object.entries(M)) if (x[k] != null) dopo[f] = typeof x[k] === 'string' ? x[k].trim() : x[k];
    if (x.piano != null) { dopo.piano = x.piano === 'nessuno' ? '' : x.piano; if (!dopo.piano) dopo.canone = ''; }
    if (x.assistente != null) dopo.assistente = x.assistente && conAss(b.prodotto) ? 'si' : 'no';
    if (x.foto_al_mese != null) dopo.tetto = +x.foto_al_mese > 0 ? Math.round(+x.foto_al_mese) : '';
    if (dopo.piano && !(+dopo.canone > 0)) return {errore: 'Con un abbonamento serve il canone: chiedilo.'};
    const ET = {nome: 'Nome', email: 'Email', telefono: 'Telefono', referente: 'Referente', ragione: 'Ragione sociale', piva: 'Partita IVA', indirizzo: 'Indirizzo', note: 'Note',
      piano: 'Piano', canone: 'Canone', inizio: 'Inizio', prova: 'Gratis fino al', assistente: 'Assistente', tetto: 'Foto al mese'};
    const mostra = (f, val) => val === '' || val == null ? '—' : f === 'canone' ? euro(val) : f === 'inizio' || f === 'prova' ? data(val) : f === 'piano' ? PIANI[val][0] : f === 'assistente' ? (val === 'si' ? 'sì' : 'no') : String(val);
    const righe = [['Cliente', `${b.nome} (${b.codice})`]];
    for (const f of Object.keys(ET)) if (String(dopo[f] ?? '') !== String(prima[f] ?? '')) righe.push([ET[f], `${mostra(f, prima[f])} → ${mostra(f, dopo[f])}`]);
    if (righe.length === 1) return {errore: 'Non cambia niente: i dati sono già questi.'};
    return proposta(v, {titolo: `Modifica di ${b.nome}`, righe, azione: 'cliente', dati: dopo, fatto: () => 'Salvato.'});
  },
  cambia_servizio: (x, v) => {
    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);
    const b = t.b, A = appB(b), m = ['automatico', 'attivo', 'limitato', 'sospeso'].includes(x.modo) ? x.modo : '';
    if (!m) return {errore: 'Il servizio è automatico, attivo, limitato o sospeso.'};
    if (m === b.abb.modo) return {errore: `Il servizio di ${b.nome} è già ${m}.`};
    const cosa = {automatico: 'Segue l’abbonamento', attivo: 'Sempre attivo, anche in ritardo', limitato: `Limitato: ${A.limitato}`, sospeso: `Sospeso: l’app ${A.di} va in sola lettura`}[m];
    return proposta(v, {titolo: `Servizio di ${b.nome}`, righe: [['Cliente', `${b.nome} (${A.nome})`], ['Adesso', b.abb.modo], ['Dopo', cosa]], azione: 'servizio', dati: {codice: b.codice, modo: m}, fatto: () => 'Servizio cambiato.'});
  },
  registra_pagamento: (x, v) => {
    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);
    const b = t.b, pr = b.prossimo || {}, dato = x.importo != null && x.importo !== '';
    const importo = dato ? Math.round(+x.importo * 100) / 100 : +pr.importo || +b.canone || 0;
    if (!(importo > 0)) return {errore: `${b.nome} non ha un canone: chiedi l’importo.`};
    let fino = dataSi(x.copre_fino_al);
    if (!fino) {
      if (dato && pr.importo && Math.abs(importo - pr.importo) > 0.004) return {errore: `L’importo (${euro(importo)}) non è il canone (${euro(pr.importo)}): chiedi fino a quando copre, e passalo in copre_fino_al.`};
      fino = pr.fino || '';
    }
    const dg = dataSi(x.data) || ST.oggi, met = ['bonifico', 'contanti', 'carta', 'altro'].includes(x.metodo) ? x.metodo : 'bonifico', note = String(x.note || '').trim();
    const righe = [['Cliente', `${b.nome} (${appB(b).nome})`], ['Importo', euro(importo)], ['Giorno', data(dg, true)], ['Metodo', METODI[met]], ['Copre fino al', fino ? data(fino, true) : 'non allunga la copertura']];
    if (note) righe.push(['Note', note]);
    return proposta(v, {titolo: 'Pagamento ricevuto', righe, azione: 'pagamento', dati: {id: '', codice: b.codice, importo, data: dg, metodo: met, fino, note}, fatto: () => 'Pagamento registrato.'});
  },
  togli_pagamento: (x, v) => {
    const p = ST.pagamenti.find(y => y.id === String(x.id || '').trim());
    if (!p) return {errore: 'Nessun pagamento con questo id: cercalo con pagamenti.'};
    return proposta(v, {titolo: 'Togli un pagamento', righe: [['Cliente', nomeCliente(p.codice) || p.bar], ['Importo', euro(p.importo)], ['Giorno', data(p.data, true)], ['Copriva fino al', p.fino ? data(p.fino, true) : '—']],
      azione: 'togli-pagamento', dati: {id: p.id}, pericolo: 'Togli', fatto: () => 'Pagamento tolto.'});
  },
  salva_intervento: (x, v) => {
    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);
    const b = t.b, vec = x.id ? ST.interventi.find(y => y.id === String(x.id).trim()) : null;
    if (x.id && !vec) return {errore: 'Nessun intervento con questo id: cercalo con interventi.'};
    const descr = String(x.descrizione || (vec && vec.descrizione) || '').trim();
    if (!descr) return {errore: 'Manca che intervento è.'};
    const importo = x.importo != null && x.importo !== '' ? Math.round(+x.importo * 100) / 100 : vec ? vec.importo : 0, st = ['da fatturare', 'fatturato', 'pagato'].includes(x.stato) ? x.stato : vec ? vec.stato : 'da fatturare';
    const dg = dataSi(x.data) || (vec && vec.data) || ST.oggi, note = x.note != null ? String(x.note).trim() : vec ? vec.note : '';
    const righe = [['Cliente', b.nome], ['Che cosa', descr], ['Importo', euro(importo)], ['Giorno', data(dg, true)], ['Stato', st]];
    if (note) righe.push(['Note', note]);
    return proposta(v, {titolo: vec ? 'Modifica un intervento' : 'Nuovo intervento', righe, azione: 'intervento', dati: {id: vec ? vec.id : '', codice: b.codice, descrizione: descr, importo, data: dg, stato: st, note}, fatto: () => 'Intervento salvato.'});
  },
  togli_intervento: (x, v) => {
    const y = ST.interventi.find(z => z.id === String(x.id || '').trim());
    if (!y) return {errore: 'Nessun intervento con questo id: cercalo con interventi.'};
    return proposta(v, {titolo: 'Togli un intervento', righe: [['Cliente', nomeCliente(y.codice) || y.bar], ['Che cosa', y.descrizione], ['Importo', euro(y.importo)]], azione: 'togli-intervento', dati: {id: y.id}, pericolo: 'Togli', fatto: () => 'Intervento tolto.'});
  },
  salva_avviso: (x, v) => {
    const vec = x.id ? ST.avvisi.find(y => y.id === String(x.id).trim()) : null;
    if (x.id && !vec) return {errore: 'Nessun avviso con questo id: cercalo con avvisi.'};
    const testo = String(x.testo || (vec && vec.testo) || '').replace(/\s+/g, ' ').trim();
    if (!testo) return {errore: 'Manca il testo dell’avviso.'};
    if (testo.length > 280) return {errore: `Il testo è di ${testo.length} caratteri: al massimo 280. Accorcialo.`};
    let a = 'tutti', app = '', chi;
    if (normA(x.a) !== 'tutti') {
      const t = trovaCliente(x.a); if (t.no) return clienteNo(t, x.a);
      a = t.b.codice; app = t.b.prodotto || 'baristaflow'; chi = `${t.b.nome} (${appB(t.b).nome})`;
    } else { app = ['baristaflow', 'atlas', 'tutte'].includes(x.app) ? x.app : vec && vec.a === 'tutti' ? vec.app : 'tutte'; chi = app === 'tutte' ? 'Tutti i clienti' : `I clienti di ${appDi(app).nome}`; }
    const dal = dataSi(x.dal) || (vec && vec.dal) || ST.oggi, al = x.al != null ? dataSi(x.al) : vec ? vec.al || '' : '', imp = x.importante != null ? !!x.importante : !!(vec && vec.importante);
    if (al && al < dal) return {errore: 'L’avviso deve finire dopo che comincia.'};
    const righe = [['A chi', chi], ['Testo', testo], ['Quando', al ? `dal ${data(dal, true)} al ${data(al, true)}` : `dal ${data(dal, true)}`], ['Importante', SI_NO(imp)]];
    return proposta(v, {titolo: vec ? 'Modifica un avviso' : 'Nuovo avviso', righe, azione: 'avviso', dati: {id: vec ? vec.id : '', testo, a, app, dal, al, importante: imp},
      fatto: () => vec ? 'Avviso salvato.' : 'Avviso pubblicato: i clienti lo vedono alla prossima apertura.'});
  },
  togli_avviso: (x, v) => {
    const y = ST.avvisi.find(z => z.id === String(x.id || '').trim());
    if (!y) return {errore: 'Nessun avviso con questo id: cercalo con avvisi.'};
    return proposta(v, {titolo: 'Togli un avviso', righe: [['Testo', y.testo], ['A chi', y.a === 'tutti' ? 'tutti' : nomeCliente(y.a) || y.a]], azione: 'togli-avviso', dati: {id: y.id}, pericolo: 'Togli', fatto: () => 'Avviso tolto.'});
  },
  manda_email_attivazione: (x, v) => {
    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);
    const b = t.b, A = appB(b), nuova = String(x.email || '').trim().toLowerCase();
    if (!ST.imp.indirizzo) return {errore: 'Manca l’indirizzo del servizio: va salvato nelle impostazioni (Il ponte) prima di mandare l’email.'};
    if (!b.email && !nuova) return {errore: `${b.nome} non ha un’email: chiedila.`};
    if (nuova && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(nuova)) return {errore: 'Questa email non sembra giusta: chiedila di nuovo.'};
    const a = b.email || nuova, righe = [['A', a + (b.email ? '' : ' (va anche nell’anagrafica)')], ['Cliente', `${b.nome} (${A.nome})`], ['Da', `${ST.account}, a nome di Cosmos Technology`], ['Dentro', `Il link di ${A.nome}, l’indirizzo del servizio e il codice ${b.codice}`]];
    if (b.mail) righe.push(['Già mandata', `a ${b.mail.a}, ${quando(b.mail.t)}`]);
    return proposta(v, {titolo: 'Email di attivazione', righe, azione: 'email-attivazione', dati: b.email ? {codice: b.codice} : {codice: b.codice, email: nuova}, bottone: 'Manda', fatto: r => `Email mandata a ${r.a}.`});
  },
  nuovo_codice: (x, v) => {
    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);
    const b = t.b;
    return proposta(v, {titolo: `Nuovo codice per ${b.nome}`, righe: [['Codice di adesso', b.codice], ['Dopo', 'smette subito di valere: nell’app del cliente andrà scritto il nuovo'], ['Restano', 'abbonamento, pagamenti, interventi e letture']],
      azione: 'codice', dati: {codice: b.codice}, pericolo: 'Cambia codice', fatto: r => `Il nuovo codice è ${r.codice}: mandalo al cliente.`});
  },
  elimina_cliente: (x, v) => {
    const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente);
    const b = t.b;
    return proposta(v, {titolo: `Elimina ${b.nome}`, righe: [['Cliente', `${b.nome} (${b.codice}, ${appB(b).nome})`], ['Dopo', 'sparisce dal foglio «Bar» e il codice smette di valere'], ['Restano', 'pagamenti, interventi e letture, nei loro fogli']],
      azione: 'elimina', dati: {codice: b.codice}, pericolo: 'Elimina', fatto: () => `${b.nome} eliminato.`});
  },
  cambia_impostazioni: (x, v) => {
    const c = ST.imp, M = {promemoria_giorni: ['preavviso', 'Promemoria, giorni prima'], limita_dopo_giorni: ['limitaDopo', 'Limitato dopo, giorni di ritardo'], sola_lettura_dopo_giorni: ['sospendiDopo', 'Sola lettura dopo, giorni di ritardo'],
      contatto: ['contatto', 'Contatto'], riepilogo_attivo: ['emailAttiva', 'Riepilogo ogni mattina'], riepilogo_ora: ['emailOra', 'Ora del riepilogo'], riepilogo_a: ['email', 'Riepilogo a'],
      riepilogo_sempre: ['emailSempre', 'Anche se è tutto in regola'], modello: ['modello', 'Modello'], impegno: ['impegno', 'Impegno'], foto_al_mese: ['tetto', 'Foto al mese per bar'],
      richieste_assistente_al_mese: ['tettoAiuto', 'Richieste all’assistente al mese'], domande_aiuto_al_mese: ['tettoSoloAiuto', 'Domande alla chat Aiuto al mese'],
      prezzo_entrata: ['prezzoEntrata', 'Prezzo in entrata ($/M token)'], prezzo_uscita: ['prezzoUscita', 'Prezzo in uscita ($/M token)'], margine_sicurezza: ['sicurezza', 'Margine di sicurezza (%)'], cambio: ['cambio', 'Cambio (€ per $)']};
    const dati = {}, righe = [], mostra = (k, val) => typeof val === 'boolean' ? SI_NO(val) : k === 'impegno' ? (IMPEGNI[val] || val) : k === 'emailOra' ? `${String(val).padStart(2, '0')}:00` : val === '' || val == null ? '—' : String(val);
    for (const [k, [f, t]] of Object.entries(M)) {
      if (x[k] == null) continue;
      let val = x[k];
      if (k === 'impegno') val = {basso: 'low', medio: 'medium', alto: 'high'}[normA(val)] || val;
      if (['emailAttiva', 'emailSempre'].includes(f)) val = !!val;
      if (String(val) === String(c[f] ?? '')) continue;
      dati[f] = val; righe.push([t, `${mostra(f, c[f])} → ${mostra(f, val)}`]);
    }
    if (!righe.length) return {errore: 'Non cambia niente: le impostazioni sono già così.'};
    return proposta(v, {titolo: 'Impostazioni', righe, azione: 'impostazioni', dati, fatto: r => r.avviso || 'Impostazioni salvate.'});
  },
  aggiorna_ponte: (x, v) => proposta(v, {titolo: 'Aggiorna il ponte', righe: [['Adesso', `versione ${ST.versione}`], ['Dopo', ULTIMO > (+ST.versione || 0) ? `versione ${ULTIMO}, scaricata da GitHub` : 'l’ultima su GitHub, se ce n’è una più nuova'], ['Su Google', 'niente da copiare']],
    azione: 'aggiorna-ponte', dati: {}, bottone: 'Aggiorna', fatto: r => r.nuova ? `Ponte aggiornato alla versione ${r.nuova}.` : 'Il ponte è già all’ultima versione.', poi: async r => { if (r.nuova) await fai(null, 'stato'); }}),
  scollega_dispositivo: (x, v) => {
    const ds = ST.dispositivi || [], q = String(x.dispositivo || '').trim(), cl = APP ? coll() : null;
    let xs = ds.filter(d => d.id === q);
    if (!xs.length) xs = ds.filter(d => normA(d.nome) === normA(q));
    if (!xs.length) xs = ds.filter(d => normA(d.nome).includes(normA(q)));
    if (!xs.length) return {errore: `Nessun dispositivo corrisponde a «${q}».`};
    if (xs.length > 1) return {errore: `Più dispositivi si chiamano così: ${xs.map(d => `${d.nome}${cl && cl.disp === d.id ? ' (questo)' : ''}, collegato ${quando(d.creato)}, id ${d.id}`).join('; ')}. Chiedi quale (per esempio quello collegato prima), e passa l’id.`};
    const d = xs[0], qui = cl && cl.disp === d.id;
    return proposta(v, {titolo: `Scollega ${d.nome}`, righe: [['Dispositivo', `${d.nome}${qui ? ' (questo)' : ''}`], ['Collegato', quando(d.creato)], ['Dopo', qui ? 'questo dispositivo smette di funzionare: andrà ricollegato' : 'smette subito di funzionare: per usarlo andrà ricollegato']],
      azione: 'scollega', dati: {id: d.id}, pericolo: 'Scollega', fatto: () => 'Dispositivo scollegato.'});
  },
  manda_prova_riepilogo: (x, v) => proposta(v, {titolo: 'Prova del riepilogo', righe: [['A', ST.imp.email || ST.account], ['Dentro', 'ritardi, scadenze, interventi da fatturare e problemi con Claude, come ogni mattina']],
    azione: 'riepilogo', dati: {}, bottone: 'Manda', fatto: r => `Mandato a ${r.a}: «${r.oggetto}».`}),
  apri: (x, v) => {
    const s = x.schermata;
    if (s === 'cliente') { const t = trovaCliente(x.cliente); if (t.no) return clienteNo(t, x.cliente); v.apri = {cliente: t.b.codice, scheda: x.scheda}; return {aperta: `la scheda di ${t.b.nome}`}; }
    if (s === 'app') { const k = x.app === 'atlas' || x.app === 'baristaflow' ? x.app : ''; if (!k) return {errore: 'Quale app: Hestia o Atlas?'}; v.apri = {app: k}; return {aperta: appDi(k).nome}; }
    const tab = {clienti: 'clienti', incassi: 'incassi', claude: 'letture', avvisi: 'avvisi', impostazioni: 'impostazioni'}[s];
    if (!tab) return {errore: 'Questa schermata non c’è.'};
    v.apri = {tab, sezione: s === 'impostazioni' && SEZ_IMP.some(([k]) => k === x.sezione) ? x.sezione : ''};
    return {aperta: s};
  },
};
function assEsegui(nome, input, v) {
  const f = ASS_FARE[nome];
  if (!f) return {errore: 'Questo strumento non c’è.'};
  try { return f(input && typeof input === 'object' ? input : {}, v) || {}; } catch (e) { console.error(e); return {errore: 'Non è riuscito: riprova o chiedi in un altro modo.'}; }
}

/* --- confermare, lasciare stare: con un tocco, o dicendo «sì» o «no» --- */
async function assConferma(i) {
  const p = AS.prop[i];
  if (!p || (p.stato !== 'attesa' && p.stato !== 'errore')) return '';
  p.stato = 'lavoro'; assDipingi();
  let r = null;
  try { r = await run(p.azione, p.dati); } catch (e) { r = {ok: false, messaggio: messaggioErrore(e)}; }
  if (r && r.stato) { ST = r.stato; render(); }
  if (r && r.ok) {
    p.stato = 'fatta'; p.msg = p.fatto ? p.fatto(r) : 'Fatto.';
    AS.note.push(`Confermato e fatto: ${p.titolo}${p.msg ? ` (${p.msg})` : ''}`);
    if (p.poi) { try { await p.poi(r); } catch (e) { /* lo stato si aggiorna alla prossima */ } }
    if (p.apriDopo) p.codice = p.apriDopo(r);
  } else {
    p.stato = 'errore'; p.msg = (r && r.messaggio) || 'Non è riuscito.';
    AS.note.push(`Non riuscito: ${p.titolo} (${p.msg})`);
  }
  assDipingi();
  return p.stato;
}
function assLascia(i) {
  const p = AS.prop[i];
  if (!p || p.stato !== 'attesa') return false;
  p.stato = 'lasciata'; AS.note.push(`Lasciato stare: ${p.titolo}`); assDipingi();
  return true;
}
const AS_SI = /^(si|sì|conferma|confermo|confermato|ok|okay|va bene|vai|procedi|fallo|fai pure|d'accordo|esatto|certo|perfetto|manda|registra|registralo|registrala|pubblica|pubblicalo)$/;
const AS_NO = /^(no|no grazie|lascia stare|lascia perdere|niente|non confermare|aspetta|annulla)$/;
function assComando(testo) {   // con un riepilogo in attesa, «sì» e «no» li fa la console, senza chiedere a Claude
  const t = normA(testo).replace(/[’`]/g, "'"), attesa = AS.prop.map((p, i) => [p, i]).filter(([p]) => p.stato === 'attesa');
  if (!attesa.length) return null;
  if (AS_SI.test(t) || AS_SI.test(t.replace(/'/g, ' '))) return async () => {
    const facili = attesa.filter(([p]) => !p.pericolo);
    if (!facili.length) return 'Per questo tocca il tasto rosso.';
    const esiti = [];
    for (const [, i] of facili) esiti.push(await assConferma(i));
    const ko = esiti.filter(e => e !== 'fatta').length;
    return ko ? (ko === esiti.length ? 'Non è riuscito: guarda il riepilogo.' : `Fatto in parte: ${esiti.length - ko} su ${esiti.length}. Guarda i riepiloghi.`) : facili.length < attesa.length ? 'Fatto. Per il resto tocca il tasto rosso.' : 'Fatto.';
  };
  if (AS_NO.test(t)) return async () => { for (const [, i] of attesa) assLascia(i); return 'Va bene, lascio stare.'; };
  return null;
}

/* --- una domanda: giro per giro dal ponte; gli strumenti li esegue la console --- */
async function assChiedi(testo) {
  testo = String(testo || '').trim().slice(0, 4000);
  if (!testo || AS.busy) { if (VC.on && !AS.busy) vcDopo(); return; }
  if (!assPonteOk() || !assChiaveOk()) { assDipingi(true); return; }
  const cmd = assComando(testo);
  if (cmd) {
    AS.vista.push({tu: testo}); assDipingi(true);
    const r = await cmd();
    AS.vista.push({ai: r, prop: [], righe: []}); assDipingi(true); vcRisposta(r);
    return;
  }
  for (const p of AS.prop) if (p.stato === 'attesa') { p.stato = 'lasciata'; AS.note.push(`Non confermato, si è passati ad altro: ${p.titolo}`); }
  const note = AS.note.splice(0), parole = note.length ? `[Console] ${note.join('. ')}.\n\n${testo}` : testo;
  AS.vista.push({tu: testo}); AS.busy = true; assDipingi(true);
  if (VC.on) vcStato('penso');
  const voce = {ai: '', prop: [], righe: [], apri: null};
  let errore = '';
  try { await assGiri(parole, voce); } catch (e) {
    for (const k of voce.prop) AS.prop[k].stato = 'scartata';
    const i = AS.vista.indexOf(voce); if (i >= 0) AS.vista.splice(i, 1);
    AS.note.unshift(...note);
    errore = assErrore(e);
    AS.vista.push({err: errore, riprova: testo});
  } finally { AS.busy = false; assDipingi(true); }
  if (voce.apri && !errore) assApri(voce.apri);
  vcRisposta(errore || assDaLeggere(voce));
}
async function assGiri(parole, voce) {
  const prima = AS.msg.length, ultimo = AS.msg[prima - 1];
  // dopo una domanda rimasta senza risposta (troppi giri) l'ultimo messaggio è del titolare: la domanda nuova va lì
  if (ultimo && ultimo.role === 'user') ultimo.content = [...(typeof ultimo.content === 'string' ? [{type: 'text', text: ultimo.content}] : ultimo.content), {type: 'text', text: parole}];
  else AS.msg.push({role: 'user', content: parole});
  try {
    for (let giro = 0; giro < AS_GIRI; giro++) {
      const j = await run('assistente', {sistema: assSistema(), strumenti: ASS_STRUMENTI, messaggi: assStoria(), domanda: giro === 0});
      if (!j || j.ok !== true) throw Object.assign(new Error((j && j.messaggio) || 'errore'), {code: (j && j.errore) || 'errore', j: j || {}});
      if (j.uso) { AS.uso = j.uso; if (ST) ST.console = j.uso; }
      const cont = (Array.isArray(j.contenuto) ? j.contenuto : []).filter(b => b && (b.type === 'text' ? b.text : b.type === 'tool_use' || AS_PENSIERI.has(b.type)));
      const vis = cont.filter(b => !AS_PENSIERI.has(b.type));
      AS.msg.push({role: 'assistant', content: vis.length ? cont : [{type: 'text', text: '…'}]});
      const usi = vis.filter(b => b.type === 'tool_use'), t = vis.filter(b => b.type === 'text').map(b => b.text).join('\n\n').trim();
      if (t) voce.ai = voce.ai ? `${voce.ai}\n\n${t}` : t;
      if ((t || usi.length) && !AS.vista.includes(voce)) AS.vista.push(voce);
      if (!usi.length) break;
      AS.msg.push({role: 'user', content: usi.map(u => ({type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(assEsegui(u.name, u.input || {}, voce))}))});
      assDipingi(true);
    }
  } catch (e) {
    AS.msg.length = prima; if (ultimo && ultimo.role === 'user') ultimo.content.pop();   // la domanda non c'è stata: si può riprovare
    throw e;
  } finally { assSenzaPensieri(prima); }
}
// la conversazione mandata al ponte: dall'ultima domanda che ci sta, senza tagliare fra uno strumento e il suo risultato
function assStoria() {
  const m = AS.msg, domanda = x => x.role === 'user' && (typeof x.content === 'string' || !x.content.some(b => b.type === 'tool_result'));
  let da = Math.max(0, m.length - 40);
  while (da < m.length - 1 && !domanda(m[da])) da++;
  while (da < m.length - 1 && JSON.stringify(m.slice(da)).length > 150000) { da++; while (da < m.length - 1 && !domanda(m[da])) da++; }
  return m.slice(da);
}
function assSenzaPensieri(da) {   // il ragionamento serve fra i giri di una risposta; poi si toglie
  for (const x of AS.msg.slice(da)) if (x.role === 'assistant' && Array.isArray(x.content) && x.content.some(b => AS_PENSIERI.has(b.type))) x.content = x.content.filter(b => !AS_PENSIERI.has(b.type));
}
function assErrore(e) {
  const c = e && e.code, j = (e && e.j) || {};
  if (c === 'chiave_api') return j.messaggio && /non impostata|Manca/.test(j.messaggio) ? 'Manca la chiave API di Claude: impostala in Impostazioni → Claude.' : 'Claude non accetta la chiave API: controllala in Impostazioni → Claude.';
  if (c === 'crediti') return 'I crediti di Claude sono finiti: ricaricali dalla Console di Claude.';
  if (c === 'occupato') return 'Claude non risponde in questo momento: riprova tra un minuto.';
  if (c === 'richiesta') return 'La conversazione è diventata troppo lunga: tocca «Nuova conversazione» e chiedi di nuovo.';
  if (c === 'rifiuto') return 'A questa domanda l’assistente non risponde: chiedila in un altro modo.';
  if (e && e.gestito) return 'Questo dispositivo non è più collegato al ponte.';
  if (navigator.onLine === false) return 'Sei senza rete: l’assistente ha bisogno della connessione.';
  return 'L’assistente non ha risposto: riprova.';
}
function assDaLeggere(v) {   // a voce: la risposta, e cosa fare con il riepilogo se Claude non l'ha detto
  let t = String(v.ai || '').trim();
  const ps = (v.prop || []).map(i => AS.prop[i]).filter(p => p && p.stato === 'attesa');
  if (ps.some(p => !p.pericolo) && !/\?\s*$/.test(t)) t += (t ? ' ' : '') + 'Confermi?';
  if (ps.some(p => p.pericolo) && !/tasto rosso/i.test(t)) t += (t ? ' ' : '') + 'Per questo tocca il tasto rosso.';
  return t;
}
function assApri(a) {   // dopo la risposta: la scheda di un cliente, un'app, una sezione; sul telefono la chat si chiude
  if (a.cliente) { UI.daAss = true; UI.lett = null; UI.sub = a.scheda || 'abbonamento'; apri({tipo: 'cliente', codice: a.cliente}); if (UI.sub === 'claude') caricaLetture(a.cliente); return; }
  if (a.app) { UI.daAss = true; apri({tipo: 'app', k: a.app}); return; }
  UI.tab = a.tab; if (a.tab === 'impostazioni') UI.sez = a.sezione || '';
  if (!assAccanto()) chiudi();
  render(); window.scrollTo({top: 0});
}
const assAccanto = () => !!(window.matchMedia && matchMedia('(min-width:1100px)').matches);   // la chat sta accanto alla pagina

/* --- la chat --- */
function assApriFoglio(ascolta) {
  if (!ST) return;
  if (!UI.sheet || UI.sheet.tipo !== 'assistente') apri({tipo: 'assistente'});
  const b = $('#sheet .sh-body'); if (b) b.scrollTop = b.scrollHeight;
  if (ascolta && assPronto()) vcTocco();
  else if (window.matchMedia && matchMedia('(pointer: fine)').matches) { const q = $('#ass-q'); if (q) q.focus({preventScroll: true}); }
}
const assPronto = () => assPonteOk() && assChiaveOk();
function foglioAssistente() {
  return {titolo: 'Assistente', tabs: assBarra(), corpo: assCorpo(), piede: assPronto() ? assPiede() : ''};
}
function assBarra() {
  const leggi = vcLeggeQui() ? `<button type="button" class="lnk ass-leggi" data-act="ass-leggi" aria-pressed="${VC.leggi}">${I.voce}<span>${VC.leggi ? 'Risposte a voce' : 'Risposte senza voce'}</span></button>` : '';
  return `<div class="ass-barra">${AS.vista.length ? `<button type="button" class="lnk" data-act="ass-nuova"${AS.busy ? ' disabled' : ''}>Nuova conversazione</button>` : '<span></span>'}${leggi}</div>`;
}
const assPiede = () => `<div class="ass-piede"><div class="ass-voce" id="ass-voce" role="status" hidden><span class="ass-onda" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="t"></span><button type="button" class="lnk" data-act="ass-basta">Basta</button></div>
  <div class="ass-in"><textarea id="ass-q" data-k="ass.q" rows="1" maxlength="4000" enterkeyhint="send" placeholder="Chiedi, o di’ cosa fare…" aria-label="Scrivi all’assistente"></textarea>
  <button type="button" class="btn icon ass-mic" data-act="ass-mic" aria-pressed="false" aria-label="Parla">${I.mic}</button><button type="button" class="btn icon pri ass-go" data-act="ass-invia" aria-label="Invia">${I.invia}</button></div></div>`;
function assSuggerimenti() {
  const s = ['Chi è da seguire oggi?', 'Quanto ho incassato questo mese?'];
  const scad = ST.bar.find(b => ['scadenza', 'ritardo'].includes(b.abb.fase) && b.prossimo);
  s.push(scad ? `Registra il pagamento di ${scad.nome}` : 'Registra un pagamento');
  const senza = ST.bar.find(b => !b.mail && b.email);
  s.push(senza ? `Manda l’email di attivazione a ${senza.nome}` : 'Crea un cliente nuovo di Atlas');
  s.push('Pubblica un avviso per tutti i clienti');
  return s;
}
function assCorpo() {
  if (!assPonteOk()) {
    const da14 = 'installata' in ST;
    return `<div class="ass-intro"><p class="ass-big">Per l’assistente serve il ponte ${PONTE_ASS}.</p><p class="hint">${da14 ? 'Si aggiorna da qui, senza copiarlo su Google.' : 'Copialo a mano su Google un’ultima volta: dalla versione 14 si aggiorna da qui.'}</p>
      ${da14 ? '<button type="button" class="btn pri" data-act="aggiorna-ponte">Aggiorna il ponte</button>' : ''}</div>`;
  }
  if (!assChiaveOk()) return `<div class="ass-intro"><p class="ass-big">Per l’assistente serve la chiave API di Claude.</p><p class="hint">Risponde Claude, con la chiave del ponte: la stessa che usano i clienti.</p><button type="button" class="btn pri" data-act="chiave">Imposta la chiave</button></div>`;
  const u = AS.uso || ST.console;
  if (!AS.vista.length) return `<div class="ass-intro"><p class="ass-big">Chiedimi dei clienti, degli incassi, di Claude. Oppure dimmi cosa fare: preparo il riepilogo e confermi tu.</p>
    <div class="ass-sugg">${assSuggerimenti().map(s => `<button type="button" class="dchip" data-act="ass-sugg" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <p class="hint">Risponde Claude, un’intelligenza artificiale: può sbagliare. Ogni modifica la confermi tu, con un tocco o dicendo «sì»; togliere ed eliminare solo con il tasto rosso.${u && u.n ? ` Questo mese: ${num(u.n)} ${u.n === 1 ? 'richiesta' : 'richieste'}, ${dollari(u.costo)}.` : ''}</p></div>`;
  return `<div class="ass-log" role="log" aria-live="polite">${AS.vista.map(assVoce).join('')}${AS.busy ? '<div class="ass-ai ass-busy" aria-label="Sto pensando"><span class="ass-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>' : ''}</div>`;
}
function assVoce(v, n) {
  if (v.tu) return `<div class="ass-tu">${esc(v.tu)}</div>`;
  if (v.err) return `<div class="ass-ai ass-err"><p>${esc(v.err)}</p>${v.riprova && n === AS.vista.length - 1 ? `<p><button type="button" class="btn sm" data-act="ass-riprova" data-v="${esc(v.riprova)}">Riprova</button></p>` : ''}</div>`;
  const carte = (v.prop || []).map(i => assCarta(AS.prop[i], i)).join('');
  const righe = !carte && v.righe && v.righe.length ? assRighe(v.righe) : '';
  return `<div class="ass-ai">${v.ai ? assTesto(v.ai) : ''}${righe}${carte}</div>`;
}
function assRighe(codici) {   // i clienti trovati: le righe della console, si toccano per aprire la scheda
  const bs = codici.map(c => ST.bar.find(b => b.codice === c)).filter(Boolean);
  if (!bs.length) return '';
  const vis = bs.slice(0, 6).map(b => rigaCliente(b).replace('data-act="apri"', 'data-act="ass-cliente"')).join('');
  return `<div class="list ass-righe">${vis}</div>${bs.length > 6 ? `<p class="hint">E ${bs.length - 6 === 1 ? 'un altro' : `altri ${bs.length - 6}`}.</p>` : ''}`;
}
function assCarta(p, i) {
  if (!p) return '';
  const st = p.stato, rosso = !!p.pericolo;
  const testa = st === 'fatta' ? `${I.check}<span>Fatto</span>` : st === 'errore' ? `${I.alert}<span>Non è riuscito</span>` : st === 'lasciata' ? '<span>Lasciato stare</span>' : st === 'scartata' ? '<span>Non fatto</span>' : st === 'lavoro' ? '<span>Un attimo…</span>' : `<span>${rosso ? 'Da confermare con il tasto rosso' : 'Da confermare'}</span>`;
  const az = st === 'attesa' ? `<div class="ass-carta-az"><button type="button" class="btn" data-act="ass-lascia" data-v="${i}">Lascia stare</button><button type="button" class="btn ${rosso ? 'dan' : 'pri'}" data-act="ass-conferma" data-v="${i}">${esc(rosso ? p.pericolo : p.bottone || 'Conferma')}</button></div>`
    : st === 'errore' ? `<div class="ass-carta-az"><button type="button" class="btn" data-act="ass-conferma" data-v="${i}">Riprova</button></div>`
    : st === 'fatta' && p.codice ? `<div class="ass-carta-az"><button type="button" class="btn" data-act="ass-cliente" data-c="${esc(p.codice)}">Apri la scheda</button></div>` : '';
  return `<div class="ass-carta s-${st}${rosso ? ' rossa' : ''}"><p class="ass-carta-h">${testa}</p><b class="ass-carta-t">${esc(p.titolo)}</b>
    <dl>${p.righe.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>${p.msg && st !== 'attesa' ? `<p class="${st === 'errore' ? 'err' : 'ass-carta-esito'}">${esc(p.msg)}</p>` : ''}${az}</div>`;
}
function assTesto(t) {   // il testo di Claude: paragrafi, elenchi e grassetto; tutto il resto è testo
  const out = []; let p = [], ul = null;
  const chiudiP = () => { if (p.length) { out.push(`<p>${p.join('<br>')}</p>`); p = []; } }, chiudiUl = () => { if (ul) { out.push(`<ul>${ul.join('')}</ul>`); ul = null; } };
  for (const riga of esc(String(t || '').trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split('\n')) {
    const l = riga.replace(/^#{1,6}\s+/, ''), m = /^\s*(?:[-•*]|\d+[.)])\s+(.*)$/.exec(l);
    if (m) { chiudiP(); (ul = ul || []).push(`<li>${m[1]}</li>`); }
    else if (!l.trim()) { chiudiP(); chiudiUl(); }
    else { chiudiUl(); p.push(l); }
  }
  chiudiP(); chiudiUl();
  return out.join('');
}
function assDipingi(giu) {   // si ridisegna solo la conversazione: il campo tiene quello che si sta scrivendo o dettando
  if (!UI.sheet || UI.sheet.tipo !== 'assistente') return;
  const b = $('#sheet .sh-body'), bar = $('#sheet .sh-tabs');
  if (!b) return;
  const y = b.scrollTop;
  b.innerHTML = assCorpo();
  if (bar) bar.innerHTML = assBarra();
  b.scrollTop = giu ? b.scrollHeight : y;
}
function assAltezza(t) { t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight + 2) + 'px'; }
function assInvia() {
  const t = $('#ass-q'); if (!t || AS.busy) return;
  if (VC.ascolta) vcFerma();   // si manda quello che si è dettato fin qui
  const v = t.value.trim(); if (!v) { t.focus(); return; }
  t.value = ''; delete UI.bozza['ass.q']; assAltezza(t); assChiedi(v);
}
document.addEventListener('keydown', e => { if (e.target && e.target.id === 'ass-q' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); assInvia(); } });
document.addEventListener('input', e => { if (e.target && e.target.id === 'ass-q') assAltezza(e.target); });
const ACT_ASS = {
  'ass-apri': () => assApriFoglio(false),
  'ass-invia': () => assInvia(),
  'ass-mic': () => vcTocco(),
  'ass-basta': () => vcSpegni(),
  'ass-leggi': () => { VC.leggi = !VC.leggi; lsA.set('cosmos-voce-leggi', VC.leggi ? '1' : '0'); if (!VC.leggi) vcZitto(); assDipingi(); },
  'ass-sugg': el => assChiedi(el.dataset.v),
  'ass-riprova': el => { const i = AS.vista.findIndex(x => x.err && x.riprova === el.dataset.v); if (i >= 0) AS.vista.splice(i - 1, 2); assChiedi(el.dataset.v); },
  'ass-nuova': () => { if (AS.busy) return; vcZitto(); Object.assign(AS, {msg: [], vista: [], prop: [], note: []}); assDipingi(); },
  'ass-conferma': async el => { const r = await assConferma(+el.dataset.v); if (VC.on && r) vcRisposta(r === 'fatta' ? 'Fatto.' : 'Non è riuscito: guarda il riepilogo.'); },
  'ass-lascia': el => { if (assLascia(+el.dataset.v) && VC.on) vcRisposta('Va bene, lascio stare.'); },
  'ass-cliente': el => { UI.daAss = true; UI.lett = null; UI.sub = 'abbonamento'; vcSpegni(); apri({tipo: 'cliente', codice: el.dataset.c}); },
};

/* ---------- la voce: si parla con l'assistente, e lui risponde a voce ----------
   Un tocco sul microfono e Cosmos ascolta (il riconoscimento vocale del dispositivo, in italiano); a fine frase manda la
   richiesta, legge la risposta ad alta voce (se le risposte a voce sono accese) e si rimette ad ascoltare. «Sì»
   conferma i riepiloghi, «no» li lascia stare, «basta» chiude. Toccando il microfono mentre ascolta si manda subito;
   mentre parla, la si interrompe. Dove il riconoscimento vocale non c'è, il microfono porta alla tastiera, che ha la
   sua dettatura. */
const VC = {on: false, rec: null, stato: '', ascolta: false, zitti: 0, manuale: false, dice: 0, err: '', base: '', detto: '', timer: 0, leggi: lsA.get('cosmos-voce-leggi') !== '0'};
const VC_TESTI = {ascolto: 'Ti ascolto…', penso: 'Ci penso…', parlo: 'Ti rispondo: tocca il microfono per interrompere', tocca: 'Tocca il microfono e parla'};
const vcSR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const vcLeggeQui = () => !!window.speechSynthesis;
const VC_TASTIERA = 'Per dettare tocca il microfono della tastiera. Se non c’è: impostazioni del dispositivo → Tastiera → Dettatura.';
const VC_BASTA = /^(basta|chiudi|fine|stop|ho finito|grazie basta|basta grazie)$/;
function vcTocco() {
  if (!vcSR()) { const t = $('#ass-q'); if (t) t.focus(); toast(VC_TASTIERA); return; }
  if (!VC.on) { vcAccendi(); return; }
  if (VC.stato === 'parlo') { vcZitto(); vcAscolta(true); return; }
  if (VC.stato === 'ascolto') { vcFerma(); return; }
  if (VC.stato !== 'penso') vcAscolta(true);
}
function vcAccendi() {
  VC.on = true; VC.zitti = 0; VC.manuale = false;
  try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) { /* senza voce */ }   // su iPhone la voce si sblocca dentro un tocco
  vcAscolta(true);
}
function vcSpegni(msg) {
  if (!VC.on && !VC.rec && !VC.ascolta && VC.stato !== 'parlo') return;
  VC.on = false; clearTimeout(VC.timer); vcFerma(true); vcZitto(); VC.stato = ''; vcMostra();
  if (msg) toast(msg);
}
function vcZitto() { VC.dice++; try { speechSynthesis.cancel(); } catch (e) { /* senza voce */ } if (VC.stato === 'parlo') VC.stato = ''; }
function vcStato(s) { VC.stato = s; vcMostra(); }
function vcMostra() {
  const box = $('#ass-voce'), b = $('.ass-mic'), t = $('#ass-q');
  if (box) { box.hidden = !VC.on; box.dataset.stato = VC.stato; const x = box.querySelector('.t'); if (x) x.textContent = VC_TESTI[VC.stato] || 'A mani libere'; }
  if (b) { b.classList.toggle('on', VC.ascolta); b.setAttribute('aria-pressed', String(VC.ascolta)); b.setAttribute('aria-label', VC.ascolta ? 'Manda quello che hai detto' : VC.stato === 'parlo' ? 'Interrompi e parla' : 'Parla'); }
  if (t) t.placeholder = VC.ascolta ? 'Ti ascolto…' : 'Chiedi, o di’ cosa fare…';
}
function vcAscolta(tocco) {
  if (!VC.on || VC.ascolta) return;
  if (AS.busy) { vcStato('penso'); return; }
  const t = $('#ass-q'), R = vcSR(); VC.base = t ? t.value.trim() : ''; VC.detto = ''; VC.err = '';
  let r = null; try { r = new R(); } catch (e) { r = null; }
  if (!r) { vcSpegni(); if (t) t.focus(); toast(VC_TASTIERA); return; }
  r.lang = 'it-IT'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  VC.rec = r; VC.ascolta = true; let partito = false;
  r.onstart = () => { partito = true; };
  r.onresult = e => {
    let fin = '', ora = '';
    for (const x of e.results) { if (x.isFinal) fin += (x[0] && x[0].transcript) || ''; else ora += (x[0] && x[0].transcript) || ''; }
    VC.detto = (fin || ora).trim();
    vcCampo([VC.base, fin, ora].map(s => String(s || '').trim()).filter(Boolean).join(' '));
  };
  r.onerror = e => { VC.err = (e && e.error) || 'errore'; };
  r.onend = () => { if (VC.rec === r) vcFine(); };
  vcStato('ascolto');
  try { r.start(); } catch (e) { VC.rec = null; VC.ascolta = false; VC.manuale = true; vcStato('tocca'); return; }
  clearTimeout(VC.timer);
  VC.timer = setTimeout(() => { if (VC.rec === r && !partito) { VC.err = 'non-parte'; try { r.abort(); } catch (e) { vcFine(); } } }, tocco ? 15000 : 6000);
}
function vcCampo(v) { const q = $('#ass-q'); if (q) { q.value = v; UI.bozza['ass.q'] = v; assAltezza(q); } }
function vcFerma(muto) {
  if (muto) VC.detto = '';
  const r = VC.rec; if (!r) return;
  if (muto) { VC.rec = null; VC.ascolta = false; try { r.abort(); } catch (e) { /* già fermo */ } vcMostra(); return; }
  try { r.stop(); } catch (e) { vcFine(); }
}
function vcFine() {
  clearTimeout(VC.timer);
  const err = VC.err, detto = VC.detto.trim(), base = VC.base;
  Object.assign(VC, {rec: null, ascolta: false, err: '', detto: '', base: ''});
  if (['not-allowed', 'service-not-allowed'].includes(err)) { vcSpegni(); toast('Per parlare serve il permesso del microfono. Intanto puoi scrivere, o usare il microfono della tastiera.', true); return; }
  if (err === 'non-parte' && !detto) { VC.manuale = true; if (VC.on) vcStato('tocca'); return; }
  if (!detto) {
    vcCampo(base);
    if (!VC.on) { vcMostra(); return; }
    if (++VC.zitti >= 2 || VC.manuale || ['audio-capture', 'network', 'language-not-supported'].includes(err)) { vcStato('tocca'); if (err && !['no-speech', 'aborted'].includes(err)) toast(vcErr(err), true); return; }
    vcAscolta(false); return;
  }
  VC.zitti = 0;
  if (VC_BASTA.test(normA(detto))) { vcCampo(base); vcSpegni('A dopo.'); return; }
  vcCampo(''); delete UI.bozza['ass.q'];
  vcStato('penso');
  assChiedi([base, detto].filter(Boolean).join(' '));
}
function vcErr(e) {
  if (e === 'audio-capture') return 'Il microfono non è disponibile.';
  if (e === 'network') return 'Per capire la voce serve la rete.';
  if (e === 'language-not-supported') return 'La voce in italiano non c’è su questo dispositivo: usa il microfono della tastiera.';
  return 'Non ho capito: riprova, o scrivi.';
}
const vcPulito = t => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*(?:[-•*]|\d+[.)])\s+/gm, '').replace(/[#_`>]/g, '').replace(/\s*\n+\s*/g, '. ').replace(/\.\s*\./g, '.').replace(/\s{2,}/g, ' ').trim();
function vcRisposta(testo) {
  if (!VC.on) return;
  const t = vcPulito(testo);
  if (!t || !VC.leggi || !vcLeggeQui()) { vcDopo(); return; }
  vcParla(t).then(() => vcDopo(), () => vcDopo());
}
function vcDopo() {
  if (!VC.on || VC.ascolta) return;
  if (AS.busy) { vcStato('penso'); return; }
  if (VC.manuale) vcStato('tocca'); else vcAscolta(false);
}
let VC_VOCE;
function vcVoce() {
  if (VC_VOCE !== undefined) return VC_VOCE;
  let vs = []; try { vs = speechSynthesis.getVoices(); } catch (e) { vs = []; }
  vs = vs.filter(v => /^it(-|_|$)/i.test(v.lang));
  if (!vs.length) return null;   // le voci arrivano dopo: si riprova la volta dopo
  VC_VOCE = vs.find(v => /it-IT/i.test(v.lang) && /premium|enhanced|natural|neural/i.test(v.name)) || vs.find(v => /it-IT/i.test(v.lang) && v.localService) || vs[0];
  return VC_VOCE;
}
function vcParla(t) {
  const mio = ++VC.dice; vcStato('parlo');
  return new Promise(res => {
    let u;
    try { u = new SpeechSynthesisUtterance(t.slice(0, 2000)); } catch (e) { res(); return; }
    u.lang = 'it-IT'; const v = vcVoce(); if (v) { try { u.voice = v; } catch (e) { /* resta quella di partenza */ } }
    const fine = () => { clearInterval(tic); if (VC.dice === mio) { if (VC.stato === 'parlo') VC.stato = ''; res(); } };
    u.onend = fine; u.onerror = fine;
    const tic = setInterval(() => { try { if (!speechSynthesis.speaking && !speechSynthesis.pending) fine(); else if (speechSynthesis.paused) speechSynthesis.resume(); } catch (e) { fine(); } }, 800);
    try { speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { fine(); }
  });
}
