"""La console del ponte nel browser, a misura di telefono: lo script vero (apps-script/claude-ponte.gs) gira in un Google finto
(test/fake_pannello.js) che serve la pagina come HtmlService e risponde a google.script.run.
Primo avvio guidato (chiave provata prima di salvarla, indirizzo per i bar, primo cliente con il codice da mandare: WhatsApp,
copia, e l'email di attivazione che manda il ponte, con l'email scritta lì se manca o già nel nuovo cliente),
abbonamento (primo canone, pagamento proposto e registrato, modifica e rimozione), servizio scelto a mano, piano,
interventi da fatturare, anagrafica con telefono ed email, anagrafica dal bar (vuoti riempiti, diversi proposti con «Usa» e «Tieni il mio»), nuovo codice, Claude con il tetto e le letture, testo che resta
mentre il ponte risponde, clienti da seguire e badge, incassi e margini, avvisi ai bar, regole degli abbonamenti, riepilogo
per email, impostazioni di Claude, avviso dei crediti finiti, ricerca fra molti clienti, eliminazione, Cosmos con più app
(la casa delle app, Atlas con i suoi clienti e i suoi avvisi, filtri per app), aspetto (grafite, chiaro, come il dispositivo),
computer e pagina chiusa a chi non è il proprietario."""
import datetime, json, pathlib, re, socket, subprocess, sys, urllib.request, zoneinfo
from urllib.parse import unquote
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "test" / "screenshot"; SHOTS.mkdir(exist_ok=True)
DIR = SHOTS / "pannello"; DIR.mkdir(exist_ok=True)
SENZA_TOAST = "#toast{display:none!important}"   # nelle foto delle pagine, senza i messaggi passeggeri
fails = []
def check(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
T = lambda s: re.sub(r"[  ]", " ", s)

def libera():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); n = s.getsockname()[1]; s.close(); return n
PORT = libera()
BASE = f"http://127.0.0.1:{PORT}"
URL = BASE + "/macros/s/PROVA/exec"
OWNER = "ponte.bar@gmail.com"
OGGI = datetime.datetime.now(zoneinfo.ZoneInfo("Europe/Rome")).date()
iso = lambda d: d.isoformat()
def piu_mesi(d, n):   # come piuMesi_ del ponte: lo stesso giorno n mesi dopo, il 31 diventa l'ultimo del mese
    m = d.month - 1 + n; y = d.year + m // 12; m = m % 12 + 1
    fine = (datetime.date(y + (m == 12), m % 12 + 1, 1) - datetime.timedelta(days=1)).day
    return datetime.date(y, m, min(d.day, fine))
giorni = lambda n: OGGI + datetime.timedelta(days=n)
fake = subprocess.Popen(["node", str(ROOT / "test" / "fake_pannello.js"), str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
assert fake.stdout.readline().strip() == "pronto"

def post(path, body):
    return json.loads(urllib.request.urlopen(urllib.request.Request(BASE + path, data=body.encode(), method="POST")).read())
def ctl(path, body=""): return post(path, body)
def stato(): return json.loads(urllib.request.urlopen(BASE + "/__state").read())
def rpc(*args): return post("/__rpc", json.dumps({"fn": "pannello", "args": list(args)}))
def bar_app(codice, leggi=False, foto=1):   # l'app Hestia di un bar: controlla l'abbonamento o legge un'etichetta
    if not leggi: return json.loads(urllib.request.urlopen(URL + "?codice=" + codice + "&app=prova1").read())
    return post("/macros/s/PROVA/exec", json.dumps({"codice": codice, "cosa": "lotto", "foto": [{"tipo": "image/jpeg", "dati": "AAEC/w=="}] * foto}))
def attendi(pg): pg.wait_for_function("!document.querySelector('.busy')"); pg.wait_for_timeout(60)
def clic(pg, sel):   # svuota gli avvisi, clicca e aspetta che il ponte abbia risposto
    pg.evaluate("document.getElementById('toast').replaceChildren()"); pg.click(sel); attendi(pg)
def invio(pg, sel):
    pg.evaluate("document.getElementById('toast').replaceChildren()"); pg.press(sel, "Enter"); attendi(pg)
def toast(pg):       # gli avvisi comparsi dopo l'ultima azione
    try: pg.wait_for_selector("#toast .toast", timeout=3000)
    except Exception: return ""
    return T(" | ".join(pg.locator("#toast .toast").all_inner_texts()))
def aperto(pg): return pg.locator("#sheet").is_visible()
def testo(pg, sel): return T(pg.locator(sel).inner_text())
CHIUDI = "#sheet .sh-head [data-act=chiudi]"
def sub(pg, v): pg.click(f"#sheet [data-act=sub][data-v={v}]"); pg.wait_for_timeout(80)
def sezione(pg, k):   # Impostazioni → una sezione (sul telefono dall'elenco, su schermo grande accanto)
    pg.locator("[data-act=tab][data-v=impostazioni]:visible").first.click(); pg.click(f".setidx [data-act=sez][data-v={k}]"); pg.wait_for_timeout(120)
def riga_bar(codice): return next((x for x in stato()["sheets"]["Bar"] if x[1] == codice), None)

try:
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, color_scheme="light", is_mobile=True, has_touch=True, locale="it-IT", timezone_id="Europe/Rome")
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        for h in ("https://fonts.googleapis.com/**", "https://fonts.gstatic.com/**"): ctx.route(h, lambda r: r.abort())
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "ERR_FAILED" not in m.text else None)

        # ---------- primo avvio ----------
        pg.goto(URL)
        check(pg.locator(".guida li").count() == 3 and pg.locator(".guida li.ok").count() == 0 and pg.locator("#lista").count() == 0, "primo avvio: tre passi da fare, niente elenco vuoto")
        check(pg.locator(".tabs > button:visible").count() == 5 and pg.locator(".tabs [aria-current=page]").get_attribute("data-v") == "app" and pg.locator(".top [data-act=tab][data-v=impostazioni]").is_visible(),
              "in basso cinque sezioni, sulla casa delle app; le impostazioni con l’ingranaggio in alto")
        check(pg.title() == "Cosmos" and testo(pg, ".top .names b") == "Cosmos" and pg.locator("#le-app .row").count() == 2 and testo(pg, "#le-app").count("Ancora nessun cliente") == 2,
              "si chiama Cosmos: nella casa le app, Hestia e Atlas, ancora senza clienti")
        pg.screenshot(path=str(DIR / "01_primo_avvio.png"), full_page=True, style=SENZA_TOAST)
        st = stato()["sheets"]
        check(all(n in st for n in ("Bar", "Letture", "Pagamenti", "Interventi", "Avvisi")) and st["Bar"][0][2] == "Servizio", "aprendo il pannello i fogli si preparano da soli")
        pg.click(".guida [data-act=chiave]")
        pg.fill("[data-k=chiave]", "abc"); clic(pg, "[data-act=salva-chiave]")
        check("sk-ant-" in testo(pg, "#ferr"), "chiave dal formato sbagliato: errore nel foglio")
        pg.fill("[data-k=chiave]", "sk-ant-api03-RIFIUTATA-00000000000000000000"); clic(pg, "[data-act=salva-chiave]")
        check("non accetta" in testo(pg, "#ferr") and "CHIAVE_API" not in stato()["props"], "chiave rifiutata da Claude: non si salva")
        pg.fill("[data-k=chiave]", "  sk-ant-api03-Buona0123456789abcdefghij-K7Qz  "); invio(pg, "[data-k=chiave]")
        check(not aperto(pg) and "claude-haiku-5-5 risponde" in toast(pg) and stato()["props"].get("CHIAVE_API") == "sk-ant-api03-Buona0123456789abcdefghij-K7Qz", "chiave buona (con Invio): provata e salvata")
        pg.click(".guida [data-act=indirizzo]")
        pg.fill("[data-k=indirizzo]", "https://script.google.com/macros/s/AKfycbPROVA0123456789abcdefghij/dev"); clic(pg, "[data-act=salva-indirizzo]")
        check("/exec" in testo(pg, "#ferr"), "indirizzo di prova /dev: dice di usare quello con /exec")
        IND = "https://script.google.com/macros/s/AKfycbPROVA0123456789abcdefghij/exec"
        pg.fill("[data-k=indirizzo]", IND.replace("/macros/", "/macros/u/1/") + "?authuser=1"); invio(pg, "[data-k=indirizzo]")
        check(not aperto(pg) and json.loads(stato()["props"]["IMPOSTAZIONI"])["indirizzo"] == IND, "indirizzo salvato, ripulito da account e parametri")

        # ---------- il primo cliente ----------
        pg.click(".guida [data-act=nuovo]")
        check(pg.locator("#sheet [data-seg=prodotto] [aria-pressed=true]").inner_text() == "Hestia" and pg.locator("#sheet [data-seg=prodotto] button").count() == 2, "nuovo cliente: si sceglie l’app, di partenza Hestia")
        check(pg.locator("#sheet [data-seg=piano] [aria-pressed=true]").inner_text() == "Mensile" and pg.locator("#sheet [data-k=inizio]").input_value() == iso(OGGI), "nuovo cliente: mensile, dall'inizio di oggi")
        check(pg.locator("#sheet [data-seg=assistente] [aria-pressed=true]").inner_text() == "Solo gestionale" and "chat Aiuto" in testo(pg, "#sheet"), "nuovo cliente: di partenza solo gestionale, con la spiegazione dei due piani")
        clic(pg, "[data-act=crea-cliente]")
        check("nome" in testo(pg, "#ferr"), "senza nome: errore")
        pg.fill("#sheet [data-k=nome]", "Bar Centrale"); clic(pg, "[data-act=crea-cliente]")
        check("canone" in testo(pg, "#ferr"), "con un piano serve il canone")
        pg.fill("#sheet [data-k=canone]", "39,90"); pg.fill("#sheet [data-k=note]", "cliente storico"); clic(pg, "[data-act=crea-cliente]")
        code = pg.locator("#sheet .code").inner_text()
        check(re.fullmatch(r"BF-[A-Z2-9]{4}-[A-Z2-9]{4}", code) and "Cliente aggiunto" in testo(pg, "#sheet .ok-banner") and pg.locator("#sheet [data-act=sub][aria-pressed=true]").inner_text() == "Cliente", f"creato ({code}): si apre sulla scheda Cliente, con codice e indirizzo")
        wa = pg.locator("#sheet a.btn[href^='https://wa.me/']")
        msg = unquote(wa.get_attribute("href").split("text=", 1)[1])
        check(IND in msg and code in msg and wa.get_attribute("target") == "_blank", "WhatsApp: messaggio con indirizzo e codice, in una finestra a parte")
        clic(pg, "[data-act=copia-msg]")
        check("copiato" in toast(pg).lower() and pg.evaluate("navigator.clipboard.readText()") == msg, "Copia il messaggio: negli appunti lo stesso testo")
        check("non si è ancora collegato." in testo(pg, "#sheet .conn") and ".." not in testo(pg, "#sheet .conn"), "il bar non si è ancora collegato")
        pg.screenshot(path=str(DIR / "02_nuovo_cliente.png"), style=SENZA_TOAST)

        # ---------- l’email di attivazione (ponte 19): il ponte la manda, a nome di Cosmos Technology ----------
        pg.click("#sheet [data-act=chiedi][data-v=email]"); pg.wait_for_timeout(150)
        conf = lambda: testo(pg, "#sheet .conn .conf")
        check("Manca l’email del bar." in conf() and f"Parte da {OWNER}, a nome di Cosmos Technology." in conf() and pg.evaluate("document.activeElement.dataset.k") == "ml.email",
              "«Manda per email» senza email del bar: la si scrive lì (il campo è già pronto), e dice da quale account parte")
        pg.screenshot(path=str(DIR / "02b_email_manca.png"), style=SENZA_TOAST)
        clic(pg, "#sheet [data-act=manda-email]")
        check(testo(pg, "#ml-err") == "Scrivi l’email del bar." and stato()["inviate"] == [], "vuota: lo dice, e non parte niente")
        pg.fill("[data-k='ml.email']", "bar@centrale"); invio(pg, "[data-k='ml.email']")
        check("non sembra giusta" in testo(pg, "#ml-err") and riga_bar(code)[11] == "" and len(ctx.pages) == 1, "un’email sbagliata (con Invio): errore lì, niente nel foglio, e Invio non apre WhatsApp")
        pg.fill("[data-k='ml.email']", " Info@BarCentrale.it "); invio(pg, "[data-k='ml.email']")
        inv = stato()["inviate"]
        check(len(inv) == 1 and inv[0]["to"] == "info@barcentrale.it" and inv[0]["name"] == "Cosmos Technology" and inv[0]["subject"] == "Hestia · Attivazione del servizio" and code in inv[0]["htmlBody"] and IND in inv[0]["htmlBody"],
              "«Salva e manda»: parte una email al bar, a nome di Cosmos Technology, con codice e indirizzo")
        check("Email mandata a info@barcentrale.it." in toast(pg) and riga_bar(code)[11] == "info@barcentrale.it" and pg.locator("#sheet .conn .conf").count() == 0 and len(ctx.pages) == 1,
              "l’email scritta è nell’anagrafica, la conferma si chiude, un avviso dice a chi è andata")
        check(re.fullmatch(r"Email mandata a info@barcentrale\.it, oggi \d\d:\d\d\.", testo(pg, "#sheet .conn .mandata")) is not None and pg.locator("[data-k='an.email']").input_value() == "info@barcentrale.it",
              "nella scheda resta scritto a chi e quando, e l’email è nel campo dell’anagrafica")
        pg.screenshot(path=str(DIR / "02c_email_mandata.png"), style=SENZA_TOAST)
        pg.click("#sheet [data-act=chiedi][data-v=email]"); pg.wait_for_timeout(150)
        check(conf().startswith("Mandare codice e indirizzo a info@barcentrale.it?") and pg.locator("#sheet .conn .conf input").count() == 0 and testo(pg, "#sheet .conn .conf [data-act=manda-email]") == "Manda",
              "con l’email nell’anagrafica la conferma dice solo a chi va")
        pg.click("#sheet .conn .conf [data-act=annulla]")
        check(pg.locator("#sheet .conf").count() == 0 and len(stato()["inviate"]) == 1, "Annulla: niente parte")
        v0 = pg.evaluate("ST.versione"); pg.evaluate("ST.versione = 18")   # una console già nuova con un ponte di prima: l’email chiede l’aggiornamento
        pg.click("#sheet [data-act=chiedi][data-v=email]"); pg.wait_for_timeout(150)
        check("serve il ponte 19" in conf() and pg.locator("#sheet .conn .conf [data-act=aggiorna-ponte]").count() == 1 and pg.locator("#sheet .conn .conf [data-act=manda-email]").count() == 0,
              "con il ponte 18: invece di mandare, propone di aggiornarlo da lì")
        pg.evaluate(f"ST.versione = {v0}"); pg.click("#sheet .conn .conf [data-act=annulla]")
        r = bar_app(code)
        check(r["ok"] and r["servizio"]["fase"] == "scadenza" and r["servizio"]["primo"] and r["servizio"]["giorni"] == 0 and r["lettura"], "il bar si collega: primo canone da pagare oggi, lettura attiva")

        # ---------- abbonamento: primo canone e pagamento ----------
        sub(pg, "abbonamento")
        check(testo(pg, "#sheet .stato b.t") == "Primo canone da pagare" and "Va pagato oggi." in testo(pg, "#sheet .stato") and "amb" in pg.locator("#sheet .stato").get_attribute("class"), "Abbonamento: primo canone da pagare oggi, in ocra")
        pg.click("[data-act=nuovo-pagamento]")
        FINO = iso(piu_mesi(OGGI, 1) - datetime.timedelta(days=1))
        check(pg.locator("[data-k='pg.importo']").input_value() == "39,90" and pg.locator("[data-k='pg.fino']").input_value() == FINO and pg.locator("[data-k='pg.data']").input_value() == iso(OGGI), f"pagamento proposto: 39,90 €, oggi, coperto fino al {FINO}")
        pg.screenshot(path=str(DIR / "03_pagamento.png"), style=SENZA_TOAST)
        pg.fill("[data-k='pg.importo']", "0"); clic(pg, "[data-act=salva-pagamento]")
        check("importo" in testo(pg, "#pg-err").lower(), "importo zero: errore nel modulo")
        pg.fill("[data-k='pg.importo']", "39,90"); pg.click("[data-seg='pg.metodo'] [data-v=contanti]"); clic(pg, "[data-act=salva-pagamento]")
        check("Pagamento registrato" in toast(pg) and testo(pg, "#sheet .stato b.t") == "In regola" and pg.locator("#mod-pag").count() == 0, "registrato: in regola, il modulo si chiude")
        pp = stato()["sheets"]["Pagamenti"]
        check(len(pp) == 2 and pp[1][2] == code and pp[1][4] == 39.9 and pp[1][5] == "contanti" and pp[1][6] == "'" + FINO, f"nel foglio «Pagamenti»: {pp[1]}")
        check(pg.locator("#sheet .list .row").count() == 1 and "39,90 €" in testo(pg, "#sheet .list .row"), "il pagamento nell'elenco")
        pg.click("#sheet [data-act=mod-pagamento]")
        check(pg.locator("[data-seg='pg.metodo'] [aria-pressed=true]").inner_text() == "Contanti" and pg.locator("[data-k='pg.importo']").input_value() == "39,90", "toccando il pagamento si riapre con i suoi dati")
        pg.fill("[data-k='pg.note']", "ricevuta 12"); clic(pg, "[data-act=salva-pagamento]")
        check(stato()["sheets"]["Pagamenti"][1][7] == "ricevuta 12" and len(stato()["sheets"]["Pagamenti"]) == 2, "modificato al suo posto")
        pg.click("#sheet [data-act=mod-pagamento]"); clic(pg, "[data-act=togli-pagamento]")
        check("Pagamento tolto" in toast(pg) and len(stato()["sheets"]["Pagamenti"]) == 1 and testo(pg, "#sheet .stato b.t") == "Primo canone da pagare", "Togli: torna il primo canone da pagare")
        pg.click("[data-act=nuovo-pagamento]"); clic(pg, "[data-act=salva-pagamento]")

        # ---------- servizio a mano e piano ----------
        clic(pg, "#sheet [data-act=modo][data-v=sospeso]")
        check("sola lettura" in toast(pg) and testo(pg, "#sheet .stato b.t") == "Sospeso a mano" and bar_app(code)["servizio"]["stato"] == "sospeso" and riga_bar(code)[2] == "sospeso", "Sospeso a mano: il bar lo sa subito")
        check("sola lettura" in testo(pg, "#sheet .spieg"), "sotto, cosa vuol dire per il bar")
        clic(pg, "#sheet [data-act=modo][data-v=automatico]")
        check(testo(pg, "#sheet .stato b.t") == "In regola" and bar_app(code)["lettura"], "di nuovo automatico: segue l'abbonamento")
        pg.click("#sheet [data-seg='pi.piano'] [data-v=annuale]"); pg.fill("[data-k='pi.canone']", "390"); clic(pg, "[data-act=salva-piano]")
        rb = riga_bar(code)
        check("Abbonamento salvato" in toast(pg) and rb[13] == "annuale" and rb[14] == 390 and rb[6] == "cliente storico", "piano annuale da 390 €, le note restano")
        check("Annuale · 390 €" in testo(pg, "#sheet .stato .piano") and rb[17] == "no", "nel riquadro il piano nuovo; l'assistente resta fuori")
        pg.click("#sheet [data-seg='pi.assistente'] [data-v=si]"); clic(pg, "[data-act=salva-piano]")
        rb = riga_bar(code)
        check(rb[17] == "sì" and bar_app(code).get("assistente") is True and bar_app(code).get("aiuto") is False and "con assistente" in testo(pg, "#sheet .stato .piano"), "«Con assistente»: nel foglio «sì», il bar ha l'assistente e non più la sola chat Aiuto")
        pg.click("#sheet [data-seg='pi.assistente'] [data-v=no]"); clic(pg, "[data-act=salva-piano]")
        check(riga_bar(code)[17] == "no" and bar_app(code).get("assistente") is False and bar_app(code).get("aiuto") is True, "di nuovo solo gestionale: la chat Aiuto")

        # ---------- interventi ----------
        sub(pg, "interventi")
        pg.click("[data-act=nuovo-intervento]"); clic(pg, "[data-act=salva-intervento]")
        check("intervento" in testo(pg, "#in-err"), "intervento senza descrizione: errore")
        pg.fill("[data-k='in.descrizione']", "Installazione e formazione"); pg.fill("[data-k='in.importo']", "120"); clic(pg, "[data-act=salva-intervento]")
        check("Intervento salvato" in toast(pg) and "Da fatturare" in testo(pg, "#sheet .list") and "Interventi · 1" in testo(pg, "#sheet .sh-tabs"), "intervento da fatturare, contato sulla linguetta")
        pg.click("#sheet [data-act=mod-intervento]"); pg.click("[data-seg='in.stato'] [data-v=pagato]"); clic(pg, "[data-act=salva-intervento]")
        check("Pagato" in testo(pg, "#sheet .list") and stato()["sheets"]["Interventi"][1][6] == "pagato" and "Interventi · 1" not in testo(pg, "#sheet .sh-tabs"), "segnato come pagato")
        pg.screenshot(path=str(DIR / "04_interventi.png"), style=SENZA_TOAST)

        # ---------- cliente: anagrafica e nuovo codice ----------
        sub(pg, "cliente")
        pg.fill("[data-k='an.email']", "non-una-email"); clic(pg, "[data-act=salva-anagrafica]")
        check("email" in testo(pg, "#an-err"), "email sbagliata: errore")
        pg.fill("[data-k='an.ragione']", "Centrale s.r.l."); pg.fill("[data-k='an.piva']", "01234567890"); pg.fill("[data-k='an.telefono']", "0965 123456"); pg.fill("[data-k='an.email']", "Info@BarCentrale.it")
        clic(pg, "[data-act=salva-anagrafica]")
        rb = riga_bar(code)
        check(rb[7] == "Centrale s.r.l." and rb[8] == "'01234567890" and rb[10] == "'0965 123456" and rb[11] == "info@barcentrale.it" and rb[13] == "annuale", "anagrafica nel foglio, partita IVA e telefono come testo; l'abbonamento resta")
        check(pg.locator("#sheet a[href='tel:0965123456']").count() == 1 and pg.locator("#sheet a[href='mailto:info@barcentrale.it']").count() == 1, "telefono e email si toccano per chiamare o scrivere")

        # ---------- l'anagrafica dal bar (ponte 16): i campi vuoti si riempiono, quelli diversi si propongono ----------
        r = post("/macros/s/PROVA/exec", json.dumps({"codice": code, "cosa": "anagrafica", "dati": {"nome": "Bar Centrale", "ragione": "Centrale s.r.l.", "piva": "01234567890",
            "referente": "Anna Rossi", "telefono": "0965123456", "email": "bar@centrale.it", "indirizzo": "Via Roma 1, Cittanova"}}))
        check(r["ok"] and r["riempiti"] == ["referente", "indirizzo"], f"il bar manda i suoi dati: si riempiono solo i campi vuoti, referente e indirizzo ({r})")
        ricarica = lambda: (pg.evaluate("document.querySelector('[data-act=aggiorna]').click()"), attendi(pg))   # la scheda aperta copre il pulsante
        ricarica()
        check(pg.locator("[data-k='an.referente']").input_value() == "Anna Rossi" and pg.locator("[data-k='an.indirizzo']").input_value() == "Via Roma 1, Cittanova"
              and "Dati mandati dal bar" in testo(pg, "#ana"), "nella scheda: referente e indirizzo arrivati dal bar, e da quando")
        note = pg.locator("#ana .dalbar")
        check(note.count() == 1 and pg.locator("#ana [data-dalbar=email]").count() == 1 and "bar@centrale.it" in T(note.inner_text()),
              "l’email del bar è diversa: proposta sotto il campo; telefono e partita IVA uguali (scritti in un altro modo) no")
        pg.screenshot(path=str(DIR / "05b_dal_bar.png"), style=SENZA_TOAST)
        clic(pg, "#ana [data-act=usa-dal-bar][data-k=email]")
        check(riga_bar(code)[11] == "bar@centrale.it" and pg.locator("#ana .dalbar").count() == 0 and "Preso dal bar" in toast(pg), "«Usa»: l’email del bar va nella scheda, la proposta sparisce")
        post("/macros/s/PROVA/exec", json.dumps({"codice": code, "cosa": "anagrafica", "dati": {"nome": "Bar Centrale Cittanova", "email": "bar@centrale.it"}}))
        ricarica()
        check(pg.locator("#ana [data-dalbar=nome]").count() == 1, "il bar cambia nome: proposto")
        clic(pg, "#ana [data-act=tieni-mio][data-k=nome]")
        check(pg.locator("#ana .dalbar").count() == 0 and riga_bar(code)[0] == "Bar Centrale" and "Tenuto il tuo" in toast(pg), "«Tieni il mio»: il nome resta, la proposta sparisce")
        pg.click("#sheet [data-act=chiedi][data-v=codice]")
        check("smette subito di funzionare" in testo(pg, "#sheet .conf"), "Nuovo codice: prima chiede conferma")
        clic(pg, "#sheet [data-act=cambia-codice]")
        code2 = pg.locator("#sheet .code").inner_text()
        check(code2 != code and bar_app(code)["errore"] == "codice" and bar_app(code2)["servizio"]["fase"] == "regola" and stato()["sheets"]["Pagamenti"][1][2] == code2, "nuovo codice: il vecchio non vale, pagamenti e abbonamento passano al nuovo")
        check("Collegato oggi" in testo(pg, "#sheet .conn") and "versione prova1" in testo(pg, "#sheet .conn"), "si vede quando il bar si è collegato, e con quale versione")
        pg.screenshot(path=str(DIR / "05_cliente.png"), style=SENZA_TOAST)

        # ---------- Claude: tetto e letture, senza perdere quello che si scrive ----------
        for _ in range(2): bar_app(code2, leggi=True, foto=2)
        ctl("/__ritardo", "900")
        sub(pg, "claude")
        pg.focus("[data-k='cl.tetto']"); pg.keyboard.type("50")
        pg.wait_for_selector("#sheet #lett-bar .row")
        check(pg.locator("[data-k='cl.tetto']").input_value() == "50" and pg.evaluate("document.activeElement.dataset.k") == "cl.tetto", "le letture arrivano mentre scrivi: testo e cursore restano")
        ctl("/__ritardo", "120")
        check(pg.locator("#sheet #lett-bar .row").count() == 2 and "4 di 200 foto" in testo(pg, "#sheet #mese-bar .nums"), "Claude: 4 di 200 foto, due letture")
        invio(pg, "[data-k='cl.tetto']")
        check(riga_bar(code2)[3] == 50 and "4 di 50 foto" in testo(pg, "#sheet #mese-bar .nums") and pg.evaluate("getComputedStyle(document.querySelector('#sheet .sheet')).animationName") == "none", "tetto 50 con Invio; il foglio si aggiorna senza rifare l'animazione")
        pg.keyboard.press("Escape")
        check(not aperto(pg), "Esc chiude il foglio")

        # ---------- clienti da seguire ----------
        def cliente(nome, **kw): return rpc("aggiungi", {"nome": nome, **kw})["r"]["codice"]
        cS = cliente("Bar Stazione", piano="mensile", canone="49", inizio=iso(giorni(-40)))
        cL = cliente("Caffè Roma", piano="mensile", canone="49", inizio=iso(giorni(-20)))
        cP = cliente("Pasticceria Dolce Vita", piano="trimestrale", canone="120", inizio=iso(giorni(-60)))
        rpc("pagamento", {"codice": cP, "importo": "120", "fino": iso(giorni(2))})
        cliente("Gelateria Polo")
        pg.click("[data-act=aggiorna]:visible"); attendi(pg)
        check(T(pg.locator(".hero h1").inner_text()).startswith("170,50 €") and testo(pg, ".alb b") == "3 clienti da seguire" and "2 in ritardo" in testo(pg, ".alb")
              and "5 clienti · 3 da seguire" in testo(pg, "#le-app [data-v=baristaflow]") and "Ancora nessun cliente" in testo(pg, "#le-app [data-v=atlas]"),
              "nella casa: i canoni al mese, tre clienti da seguire, Hestia con cinque clienti")
        pg.screenshot(path=str(DIR / "06a_casa.png"), full_page=True, style=SENZA_TOAST)
        pg.click("[data-act=vai-seguire]")
        check(pg.locator(".tabs [aria-current=page]").get_attribute("data-v") == "clienti" and [T(x) for x in pg.locator("#lista .row .m b").all_inner_texts()] == ["Bar Stazione", "Caffè Roma", "Pasticceria Dolce Vita"],
              "dalla casa, «3 clienti da seguire»: in Clienti prima i sospesi, poi i limitati, poi le scadenze")
        pg.screenshot(path=str(DIR / "06_da_seguire.png"), style=SENZA_TOAST)
        pg.click("[data-act=filtro][data-v=tutti]")
        chips = {T(r.locator(".m b").first.inner_text()): T(r.locator(".chip").inner_text()) for r in pg.locator("#lista .row").all()}
        check(chips == {"Bar Centrale": "In regola", "Bar Stazione": "Sospeso", "Caffè Roma": "Limitato", "Pasticceria Dolce Vita": "In scadenza", "Gelateria Polo": "Senza abbonamento"}, f"ogni cliente con il suo stato: {chips}")
        check(pg.locator(".tabs .n").inner_text() == "3" and "2 in ritardo" in testo(pg, ".hero .sub") and "1 in scadenza" in testo(pg, ".hero .sub"), "il numero rosso su Clienti: tre da seguire")
        check(pg.locator("#filtri-app").count() == 0 and pg.locator("#lista .app-tag").count() == 0, "con una sola app: niente filtri per app né etichette")
        pg.locator("#lista .row", has_text="Caffè Roma").click()
        check(testo(pg, "#sheet .stato b.t") == "Limitato" and "niente lettura con Claude" in testo(pg, "#sheet .stato") and "va in sola lettura" in testo(pg, "#sheet .stato"), "Caffè Roma: limitato, e quando andrà in sola lettura")
        check(bar_app(cL)["servizio"]["stato"] == "limitato" and bar_app(cL, leggi=True)["errore"] == "limitato", "il bar limitato non legge con Claude")
        pg.keyboard.press("Escape")

        # ---------- incassi ----------
        pg.click("[data-act=tab][data-v=incassi]")
        check(T(pg.locator(".hero h1").inner_text()).startswith("159,90 €"), f"incassati questo mese: {T(pg.locator('.hero h1').inner_text())}")
        cifre = {T(x.locator("span").inner_text()): T(x.locator("b").inner_text()) for x in pg.locator(".cifra").all()}
        check(cifre.get("Canoni al mese") == "170,50 €" and cifre.get("In ritardo") == "98 €" and cifre.get("Da fatturare") == "0 €", f"canoni al mese, in ritardo, da fatturare: {cifre}")
        rit = [T(x) for x in pg.locator("h2:has-text('In ritardo') + .list .row").all_inner_texts()]
        check(len(rit) == 2 and "in sola lettura" in rit[0] and "limitato" in rit[1], f"in ritardo, dal più lungo: {rit}")
        check("Pasticceria Dolce Vita" in testo(pg, "h2:has-text('Prossimi 30 giorni') + .list") and "rinnovo entro il" in testo(pg, "h2:has-text('Prossimi 30 giorni') + .list"), "nei prossimi 30 giorni il rinnovo della pasticceria")
        pg.screenshot(path=str(DIR / "07_incassi.png"), full_page=True, style=SENZA_TOAST)
        pg.locator("h2:has-text('In ritardo') + .list .row").first.click()
        check(aperto(pg) and "Bar Stazione" in testo(pg, "#sheet .sh-head"), "da Incassi si apre la scheda del cliente")
        pg.keyboard.press("Escape")

        # ---------- avvisi ----------
        pg.click("[data-act=tab][data-v=avvisi]")
        pg.click("[data-act=avviso]:not([data-id])"); clic(pg, "[data-act=salva-avviso]")
        check("testo" in testo(pg, "#ferr"), "avviso senza testo: errore")
        pg.fill("#sheet [data-k=testo]", "Domenica dalle 8 alle 9 aggiorno Hestia.")
        check(testo(pg, "#conta") == "40/280", "il contatore dei caratteri")
        pg.fill("#sheet [data-k=al]", iso(giorni(3))); clic(pg, "[data-act=salva-avviso]")
        check("pubblicato" in toast(pg) and pg.locator("#app .list .row").count() == 1, "pubblicato: è in corso")
        pg.click("[data-act=avviso]:not([data-id])"); pg.fill("#sheet [data-k=testo]", "Mandami le foto del nuovo menu"); pg.select_option("#sheet [data-k=a]", cL); pg.check("#sheet [data-k=importante]"); clic(pg, "[data-act=salva-avviso]")
        av = bar_app(cL)["avvisi"]
        check(len(av) == 2 and any(x["importante"] for x in av) and len(bar_app(cP)["avvisi"]) == 1, "il bar vede gli avvisi per tutti e i suoi; gli altri no")
        check("Importante" in testo(pg, "#app .list") and "Caffè Roma" in testo(pg, "#app .list"), "nell'elenco: a chi va, ed è importante")
        pg.screenshot(path=str(DIR / "08_avvisi.png"), full_page=True, style=SENZA_TOAST)
        pg.locator("#app .list .row", has_text="Caffè Roma").click(); clic(pg, "[data-act=togli-avviso]")
        check("tolto" in toast(pg) and len(bar_app(cL)["avvisi"]) == 1, "avviso tolto")

        # ---------- impostazioni: regole, riepilogo per email, Claude ----------
        pg.click("[data-act=tab][data-v=impostazioni]:visible")
        check(pg.locator(".setidx .row").count() == 7 and pg.locator(".imp-sez").is_hidden() and [T(x) for x in pg.locator(".setidx .row .m b").all_inner_texts()] == ["Il ponte", "Abbonamenti", "Claude", "Email", "App sul telefono", "Aspetto", "Sviluppatore"],
              "Impostazioni sul telefono: l’elenco delle sezioni, ognuna con il suo riassunto")
        pg.screenshot(path=str(DIR / "09a_impostazioni.png"), style=SENZA_TOAST)
        sezione(pg, "abbonamenti")
        check(pg.locator(".setidx").is_hidden() and testo(pg, ".imp-sez .sez-tit") == "Abbonamenti" and pg.locator(".imp-sez .indietro").is_visible(), "una sezione alla volta, con «Impostazioni» per tornare")
        pg.fill("[data-k='abb.limitaDopo']", "40"); clic(pg, "[data-act=salva-abb]")
        check("dopo la limitazione" in testo(pg, "#abb-err"), "limitare dopo aver sospeso: errore")
        pg.fill("[data-k='abb.limitaDopo']", "25"); pg.fill("[data-k='abb.contatto']", "Luca · 333 1234567"); clic(pg, "[data-act=salva-abb]")
        imp = json.loads(stato()["props"]["IMPOSTAZIONI"])
        check("salvate" in toast(pg) and imp["limitaDopo"] == 25 and imp["contatto"] == "Luca · 333 1234567" and bar_app(cL)["servizio"]["fase"] == "ritardo" and bar_app(cL)["contatto"] == "Luca · 333 1234567", "limita dopo 25 giorni: Caffè Roma torna in ritardo; il bar vede il tuo contatto")
        pg.click(".imp-sez .indietro"); pg.wait_for_timeout(100)
        check(pg.locator(".setidx").is_visible() and "Limitato dopo 25 giorni, sola lettura dopo 30" in testo(pg, ".setidx [data-v=abbonamenti]"), "di nuovo nell’elenco, con il riassunto aggiornato")
        sezione(pg, "email")
        pg.check("[data-k='em.emailAttiva']"); pg.select_option("[data-k='em.emailOra']", "7"); clic(pg, "[data-act=salva-email]")
        tr = stato()["triggers"]
        check("alle 07:00" in toast(pg) and len([x for x in tr if x["fn"] == "riepilogoGiornaliero"]) == 1 and tr[0]["h"] == 7 and tr[0]["tz"] == "Europe/Rome", "riepilogo acceso: ogni mattina alle 7, ora italiana")
        clic(pg, "[data-act=prova-email]")
        mail = stato()["inviate"][-1]
        check(OWNER in toast(pg) and mail["to"] == OWNER and "Bar Stazione" in mail["htmlBody"] and "ritardo" in mail["subject"], f"prova del riepilogo: «{mail['subject']}»")
        pg.uncheck("[data-k='em.emailAttiva']"); clic(pg, "[data-act=salva-email]")
        check("spento" in toast(pg) and not stato()["triggers"], "riepilogo spento: niente attivatore")
        check(f"Partono da {OWNER}" in testo(pg, "#cfg-email-clienti"), "Email: si legge da quale account partono le email ai clienti")
        sezione(pg, "claude")
        pg.fill("[data-k='cl.modello']", "claude-inventato-1"); clic(pg, "[data-act=salva-imp]")
        check("non conosce" in testo(pg, "#cfg-err"), "modello sconosciuto: non si salva")
        check(pg.locator("[data-k='cl.tettoAiuto']").get_attribute("placeholder") == "100", "le domande all'assistente: di partenza 100")
        pg.fill("[data-k='cl.tettoAiuto']", "-3"); clic(pg, "[data-act=salva-imp]")
        check("assistente" in testo(pg, "#cfg-err"), "domande all'assistente non valide: non si salva")
        pg.fill("[data-k='cl.modello']", "claude-sonnet-5-5"); pg.click("[data-act=impegno][data-v=medium]"); pg.fill("[data-k='cl.cambio']", "0,9"); pg.fill("[data-k='cl.tettoAiuto']", "60"); clic(pg, "[data-act=salva-imp]")
        imp = json.loads(stato()["props"]["IMPOSTAZIONI"])
        check(imp["modello"] == "claude-sonnet-5-5" and imp["impegno"] == "medium" and imp["cambio"] == 0.9 and imp["tettoAiuto"] == 60 and imp["limitaDopo"] == 25, "Claude: modello, impegno, cambio e domande all'assistente salvati, le regole restano")
        pg.screenshot(path=str(DIR / "09_impostazioni.png"), full_page=True, style=SENZA_TOAST)

        # ---------- Sviluppatore: il codice per provare l'assistente di Atlas con i dati di esempio ----------
        def atlas_dev(codice): return json.loads(urllib.request.urlopen(URL + "?codice=" + codice + "&prodotto=atlas&app=prova").read())
        sezione(pg, "sviluppo")
        check(testo(pg, ".imp-sez .sez-tit") == "Sviluppatore" and pg.locator("#cfg-svil [data-act=svil-crea]").is_visible() and "sette volte" in testo(pg, "#cfg-svil-come")
              and "Dirigenza" in testo(pg, "#cfg-svil-come") and "1234" in testo(pg, "#cfg-svil-come"), "Sviluppatore: il tasto per creare il codice e i passi da fare in Atlas")
        clic(pg, "#cfg-svil [data-act=svil-crea]")
        dev = stato()["props"].get("sviluppo|codice", "")
        check("creato" in toast(pg) and re.fullmatch(r"DEV-[A-Z2-9]{4}-[A-Z2-9]{4}", dev) and testo(pg, "#svil-codice") == dev and IND in testo(pg, "#cfg-svil")
              and "0 richieste" in testo(pg, "#cfg-svil"), f"creato il codice ({dev}), con l’indirizzo del servizio e l’uso del mese")
        clic(pg, "#cfg-svil .acts [data-act=copia]")
        t, cb = toast(pg), pg.evaluate("navigator.clipboard.readText()")
        check("copiato" in t.lower() and cb == IND + " " + dev, "«Copia tutti e due»: indirizzo e codice insieme, da incollare in Atlas")
        j = atlas_dev(dev)
        check(j["ok"] and j.get("sviluppo") is True and j["assistente"] is True and j["prodotto"] == "atlas", "con quel codice Atlas trova il servizio attivo, con l’assistente")
        pg.click("[data-act=tab][data-v=impostazioni]:visible"); pg.wait_for_timeout(80)
        check("Codice attivo" in testo(pg, ".setidx [data-v=sviluppo]"), "nell’elenco delle Impostazioni: «Codice attivo»")
        pg.click(".setidx [data-act=sez][data-v=sviluppo]"); pg.wait_for_timeout(80)
        pg.click("#cfg-svil [data-act=svil-cambia]")
        check(testo(pg, "#cfg-svil [data-act=svil-cambia]") == "Sicuro?" and stato()["props"].get("sviluppo|codice") == dev, "«Cambia codice» chiede conferma sul tasto, e intanto non cambia niente")
        clic(pg, "#cfg-svil [data-act=svil-cambia]")
        dev2 = stato()["props"].get("sviluppo|codice", "")
        check("non vale più" in toast(pg) and dev2 and dev2 != dev and testo(pg, "#svil-codice") == dev2 and atlas_dev(dev).get("errore") == "codice" and atlas_dev(dev2)["ok"],
              "confermato: codice nuovo, e quello di prima non vale più")
        pg.locator("#cfg-svil").scroll_into_view_if_needed(); pg.screenshot(path=str(DIR / "09c_sviluppatore.png"), style=SENZA_TOAST)
        pg.click("#cfg-svil [data-act=svil-spegni]"); clic(pg, "#cfg-svil [data-act=svil-spegni]")
        check("spento" in toast(pg) and "sviluppo|codice" not in stato()["props"] and atlas_dev(dev2).get("errore") == "codice" and pg.locator("#cfg-svil [data-act=svil-crea]").is_visible(),
              "«Spegni», confermato: nessun codice vale, e si può crearne uno nuovo")
        pg.evaluate("ST.versione = 21; render()")   # una console nuova con un ponte di prima
        check("serve il ponte 22" in testo(pg, "#cfg-svil") and pg.locator("#cfg-svil [data-act=aggiorna-ponte]").count() == 1 and pg.locator("#cfg-svil [data-act=svil-crea]").count() == 0,
              "con un ponte di prima: serve il ponte 22, con il tasto per aggiornarlo")
        pg.evaluate("ST.versione = 22; render()")

        # ---------- il ponte si aggiorna dalla console: lo scarica lui da GitHub ----------
        VP = int(re.search(r"^var VERSIONE = (\d+);", (ROOT / "apps-script" / "claude-ponte.gs").read_text(encoding="utf-8"), re.M).group(1))
        sezione(pg, "ponte")
        check(testo(pg, "#cfg-ponte .ver b") == f"Versione {VP}" and testo(pg, "#cfg-ponte .ver .chip.okk") == "Aggiornato" and "Nello script su Google" not in testo(pg, "#cfg-ponte")
              and "Non serve ricopiare niente su Google" in testo(pg, "#cfg-ponte") and pg.locator("#cfg-ponte [data-act=aggiorna-ponte]").inner_text().strip() == "Controlla se c’è una versione nuova",
              "Impostazioni: il ponte, la sua versione «Aggiornato», che non va ricopiato su Google, e «Controlla se c’è una versione nuova»")
        pg.evaluate(f"ST.versione = {VP - 1}; render()")   # la console conosce una versione più nuova di quella che risponde
        check(testo(pg, "#cfg-ponte .chip.amb") == f"C’è la {VP}" and pg.locator("#cfg-ponte .btn.pri[data-act=aggiorna-ponte]").inner_text().strip() == f"Aggiorna alla versione {VP}" and pg.locator("#cfg-ponte .alert").count() == 0,
              "una versione nuova: «C’è la …» accanto al numero e il tasto per aggiornare, senza altri avvisi")
        pg.evaluate(f"ST.versione = {VP}; render()")
        clic(pg, "#cfg-ponte [data-act=aggiorna-ponte]")
        check("scaricare la versione nuova" in toast(pg), "GitHub non risponde: lo dice")
        ctl("/__pubblica", re.sub(r"^var VERSIONE = \d+;", f"var VERSIONE = {VP + 1};", (ROOT / "apps-script" / "claude-ponte.gs").read_text(encoding="utf-8"), flags=re.M))
        clic(pg, "#cfg-ponte [data-act=aggiorna-ponte]")
        check(f"Ponte aggiornato alla versione {VP + 1}." in toast(pg) and testo(pg, "#cfg-ponte .ver b") == f"Versione {VP + 1}" and testo(pg, "#cfg-ponte .ver .chip.okk") == "Aggiornato"
              and re.search(rf"Nello script su Google è rimasta la {VP}, quella che hai incollato a mano, ed è normale: il ponte parte da lì e usa la {VP + 1}, scaricata da GitHub oggi \d\d:\d\d\.", testo(pg, "#cfg-ponte")), "«Aggiorna»: il ponte scarica la versione nuova e risponde lei")
        check(f"versione {VP + 1}" in testo(pg, ".foot").lower() and "Aggiornamento del ponte" in stato()["sheets"], "in fondo alla pagina la versione nuova; nel foglio quella scaricata")
        clic(pg, "#cfg-ponte [data-act=aggiorna-ponte]")
        check("già all’ultima versione" in toast(pg), "riprovando: è già all’ultima versione")
        pg.locator("#cfg-ponte").scroll_into_view_if_needed(); pg.screenshot(path=str(DIR / "09b_ponte.png"), style=SENZA_TOAST)

        # ---------- crediti finiti ----------
        ctl("/__claude", "crediti")
        check(bar_app(cP, leggi=True).get("errore") == "crediti", "crediti finiti: il bar riceve l'errore")
        pg.click("[data-act=tab][data-v=letture]"); pg.click("[data-act=aggiorna]:visible"); attendi(pg)
        check("crediti di Claude sono finiti" in testo(pg, ".alert") and "Ultimo tentativo: oggi" in testo(pg, ".alert"), "in Letture l'avviso: crediti finiti")
        pg.click("[data-act=fLett][data-v=errori]")
        check(pg.locator("#app .list").first.locator(".row").count() == 1 and "credit balance" in T(pg.locator("#app .list").first.inner_text()), "Letture → Errori: solo l'errore, con il motivo")
        ctl("/__claude", "ok"); bar_app(cP, leggi=True); pg.click("[data-act=aggiorna]:visible"); attendi(pg)
        check(pg.locator(".alert").count() == 0, "dopo una lettura riuscita l'avviso sparisce")

        # ---------- Claude → Assistente: le domande dei bar ----------
        domanda = lambda c, d=True, modo=None: post("/macros/s/PROVA/exec", json.dumps({"codice": c, "cosa": "assistente", "sistema": "Guida", "strumenti": [], "messaggi": [{"role": "user", "content": "ciao"}], "domanda": d, **({"modo": modo} if modo else {})}))
        check(domanda(cP).get("errore") == "piano", "senza l'assistente nel piano l'assistente non risponde")
        rpc("cliente", {**{k: v for k, v in [("codice", cP), ("nome", "Pasticceria Dolce Vita"), ("piano", "trimestrale"), ("canone", "120"), ("inizio", iso(giorni(-60)))]}, "assistente": "si"})
        check(T(pg.locator("[data-act=tab][data-v=letture]").first.inner_text()) == "Claude", "la sezione si chiama Claude")
        for d in (True, True, False): check(domanda(cP, d).get("ok"), "una domanda del bar all'assistente passa dal ponte")
        pg.click("[data-act=aggiorna]:visible"); attendi(pg)
        check(pg.locator(".claude-seg [data-v=letture][aria-pressed=true]").count() == 1 and pg.locator("#app .list").first.locator(".row", has_text="Assistente").count() == 0, "in Letture restano le foto: le domande no")
        pg.click(".claude-seg [data-v=assistente]")
        check("2 domande all’assistente" in testo(pg, ".hero") and "1 bar con l’assistente" in testo(pg, ".ass-stato") and "60 richieste al mese per bar" in testo(pg, ".ass-stato") and "chat Aiuto" in testo(pg, ".ass-stato"), f"Assistente: 2 domande nel mese, un bar con l'assistente a 60 (impostato prima), gli altri con la chat Aiuto ({testo(pg, '.ass-stato')})")
        r = pg.locator("#app .row[data-sub=claude]")
        check(r.count() == 1 and "Assistente · 2 di 60" in T(r.inner_text()) and pg.locator("#app .col").nth(1).locator(".row").count() == 3 and "Risposta" in testo(pg, "#app .col:nth-child(2)"), "bar per bar e gli ultimi giri (tre: le domande contano due)")
        pg.screenshot(path=str(DIR / "12_assistente.png"), style=SENZA_TOAST)
        r.click(); pg.wait_for_selector("#sheet #ass-bar"); attendi(pg)
        check(pg.locator("#sheet [data-act=sub][data-v=claude][aria-pressed=true]").count() == 1 and "2 di 60 richieste" in testo(pg, "#sheet #ass-bar"), "dal bar si apre la sua scheda su Claude, con l'assistente del mese")
        pg.keyboard.press("Escape")
        pg.click("[data-act=vai-cfg]"); pg.wait_for_timeout(300)
        check(pg.evaluate("document.activeElement.dataset.k") == "cl.tettoAiuto", "«Cambia le richieste al mese» porta al campo nelle impostazioni")
        check(pg.locator("[data-k='cl.tettoSoloAiuto']").count() == 1 and pg.locator("[data-k='cl.tettoSoloAiuto']").get_attribute("placeholder") == "30", "nelle impostazioni anche le domande alla chat Aiuto, 30 di partenza")
        # la chat Aiuto di un bar senza assistente: nel registro con il suo nome
        cA = cliente("Bar Aiuto")
        check(domanda(cA, modo="aiuto").get("ok"), "una domanda alla chat Aiuto di un bar senza assistente passa dal ponte")
        pg.click("[data-act=tab][data-v=letture]"); pg.click(".claude-seg [data-v=assistente]"); pg.click("[data-act=aggiorna]:visible"); attendi(pg)
        check(pg.locator("#app .row[data-sub=claude]", has_text="Bar Aiuto").count() == 1 and "Chat Aiuto · 1 di 30" in T(pg.locator("#app .row[data-sub=claude]", has_text="Bar Aiuto").inner_text()) and "Chat Aiuto" in testo(pg, "#app .col:nth-child(2)"), "la chat Aiuto compare bar per bar e tra gli ultimi giri, con il suo tetto")
        pg.click("[data-act=tab][data-v=letture]"); pg.click(".claude-seg [data-v=letture]")

        # ---------- Claude → Fatture: i controlli delle fatture dei bar, a parte dalle foto ----------
        controllo = lambda c, d: post("/macros/s/PROVA/exec", json.dumps({"codice": c, "cosa": "fatture", "modo": "righe", "righe": [{"i": 0, "descr": d, "qta": 1, "um": "PZ"}], "articoli": [{"id": "a1", "nome": "Farina 00", "unita": "kg"}]}))
        foto_prima = testo(pg, ".hero")
        for d in ("FARINA 00 SACCO 25KG", "FARINA MANITOBA SACCO 10KG"): check(controllo(cP, d).get("ok"), "un controllo di fattura del bar passa dal ponte")
        check(controllo(cP, "FARINA 00 SACCO 25KG").get("ok"), "la stessa fattura da un altro dispositivo del bar: risponde la cache, e non si conta")
        pg.click("[data-act=aggiorna]:visible"); attendi(pg)
        check(testo(pg, ".hero") == foto_prima and pg.locator("#app .list").first.locator(".row", has_text="Fattura controllata").count() == 0, "in Letture restano le foto: i controlli delle fatture no")
        pg.click(".claude-seg [data-v=fatture]")
        check("2 controlli di fatture" in testo(pg, ".hero") and "non tolgono niente alle foto" in testo(pg, ".ass-stato"), f"Fatture: 2 controlli nel mese ({testo(pg, '.hero')})")
        r = pg.locator("#app .row[data-sub=claude]")
        check(r.count() == 1 and "2 controlli" in T(r.inner_text()) and pg.locator("#app .col").nth(1).locator(".row").count() == 2 and "Fatto" in testo(pg, "#app .col:nth-child(2)"), "bar per bar e gli ultimi controlli")
        pg.screenshot(path=str(DIR / "12b_fatture.png"), style=SENZA_TOAST)
        r.click(); pg.wait_for_selector("#sheet #fatt-bar"); attendi(pg)
        check("2 controlli" in testo(pg, "#sheet #fatt-bar"), "nella scheda del bar: i controlli delle fatture del mese")
        pg.keyboard.press("Escape")
        pg.click("[data-act=tab][data-v=letture]"); pg.click(".claude-seg [data-v=letture]")

        # ---------- tanti clienti: ricerca ed eliminazione ----------
        for n in ["Bar Sport", "Caffè del Corso", "Bar Duomo"]: cliente(n)
        pg.click("[data-act=tab][data-v=clienti]"); pg.click("[data-act=aggiorna]:visible"); attendi(pg)
        nomi = [T(x) for x in pg.locator("#lista .row .m b").all_inner_texts()]
        check(len(nomi) == 9 and pg.locator("[data-k=cerca]").count() == 1 and nomi == sorted(nomi, key=str.casefold), f"più di sei clienti: ricerca, e ordine alfabetico ({nomi})")
        pg.fill("[data-k=cerca]", "caffè")
        check(pg.locator("#lista .row").count() == 2 and pg.evaluate("document.activeElement.dataset.k") == "cerca", "la ricerca filtra mentre scrivi")
        pg.fill("[data-k=cerca]", "0965")
        check(pg.locator("#lista .row").count() == 1, "si cerca anche per telefono")
        pg.fill("[data-k=cerca]", "")
        pg.screenshot(path=str(DIR / "10_clienti.png"), full_page=True, style=SENZA_TOAST)
        pg.locator("#lista .row", has_text="Bar Duomo").click(); sub(pg, "cliente")
        pg.click("#sheet [data-act=chiedi][data-v=elimina]")
        check("Eliminare Bar Duomo?" in testo(pg, "#sheet .conf"), "Elimina: prima chiede conferma")
        clic(pg, "#sheet [data-act=elimina]")
        check(not aperto(pg) and "eliminato" in toast(pg) and pg.locator("#lista .row", has_text="Bar Duomo").count() == 0, "eliminato: sparisce dall'elenco")

        # ---------- Atlas: un’altra app di Cosmos, con i suoi clienti ----------
        pg.click(".tabs [data-v=app]")
        pg.click("#le-app [data-act=app][data-v=atlas]"); pg.wait_for_timeout(150)
        check(testo(pg, "#sheet .sh-head h2") == "Atlas" and "Ancora nessun cliente di Atlas." in testo(pg, "#sheet") and "AT-" in testo(pg, "#sheet .hint"), "dalla casa si apre Atlas: ancora senza clienti, i codici cominciano con AT-")
        pg.click("#sheet [data-act=nuovo][data-v=atlas]")
        check(pg.locator("#sheet [data-seg=prodotto] [aria-pressed=true]").inner_text() == "Atlas" and pg.locator("#sheet [data-seg=assistente]").count() == 1 and "Nome dell’impresa" in testo(pg, "#sheet") and "a voce dal cantiere" in testo(pg, "#sheet"),
              "Nuovo cliente da Atlas: l’app è già Atlas, il nome è dell’impresa, e si può dare l’assistente (ponte 18)")
        pg.fill("#sheet [data-k=nome]", "Edil Sud"); pg.fill("#sheet [data-k=email]", "edil.sud@"); pg.fill("#sheet [data-k=canone]", "59"); pg.click("#sheet [data-seg=assistente] [data-v=si]"); clic(pg, "[data-act=crea-cliente]")
        check("email" in testo(pg, "#ferr") and aperto(pg) and pg.locator("#sheet .code").count() == 0, "nuovo cliente con un’email sbagliata: errore, il cliente non si crea")
        pg.fill("#sheet [data-k=email]", "Ufficio@EdilSud.it"); clic(pg, "[data-act=crea-cliente]")
        codeA = pg.locator("#sheet .code").inner_text()
        check(riga_bar(codeA)[11] == "ufficio@edilsud.it" and pg.locator("[data-k='an.email']").input_value() == "ufficio@edilsud.it", "l’email scritta nel nuovo cliente va nell’anagrafica")
        pg.click("#sheet [data-act=chiedi][data-v=email]"); pg.wait_for_timeout(150)
        check(testo(pg, "#sheet .conn .conf").startswith("Mandare codice e indirizzo a ufficio@edilsud.it?"), "subito «Manda per email»: chiede solo conferma")
        clic(pg, "#sheet .conn .conf [data-act=manda-email]")
        mA = stato()["inviate"][-1]
        check(mA["to"] == "ufficio@edilsud.it" and mA["subject"] == "Atlas · Attivazione del servizio" and 'href="https://blfrlrnz.github.io/Atlas/"' in mA["htmlBody"] and codeA in mA["htmlBody"] and "Codice dell’impresa" in mA["htmlBody"]
              and "Email mandata a ufficio@edilsud.it" in toast(pg), "all’impresa l’email di Atlas: «Apri Atlas», il codice dell’impresa e dove si scrive")
        (SHOTS / "email").mkdir(exist_ok=True)   # l’email com’è, da guardare in una casella di posta
        (SHOTS / "email" / "atlas.html").write_text(f"<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>{mA['subject']}</title><body style='margin:0'>{mA['htmlBody']}", encoding="utf-8")
        check(re.fullmatch(r"AT-[A-Z2-9]{4}-[A-Z2-9]{4}", codeA) is not None and riga_bar(codeA)[19] == "atlas" and riga_bar(codeA)[17] == "sì" and "Atlas" in testo(pg, "#sheet .sh-app"),
              f"creata l’impresa ({codeA}): un codice di Atlas, con l’assistente")
        msg = unquote(pg.locator("#sheet a.btn[href^='https://wa.me/']").get_attribute("href").split("text=", 1)[1])
        check(msg.startswith("Atlas · Attivazione del servizio\nL’app: https://blfrlrnz.github.io/Atlas/") and "Impostazioni → Servizio → Attiva il servizio" in msg and IND in msg and "Codice dell’impresa:\n" + codeA in msg, "il messaggio per l’impresa: dove si apre Atlas, dove si scrive, indirizzo e codice")
        pg.click("#sheet [data-act=sub][data-v=claude]")
        check(pg.locator("#sheet #ass-bar").count() == 1 and pg.locator("#sheet #mese-bar, #sheet #fatt-bar, #sheet #cl").count() == 0 and "Assistente, questo mese" in testo(pg, "#sheet") and "conferma dell’impresa" in testo(pg, "#sheet"),
              "la scheda Claude di un’impresa: solo l’assistente (foto e fatture sono dei bar)")
        pg.click("#sheet [data-act=sub][data-v=cliente]")
        pg.screenshot(path=str(DIR / "15_atlas_cliente.png"), style=SENZA_TOAST)
        atlas = lambda c: json.loads(urllib.request.urlopen(URL + "?codice=" + c + "&app=1.0&prodotto=atlas").read())
        r = atlas(codeA)
        check(r["ok"] and r["prodotto"] == "atlas" and r["cliente"] == "Edil Sud" and r["servizio"]["primo"] and "lettura" not in r and r["assistente"] is True, "Atlas si collega con il suo codice: l’abbonamento e l’assistente, senza le letture dei bar")
        check(bar_app(codeA).get("errore") == "app" and bar_app(codeA).get("app") == "Atlas" and atlas(cP).get("app") == "Hestia", "i codici valgono solo nella loro app, e l’errore dice di quale sono")
        pg.keyboard.press("Escape")
        pg.click(".tabs [data-v=clienti]")
        check(pg.locator("#filtri-app .fch").count() == 3 and testo(pg, "#lista .row:has-text('Edil Sud') .app-tag") == "Atlas", "due app con clienti: i filtri per app, e ogni riga con la sua app")
        pg.click("#filtri-app [data-v=atlas]")
        check([T(x) for x in pg.locator("#lista .row .m b").all_inner_texts()] == ["Edil Sud"], "filtro Atlas: solo le imprese")
        pg.screenshot(path=str(DIR / "15_atlas.png"), style=SENZA_TOAST)
        pg.click("#filtri-app [data-v='']")
        pg.click(".tabs [data-v=app]")
        check("1 cliente" in testo(pg, "#le-app [data-v=atlas]") and "59 €" in testo(pg, "#le-app [data-v=atlas]") and "in 2 app" in testo(pg, ".hero .sub"), "nella casa: Atlas con il suo cliente e il suo canone")
        pg.click(".tabs [data-v=incassi]")
        check(pg.locator("#per-app .row").count() == 2 and "Atlas" in testo(pg, "#per-app"), "Incassi: anche app per app")
        pg.click(".tabs [data-v=avvisi]"); pg.click("[data-act=avviso]:not([data-id])")
        check(pg.locator("#sheet [data-k=a]").input_value() == "tutti:tutte", "con due app l’avviso va, di partenza, ai clienti di tutte")
        pg.select_option("#sheet [data-k=a]", "tutti:atlas"); pg.fill("#sheet [data-k=testo]", "Lunedì aggiorniamo Atlas."); clic(pg, "[data-act=salva-avviso]")
        check([x["testo"] for x in atlas(codeA)["avvisi"]] == ["Lunedì aggiorniamo Atlas."] and len(bar_app(cP)["avvisi"]) == 1, "l’avviso ai clienti di Atlas: lo vede l’impresa, i bar no (e i bar non vedono quello di Hestia in Atlas)")
        check("Tutte le imprese · Atlas" in testo(pg, "#app .list"), "nell’elenco: a chi va, le imprese di Atlas")

        # ---------- aspetto: grafite di serie, chiaro, o come il dispositivo ----------
        bg = lambda: pg.evaluate("getComputedStyle(document.body).backgroundColor")
        GRAFITE, CHIARO = "rgb(14, 17, 20)", "rgb(242, 243, 245)"
        check(bg() == GRAFITE and pg.evaluate("document.documentElement.dataset.theme") == "dark", "di serie il tema grafite, anche con il telefono in chiaro")
        sezione(pg, "aspetto"); pg.click("#cfg-tema [data-act=tema][data-v=light]"); pg.wait_for_timeout(120)
        check(bg() == CHIARO and pg.evaluate("localStorage.getItem('cosmos-tema')") == "light" and pg.locator("#cfg-tema [aria-pressed=true]").inner_text() == "Chiaro", "Impostazioni → Aspetto → Chiaro")
        pg.screenshot(path=str(DIR / "11_chiaro.png"), full_page=True, style=SENZA_TOAST)
        pg.reload(); pg.wait_for_selector(".tabs button")
        check(bg() == CHIARO and pg.locator(".tabs [aria-current=page]").get_attribute("data-v") == "app", "riaprendo la console resta chiara, sulla casa delle app")
        sezione(pg, "aspetto"); pg.click("#cfg-tema [data-act=tema][data-v=auto]")
        pg.emulate_media(color_scheme="dark"); pg.wait_for_timeout(150); scuro = bg()
        pg.emulate_media(color_scheme="light"); pg.wait_for_timeout(150)
        check(scuro == GRAFITE and bg() == CHIARO, "«Come il dispositivo»: segue il tema del telefono")
        pg.click("#cfg-tema [data-act=tema][data-v=dark]"); pg.wait_for_timeout(120)
        check(bg() == GRAFITE, "di nuovo grafite")
        pg.click(".tabs [data-v=clienti]")
        pg.screenshot(path=str(DIR / "11_scuro.png"), full_page=True, style=SENZA_TOAST)
        pg.locator("#lista .row", has_text="Caffè Roma").click(); pg.wait_for_timeout(300)
        pg.screenshot(path=str(DIR / "12_scuro_cliente.png"), style=SENZA_TOAST)
        pg.keyboard.press("Escape")

        # ---------- computer ----------
        # schermo grande, come l'iPad in orizzontale o il computer: sezioni a sinistra, scheda del cliente accanto all'elenco
        pg.set_viewport_size({"width": 1180, "height": 820}); pg.wait_for_timeout(150)
        nav = pg.locator("#tabs").bounding_box()
        check(nav["x"] == 0 and nav["y"] == 0 and nav["height"] >= 818 and nav["width"] < 300 and pg.locator(".top").is_hidden() and pg.locator(".foot").is_hidden()
              and "Ponte versione" in testo(pg, ".nav-piede") and pg.locator(".nav-piede [data-act=aggiorna]").is_visible(), "schermo grande: le sezioni in una colonna a sinistra, con Aggiorna, l’account e la versione in fondo")
        righe = pg.locator("#lista .row")
        check(abs(righe.nth(0).locator(".m > span:not(.tit)").bounding_box()["y"] - righe.nth(0).locator(".tit").bounding_box()["y"]) < 14, "l’elenco dei clienti in colonne: nome, abbonamento e Claude sulla stessa riga")
        pg.locator("#lista .row", has_text="Bar Centrale").click(); pg.wait_for_timeout(350)
        box = pg.locator("#sheet .sheet").bounding_box()
        check(box["x"] + box["width"] >= 1178 and box["height"] >= 818 and pg.locator("#sheet .scrim").is_hidden(), "la scheda del cliente si apre a destra, accanto all’elenco, senza velo")
        check(pg.locator("#lista .row.sel").count() == 1 and pg.locator("#lista .row.sel", has_text="Bar Centrale").count() == 1 and righe.nth(0).bounding_box()["x"] + righe.nth(0).bounding_box()["width"] <= box["x"], "l’elenco resta visibile, con il cliente scelto evidenziato")
        pg.locator("#lista .row", has_text="Caffè Roma").click(); pg.wait_for_timeout(250)
        check(testo(pg, "#sheet .sh-head h2") == "Caffè Roma" and pg.locator("#lista .row.sel", has_text="Caffè Roma").count() == 1 and pg.locator("#lista .row.sel").count() == 1, "un altro cliente dall’elenco: la scheda cambia, senza chiudere")
        pg.screenshot(path=str(DIR / "13_computer.png"), style=SENZA_TOAST)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
        check(not aperto(pg) and pg.locator("#lista .row.sel").count() == 0, "Esc chiude la scheda e toglie l’evidenza")
        pg.click(".hd [data-act=nuovo]"); pg.wait_for_timeout(250)
        b2 = pg.locator("#sheet .sheet").bounding_box()
        check(b2["width"] <= 620 and b2["y"] > 20 and pg.locator("#sheet .scrim").is_visible(), "gli altri fogli, come Nuovo cliente, restano una finestra al centro")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
        pg.click(".tabs [data-v=incassi]"); pg.wait_for_timeout(150)
        cols = [c.bounding_box() for c in pg.locator("#app .colonne > .col").all()]
        check(len(cols) == 2 and cols[1]["x"] > cols[0]["x"] + 200 and abs(cols[1]["y"] - cols[0]["y"]) < 4, "Incassi: quello da incassare e quello incassato, uno accanto all’altro")
        pg.screenshot(path=str(DIR / "14_computer_incassi.png"), style=SENZA_TOAST)
        pg.click(".tabs [data-v=impostazioni]"); pg.wait_for_timeout(150)
        el, sz = pg.locator(".setidx").bounding_box(), pg.locator(".imp-sez").bounding_box()
        check(sz["x"] > el["x"] + el["width"] and abs(sz["y"] - el["y"]) < 4 and testo(pg, ".imp-sez .sez-tit") == "Il ponte" and pg.locator(".setidx .row.sel[data-v=ponte]").count() == 1 and pg.locator(".imp-sez .indietro").is_hidden(),
              "Impostazioni su schermo grande: l’elenco a sinistra e accanto la prima sezione, evidenziata")
        pg.click(".setidx [data-v=claude]"); pg.wait_for_timeout(150)
        check(testo(pg, ".imp-sez .sez-tit") == "Claude" and pg.locator(".setidx").is_visible() and pg.locator(".setidx .row.sel[data-v=claude]").count() == 1, "un’altra sezione: l’elenco resta, cambia quella accanto")
        pg.screenshot(path=str(DIR / "14b_computer_impostazioni.png"), style=SENZA_TOAST)
        pg.click(".tabs [data-v=clienti]")
        pg.set_viewport_size({"width": 820, "height": 1180}); pg.wait_for_timeout(150)
        check(pg.locator("#tabs").bounding_box()["y"] > 1000 and pg.locator(".top").is_visible(), "iPad in verticale: le sezioni tornano in basso")
        pg.set_viewport_size({"width": 390, "height": 844})

        # ---------- chi non è il proprietario ----------
        ctl("/__chi", "")
        pg2 = ctx.new_page(); pg2.goto(URL)
        body = pg2.locator("body").inner_text()
        check("barista-flow-claude" in body and "pannello si apre solo" in body and pg2.locator("#app").count() == 0, "non proprietario: lo stesso indirizzo risponde solo che il ponte c'è")
        pg.click("[data-act=aggiorna]:visible"); attendi(pg)
        check("Pannello chiuso" in testo(pg, "#app") and "Error" not in testo(pg, "#app") and pg.locator("#tabs").is_hidden(), "pagina già aperta ma senza il proprietario: si chiude e lo spiega")
        ctl("/__chi", OWNER)

        check(not errs, f"nessun errore nella pagina: {errs}")
        br.close()
finally:
    fake.terminate()

print(f"\n{len(fails)} controlli falliti" if fails else "\nConsole del ponte: tutto a posto")
sys.exit(1 if fails else 0)
