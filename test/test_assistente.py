"""L'assistente di Cosmos (dal ponte 20) nel browser, a misura di telefono e su schermo grande: lo script vero del ponte
gira in test/fake_pannello.js con un Claude finto che sceglie gli strumenti dalla domanda. Il fumetto in alto apre la
chat; le domande passano dal ponte giro per giro e gli strumenti li esegue la console sui suoi dati; i clienti trovati
sono le righe della console; le modifiche sono riepiloghi da confermare con un tocco o con «sì», quelle che tolgono
qualcosa solo con il tasto rosso; «Lascia stare»; la scheda aperta dall'assistente con «Assistente» per tornare; nuova
conversazione; senza chiave e con un ponte di prima; il costo in Impostazioni → Claude; la chat accanto alla pagina
sullo schermo grande."""
import datetime, json, pathlib, re, socket, subprocess, urllib.request, zoneinfo
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIR = ROOT / "test" / "screenshot" / "assistente"; DIR.mkdir(parents=True, exist_ok=True)
SENZA_TOAST = "#toast{display:none!important}"
fails = []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: re.sub(r"[  ]", " ", s)
def libera():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); n = s.getsockname()[1]; s.close(); return n
PORT = libera(); BASE = f"http://127.0.0.1:{PORT}"; URL = BASE + "/macros/s/PROVA/exec"
OWNER = "ponte.bar@gmail.com"
OGGI = datetime.datetime.now(zoneinfo.ZoneInfo("Europe/Rome")).date()
fake = subprocess.Popen(["node", str(ROOT / "test" / "fake_pannello.js"), str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
assert fake.stdout.readline().strip() == "pronto"
def post(path, body): return json.loads(urllib.request.urlopen(urllib.request.Request(BASE + path, data=body.encode(), method="POST")).read())
def rpc(*a): return post("/__rpc", json.dumps({"fn": "pannello", "args": list(a)}))["r"]
def stato(): return json.loads(urllib.request.urlopen(BASE + "/__state").read())
def attendi(pg): pg.wait_for_function("!document.querySelector('.busy') && !AS.busy"); pg.wait_for_timeout(80)
def testo(pg, sel): return T(pg.locator(sel).inner_text())
def toast(pg):
    try: pg.wait_for_selector("#toast .toast", timeout=3000)
    except Exception: return ""
    return T(" | ".join(pg.locator("#toast .toast").all_inner_texts()))
def chiedi(pg, q):   # scrive nella chat e manda con Invio; aspetta la risposta
    pg.fill("#ass-q", q); pg.press("#ass-q", "Enter"); pg.wait_for_timeout(100); attendi(pg)
ultima = lambda pg: pg.locator("#sheet .ass-log > .ass-ai").last

post("/__ritardo", "60")
rpc("chiave", {"chiave": "sk-ant-api03-Buona0123456789abcdefghij-K7Qz"})
rpc("impostazioni", {"indirizzo": "https://script.google.com/macros/s/AKfycbPROVA0123456789abcdefghij/exec", "contatto": "Lorenzo, 333 1234567"})
iso = lambda d: d.isoformat()
cC = rpc("aggiungi", {"nome": "Bar Centrale", "piano": "mensile", "canone": "39,90", "inizio": iso(OGGI)})["codice"]          # primo canone da pagare oggi
cS = rpc("aggiungi", {"nome": "Bar Stazione", "piano": "mensile", "canone": "39", "inizio": iso(OGGI - datetime.timedelta(days=12))})["codice"]   # in ritardo
cE = rpc("aggiungi", {"nome": "Edil Sud", "prodotto": "atlas", "email": "ufficio@edilsud.it", "assistente": "si"})["codice"]   # senza abbonamento

try:
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="it-IT", timezone_id="Europe/Rome", color_scheme="dark")
        for h in ("https://fonts.googleapis.com/**", "https://fonts.gstatic.com/**"): ctx.route(h, lambda r: r.abort())
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "ERR_FAILED" not in m.text else None)
        pg.goto(URL); pg.wait_for_selector(".tabs button")

        # ---------- il fumetto in alto apre la chat ----------
        btn = pg.locator(".top .ass-btn")
        check(btn.is_visible() and btn.get_attribute("aria-label") == "Assistente", "sul telefono il fumetto dell’assistente in alto, accanto ad Aggiorna")
        btn.click(); pg.wait_for_timeout(200)
        check(testo(pg, "#sheet .sh-head h2") == "Assistente" and pg.locator("#sheet .ass-sugg .dchip").count() == 5 and "Registra il pagamento di Bar" in testo(pg, "#sheet .ass-sugg")
              and "confermi tu" in testo(pg, "#sheet .ass-intro") and pg.locator("#ass-q").is_visible() and pg.locator("#sheet .ass-mic").is_visible(),
              "la chat: cosa sa fare, cinque suggerimenti presi dai clienti veri, il campo e il microfono")
        pg.screenshot(path=str(DIR / "01_chat.png"), style=SENZA_TOAST)

        # ---------- una domanda: Claude usa uno strumento, la console lo esegue, la risposta arriva ----------
        pg.click("#sheet .ass-sugg .dchip >> nth=0"); pg.wait_for_timeout(100); attendi(pg)
        r = testo(pg, "#sheet .ass-log")
        check("Chi è da seguire oggi?" in testo(pg, "#sheet .ass-tu") and "Da seguire ce ne sono 2" in r and "Bar Centrale" in r and "Bar Stazione" in r and "Edil Sud" not in r,
              f"«Chi è da seguire oggi?»: la risposta dai dati veri, due clienti ({r[:120]})")
        righe = pg.locator("#sheet .ass-righe .row")
        check(righe.count() == 2 and righe.first.get_attribute("data-act") == "ass-cliente", "sotto la risposta le righe dei clienti, da toccare")
        pg.screenshot(path=str(DIR / "02_da_seguire.png"), style=SENZA_TOAST)
        st = stato()
        domande = [x for x in st["sheets"]["Letture"][1:] if x[3] == "console"]
        check(len(domande) == 2 and "strumenti: cerca_clienti" in domande[0][8], "due giri passati dal ponte, nel registro come «Console»")

        # ---------- un pagamento: riepilogo, Conferma ----------
        chiedi(pg, "Registra il pagamento di Bar Centrale")
        carta = pg.locator("#sheet .ass-carta").last
        dl = T(carta.locator("dl").inner_text())
        check(carta.count() == 1 and "Pagamento ricevuto" in T(carta.inner_text()) and "39,90 €" in dl and "Bonifico" in dl and "Copre fino al" in dl and "Confermi?" in testo(pg, "#sheet .ass-log > .ass-ai:last-child"),
              f"«Registra il pagamento»: il riepilogo con il canone e il periodo che copre, e «Confermi?» ({dl})")
        check(len(st["sheets"]["Pagamenti"]) == 1, "prima della conferma non c’è niente nel foglio")
        pg.screenshot(path=str(DIR / "03_pagamento.png"), style=SENZA_TOAST)
        carta.locator("[data-act=ass-conferma]").click(); pg.wait_for_function("!document.querySelector('#sheet .ass-carta.s-lavoro')"); attendi(pg)
        pp = stato()["sheets"]["Pagamenti"]
        check(len(pp) == 2 and pp[1][2] == cC and pp[1][4] == 39.9 and pp[1][5] == "bonifico", f"confermato: il pagamento nel foglio ({pp[-1]})")
        check("Fatto" in T(carta.locator(".ass-carta-h").inner_text()) and "Pagamento registrato." in T(carta.inner_text()) and carta.locator("[data-act=ass-conferma]").count() == 0, "la carta dice «Fatto», senza più i tasti")
        check(pg.evaluate("ST.bar.find(b => b.codice === '%s').abb.fase" % cC) == "regola", "la console si aggiorna: Bar Centrale in regola")

        # ---------- «sì» al posto del tocco; l'email di attivazione ----------
        chiedi(pg, "Manda l’email di attivazione a Edil Sud")
        dl = T(pg.locator("#sheet .ass-carta").last.locator("dl").inner_text())
        check("ufficio@edilsud.it" in dl and OWNER in dl and cE in dl, f"l’email: a chi, da quale account, con il codice ({dl})")
        n0 = len(stato()["inviate"])
        chiedi(pg, "sì")
        inv = stato()["inviate"]
        check(len(inv) == n0 + 1 and inv[-1]["to"] == "ufficio@edilsud.it" and inv[-1]["subject"] == "Atlas · Attivazione del servizio" and testo(pg, "#sheet .ass-log > .ass-ai:last-child") == "Fatto.",
              "«sì» conferma senza chiedere a Claude: l’email parte, e la chat dice «Fatto.»")

        # ---------- eliminare: solo con il tasto rosso ----------
        chiedi(pg, "Elimina Bar Stazione")
        carta = pg.locator("#sheet .ass-carta").last
        check("rossa" in carta.get_attribute("class") and carta.locator(".btn.dan").inner_text().strip() == "Elimina", "eliminare: la carta rossa con il tasto «Elimina»")
        chiedi(pg, "sì")
        check(testo(pg, "#sheet .ass-log > .ass-ai:last-child") == "Per questo tocca il tasto rosso." and any(r[1] == cS for r in stato()["sheets"]["Bar"]), "«sì» non elimina: ci vuole il tasto rosso")
        pg.screenshot(path=str(DIR / "04_elimina.png"), style=SENZA_TOAST)
        carta.locator(".btn.dan").click(); pg.wait_for_function("!document.querySelector('#sheet .ass-carta.s-lavoro')"); attendi(pg)
        check(not any(r[1] == cS for r in stato()["sheets"]["Bar"]) and "Fatto" in T(carta.inner_text()), "con il tasto rosso: eliminato")

        # ---------- lascia stare ----------
        chiedi(pg, "Pubblica un avviso per tutti i clienti")
        carta = pg.locator("#sheet .ass-carta").last
        check("Lunedì mattina" in T(carta.inner_text()) and "Tutti i clienti" in T(carta.inner_text()), "un avviso: il riepilogo con il testo e a chi va")
        carta.locator("[data-act=ass-lascia]").click(); pg.wait_for_timeout(150)
        check("Lasciato stare" in T(carta.inner_text()) and len(stato()["sheets"]["Avvisi"]) == 1, "«Lascia stare»: l’avviso non si pubblica")

        # ---------- la scheda aperta dall'assistente, e ritorno ----------
        chiedi(pg, "Apri la scheda di Edil Sud")
        pg.wait_for_timeout(200)
        check(testo(pg, "#sheet .sh-head h2") == "Edil Sud" and pg.locator("#sheet .ass-torna").is_visible(), "«Apri la scheda»: si apre il cliente, con «Assistente» per tornare")
        pg.click("#sheet .ass-torna"); pg.wait_for_timeout(200)
        check(testo(pg, "#sheet .sh-head h2") == "Assistente" and pg.locator("#sheet .ass-tu").count() >= 6, "tornando, la conversazione è ancora lì")
        pg.locator("#sheet .ass-righe .row").first.click(); pg.wait_for_timeout(200)
        check(pg.locator("#sheet .ass-torna").count() == 1, "anche dalle righe dei clienti la scheda ha «Assistente»")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
        pg.click(".tabs [data-v=clienti]"); pg.locator("#lista .row").first.click(); pg.wait_for_timeout(200)
        check(pg.locator("#sheet .ass-torna").count() == 0, "dall’elenco dei clienti la scheda si apre come sempre")
        pg.keyboard.press("Escape")

        # ---------- nuova conversazione; senza chiave; ponte di prima ----------
        pg.click(".top .ass-btn"); pg.wait_for_timeout(150)
        pg.click("#sheet [data-act=ass-nuova]"); pg.wait_for_timeout(100)
        check(pg.locator("#sheet .ass-log").count() == 0 and pg.locator("#sheet .ass-sugg").count() == 1 and pg.evaluate("AS.msg.length") == 0, "«Nuova conversazione»: si riparte da capo")
        v0 = pg.evaluate("ST.versione")
        pg.evaluate("ST.versione = 19; render()")
        check("serve il ponte 20" in testo(pg, "#sheet .ass-intro") and pg.locator("#sheet .ass-intro [data-act=aggiorna-ponte]").count() == 1 and pg.locator("#ass-q").count() == 0,
              "con un ponte di prima: invece della chat, l’aggiornamento")
        pg.evaluate(f"ST.versione = {v0}; ST.chiave.impostata = false; render()")
        check("serve la chiave API" in testo(pg, "#sheet .ass-intro") and pg.locator("#sheet .ass-intro [data-act=chiave]").count() == 1, "senza chiave: dove si imposta")
        pg.evaluate("ST.chiave.impostata = true; render()")
        pg.keyboard.press("Escape")

        # ---------- il costo, in Impostazioni → Claude ----------
        pg.locator("[data-act=tab][data-v=impostazioni]:visible").first.click(); pg.click(".setidx [data-v=claude]"); pg.wait_for_timeout(150)
        u = stato()["props"]
        k = json.loads(u["console|uso"])
        check(k["n"] == 6 and re.search(r"Questo mese: 6 richieste, [\d,]+ \$", testo(pg, "#cfg-ass")) is not None, f"Impostazioni → Claude: le richieste del mese all’assistente, e il costo ({testo(pg, '#cfg-ass')[-60:]})")

        # ---------- schermo grande: la chat accanto alla pagina ----------
        pg.set_viewport_size({"width": 1180, "height": 820}); pg.wait_for_timeout(200)
        nav = pg.locator(".tabs .nav-ass")
        check(nav.is_visible() and "Assistente" in nav.inner_text(), "schermo grande: «Assistente» in cima alla colonna a sinistra")
        nav.click(); pg.wait_for_timeout(300)
        box = pg.locator("#sheet .sheet").bounding_box()
        check(box["x"] + box["width"] >= 1178 and box["height"] >= 818 and pg.locator("#sheet .scrim").is_hidden(), "la chat si apre a destra, accanto alla pagina, senza velo")
        chiedi(pg, "Quanto ho incassato questo mese?")
        check("39,90 €" in testo(pg, "#sheet .ass-log"), "e risponde lì: «hai incassato 39,90 €»")
        pg.click(".tabs [data-v=incassi]"); pg.wait_for_timeout(200)
        check(pg.locator("#sheet .sheet").is_visible() and testo(pg, "#sheet .sh-head h2") == "Assistente", "si può cambiare pagina con la chat aperta accanto")
        pg.screenshot(path=str(DIR / "05_computer.png"), style=SENZA_TOAST)
        check(not errs, f"nessun errore nella pagina ({errs[:3]})")
        br.close()
finally:
    fake.kill()
print(f"\n{len(fails)} controlli falliti" if fails else "\nAssistente di Cosmos: tutto a posto")
raise SystemExit(1 if fails else 0)
