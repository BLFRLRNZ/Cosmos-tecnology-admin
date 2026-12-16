// Google finto per provare il pannello del ponte nel browser: esegue il ponte vero (apps-script/claude-ponte.gs) con un
// foglio in memoria e un'API di Claude finta, e serve la pagina come HtmlService, con un google.script.run che chiama
// le funzioni dello script (solo quelle pubbliche, con dati e risposte che passano da JSON come su Google).
// Uso: node test/fake_pannello.js PORTA
const http = require('http'), fs = require('fs'), path = require('path');
const {crea, foglioFinto} = require('./gs_sandbox');

const port = +process.argv[2];
const OWNER = 'ponte.bar@gmail.com';
let chi = OWNER, ritardo = 120, modo = 'ok';
const F = foglioFinto(), calls = [];
const BASE = {leggibile: true, prodotto: 'Farina 00', marca: 'Molino del Borgo', ean: '', lotto: 'MR-2611A', scadenza: '2027-05-31', tipoScadenza: 'preferibilmente',
  confezionamento: '', quantita: 25, unita: 'kg', ingredienti: '', allergeni: [], tracce: [], conservazione: '', dubbi: []};
let pubblicato = null;   // il ponte «su GitHub», per l'aggiornamento dalla console (lo mette la prova con /__pubblica)
const UrlFetchApp = {fetch: (url, o) => {
  if (/^https:\/\/(raw\.githubusercontent\.com|blfrlrnz\.github\.io)\//.test(url)) {
    calls.push({url}); return {getResponseCode: () => (pubblicato ? 200 : 404), getContentText: () => pubblicato || 'Not Found'};
  }
  const body = JSON.parse(o.payload), key = o.headers['x-api-key'];
  calls.push({url, body, key});
  const reply = (code, b) => ({getResponseCode: () => code, getContentText: () => JSON.stringify(b)});
  const err = (code, type, message) => reply(code, {type: 'error', error: {type, message}});
  if (/RIFIUTATA/.test(key)) return err(401, 'authentication_error', 'invalid x-api-key');
  if (!/^claude-(haiku|sonnet)-5-5$/.test(body.model)) return err(404, 'not_found_error', 'model: ' + body.model);
  if (modo === 'crediti') return err(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.');
  if (Array.isArray(body.system) && /^Sei l’assistente di Cosmos/.test(body.system[0].text)) return reply(200, assistenteFinto(body));   // l'assistente della console
  if (Array.isArray(body.system) && /^Sei l’assistente di Atlas/.test(body.system[0].text))   // l'assistente di Atlas: una risposta qualsiasi, ma da assistente
    return reply(200, {id: 'msg_at', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{type: 'text', text: 'In magazzino ci sono 140 sacchi di Cemento 32,5 R: sopra la scorta minima di 60.'}],
      usage: {input_tokens: 8200, output_tokens: 60, cache_read_input_tokens: 6000}});
  const piccola = body.max_tokens === 64;
  return reply(200, {id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn',
    content: [{type: 'text', text: piccola ? 'ok' : JSON.stringify(BASE)}], usage: piccola ? {input_tokens: 14, output_tokens: 2} : {input_tokens: 3200, output_tokens: 420}});
}};
const src = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'claude-ponte.gs'), 'utf8');

// l'assistente della console, finto: dalla domanda sceglie uno strumento; dal risultato scrive la risposta (o «Confermi?»)
const testoDi = c => typeof c === 'string' ? c : c.filter(b => b.type === 'text').map(b => b.text).join('\n');
function assistenteFinto(body) {
  const m = body.messages, u = m[m.length - 1], usage = {input_tokens: 9000, output_tokens: 180, cache_read_input_tokens: 6000};
  const msg = (content, stop) => ({id: 'msg_a', type: 'message', role: 'assistant', model: body.model, stop_reason: stop || 'end_turn', content, usage});
  const risultato = Array.isArray(u.content) && u.content.find(b => b.type === 'tool_result');
  if (risultato) {
    const uso = m[m.length - 2].content.find(b => b.type === 'tool_use'), r = JSON.parse(risultato.content);
    if (r.errore) return msg([{type: 'text', text: r.errore}]);
    if (uso.name === 'cerca_clienti') return msg([{type: 'text', text: r.quanti ? `Da seguire ce ne sono ${r.quanti}: ${r.clienti.map(c => `**${c.nome}** (${c.stato.toLowerCase()})`).join(', ')}.` : 'Nessuno da seguire: tutti in regola.'}]);
    if (uso.name === 'incassi') return msg([{type: 'text', text: `Quest’anno hai incassato ${r.totale}.`}]);
    if (uso.name === 'apri') return msg([{type: 'text', text: 'Ecco la scheda.'}]);
    if (r.preparato) return msg([{type: 'text', text: `Ho preparato il riepilogo: ${r.riepilogo}. Confermi?`}]);
    return msg([{type: 'text', text: 'Fatto il controllo.'}]);
  }
  const q = testoDi(u.content).replace(/^\[Console\][^\n]*\n\n/, '').trim(), uso = (name, input) => msg([{type: 'thinking', thinking: 'Uso ' + name + '.', signature: 'firma-' + name},
    {type: 'tool_use', id: 'tu_' + Math.random().toString(36).slice(2, 8), name, input}], 'tool_use');
  let x;
  if (/da seguire/i.test(q)) return uso('cerca_clienti', {stato: 'da_seguire'});
  if (/incassat/i.test(q)) return uso('incassi', {});
  if ((x = /pagamento di (.+?)\??$/i.exec(q))) return uso('registra_pagamento', {cliente: x[1]});
  if ((x = /email di attivazione a (.+?)\??$/i.exec(q))) return uso('manda_email_attivazione', {cliente: x[1]});
  if ((x = /^elimina (.+?)\??$/i.exec(q))) return uso('elimina_cliente', {cliente: x[1]});
  if ((x = /scheda di (.+?)\??$/i.exec(q))) return uso('apri', {schermata: 'cliente', cliente: x[1]});
  if (/avviso/i.test(q)) return uso('salva_avviso', {testo: 'Lunedì mattina il servizio si aggiorna: le app funzionano lo stesso.', a: 'tutti', app: 'tutte'});
  return msg([{type: 'text', text: 'Posso aiutarti con clienti, pagamenti, avvisi e impostazioni.'}]);
}
const s = crea(src, {SpreadsheetApp: F.app, UrlFetchApp, attivo: () => chi, email: OWNER});

// google.script.run come lo mette Google nelle pagine di HtmlService: withSuccessHandler/withFailureHandler e poi la funzione
const SHIM = `<script>window.google = {script: {run: (function () {
  function runner(ok, ko) {
    return new Proxy({}, {get: function (t, fn) {
      if (fn === 'withSuccessHandler') return function (f) { return runner(f, ko); };
      if (fn === 'withFailureHandler') return function (f) { return runner(ok, f); };
      return function () {
        var args = Array.prototype.slice.call(arguments);
        fetch('/__rpc', {method: 'POST', body: JSON.stringify({fn: fn, args: args})}).then(function (r) { return r.json(); })
          .then(function (j) { if ('errore' in j) { if (ko) ko(new Error(j.errore)); } else if (ok) ok(j.r); }, function (e) { if (ko) ko(e); });
      };
    }});
  }
  return runner(null, null);
})()}};</script>`;

const conDate = x => x && typeof x === 'object' && (typeof x.getTime === 'function' || Object.values(x).some(conDate));

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    const send = (code, obj, type = 'application/json; charset=utf-8') => {
      res.writeHead(code, {'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store'});
      res.end(typeof obj === 'string' ? obj : JSON.stringify(obj));
    };
    try {
      switch (u.pathname) {
        case '/macros/s/PROVA/exec': {
          const e = {parameter: Object.fromEntries(u.searchParams), postData: req.method === 'POST' ? {contents: body} : undefined};
          s.NUOVA_PONTE = undefined;   // ogni richiesta è un'esecuzione nuova, come su Google
          const out = req.method === 'POST' ? s.doPost(e) : s.doGet(e);
          // come HtmlService: titolo e meta (il viewport di addMetaTag) li mette Google nella pagina che fa da cornice
          const metas = Object.entries(out.metas || {}).map(([n, c]) => `<meta name="${n}" content="${c}">`).join('\n');
          if (out.html != null) return send(200, out.html.replace('<head>', `<head>\n${metas}\n<title>${out.title}</title>\n${SHIM}`), 'text/html; charset=utf-8');
          return send(200, out.t);
        }
        case '/macros/s/VECCHIO/exec':   // un ponte di prima (versione 3): alle richieste dell'app risponde come a un bar sconosciuto
          return send(200, {ok: false, errore: 'codice'});
        case '/__rpc': {
          const {fn, args} = JSON.parse(body);
          if (typeof s[fn] !== 'function' || /_$/.test(fn)) return send(200, {errore: 'Script function not found: ' + fn});
          setTimeout(() => {
            try {
              s.NUOVA_PONTE = undefined;
              const r = s[fn](...JSON.parse(JSON.stringify(args)));
              if (conDate(r)) return send(200, {errore: 'google.script.run non passa le date'});
              send(200, {r: r === undefined ? null : JSON.parse(JSON.stringify(r))});
            } catch (err) { send(200, {errore: 'Error: ' + err.message}); }
          }, ritardo);
          return;
        }
        case '/__chi': chi = body; return send(200, {ok: true});
        case '/__pubblica': pubblicato = body || null; return send(200, {ok: true});
        case '/__claude': modo = body; return send(200, {ok: true});
        case '/__ritardo': ritardo = +body; return send(200, {ok: true});
        case '/__state': return send(200, {sheets: Object.fromEntries(Object.entries(F.sheets).map(([k, v]) => [k, v.rows])), props: Object.fromEntries(s.props), calls, triggers: s.triggers.map(x => ({fn: x.fn, h: x.h, tz: x.tz})), inviate: s.inviate});
        default: return send(404, {});
      }
    } catch (e) { send(500, {errore: String((e && e.stack) || e)}); }
  });
}).listen(port, '127.0.0.1', () => console.log('pronto'));
