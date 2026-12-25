/* Agentur-App. Kein Framework, kein Bauschritt. Alle Werte laufen durch html`` und werden dabei maskiert. */
const $ = (s, r = document) => r.querySelector(s), root = $('#app'), dlg = $('#dialog');
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const out = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(out).join('') : v === false || v == null ? '' : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
const html = (t, ...v) => new Safe(t.reduce((a, s, i) => a + out(v[i - 1]) + s));
const P = { schild: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5', start: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z', web: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM3 9h18M7 6.5h.01', post: 'M3 13l3-9h12l3 9v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 13h5l1.5 3h5L16 13h5', leute: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7s7 3 7 7M16 3.5a4 4 0 0 1 0 7M18 14.5c2.5 1 4 3.5 4 6.5', wunsch: 'M4 5h16v11H9l-5 4z', stift: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', rad: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.500v5M8 14.500v5', lupe: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', plus: 'M12 5v14M5 12h14', links2: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', links: 'M15 5l-7 7 7 7', tabelle: 'M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14', warn: 'M12 4l9 16H3zM12 10v4M12 17h.01', haken: 'M5 12.500l4.500 4.500L19 7.500', pfeil: 'M9 5l7 7-7 7', hoch: 'M12 19V6M6 11l6-6 6 6', weg: 'M6 6l12 12M18 6L6 18', druck: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z', auge: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' };
const ic = (n) => new Safe(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`);
const num = (n) => Number(n || 0).toLocaleString('de-DE');
const when = (d) => { const t = new Date(d), h = (Date.now() - t) / 36e5; return h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} Min.` : h < 24 ? `vor ${Math.round(h)} Std.` : t.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: h > 4000 ? 'numeric' : undefined }); };
const day = (d) => new Date(d + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const ST = { neu: 'Neu', arbeit: 'In Arbeit', erledigt: 'Erledigt' };
const heuteTag = () => new Date().toLocaleDateString('sv-SE'), pro = (n) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' %';
const plural = (n, a, b) => `${num(n)} ${n === 1 ? a : b}`;

let me = {}, over = null, filter = 'alle', draft = {}, timer = 0;
// Neue Version auf dem Server: Die Seite lädt sich neu, sobald dabei keine Eingabe verloren geht.
let version = '', kontakt = 0, wechsel = false, tippt = false;
const frei = () => wechsel && !dlg.open && !tippt && !timer && !entwurf.size;
const demoApi = window.__VORSCHAU;
async function api(method, path, body) {
  if (demoApi) return demoApi(method, path, body);
  kontakt = Date.now(); let r; try { r = await fetch('/api' + path, { method, body: body instanceof Blob ? body : body && JSON.stringify(body) }); } catch { throw new Error('Keine Verbindung. Prüfe dein Internet.'); }
  const j = await r.json().catch(() => ({})), neu = r.headers.get('x-version'); if (neu) { version ||= neu; wechsel = neu !== version; }
  if (r.status === 401 && me.state === 'app') { me = {}; boot(); } // 401 heißt hier immer: nicht mehr angemeldet
  if (!r.ok) throw new Error(j.error || 'Das hat nicht geklappt.');
  return j;
}
// Liegt als Popover ganz oben, sonst verschwindet die Meldung hinter einem offenen Dialog.
function toast(t, wort, fn) {
  const e = $('#toast'), zu = () => { e.classList.remove('an'); e.t = setTimeout(() => e.matches(':popover-open') && e.hidePopover(), 240); };
  clearTimeout(e.t); try { if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } catch {} e.textContent = t;
  if (fn) { const b = document.createElement('button'); b.textContent = wort; b.onclick = async () => { zu(); try { await fn(); } catch (x) { toast(x.message); } }; e.append(b); }
  void e.offsetWidth; e.classList.add('an'); e.t = setTimeout(zu, fn ? 7000 : 3400);
}
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

/* Aussehen: Schrift auf der Akzentfarbe wird nach Helligkeit gewählt, damit sie immer lesbar ist. */
function look(accent, theme) {
  accent = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent : '#22b38a'; theme = theme || 'hell';
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(accent.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const e = document.documentElement; e.style.setProperty('--accent', accent); e.style.setProperty('--on', 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#0d0d10' : '#ffffff');
  const mx = Math.max(r, g, b), warm = mx === r && g >= b; e.style.setProperty('--zwei', warm ? '#8fe0c0' : '#ffb184'); // Zweitfarbe: Pfirsich, bei warmen Farben Mint
  e.dataset.theme = theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'hell' : 'dunkel') : theme;
  $('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor === 'rgba(0, 0, 0, 0)' ? (e.dataset.theme === 'hell' ? '#e3efea' : '#0d1613') : getComputedStyle(document.body).backgroundColor;
  window.seide?.(accent, warm ? '#8fe0c0' : '#ffb184', e.dataset.theme === 'hell');
  store.set('look', JSON.stringify([accent, theme]));
}
const applyLook = () => look(me.viewing ? me.customer?.color : me.prefs?.accent || me.customer?.color, me.prefs?.theme);
try { look(...JSON.parse(store.get('look'))); } catch { look(); }

/* ---------- Bausteine ---------- */
const badge = (s) => html`<span class="status ${s}">${ST[s]}</span>`;
const bsp = (d) => d ? html`<span class="bsp">Beispiel</span>` : '';
const head = (t, sub, right) => html`<div class="kopf"><div><h1 tabindex="-1">${t}</h1>${sub && html`<p>${sub}</p>`}</div>${right && html`<div class="reihe">${right}</div>`}</div>`;
const inqRow = (i, site = true) => html`<li><a class="posten ${i.status === 'erledigt' ? 'alt' : ''}" href="#anfragen/${i.id}"><span class="mal" aria-hidden="true">${i.name[0]}</span><div><b><span>${i.name}</span>${bsp(i.demo)}</b><span class="kurz">${i.message || 'Ohne Nachricht'}</span></div><small>${badge(i.status)}<span class="zeit">${site && i.site ? html`<span class="breit">${i.site} · </span>` : ''}${when(i.created)}</span></small></a></li>`;
/* Bühne: Kennzahlen als Schalter, darunter der Verlauf mit dem Zeitraum davor zum Vergleich. */
const WERT = { visitors: ['Besucher', 'Besucher'], views: ['Seitenaufrufe', 'Aufrufe'], inquiries: ['Anfragen', 'Anfragen'] };
let bild = { tage: Number(store.get('tage')) || 30, wert: 'visitors', site: '', fest: '', d: null, neu: true, bericht: null };
const summe = (l, k) => l.reduce((a, x) => a + x[k], 0);
// Tage vor der ersten Zählung sind nicht „0 Besucher“, sondern unbekannt. Der Verlauf beginnt deshalb erst dort.
function abBeginn(d) { const i = d.davor ? 0 : d.tage.findIndex((x) => x.inquiries || (d.seit && x.day >= d.seit)); if (i > 0) { d.tage = d.tage.slice(i); d.ab = d.tage[0].day; } return d; }
async function ladeBild(fest = '') {
  bild.bericht = null;
  if (bild.fest !== String(fest)) { bild.site = ''; bild.fest = String(fest); }
  if (bild.site && !over.sites.some((s) => String(s.id) === bild.site)) bild.site = '';
  const s = bild.fest || bild.site; bild.d = abBeginn(await api('GET', `/stats?tage=${bild.tage}${s ? '&site=' + s : ''}`));
}
const wandel = (k) => { const B = bild.bericht, v = B ? B.davor?.[k] : bild.d.davor && summe(bild.d.davor, k); if (!v) return ''; const p = Math.round((summe(bild.d.tage, k) / v - 1) * 100); return html`<span class="wandel ${p < 0 ? 'ab' : p ? 'auf' : ''}"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="${p < 0 ? 'M5 8.500L1 2h8z' : p ? 'M5 1.500L9 8H1z' : 'M1 4h8v2H1z'}"/></svg>${num(Math.abs(p))} %<span class="sr"> ${p < 0 ? 'weniger' : 'mehr'} als im ${B ? 'Monat' : 'Zeitraum'} davor</span></span>`; };
const vorname = () => me.name.trim().split(/\s+/)[0];
function buehne() {
  const B = bild.bericht, id = bild.fest || bild.site, on = id ? over.sites.find((s) => String(s.id) === id)?.online : summe(over.sites, 'online');
  return html`<section class="buehne ${B ? 'monatlich' : ''}" aria-label="Zahlen">
    <div class="wahl">${!B && !bild.fest && me.role === 'agency' && me.name && html`<strong class="wer">${vorname()}</strong>`}${B ? html`<b>${B.websites.join(' und ') || B.kunde}</b>` : !bild.fest && over.sites.length > 1 ? html`<label><span class="sr">Website auswählen</span><select id="bildsite"><option value="">Alle Websites</option>${over.sites.map((s) => html`<option value="${s.id}" ${String(s.id) === bild.site ? new Safe('selected') : ''}>${s.name}</option>`)}</select></label>` : html`<b>${over.sites.find((s) => String(s.id) === id)?.name || over.sites[0]?.name || 'Deine Zahlen'}</b>`}</div>
    <div class="werte" style="--n:${B && !B.erreichbar ? 3 : 4}" role="group" aria-label="Kennzahl für den Verlauf">${!B && html`<div class="wert"><span>Gerade online</span><b><i class="puls"></i><span data-live="${id || 'alle'}">${num(on)}</span></b></div>`}${Object.entries(WERT).map(([k, [t]]) => html`<button class="wert" data-act="wert" data-k="${k}" aria-pressed="${String(k === bild.wert)}"><span>${t}</span><b>${num(summe(bild.d.tage, k))}${wandel(k)}</b></button>`)}${B?.erreichbar && html`<div class="wert"><span>Erreichbar</span><b>${pro(B.erreichbar.prozent)}</b></div>`}</div>
    <div class="verlauf" tabindex="0" role="img" aria-label="${WERT[bild.wert][0]} pro Tag ${B ? 'im ' + B.titel : `in den letzten ${bild.tage} Tagen`}, zusammen ${num(summe(bild.d.tage, bild.wert))}. Mit den Pfeiltasten gehst du die Tage durch."></div>
    <div class="steuer">${!B && html`<div class="knoepfe" role="group" aria-label="Zeitraum">${[7, 30, 90].map((n) => html`<button data-act="tage" data-n="${n}" aria-pressed="${String(n === bild.tage)}">${n} Tage</button>`)}</div>`}<button class="rund" data-act="tabelle">${ic('tabelle')}<span>Als Tabelle</span></button></div></section>`;
}
function zeichne() {
  const el = $('.verlauf'); if (!el || !bild.d) return; const W = el.clientWidth, H = el.clientHeight, k = bild.wert, d = bild.d.tage, v = bild.d.davor, sm = W < 560, l = 40, r = 12, o = 12, u = 26; if (!W) return;
  if (!summe(d, k) && !(v && summe(v, k))) { el.innerHTML = html`<p class="ruhe">${k === 'inquiries' ? 'In diesem Zeitraum kam noch keine Anfrage.' : 'Noch keine Besucher gezählt. Der Verlauf erscheint, sobald eine verbundene Website besucht wird.'}</p>`; return; }
  if (d.length < 2) { el.innerHTML = html`<p class="ruhe">Die Zählung hat gerade erst angefangen. Den Verlauf siehst du ab morgen.</p>`; return; }
  const top = Math.max(...d.map((x) => x[k]), ...(v || []).map((x) => x[k]), 1), e = 10 ** Math.floor(Math.log10(top / 2 || 1)), st = Math.max(1, [1, 2, 2.5, 5, 10].map((x) => x * e).find((x) => x * 2 >= top && Number.isInteger(x)) || Math.ceil(top / 2)), max = st * 2;
  const X = (i) => l + (i / (d.length - 1)) * (W - l - r), Y = (n) => o + (1 - n / max) * (H - o - u);
  const kurve = (a) => { const p = a.map((x, i) => [X(i), Y(x[k])]), s = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), t = p.map((_, i) => i === 0 ? s[0] : i === p.length - 1 ? s.at(-1) : s[i - 1] * s[i] <= 0 ? 0 : 2 * s[i - 1] * s[i] / (s[i - 1] + s[i])); return p.map(([x, y], i) => { if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`; const h = (x - p[i - 1][0]) / 3; return `C${(p[i - 1][0] + h).toFixed(1)} ${(p[i - 1][1] + h * t[i - 1]).toFixed(1)} ${(x - h).toFixed(1)} ${(y - h * t[i]).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join(''); }; // glatt, ohne über die echten Werte hinauszuschießen
  const linie = kurve(d), letzte = d.length - 1, platz = Math.min(8, Math.floor((W - l - r) / (sm ? 84 : 104))), schritt = [1, 2, 3, 5, 7, 10, 14, 21, 28, 42].find((x) => letzte / x < platz) || letzte, marken = Array.from({ length: Math.floor(letzte / schritt) + 1 }, (_, i) => letzte - i * schritt).reverse();
  el.innerHTML = html`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="${bild.neu ? 'neu' : ''}" aria-hidden="true"><defs><linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--linie)" stop-opacity=".38"/><stop offset="1" stop-color="var(--linie)" stop-opacity="0"/></linearGradient></defs>
    ${[0, st, max].map((n) => html`<line class="gitter" x1="${l}" x2="${W - r}" y1="${Y(n)}" y2="${Y(n)}"/><text x="${l - 10}" y="${Y(n) + 4}" text-anchor="end">${num(n)}</text>`)}
    ${marken.map((i, j) => html`<text x="${X(i)}" y="${H - 4}" text-anchor="${i === 0 ? 'start' : i === letzte ? 'end' : 'middle'}">${day(d[i].day)}</text>`)}
    <path class="flaeche" d="${linie}L${X(d.length - 1)} ${Y(0)}L${l} ${Y(0)}Z" fill="url(#fl)"/>${v && html`<path class="davor" d="${kurve(v)}"/>`}<path class="jetzt" pathLength="1" d="${linie}"/>
    <g class="zeiger" hidden><line y1="${o}" y2="${H - u}"/><circle r="5"/></g></svg><div class="tipp" hidden></div>${v && html`<div class="legende"><span class="a">Dieser Zeitraum</span><span class="b">${bild.tage} Tage davor</span></div>`}${bild.d.ab && html`<div class="legende"><span class="seit">Gezählt seit ${day(bild.d.ab)}</span></div>`}`;
  bild.neu = false; let akt = -1; const z = $('.zeiger', el), tp = $('.tipp', el);
  const zeige = (i) => { akt = i; const weg = i < 0; z.toggleAttribute('hidden', weg); tp.hidden = weg; if (weg) return; i = akt = Math.max(0, Math.min(d.length - 1, i)); const x = X(i); z.firstElementChild.setAttribute('x1', x); z.firstElementChild.setAttribute('x2', x); z.lastElementChild.setAttribute('cx', x); z.lastElementChild.setAttribute('cy', Y(d[i][k])); tp.innerHTML = html`<small>${new Date(d[i].day + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}</small><b>${num(d[i][k])} ${WERT[k][1]}</b>${v && html`<small>davor (${day(v[i].day)}): ${num(v[i][k])}</small>`}`; const b = tp.offsetWidth; tp.style.left = Math.max(0, Math.min(W - b, x + (x > W / 2 ? -b - 14 : 14))) + 'px'; el.setAttribute('aria-label', `${day(d[i].day)}: ${num(d[i][k])} ${WERT[k][1]}`); };
  el.onpointermove = el.onpointerdown = (ev) => zeige(Math.round(((ev.clientX - el.getBoundingClientRect().left - l) / (W - l - r)) * (d.length - 1)) < 0 ? 0 : Math.round(((ev.clientX - el.getBoundingClientRect().left - l) / (W - l - r)) * (d.length - 1)));
  el.onpointerleave = el.onblur = () => zeige(-1); el.onkeydown = (ev) => { const n = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (n) { ev.preventDefault(); zeige(akt < 0 ? d.length - 1 : akt + n < 0 ? 0 : akt + n); } };
}
function neuBuehne(fokus) { const el = $('.buehne'); if (!el) return; el.outerHTML = buehne(); bild.neu = true; zeichne(); const q = $('#quellen'); if (q) q.innerHTML = quellen(bild.d); if (fokus) $('.buehne ' + fokus)?.focus({ preventScroll: true }); }
// Fürs PDF neu zeichnen, sonst wäre die Schrift im Verlauf winzig. Der Seitentitel wird der Dateiname.
addEventListener('beforeprint', () => { const el = $('.verlauf'); if (!el) return; el.style.cssText = 'width:660px;height:230px'; bild.neu = false; zeichne(); el.style.cssText = ''; if (bild.bericht) { document.body.dataset.titel = document.title; document.title = `Monatsbericht ${bild.bericht.titel} ${bild.bericht.kunde}`; } });
addEventListener('afterprint', () => { zeichne(); if (document.body.dataset.titel) { document.title = document.body.dataset.titel; delete document.body.dataset.titel; } });
let breite = innerWidth; addEventListener('resize', () => { if (innerWidth === breite) return; breite = innerWidth; zeichne(); });

/* Woher Besucher kommen und was sie ansehen: nur Tagessummen */
const rangliste = (t, einheit, l) => html`<section class="ruhig pad stapel eng"><div class="titel nackt"><h2>${t}</h2><small>${einheit}</small></div>${l.length ? html`<ul class="rangliste">${l.map(([n, w, text]) => html`<li style="--b:${Math.max(2, Math.round((w / l[0][1]) * 100))}%"><span>${n}</span><b>${text || num(w)}</b></li>`)}</ul>` : html`<p class="klein">In diesem Zeitraum gibt es dazu noch keine Zahlen.</p>`}</section>`;
function quellen(d, mehrere = over.sites.length > 1 && !bild.fest && !bild.site) {
  const g = d.geraete.reduce((a, x) => a + x.n, 0);
  return html`${!mehrere && rangliste('Meistbesuchte Seiten', 'Aufrufe', d.seiten.map((x) => [x.wert === '/' ? 'Startseite' : x.wert, x.n]))}${rangliste('Woher sie kommen', 'Besucher', d.her.map((x) => [x.wert, x.n]))}${rangliste('Womit sie surfen', 'Anteil', d.geraete.map((x) => [x.wert, x.n, Math.round((x.n / g) * 100) + ' %']))}`;
}

/* Heute: alles, was Arbeit macht, in einer Liste statt in vier Kästen. */
let heute = 'alle';
const WIEDER = { monat: 'jeden Monat', quartal: 'alle drei Monate', jahr: 'jedes Jahr' };
function heuteListe(o) {
  const tag = heuteTag(), bald = new Date(Date.now() + 7 * 864e5).toLocaleDateString('sv-SE'), spaet = (t) => t.due && t.due < tag, bad = o.sites.filter((s) => s.status.code !== 'ok');
  const aufgabe = (t) => html`<li><div class="posten aufgabe"><label class="mal hak"><input type="checkbox" data-act="taskDone" data-id="${t.id}" aria-label="${t.title} erledigt"></label><button data-act="editTask" data-id="${t.id}"><span class="t"><b>${t.title}</b><span class="kurz">${[t.site || 'Aufgabe', WIEDER[t.wieder]].filter(Boolean).join(' · ')}</span></span><small class="${spaet(t) ? 'spaet' : ''}">${t.due ? (spaet(t) ? 'überfällig seit ' + day(t.due) : t.due === tag ? 'heute' : 'bis ' + day(t.due)) : ''}</small></button></div></li>`, spaeter = o.tasks.filter((t) => t.due > bald);
  const z = (k, akt, zeichen, titel, text, rechts, cls = '') => ({ k, h: html`<li><${new Safe(akt ? 'a' : 'div')} class="posten" ${akt ? html`href="#${akt}"` : ''}><span class="mal ${cls}" aria-hidden="true">${zeichen}</span><div><b>${titel}</b><span class="kurz">${text}</span></div>${rechts}</${new Safe(akt ? 'a' : 'div')}></li>` });
  const P = [
    ...bad.filter((s) => s.status.code === 'problem').map((s) => z('websites', 'websites/' + s.id, ic('warn'), s.name, html`<span class="status problem">${s.status.text}</span>`, ic('pfeil'), 'rot')),
    ...o.inquiries.map((i) => z('anfragen', 'anfragen/' + i.id, i.name[0], html`<span>${i.name}</span>${bsp(i.demo)}`, i.message || 'Ohne Nachricht', html`<small><span class="breit">${i.site}</span>${when(i.created)}</small>`)),
    ...o.wishes.map((w) => ({ k: 'wuensche', h: html`<li><button class="posten" data-act="wish" data-id="${w.id}"><span class="mal zwei-f" aria-hidden="true">${ic('wunsch')}</span><div><b>${w.text}</b><span class="kurz">Änderungswunsch · ${ST[w.status]}</span></div><small><span class="breit">${w.site}</span>${when(w.created)}</small></button></li>` })),
    ...o.tasks.filter((t) => !t.due || t.due <= bald).map((t) => ({ k: 'aufgaben', h: aufgabe(t) })),
    ...bad.filter((s) => s.status.code !== 'problem').map((s) => z('websites', (s.verbunden ? 'websites/' : 'verbinden/') + s.id, ic('links2'), s.name, html`<span class="status offen">${s.status.text}</span>`, ic('pfeil'))),
  ], n = (k) => P.filter((p) => p.k === k).length, art = [['anfragen', 'Anfragen'], ['wuensche', 'Wünsche'], ['aufgaben', 'Aufgaben'], ['websites', 'Websites']].filter(([k]) => n(k));
  if (heute !== 'alle' && !n(heute)) heute = 'alle';
  return { n: P.length, h: html`${art.length > 1 && html`<div class="knoepfe heute" role="group" aria-label="Nur anzeigen">${[['alle', 'Alle'], ...art].map(([k, t]) => html`<button data-act="heute" data-k="${k}" aria-pressed="${String(k === heute)}">${t} <b>${k === 'alle' ? P.length : n(k)}</b></button>`)}</div>`}${P.length ? html`<ul class="postenliste">${P.filter((p) => heute === 'alle' || p.k === heute).map((p) => p.h)}</ul>` : html`<p class="leer">Gerade ist nichts offen. Neue Anfragen erscheinen hier von selbst.</p>`}${spaeter.length && ['alle', 'aufgaben'].includes(heute) ? html`<details class="spaeter"><summary>${plural(spaeter.length, 'spätere Aufgabe', 'spätere Aufgaben')}</summary><ul class="postenliste">${spaeter.map(aufgabe)}</ul></details>` : ''}` };
}
const siteZeile = (s) => html`<li><a class="posten" href="#websites/${s.id}"><span class="mal foto">${s.cover ? html`<img src="${s.cover}" alt="">` : s.name[0]}</span><div><b>${s.name}</b><span class="status ${s.status.code}">${s.status.text}</span></div><small><b class="n">${num(s.visitors)}</b><br>Besucher</small></a></li>`;
const live = (s, t = 'gerade online') => html`<span class="live ${s.online ? '' : 'niemand'}"><b data-live="${s.id}">${num(s.online)}</b> ${t}</span>`;
const siteCard = (s) => html`<a class="site glas" href="#websites/${s.id}"><div class="bild">${s.cover ? html`<img src="${s.cover}" alt="" loading="lazy">` : s.name[0]}</div><div class="t"><div><h2>${s.name}</h2>${bsp(s.demo)}</div><div><span class="status ${s.status.code}">${s.status.text}</span>${s.status.code === 'ok' && live(s, 'gerade da')}</div><small>${[s.own ? 'Deine eigene Website' : s.customer !== s.name && s.customer, `${num(s.visitors)} Besucher in 30 Tagen`].filter(Boolean).join(' · ')}</small></div></a>`;
const histList = (h, empty = 'Noch keine Änderungen.') => h.length ? html`<ul class="liste">${h.map((x) => html`<li><div class="zeile"><div><b>${x.label}</b><br><small>${x.author} · ${when(x.created)}${x.site && me.role === 'agency' ? ' · ' + x.site : ''}</small>${x.before && html`<div class="klein">${Object.keys(x.before).slice(0, 3).map((k) => /^\/(u|img)\//.test(x.after[k]) ? '' : html`<div class="kurz" style="white-space:normal">„${x.before[k].slice(0, 90) || 'leer'}“ → „${x.after[k].slice(0, 90) || 'leer'}“</div>`)}</div>`}</div>${x.reverted ? html`<small>Zurückgenommen</small>` : x.canRevert && html`<button class="btn" data-act="undo" data-id="${x.id}">Rückgängig</button>`}</div></li>`)}</ul>` : html`<p class="leer">${empty}</p>`;
const wishRow = (w) => html`<li><div class="zeile" style="align-items:start">${w.image && html`<a href="${w.image}" target="_blank"><img src="${w.image}" alt="Bild zum Wunsch" style="width:84px;height:64px;object-fit:cover;border-radius:10px"></a>`}<div><p class="nachricht">${w.text}</p><small>${w.site} · ${when(w.created)}</small>${w.answer && html`<p class="nachricht" style="margin-top:8px"><b>${me.agency}:</b> ${w.answer}</p>`}</div><div style="flex:none">${me.role === 'agency' ? html`<span class="wstand">${badge(w.status)}<button class="btn" data-act="wish" data-id="${w.id}">${w.status === 'erledigt' ? 'Ändern' : 'Antworten'}</button></span>` : badge(w.status)}</div></div></li>`;

/* ---------- Ansichten ---------- */
const V = {};
V.start = async () => {
  const o = over;
  if (me.role === 'customer') {
    const s = o.sites[0]; if (!s) return html`${head('Hallo' + (me.name ? ', ' + me.name.split(' ')[0] : ''))}<div class="glas pad"><p>Deine Website wird gerade vorbereitet. Sobald sie da ist, siehst du hier alles auf einen Blick.</p></div>`;
    await ladeBild(); const ok = s.status.code === 'ok';
    return html`<div class="kopf gruss">${me.customer.logo ? html`<img class="gesicht" src="${me.customer.logo}" alt="">` : html`<span class="gesicht" aria-hidden="true">${me.customer.name[0]}</span>`}<div class="n"><h1 tabindex="-1">Hallo${me.viewing || !me.name ? '' : ', ' + me.name.split(' ')[0]}</h1><p><span class="status ${ok ? 'ok' : 'offen'}">${ok ? 'Deine Website ist online' : 'Wir kümmern uns gerade um deine Website'}</span></p></div><a class="btn haupt" href="#inhalte">${ic('stift')}Inhalte ändern</a></div>
    ${buehne()}<div class="zwei"><div class="stapel"><section class="ruhig"><h2>Neue Anfragen</h2>${o.inquiries.length ? html`<ul class="postenliste">${o.inquiries.slice(0, 5).map((i) => html`<li><a class="posten" href="#anfragen/${i.id}"><span class="mal" aria-hidden="true">${i.name[0]}</span><div><b><span>${i.name}</span>${bsp(i.demo)}</b><span class="kurz">${i.message || 'Ohne Nachricht'}</span></div><small>${when(i.created)}</small></a></li>`)}</ul>` : html`<p class="leer">Gerade ist nichts offen.</p>`}</section>
    <a class="ruhig pad startkarte" href="#bericht"><div><h2>Dein Monatsbericht</h2><p class="klein">Besucher, Anfragen und was wir erledigt haben</p></div>${ic('pfeil')}</a></div>
    <section class="ruhig pad stapel"><h2>Etwas passt nicht?</h2><p>Beschreib kurz, was wir ändern sollen. Ein Bild kannst du anhängen.</p><button class="btn" data-act="newWish">${ic('wunsch')}Änderung wünschen</button></section></div>
    <div class="dreier" id="quellen">${quellen(bild.d)}</div>`;
  }
  await ladeBild(); const L = heuteListe(o);
  const oben = await verbindeStart(o);
  return html`${o.customers ? html`${oben}${buehne()}` : ''}
  <div class="kopf"><div><h1 tabindex="-1">${L.n ? `${plural(L.n, 'Sache braucht', 'Sachen brauchen')} dich` : o.customers ? 'Alles erledigt' : `Hallo${me.name ? ', ' + vorname() : ''}`}</h1><p>${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><button class="btn ${o.customers ? 'haupt' : ''} kurzer" data-act="newTask">${ic('plus')}<span>Neue Aufgabe</span></button></div>
  ${!o.customers && oben}<div class="zwei"><div class="stapel">${!o.customers && html`<section class="ruhig pad stapel"><h2>So geht es weiter</h2><ol class="schrittliste"><li><b>Adresse eingeben</b><span>Oben eintippen. Der Kunde wird dabei gleich mit angelegt.</span></li><li><b>Code einbauen</b><span>Du bekommst eine Zeile Code oder einen fertigen Auftrag für deine KI.</span></li><li><b>Kunden einladen</b><span>Er sieht dann nur seine eigene Website.</span></li></ol><div class="reihe"><button class="btn" data-act="demo" data-on="1">Erst mit Beispielen umsehen</button><button class="btn" data-act="newCustomer">Kunde ohne Website anlegen</button></div></section>`}${(o.customers || L.n || o.tasks.length) ? html`<section class="ruhig" id="heute">${L.h}</section>` : ''}</div><div class="stapel"><section class="ruhig"><div class="titel"><h2>Websites</h2><a href="#websites">Alle ansehen</a></div><ul class="postenliste">${o.sites.slice(0, 6).map(siteZeile)}</ul></section>${o.start && o.start.fertig < o.start.gesamt && html`<a class="ruhig pad startkarte" href="#admin/startklar"><div><h2>Startklar machen</h2><p class="klein">${o.start.fertig} von ${o.start.gesamt} erledigt. Als Nächstes: ${o.start.naechstes}</p></div>${ic('pfeil')}<div class="balken" aria-hidden="true">${Array.from({ length: o.start.gesamt }, (_, i) => html`<i class="${i < o.start.fertig ? 'an' : ''}"></i>`)}</div></a>`}</div></div>`;
};
V.websites = async ([id, tab = 'inhalte']) => {
  if (!id) return html`${head('Websites', plural(over.sites.length, 'Website', 'Websites'), html`<a class="btn haupt" href="#verbinden">${ic('plus')}Website verbinden</a>`)}<div class="karten">${over.sites.map(siteCard)}</div>`;
  const s = await api('GET', '/sites/' + id), tabs = { inhalte: 'Inhalte', anfragen: 'Anfragen', statistik: 'Statistik', verlauf: 'Verlauf', einstellungen: 'Einstellungen' };
  const B = {
    inhalte: () => editor(s),
    anfragen: async () => { const l = await api('GET', '/inquiries?site=' + id); return html`<section class="ruhig">${l.length ? html`<ul class="postenliste">${l.map((i) => inqRow(i, false))}</ul>` : html`<p class="leer">Über diese Website kam noch keine Anfrage.</p>`}</section>`; },
    statistik: async () => { await ladeBild(id); return html`${buehne()}<div class="dreier" id="quellen">${quellen(bild.d, false)}</div><p class="klein" style="margin-top:18px">Gezählt ohne Cookies. Wer an mehreren Tagen kommt, zählt pro Tag einmal.</p>`; },
    verlauf: async () => html`<section class="ruhig">${histList(await api('GET', '/history?site=' + id))}</section>`,
    einstellungen: () => html`<div class="zwei"><div class="stapel"><form class="ruhig pad stapel" data-form="site" data-id="${id}"><h2>Angaben</h2><label>Name<input name="name" value="${s.name}" required></label>${!s.own && html`<label>Webadresse<input name="url" value="${s.url}" inputmode="url"></label>`}<div class="lab">Vorschaubild<div class="bildf">${s.cover ? html`<img src="${s.cover}" alt="">` : html`<span class="kein"></span>`}<label class="btn">Bild wählen<input type="file" class="sr" accept="image/*" data-up="cover"></label><input type="hidden" name="cover" value="${s.cover}"></div></div><p class="fehler" role="alert"></p><button class="btn haupt">Speichern</button></form>
      ${!s.own && html`<form class="ruhig pad stapel" data-form="fields" data-id="${id}"><h2>Was der Kunde ändern darf</h2><p class="klein">Meistens musst du hier nichts anlegen: Beim Verbinden liest die App die Markierungen auf der Website selbst aus. Legst du selbst ein Feld an, gehört sein Code in das passende HTML-Element.</p><ul class="felder ${codes ? 'codes' : ''}" id="felder">${s.fields.map(feldZeile)}</ul><div class="reihe"><button type="button" class="btn" data-act="feldNeu">${ic('plus')}Feld</button>${s.fields.length > 0 && html`<button type="button" class="btn" data-act="feldCodes" aria-pressed="${String(codes)}">${ic('links2')}Code zeigen</button>`}</div><p class="fehler" role="alert"></p><button class="btn haupt">Felder speichern</button></form>`}</div>
      <div class="stapel">${s.own ? html`<section class="ruhig pad stapel"><h2>Verbindung</h2><p>Das Formular deiner Agentur-Website ist fest verbunden. Anfragen landen direkt im Posteingang.</p></section>` : html`<section class="ruhig pad stapel"><h2>Verbindung</h2><span class="status ${s.status.code}">${s.status.text}</span><dl class="daten"><dt>Letztes Signal</dt><dd>${s.last_seen ? when(s.last_seen) : 'noch keins'}</dd>${s.erreichbar != null && html`<dt>Erreichbar (30 Tage)</dt><dd>${pro(s.erreichbar)}</dd>`}${s.cert_until ? html`<dt>Zertifikat gültig bis</dt><dd>${new Date(s.cert_until).toLocaleDateString('de-DE')}</dd>` : ''}</dl><a class="btn" href="#verbinden/${id}">Anleitung und Code</a><button class="btn" data-act="dsText">Text für die Datenschutzerklärung</button></section><section class="ruhig pad stapel"><h2>Website entfernen</h2><p class="klein">Löscht auch Anfragen, Statistik und Verlauf dieser Website in der App. Die Website selbst bleibt online.</p><button class="btn gefahr" data-act="delSite" data-id="${id}" data-name="${s.name}">Website entfernen</button></section>`}</div></div>`,
  };
  if (s.own) { delete tabs.inhalte; if (tab === 'inhalte') tab = 'anfragen'; }
  if (!B[tab]) tab = 'inhalte';
  return html`<a class="zurueck" href="#websites">${ic('links')}Websites</a>${head(html`${s.name} ${bsp(s.demo)}`, html`<span class="status ${s.status.code}">${s.status.text}</span>${s.url && html` · ${s.uebung ? html`<a href="${s.uebung}" target="_blank" rel="noopener">Übungs-Website öffnen</a>` : s.demo ? s.url.replace('https://', '') : html`<a href="${s.url}" target="_blank" rel="noopener">${s.url.replace(/^https?:\/\//, '')}</a>`}`}`, s.customer_id && html`<button class="btn" data-act="viewAs" data-id="${s.customer_id}">${ic('auge')}Als Kunde ansehen</button>`)}
  <nav class="tabs glas" aria-label="Bereiche">${Object.entries(tabs).map(([k, v]) => html`<a href="#websites/${id}/${k}" aria-current="${k === tab ? 'page' : 'false'}">${v}</a>`)}</nav>${await B[tab]()}`;
};
let codes = false; // Einbau-Code unter den Feldern
const FELD = { text: 'Text', bild: 'Bild', preis: 'Preis', zeiten: 'Öffnungszeit' }, feldCode = (f) => `data-inhalt="${f.key}"${['preis', 'zeiten'].includes(f.group) ? ` data-art="${f.group}"` : ''}`;
const feldZeile = (f = { key: '', group: 'text', label: '' }) => html`<li class="feldz" data-key="${f.key}"><input aria-label="Bezeichnung" value="${f.label}" maxlength="80" placeholder="Bezeichnung, z. B. Haarschnitt" required><select aria-label="Art">${Object.entries(FELD).map(([k, t]) => html`<option value="${k}" ${k === f.group ? new Safe('selected') : ''}>${t}</option>`)}</select><span class="reihe"><button type="button" class="klick" data-act="feldHoch" aria-label="Nach oben">${ic('hoch')}</button><button type="button" class="klick" data-act="feldWeg" aria-label="${f.label || 'Feld'} entfernen">${ic('weg')}</button></span>${f.key ? html`<button type="button" class="code" data-act="feldCode" title="Code kopieren"><code>${feldCode(f)}</code></button>` : html`<small>Den Code bekommst du nach dem Speichern.</small>`}</li>`;
let edit = null;
function editor(s) {
  edit = s; draft = { ...(s.draft || {}) };
  if (!s.fields.length) return html`<div class="ruhig"><p class="leer">${me.role === 'agency' ? 'Noch keine bearbeitbaren Felder. Markiere Stellen auf der Website mit data-inhalt oder lege sie unter „Einstellungen“ an.' : 'Hier kannst du bald Texte, Bilder und Preise ändern. Wir richten das gerade ein.'}</p></div>`;
  const val = (f) => draft[f.key] ?? f.value, G = { text: 'Texte', bild: 'Bilder', preis: 'Preise', zeiten: 'Öffnungszeiten' };
  return html`<div class="zwei"><form data-form="publish">${Object.entries(G).map(([g, t]) => { const fs = s.fields.filter((f) => f.group === g); return fs.length ? html`<fieldset class="ruhig feldgrp" style="margin:0 0 20px"><legend class="sr">${t}</legend><h2>${t}</h2>${fs.map((f) => g === 'text' ? html`<label>${f.label}${val(f).length > 50 || /text/i.test(f.label) ? html`<textarea data-f="${f.key}">${val(f)}</textarea>` : html`<input data-f="${f.key}" value="${val(f)}">`}</label>` : g === 'bild' ? html`<div class="bildf">${val(f) ? html`<img src="${val(f)}" alt="">` : html`<span class="kein"></span>`}<div class="stapel eng"><b>${f.label}</b><label class="btn">Neues Bild<input type="file" class="sr" accept="image/*" data-up="${f.key}"></label></div></div>` : html`<label class="preisz">${f.label}<input data-f="${f.key}" value="${val(f)}"></label>`)}</fieldset>` : ''; })}
  <div class="speicher glas" hidden><span id="offen" role="status"></span><span class="reihe"><button type="button" class="btn" data-act="discard">Verwerfen</button><button class="btn haupt" id="pub">Veröffentlichen</button></span></div></form>
  <aside class="vorschau glas"><div class="reihe pad" style="padding-block:14px;justify-content:space-between"><h2>Vorschau</h2>${(!s.demo || s.uebung) && s.url && html`<button class="btn" data-act="openPreview">Auf der Website ansehen</button>`}</div><div class="fenster" id="fenster" tabindex="0" aria-label="Vorschau der Inhalte"></div></aside></div>`;
}
function paint() {
  if (!edit || !$('#fenster')) return;
  const by = (g) => edit.fields.filter((f) => f.group === g).map((f) => ({ ...f, v: draft[f.key] ?? f.value, neu: f.key in draft })), T = by('text'), I = by('bild'), m = (f) => f.neu ? html`<mark>${f.v}</mark>` : f.v;
  $('#fenster').innerHTML = html`<div class="h">${T[0] && html`<h3>${m(T[0])}</h3>`}</div><div class="k">${T.slice(1).map((f) => html`<p>${m(f)}</p>`)}${I.slice(1).filter((f) => f.v).map((f) => html`<img src="${f.v}" alt="">`)}${['preis', 'zeiten'].map((g) => by(g).length ? html`<dl>${by(g).map((f) => html`<dt>${f.label}</dt><dd>${m(f)}</dd>`)}</dl>` : '')}</div>`;
  if (I[0]?.v) $('#fenster .h').style.backgroundImage = `url("${encodeURI(I[0].v)}")`;
  const n = Object.keys(draft).length; $('#offen').textContent = n ? `${plural(n, 'Änderung', 'Änderungen')} noch nicht veröffentlicht` : 'Alles ist veröffentlicht'; $('.speicher').hidden = !n;
}
let saving = Promise.resolve();
function setDraft(k, v) {
  const f = edit.fields.find((x) => x.key === k); if (v === f.value) delete draft[k]; else draft[k] = v; paint();
  clearTimeout(timer); timer = setTimeout(saveDraft, 600);
}
const saveDraft = () => { clearTimeout(timer); timer = 0; if (me.viewing) return saving; const id = edit.id, d = { ...draft }; return (saving = saving.catch(() => {}).then(() => api('PUT', `/sites/${id}/draft`, { draft: d }))); };
V.inhalte = async ([id]) => {
  const list = over.sites; if (!list.length) return html`${head('Inhalte')}<p>Deine Website wird gerade vorbereitet.</p>`;
  const s = await api('GET', '/sites/' + (id || list[0].id)), h = await api('GET', '/history?site=' + s.id);
  return html`${head('Inhalte', 'Ändere, was du möchtest. Sichtbar wird es erst, wenn du veröffentlichst.')}${list.length > 1 && html`<nav class="tabs glas" aria-label="Website wählen">${list.map((x) => html`<a href="#inhalte/${x.id}" aria-current="${x.id === s.id ? 'page' : 'false'}">${x.name}</a>`)}</nav>`}${editor(s)}<section class="ruhig" style="margin-top:24px"><h2>Letzte Änderungen</h2>${histList(h.slice(0, 10))}</section>`;
};
/* Posteingang der Agentur: Anfragen und Änderungswünsche an einem Ort. */
const postKopf = (akt) => html`${head('Posteingang')}<nav class="tabs glas" aria-label="Posteingang">${[['anfragen', 'Anfragen', over.inquiries.length], ['wuensche', 'Änderungswünsche', over.wishes.filter((w) => w.status === 'neu').length]].map(([k, t, n]) => html`<a href="#${k}" aria-current="${k === akt ? 'page' : 'false'}">${t}${n ? html`<span class="zahl" aria-label="${n} neu">${n}</span>` : ''}</a>`)}</nav>`;
const entwurf = new Map(); // angefangene Antworten überstehen einen Statuswechsel oder Seitenwechsel
V.anfragen = async ([id]) => {
  const all = await api('GET', '/inquiries');
  if (id) {
    const i = all.find((x) => x.id === Number(id)); if (!i) return html`${head('Anfrage nicht gefunden')}<a class="btn" href="#anfragen">Zum Posteingang</a>`;
    const probe = i.demo && /@example\.com$/i.test(i.email), geht = !!i.email && !probe && me.mailReady;
    return html`<a class="zurueck" href="#anfragen">${ic('links')}${me.role === 'agency' ? 'Posteingang' : 'Anfragen'}</a>${head(html`${i.name} ${bsp(i.demo)}`, `${i.site} · ${when(i.created)}`, html`<div class="tabs glas" style="margin:0" role="group" aria-label="Status">${Object.entries(ST).map(([k, v]) => html`<button data-act="inqStatus" data-id="${i.id}" data-s="${k}" aria-pressed="${String(i.status === k)}">${v}</button>`)}</div>`)}
    <div class="zwei"><section class="ruhig pad stapel"><p class="nachricht">${i.message || 'Ohne Nachricht'}</p>${i.replies.map((r) => html`<div class="antwort"><small>${r.author} · ${when(r.created)}${r.mailed ? ' · per E-Mail gesendet' : ' · nur in der App gespeichert'}</small><p class="nachricht">${r.text}</p>${!r.mailed && geht && html`<button class="btn" style="margin-top:12px" data-act="nachsenden" data-id="${i.id}" data-nr="${r.id}">Jetzt per E-Mail senden</button>`}</div>`)}
    <form class="antwort stapel" data-form="reply" data-id="${i.id}"><label>Deine Antwort<textarea name="text" required>${entwurf.get(String(i.id)) || ''}</textarea></label><p class="klein">${geht ? `Geht per E-Mail an ${i.email}.` : !i.email ? 'Es gibt keine E-Mail-Adresse. Deine Antwort wird nur in der App gespeichert.' : probe ? 'Das ist ein Beispiel. Deine Antwort wird nicht verschickt.' : me.role === 'agency' ? html`Der E-Mail-Versand ist noch aus, deine Antwort kommt so nicht an. <a href="#admin/email">Jetzt einrichten</a>` : 'Der E-Mail-Versand ist gerade aus. Schreib am besten direkt an die Adresse unter „Kontakt“.'}</p><p class="fehler" role="alert"></p><button class="btn haupt" style="justify-self:start">${geht ? 'Antwort senden' : 'Antwort speichern'}</button></form></section>
    <aside class="ruhig pad stapel"><h2>Kontakt</h2>${i.email && html`<a href="mailto:${i.email}">${i.email}</a>`}${i.phone && html`<a href="tel:${i.phone.replace(/[^\d+]/g, '')}">${i.phone}</a>`}${Object.entries(i.extra).map(([k, v]) => html`<div><small>${k}</small><br>${v}</div>`)}<button class="btn gefahr" data-act="delInq" data-id="${i.id}">Anfrage löschen</button></aside></div>`;
  }
  const l = all.filter((i) => filter === 'alle' || i.status === filter);
  return html`${me.role === 'agency' ? postKopf('anfragen') : head('Anfragen')}<section class="ruhig"><div class="knoepfe heute" role="group" aria-label="Filter">${Object.entries({ alle: 'Alle', ...ST }).map(([k, v]) => html`<button data-act="filter" data-s="${k}" aria-pressed="${String(filter === k)}">${v}</button>`)}</div>${l.length ? html`<ul class="postenliste">${l.map((i) => inqRow(i, me.role === 'agency' || over.sites.length > 1))}</ul>` : html`<p class="leer">Hier ist gerade nichts.</p>`}</section>`;
};
V.kunden = async ([id]) => {
  if (!id) { const l = await api('GET', '/customers'); return html`${head('Kunden', '', html`<button class="btn haupt" data-act="newCustomer">${ic('plus')}Kunde anlegen</button>`)}<section class="ruhig">${l.length ? html`<ul class="postenliste">${l.map((k) => html`<li><a class="posten" href="#kunden/${k.id}"><span class="mal" aria-hidden="true">${k.name[0]}</span><div><b><span>${k.name}</span>${bsp(k.demo)}</b><span class="kurz">${[k.contact, k.plan].filter(Boolean).join(' · ') || 'Noch keine Angaben'}</span></div><small>${plural(k.sites, 'Website', 'Websites')}</small></a></li>`)}</ul>` : html`<p class="leer">Noch keine Kunden. Mit „Kunde anlegen“ geht es los.</p>`}</section>`; }
  const k = await api('GET', '/customers/' + id), h = await api('GET', '/history?customer=' + id), plans = ['Ohne Betreuung', 'Betreuung Basis', 'Betreuung Plus'];
  if (k.plan && !plans.includes(k.plan)) plans.push(k.plan);
  return html`<a class="zurueck" href="#kunden">${ic('links')}Kunden</a>${head(html`${k.name} ${bsp(k.demo)}`, k.plan, html`<button class="btn" data-act="viewAs" data-id="${id}">${ic('auge')}Als Kunde ansehen</button>`)}
  <div class="zwei"><div class="stapel"><form class="ruhig pad stapel" data-form="customer" data-id="${id}"><h2>Kontakt und Betreuung</h2><label>Firma<input name="name" value="${k.name}" required></label><label>Ansprechperson<input name="contact" value="${k.contact}"></label><label>E-Mail<input name="email" type="email" value="${k.email}"></label><label>Telefon<input name="phone" type="tel" value="${k.phone}"></label><label>Betreuungspaket<select name="plan">${plans.map((p) => html`<option ${p === k.plan ? new Safe('selected') : ''}>${p}</option>`)}</select></label><label>Notizen (sieht nur die Agentur)<textarea name="notes">${k.notes}</textarea></label>
  <div class="reihe" style="gap:24px"><label>Eigene Farbe<input type="color" name="color" value="${k.color || '#22b38a'}"></label><div class="lab">Eigenes Logo<div class="bildf">${k.logo ? html`<img src="${k.logo}" alt="Logo" style="object-fit:contain">` : ''}<label class="btn">Logo wählen<input type="file" class="sr" accept="image/*" data-up="logo"></label><input type="hidden" name="logo" value="${k.logo}"></div></div></div><p class="fehler" role="alert"></p><button class="btn haupt">Speichern</button></form><section class="ruhig"><h2>Verlauf</h2>${histList(h)}</section></div>
  <div class="stapel"><section class="ruhig"><h2>Websites</h2>${k.sites.length ? html`<ul class="liste">${k.sites.map((s) => html`<li><a class="zeile" href="#websites/${s.id}"><div><b>${s.name}</b><br><span class="status ${s.status.code}">${s.status.text}</span></div></a></li>`)}</ul>` : html`<p class="leer">Noch keine Website verbunden.</p>`}</section>
  <section class="ruhig pad stapel"><h2>Monatsbericht</h2><p class="klein">Besucher, Anfragen und was du erledigt hast. So sieht dein Kunde, wofür er die Betreuung bezahlt.</p><a class="btn" href="#bericht//${id}">Bericht ansehen</a><label class="haken"><input type="checkbox" data-act="berichtAuto" data-id="${id}" ${k.bericht ? new Safe('checked') : ''}>Jeden Monat automatisch schicken</label>${k.bericht && !me.mailReady ? html`<p class="klein">Dafür fehlt noch der E-Mail-Versand. <a href="#admin/email">Jetzt einrichten</a></p>` : k.bericht && nurHier ? html`<p class="klein">Das beginnt, sobald die App online steht.</p>` : ''}${k.berichte?.length > 0 && html`<p class="klein">Zuletzt gesendet: ${monatText(k.berichte[0].monat)}</p>`}</section>
  <section class="ruhig pad stapel"><h2>Zugang</h2>${k.users.map((u) => html`<a class="zugang" href="#admin/zugaenge/${u.id}"><span><b>${u.name}</b><small>${u.email}</small></span>${ic('pfeil')}</a>`)}${k.invites.map((u) => html`<div>${u.email}<br><small>Eingeladen, noch nicht angenommen</small></div>`)}<form class="stapel eng" data-form="invite" data-id="${id}"><label>Per E-Mail einladen<input name="email" type="email" value="${k.users.length || k.invites.length ? '' : k.email}" required></label><p class="fehler" role="alert"></p><button class="btn">Einladung senden</button>${nurHier && html`<p class="klein">Solange die App nur auf deinem Computer läuft, kann dein Kunde den Link nicht öffnen.</p>`}</form></section>
  <section class="ruhig pad stapel"><h2>Datenschutz</h2><button class="btn" data-act="export" data-id="${id}">Alle Daten exportieren</button><button class="btn gefahr" data-act="delCustomer" data-id="${id}" data-name="${k.name}">Kunde endgültig löschen</button></section></div></div>`;
};
const nurHier = !demoApi && /^(localhost|127\.)/.test(location.hostname), monatText = (m) => new Date(m + '-15T12:00').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
V.bericht = async ([m = '', kid]) => {
  const ag = me.role === 'agency'; if (ag && !kid) return V.kunden([]);
  const b = await api('GET', `/bericht?monat=${m}${ag ? '&customer=' + kid : ''}`), leer = !b.summe.views && !b.summe.inquiries; bild.bericht = b; bild.d = abBeginn({ tage: b.tage, davor: null, seit: b.seit }); bild.fest = '';
  const getan = [...b.wuensche.map((x) => html`<li>${x}</li>`), ...(b.aenderungen ? [html`<li>${plural(b.aenderungen, 'Änderung', 'Änderungen')} an Texten, Bildern oder Preisen</li>`] : [])];
  return html`<a class="zurueck" href="#${ag ? 'kunden/' + kid : 'start'}">${ic('links')}${ag ? b.kunde : 'Start'}</a>${head(html`${b.titel} ${bsp(b.demo)}`, b.laufend ? 'Der Monat läuft noch, das ist der Stand von heute.' : b.davor ? `Verglichen mit ${b.davor.titel}.` : 'Ein Vergleich kommt, sobald es zwei volle Monate gibt.',
    html`<label class="monat"><span class="sr">Monat</span><select id="monat" data-k="${kid || ''}">${[...new Set([b.monat, ...b.monate])].sort().reverse().map((x) => html`<option value="${x}" ${x === b.monat ? new Safe('selected') : ''}>${monatText(x)}</option>`)}</select></label><button class="btn pdf" data-act="drucken">${ic('druck')}<span>Als PDF speichern</span></button>${ag && html`<button class="btn haupt" data-act="berichtSenden" data-id="${kid}" data-m="${b.monat}">${ic('post')}Per E-Mail senden</button>`}`)}
  <p class="nur-druck">${me.agency} für ${b.kunde}</p>${buehne()}${leer && html`<p class="klein" style="margin:-12px 0 20px">In diesem Monat wurde noch nichts gezählt.</p>`}
  <div class="dreier">${quellen(b, b.websites.length > 1)}</div>
  <section class="ruhig pad stapel eng" style="margin-top:20px"><h2>Erledigt</h2>${getan.length ? html`<ul class="punkte">${getan}</ul>` : html`<p class="klein">In diesem Monat gab es keine Änderungen.</p>`}</section>`;
};
V.wuensche = async () => { const l = await api('GET', '/wishes'); return html`${me.role === 'agency' ? postKopf('wuensche') : head('Änderungswünsche', 'Etwas, das du nicht selbst ändern kannst? Schreib uns kurz.', html`<button class="btn haupt" data-act="newWish">${ic('plus')}Neuer Wunsch</button>`)}<section class="ruhig">${l.length ? html`<ul class="liste">${l.map(wishRow)}</ul>` : html`<p class="leer">Noch keine Wünsche.</p>`}</section>`; };
// Den Admin-Bereich lädt die App erst, wenn der Server die Agentur erkannt hat. Kunden bekommen die Datei nicht.
let verwaltung = null;
V.admin = async (args) => { verwaltung ??= (demoApi ? window.__ADMIN : (await import('/app/admin.js')).default)({ html, Safe, ic, head, api, toast, ask, row, confirmBox, render, when, day, plural, num, A, F, demoApi, bsp, me: new Proxy({}, { get: (_, k) => me[k], set: (_, k, v) => { me[k] = v; return true; } }) }); return verwaltung(args); };
const COLORS = { Smaragd: '#22b38a', Koralle: '#ff7a45', Honig: '#f2b134', Limette: '#a9d53c', Himmel: '#4cb8ff', Ultramarin: '#4a63ff', Magenta: '#f0529c' };
V.einstellungen = async () => {
  const a = me.prefs.accent || me.customer?.color || '#22b38a', t = me.prefs.theme || 'hell', pushOk = !demoApi && 'serviceWorker' in navigator && 'PushManager' in window, sub = pushOk && (await (await navigator.serviceWorker.getRegistration('/app/'))?.pushManager.getSubscription());
  return html`${head('Einstellungen', me.email)}<div class="reihe nur-handy" style="margin-bottom:20px"><button class="btn" data-act="search">${ic('lupe')}Suchen</button></div><div class="zwei"><div class="stapel">${!me.viewing && html`<form class="ruhig pad stapel" data-form="konto"><h2>Dein Name</h2><label>Name<input name="name" value="${me.name}" autocomplete="name" maxlength="100" required></label><p class="klein">${me.role === 'agency' ? html`So begrüßt dich die App. Den Namen der Agentur änderst du unter <a href="#admin/angaben">Admin, Angaben</a>.` : 'So begrüßt dich die App, und so steht er im Verlauf deiner Website.'}</p><p class="fehler" role="alert"></p><button class="btn">Name speichern</button></form>`}<section class="glas pad stapel"><h2>Aussehen</h2><div class="farben" role="group" aria-label="Akzentfarbe">${Object.entries(COLORS).map(([n, c]) => html`<button style="--f:${c}" data-act="accent" data-c="${c}" aria-label="${n}" aria-pressed="${String(c === a)}"></button>`)}<input type="color" id="farbe" value="${a}" aria-label="Eigene Farbe"></div><div class="tabs" style="margin:0;background:var(--feld)" role="group" aria-label="Helligkeit">${Object.entries({ dunkel: 'Dunkel', hell: 'Hell', auto: 'Wie das Gerät' }).map(([k, v]) => html`<button data-act="theme" data-t="${k}" aria-pressed="${String(k === t)}">${v}</button>`)}</div></section>
  <section class="ruhig pad stapel"><h2>Benachrichtigungen</h2><label class="haken"><input type="checkbox" data-act="pref" data-k="mails" ${me.prefs.mails === false ? '' : new Safe('checked')}>${me.role === 'agency' ? 'E-Mail bei Anfragen, Wünschen und Störungen' : 'E-Mail bei Anfragen und Antworten'}</label>${me.role === 'customer' && html`<label class="haken"><input type="checkbox" data-act="pref" data-k="bericht" ${me.prefs.bericht === false ? '' : new Safe('checked')}>Monatsbericht per E-Mail</label>`}${!me.mailReady && me.role === 'agency' && html`<p class="klein">Der E-Mail-Versand ist noch nicht eingerichtet. <a href="#admin/email">Jetzt einrichten</a></p>`}${pushOk ? html`<label class="haken"><input type="checkbox" data-act="push" ${sub ? new Safe('checked') : ''}>Mitteilungen auf diesem Gerät</label>` : me.app && html`<p class="klein">Mitteilungen gehen auf dem iPhone, sobald du die App geholt hast.</p>`}${me.app && !alsApp && html`<a class="btn" href="#holen">App auf dieses Gerät holen</a>`}</section>
  <form class="ruhig pad stapel" data-form="password"><h2>Passwort ändern</h2><label>Aktuelles Passwort<input type="password" name="old" autocomplete="current-password" required></label><label>Neues Passwort<input type="password" name="password" autocomplete="new-password" minlength="12" required></label><p class="fehler" role="alert"></p><button class="btn">Passwort ändern</button></form></div>
  <div class="stapel">${!me.viewing && (me.totp ? html`<section class="ruhig pad stapel"><h2>Zwei-Faktor</h2><span class="status ok">Eingeschaltet</span><p class="klein">Neues Handy? Wir schicken dir einen Link, mit dem du es zurücksetzt.</p><button class="btn" data-act="mfaMail">Link per E-Mail schicken</button></section>` : html`<section class="ruhig pad stapel"><h2>Zwei-Faktor ist aus</h2><p class="klein">${me.role === 'agency' ? 'Zum Testen ist das in Ordnung. Richte es ein, bevor du echte Kundendaten einträgst.' : 'Mit Zwei-Faktor brauchst du beim Anmelden zusätzlich einen Code von deinem Handy. So kommt niemand nur mit deinem Passwort hinein.'}</p><button class="btn ${me.role === 'agency' ? 'haupt' : ''}" data-act="setup2fa">Zwei-Faktor einrichten</button></section>`)}${me.role === 'agency' ? html`<section class="ruhig pad stapel"><h2>Alles andere</h2><p class="klein">Preise, Impressum, Zugänge, E-Mail und Sicherung findest du im Admin-Bereich.</p><a class="btn" href="#admin">${ic('schild')}Zum Admin-Bereich</a></section>` : html`<section class="ruhig pad stapel"><h2>Deine Daten</h2><p class="klein">Lade alles herunter, was über deine Website gespeichert ist. Zum Löschen schreib uns einen Änderungswunsch.</p><button class="btn" data-act="export">Daten herunterladen</button></section>`}<button class="btn" data-act="logout">Abmelden</button></div></div>`;
};

/* ---------- Rahmen ---------- */
const NAV = { agency: [['start', 'start', 'Übersicht'], ['verbinden', 'links2', 'Verbinden'], ['websites', 'web', 'Websites'], ['anfragen', 'post', 'Posteingang'], ['kunden', 'leute', 'Kunden'], ['admin', 'schild', 'Admin'], ['einstellungen', 'rad', 'Einstellungen']], customer: [['start', 'start', 'Start'], ['inhalte', 'stift', 'Inhalte'], ['anfragen', 'post', 'Anfragen'], ['wuensche', 'wunsch', 'Wünsche'], ['einstellungen', 'rad', 'Einstellungen']] };
let turn = 0;
const linsen = () => { window.linsenWeg?.(); document.querySelectorAll('.unten>*,.leiste').forEach((e) => window.linse?.(e, e.matches('.leiste') ? { rand: 20, kraft: 40, blur: 5 } : undefined)); };
async function render(focus) {
  const my = ++turn; if (location.hash === '#holen' && me.app && ['app', 'login'].includes(me.state)) return door('holen'); if (me.state !== 'app') return door();
  if (timer) await saveDraft().catch((e) => toast(e.message));
  const [page, ...args] = (location.hash.slice(1) || 'start').split('/').map(decodeURIComponent), nav = NAV[me.role], ag = me.role === 'agency', cur = nav.some((n) => n[0] === page) || page === 'bericht' || (ag && page === 'wuensche') ? page : 'start', akt = ag && cur === 'wuensche' ? 'anfragen' : cur === 'bericht' ? (ag ? 'kunden' : 'start') : cur;
  try {
    over = await api('GET', '/overview'); edit = null; tippt = false; if (frei()) return location.reload();
    const body = await V[cur](args); if (my !== turn) return;
    const fresh = over.inquiries.length + (ag ? over.wishes.filter((w) => w.status === 'neu').length : 0), link = ([k, i, t], short) => html`<a href="#${k}" aria-current="${k === akt || (short && ag && ({ einstellungen: 'admin', verbinden: 'websites' })[akt] === k) ? 'page' : 'false'}">${ic(i)}<span>${(short && { einstellungen: 'Mehr', ...(ag && { start: 'Start', anfragen: 'Post' }) }[k]) || t}</span>${k === 'anfragen' && fresh ? html`<span class="zahl" aria-label="${fresh} neu">${fresh}</span>` : ''}</a>`;
    const logo = me.customer?.logo ? html`<img src="${me.customer.logo}" alt="">` : html`<b aria-hidden="true">${(me.customer?.name || me.agency).replace(/[^\p{L}]/gu, '')[0] || 'A'}</b>`;
    root.innerHTML = html`${me.viewing && html`<div class="ansicht" role="region" aria-label="Kundenansicht">Du siehst die App wie ${me.customer.name}. Ändern ist aus.<button class="btn" data-act="viewAs">Zurück zur Agentur</button></div>`}<div class="rahmen"><nav class="leiste" aria-label="Hauptmenü"><div class="marke" title="${[!me.viewing && me.name, me.customer?.name || me.agency].filter(Boolean).join(', ')}">${logo}${!me.viewing && me.name && html`<b class="wer">${vorname()}</b>`}${ag ? html`<span class="rang">Admin</span>` : html`<span class="rang firma">${me.customer?.name || ''}</span>`}</div><button data-act="search">${ic('lupe')}<span>Suchen <kbd>${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Strg+K'}</kbd></span></button>${nav.slice(0, -1).map((n) => link(n))}<span class="luft"></span>${link(nav.at(-1))}</nav><main id="inhalt">${body}</main></div>
    <nav class="unten ${me.role}" aria-label="Hauptmenü">${me.role === 'agency' && html`<button class="kreis" data-act="search">${ic('lupe')}<span>Suche</span></button>`}<div class="pille">${nav.filter((n) => !['einstellungen', 'admin', 'verbinden'].includes(n[0])).map((n) => link(n, true))}</div>${link(ag ? nav.at(-2) : nav.at(-1), true)}</nav>`;
    document.title = `${$('h1')?.textContent.trim()} – ${me.agency}`; $('.tabs [aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); paint(); augen(); bild.neu = !!focus || bild.neu; zeichne(); linsen();
    if (focus) { scrollTo(0, 0); $('h1')?.focus({ preventScroll: true }); }
    navigator.setAppBadge?.(fresh).catch(() => {});
  } catch (e) { if (my === turn && me.state === 'app') { root.innerHTML = html`<div class="laden"><p>${e.message}</p><br><a class="btn" href="#start" data-act="reload">Neu laden</a></div>`; } }
}
// Jedes Passwortfeld bekommt ein Auge zum Anzeigen, vertippen fällt sonst erst beim Anmelden auf.
const augen = () => document.querySelectorAll('input[type=password]').forEach((i) => {
  const w = document.createElement('span'), b = document.createElement('button'); if (i.parentElement.matches('.pwf')) return;
  i.setAttribute('aria-label', i.closest('label')?.firstChild.textContent.trim() || 'Passwort'); w.className = 'pwf'; b.type = 'button'; b.dataset.act = 'auge'; b.innerHTML = String(ic('auge')); b.setAttribute('aria-label', 'Passwort anzeigen'); b.setAttribute('aria-pressed', 'false'); i.replaceWith(w); w.append(i, b);
});
const rettung = () => html`Leg eine leere Datei mit dem Namen <code>rettung.txt</code> in den Datenordner der App und starte sie neu. Dann legst du Passwort und Zwei-Faktor neu fest.${nurHier && html` Den Ordner öffnest du mit Windows-Taste und R, dann diese Zeile eingeben: <code>%LOCALAPPDATA%\\AgenturApp\\data</code>`}`;
function door(state = me.state, x = {}) {
  const box = (t, p, b) => { root.innerHTML = html`<main class="tuer"><div class="glas"><div class="stapel eng"><h1 tabindex="-1">${t}</h1>${p && html`<p class="klein">${p}</p>`}</div>${b}</div></main>`; augen(); const f = $('.tuer input:not([type=hidden])'); (f || $('h1')).focus(); };
  const pw = (l, a = 'new-password') => html`<label>${l}<input type="password" name="password" autocomplete="${a}" ${a === 'new-password' ? new Safe('minlength="12"') : ''} required></label>`, err = html`<p class="fehler" role="alert"></p>`, mail = html`<label>E-Mail<input type="email" name="email" autocomplete="username" required></label>`, code = html`<label>Code<input name="code" inputmode="text" autocomplete="one-time-code" required></label>`;
  if (state === 'setup') box('App einrichten', einrichtung ? 'Leg deinen Zugang an. Das machst du nur einmal.' : 'Der Einrichtungscode steht im Startprotokoll deines Servers.', html`<form data-form="setup">${einrichtung ? html`<input type="hidden" name="code" value="${einrichtung}">` : html`<label>Einrichtungscode<input name="code" autocomplete="off" required></label>`}<label>Name der Agentur<input name="agency" value="${me.agency === '[NAME]' ? '' : me.agency}" required></label><label>Dein Name<input name="name" autocomplete="name" required></label>${mail}${pw('Passwort (mindestens 12 Zeichen)')}<label class="haken"><input type="checkbox" name="demo" checked>Mit markierten Beispieldaten starten</label>${err}<button class="btn haupt">Einrichten</button></form>`);
  else if (state === '2fa') box('Bestätigung', 'Gib den Code aus deiner Authenticator-App oder einen Ersatzcode ein.', html`<form data-form="code">${code}${err}<button class="btn haupt">Anmelden</button></form><button class="btn" data-act="logout">Abbrechen</button><details class="klein"><summary>Handy und Ersatzcodes weg?</summary>${me.mailReady && html`<p>Wir schicken dir einen Link an deine E-Mail. Damit setzt du Zwei-Faktor zurück.</p><button class="btn" data-act="mfaMail">Link per E-Mail schicken</button>`}${me.role === 'agency' ? html`<p>${me.mailReady ? 'Kommst du auch nicht an deine E-Mails? ' : ''}${rettung()}</p>` : !me.mailReady && html`<p>Bitte melde dich bei deiner Agentur.</p>`}</details>`);
  else if (state === '2fa-setup') Promise.all([api('POST', '/2fa/start', {}), api('GET', '/me')]).then(([r, m]) => box('Zwei-Faktor einrichten', 'Scanne den Code mit einer Authenticator-App und gib danach die sechs Ziffern ein.', html`<img class="qr" src="${r.qr}" alt="QR-Code für die Authenticator-App"><p class="klein" style="overflow-wrap:anywhere">Zum Abtippen: ${r.secret}</p><form data-form="confirm">${code}${err}<button class="btn haupt">Bestätigen</button></form>${m.skip && html`<button class="btn" data-act="skip2fa">Zum Testen überspringen</button>`}${m.state === 'app' && html`<button class="btn" data-act="enter">Abbrechen</button>`}`)).catch((e) => toast(e.message));
  else if (state === 'codes') box('Deine Ersatzcodes', 'Bewahre sie sicher auf. Jeder Code ersetzt einmal dein Handy, falls es weg ist. Du siehst sie nur jetzt.', html`<pre>${x.codes.join('\n')}</pre><button class="btn haupt" data-act="enter">Gespeichert, weiter</button>`);
  else if (state === 'post') box('Schau in dein Postfach', x.text, html`${nurHier && html`<p>Öffne den Link an diesem Computer. Auf dem Handy geht er nicht, solange die App nur hier läuft.</p>`}<p class="klein">Der Link gilt eine Stunde. Nichts da? Schau auch im Spam-Ordner nach.</p><button class="btn" data-act="enter">Zurück</button>`);
  else if (state === 'link' && x.kind === 'mfa') box('Zwei-Faktor zurücksetzen', `${x.agency} · ${x.email}`, html`<form data-form="link" data-t="${x.t}">${pw('Dein Passwort', 'current-password')}${err}<button class="btn haupt">Zurücksetzen</button></form><p class="klein">Danach meldet die App alle Geräte ab, und du kannst dein neues Handy einrichten.</p>`);
  else if (state === 'link') box(x.kind === 'invite' ? 'Willkommen' : 'Neues Passwort', `${x.agency} · ${x.email}`, html`<form data-form="link" data-t="${x.t}">${x.kind === 'invite' && html`<label>Dein Name<input name="name" autocomplete="name" required></label>`}${pw('Passwort (mindestens 12 Zeichen)')}${x.totp && html`<label class="haken"><input type="checkbox" name="handy">Mein Handy ist auch weg, Zwei-Faktor zurücksetzen</label>`}${err}<button class="btn haupt">Los geht’s</button></form>`);
  else if (state === 'holen') {
    const ua = navigator.userAgent, geraet = /iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? 'apple' : /Android/.test(ua) ? 'android' : 'computer', w = { apple: ['iPhone und iPad', 'Öffne diese Seite in Safari, tippe auf „Teilen“ und dann auf „Zum Home-Bildschirm“.'], android: ['Android', 'Öffne diese Seite in Chrome, tippe auf die drei Punkte und dann auf „App installieren“.'], computer: ['Computer', 'Öffne diese Seite in Chrome oder Edge und klicke in der Adresszeile auf das Symbol „App installieren“.'] };
    box('App holen', 'Die App ist dasselbe wie das Dashboard im Browser, nur mit eigenem Symbol und Mitteilungen.', html`${alsApp ? html`<p>Du benutzt die App schon.</p>` : install ? html`<button class="btn haupt" data-act="install">App installieren</button>` : html`<p>${w[geraet][1]}</p>`}<details class="klein"><summary>Anderes Gerät?</summary>${Object.entries(w).filter(([k]) => k !== geraet).map(([, [t, x]]) => html`<p><b>${t}:</b> ${x}</p>`)}</details><a class="btn" href="#start">${me.state === 'app' ? 'Zum Dashboard' : 'Im Browser anmelden'}</a>`);
  }
  else if (state === 'forgot') box('Passwort vergessen', 'Wir schicken dir einen Link, mit dem du ein neues festlegst.', html`<form data-form="forgot">${mail}${err}<button class="btn haupt">Link senden</button></form><button class="btn" data-act="toLogin">Zurück</button>`);
  else box('Anmelden', me.agency, html`<form data-form="login">${mail}${pw('Passwort', 'current-password')}${err}<button class="btn haupt">Anmelden</button></form><button class="btn" data-act="forgot">Passwort vergessen</button>`);
}
let einrichtung = ''; // Code, den das Windows-Programm beim ersten Start mitgibt
async function boot() {
  const e = /^#einrichten\/([\w-]+)/.exec(location.hash); if (e) { einrichtung = e[1]; history.replaceState(null, '', '/app/'); }
  if (demoApi) { const { applyVorschau } = window; applyVorschau?.(() => boot()); }
  try { me = await api('GET', '/me'); installierbar(); } catch (e) { root.innerHTML = html`<div class="laden"><p>${e.message}</p><br><button class="btn" data-act="reload">Neu laden</button></div>`; return; }
  const l = /^#link\/([\w-]+)/.exec(location.hash);
  if (l) { history.replaceState(null, '', '/app/'); try { const i = await api('GET', '/link/' + l[1]); return door('link', { ...i, t: l[1] }); } catch (e) { toast(e.message); } }
  if (me.state === 'app') applyLook(); render();
  if (me.version && me.role === 'agency') { if (store.get('version') && store.get('version') !== me.version) toast(`Die App ist jetzt auf Version ${me.version}`); store.set('version', me.version); }
}

/* ---------- Dialoge ---------- */
const ask = (t, b) => { dlg.innerHTML = html`${new Safe(out(b).replace('<h2>', '<h2 id="dtitel">'))}`; dlg.dataset.t = t; augen(); if (!dlg.open) dlg.showModal(); $('input:not([type=hidden]),textarea,select', dlg)?.focus(); };
const row = (ok, cls = 'haupt') => html`<p class="fehler" role="alert"></p><div class="reihe" style="justify-content:end"><button type="button" class="btn" data-act="close">Abbrechen</button><button class="btn ${cls}">${ok}</button></div>`;
const confirmBox = (t, p, ok, fn) => { ask('c', html`<form data-form="confirmed"><h2>${t}</h2><p>${p}</p>${row(ok)}</form>`); confirmed = fn; };
let confirmed, wishes = [];
let hits = [], sel = 0, sTimer;
function drawHits() { $('#treffer').innerHTML = html`${hits.length ? hits.map((h, i) => html`<a role="option" id="t${i}" href="#${h.go}" aria-selected="${String(i === sel)}"><span><b>${h.title}</b>${h.sub && html`<span class="kurz">${h.sub}</span>`}</span><small>${h.kind}</small></a>`) : html`<p class="leer">Nichts gefunden.</p>`}`; $('#such').setAttribute('aria-activedescendant', hits.length ? 't' + sel : ''); $('#treffer [aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }
const pages = (q) => NAV[me.role].filter((n) => n[2].toLowerCase().includes(q.toLowerCase())).map((n) => ({ kind: 'Bereich', title: n[2], go: n[0] })).concat(me.role === 'agency' && q ? [['Änderungswünsche', 'wuensche'], ['Preise', 'admin/angaben'], ['Impressum und Datenschutz', 'admin/angaben'], ['Eigene Arbeiten auf der Website', 'admin/arbeiten'], ['Kontakt auf der Website', 'admin/kontakt'], ['WhatsApp, Instagram und TikTok', 'admin/kontakt'], ['Zugänge und Personen', 'admin/zugaenge'], ['Wer hat sich angemeldet?', 'admin/verlauf'], ['Startklar machen', 'admin/startklar'], ['Kundenbereich freigeben', 'admin/bereich'], ['E-Mail-Versand', 'admin/email'], ['Sicherung', 'admin/sicherung']].filter(([t]) => t.toLowerCase().includes(q.toLowerCase())).map(([title, go]) => ({ kind: 'Admin', title, go })) : []);
function search() {
  if (me.state !== 'app') return; ask('s', html`<div class="in"><h2 class="sr">Schnellsuche</h2><input id="such" role="combobox" aria-expanded="true" aria-controls="treffer" aria-label="Suchen" placeholder="Website, Kunde oder Anfrage suchen" autocomplete="off"><div id="treffer" role="listbox" aria-label="Treffer"></div></div>`); hits = pages(''); sel = 0; drawHits();
}
/* ---------- Website verbinden: eine Adresse eingeben, Code einbauen, prüfen ---------- */
const BAU = { ki: ['Mit einer KI', 'Claude, ChatGPT, Lovable'], eigen: ['Eigener Code', 'HTML-Dateien'], wordpress: ['WordPress', 'mit eigenem Login'], baukasten: ['Baukasten', 'Wix und ähnliche'] };
const MARKEN = '<h1 data-inhalt="start.titel" data-name="Große Überschrift">Willkommen</h1>\n<span data-inhalt="preis.schnitt" data-art="preis" data-name="Haarschnitt">29 €</span>';
const FORMULAR = '<form data-anfrage>\n  <p><label>Name<br><input name="name" required></label></p>\n  <p><label>E-Mail<br><input name="email" type="email" required></label></p>\n  <p><label>Nachricht<br><textarea name="message" rows="5" required></textarea></label></p>\n  <p><button type="submit">Absenden</button></p>\n</form>';
const auftrag = (s) => `Verbinde diese Website mit meiner Agentur-App. Am Aussehen ändert sich nichts.

1. Füge auf jeder Seite direkt vor </body> genau diese Zeile ein:
${s.snippet}
Nutzt die Website React, Vue oder etwas Ähnliches, dann lade die Zeile erst, wenn die Seite fertig aufgebaut ist.

2. Markiere Überschriften, Texte, Preise, Öffnungszeiten und Bilder, die sich später ändern können:
<h1 data-inhalt="start.titel" data-name="Große Überschrift">Willkommen</h1>
<span data-inhalt="preis.schnitt" data-art="preis" data-name="Haarschnitt">29 €</span>
<span data-inhalt="zeiten.montag" data-art="zeiten" data-name="Montag">9 bis 18 Uhr</span>
<img data-inhalt="start.bild" data-name="Großes Bild" src="…" alt="…">
- data-inhalt ist ein eigener Name für jede Stelle: nur Buchstaben ohne Umlaute, Ziffern, Punkt, Minus und Unterstrich. Steht derselbe Text an mehreren Stellen, bekommt er denselben Namen.
- data-name ist die Bezeichnung, die der Kunde in der App liest.
- Markiere nur Elemente, in denen reiner Text steht. Weitere Elemente darin gehen sonst verloren. Setz den Text notfalls in ein eigenes <span>.

3. Schreib data-anfrage in das Kontaktformular: <form data-anfrage>. Die Felder heißen name, email, phone und message, weitere Felder dürfen bleiben. Entferne den bisherigen Versand (action, onsubmit oder ein eigenes Skript).

4. Gibt es eine Content-Security-Policy, dann erlaube ${new URL(s.snippet.match(/src="([^"]+)/)[1]).origin} bei script-src, connect-src und img-src.

5. Sag mir am Ende in einfachen Worten, was du markiert hast und welche Dateien ich neu hochladen muss.`;
let bauart = 'ki', verbinde = null;
const codeFeld = (id, text, knopf = 'Code kopieren', cls = 'btn') => html`<pre id="${id}" class="${id === 'auftrag' ? 'lang' : ''}" tabindex="0" role="group" aria-label="${knopf}">${text}</pre><button class="${cls}" data-act="copy" data-von="${id}">${knopf}</button>`;
const einbau = (s) => {
  const code = codeFeld('snip', s.snippet, 'Code kopieren', 'btn haupt'), extra = (titel, text, c = '') => html`<details class="extra"><summary>${titel}</summary><div class="stapel eng">${text}${c}</div></details>`;
  return {
    ki: html`<p>Kopier diesen Auftrag und gib ihn der KI, mit der du die Website gebaut hast. Sie baut alles auf einmal ein. Lade die Website danach neu hoch.</p>${codeFeld('auftrag', auftrag(s), 'Auftrag kopieren', 'btn haupt')}`,
    eigen: html`<p>Füge diese Zeile auf jeder Seite ganz unten ein, direkt vor <code>&lt;/body&gt;</code>. Lade die Website danach neu hoch.</p>${code}
      ${extra('Texte und Preise in der App ändern', html`<p>Schreib <code>data-inhalt</code> mit einem eigenen Namen in das Element. Bei Preisen kommt <code>data-art="preis"</code> dazu.</p>`, codeFeld('marken', MARKEN))}
      ${extra('Kontaktformular verbinden', html`<p>Schreib <code>data-anfrage</code> in dein Formular. Die Felder heißen <code>name</code>, <code>email</code>, <code>phone</code> und <code>message</code>.</p>`, codeFeld('formular', FORMULAR))}`,
    wordpress: html`<p>Installiere in WordPress ein Plugin für eigenen Code, zum Beispiel WPCode. Füge die Zeile dort in den Fußbereich („Footer“) ein und speichere.</p>${code}
      ${extra('Texte und Preise in der App ändern', html`<p>Ersetze den Text auf der Seite durch einen Block „Individuelles HTML“ mit so einem Inhalt:</p>`, codeFeld('marken', MARKEN))}
      ${extra('Kontaktformular verbinden', html`<p>Setz dieses Formular in einen Block „Individuelles HTML“. Formulare aus Plugins lassen sich meistens nicht verbinden.</p>`, codeFeld('formular', FORMULAR))}`,
    baukasten: html`<p>Bei Wix findest du die Stelle unter „Einstellungen“ → „Benutzerdefinierter Code“. Wähle alle Seiten aus und lass den Code bei jedem Seitenaufruf laden. Die Website muss veröffentlicht sein und eine eigene Domain haben. Bei anderen Baukästen heißt es oft „Eigener Code“.</p>${code}<p class="klein">Besucher werden gezählt. Texte ändern und Formulare verbinden geht bei Baukästen meistens nicht.</p>`,
  }[bauart];
};
const BEFUND = {
  verbunden: 'Verbunden. Alles läuft.', da: 'Der Code ist eingebaut. Öffne die Website jetzt einmal, dann meldet sie sich hier.', fehlt: 'Auf der Startseite ist der Code noch nicht zu finden. Hast du die Website nach dem Einbauen neu hochgeladen?',
  anders: 'Auf der Website steht der Code einer anderen Website. Kopier ihn hier noch einmal und ersetze ihn.', adresse: 'Der Code zeigt noch auf eine alte Adresse deiner App. Kopier ihn hier neu und ersetze ihn.',
  weg: 'Unter dieser Adresse ist die Website gerade nicht zu erreichen. Stimmt die Webadresse?', privat: 'Diese Adresse gibt es nur in deinem eigenen Netz. Öffne die Website einmal in diesem Browser, dann meldet sie sich.', offline: 'Dieser Computer hat gerade kein Internet.',
};
const verbindeForm = (kunden, name) => html`<form class="vform" data-form="newSite"><label>Webadresse<input name="url" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="www.adresse.de" required></label>${name && html`<label>Name (freiwillig)<input name="name" maxlength="100" placeholder="Sonst nehmen wir die Adresse"></label>`}${kunden.length > 0 && html`<label>Für wen?<select name="customer_id"><option value="">Neuer Kunde</option>${kunden.map((k) => html`<option value="${k.id}">${k.name}</option>`)}</select></label>`}<button class="btn haupt">Website verbinden</button><p class="fehler" role="alert"></p></form>`;
const echteKunden = async () => (await api('GET', '/customers')).filter((k) => !k.demo || demoApi);
const nurHierText = () => { const u = over.sites?.find((x) => x.uebung); return html`Deine App läuft noch nur auf diesem Computer, fremde Websites erreichen sie nicht. Einbauen lohnt sich deshalb erst, wenn sie online ist.${u && html` Üben geht schon jetzt: <a href="${u.uebung}" target="_blank" rel="noopener">Übungs-Website öffnen</a>`}`; };
/** Steht auf der Startseite ganz oben, bis die erste echte Website verbunden ist. */
async function verbindeStart(o) {
  const echt = o.sites.filter((s) => !s.own && !s.demo), offen = echt.find((s) => !s.verbunden); if (me.viewing || (echt.length && !offen)) return '';
  return html`<section class="ruhig pad verstart" aria-labelledby="vst"><div><h2 id="vst">${offen ? `${offen.name} ist noch nicht verbunden` : 'Verbinde deine Website'}</h2><p>${offen ? 'Bau den Code ein und prüfe ihn. Die App führt dich durch.' : 'Danach siehst du hier Besucher und Anfragen und änderst Texte und Preise.'}</p></div>${offen ? html`<a class="btn haupt" href="#verbinden/${offen.id}">Weiter verbinden</a>` : verbindeForm(await echteKunden())}${nurHier && html`<p class="klein">${nurHierText()}</p>`}</section>`;
}
V.verbinden = async ([id]) => {
  if (!id) {
    const l = over.sites.filter((s) => !s.own);
    return html`${head('Website verbinden', 'Adresse eingeben, Code einbauen, prüfen.')}${nurHier && html`<div class="achtung ruhig" style="margin-bottom:20px"><p>${nurHierText()}</p></div>`}
    <div class="zwei"><section class="ruhig pad stapel"><h2>Neue Website</h2>${verbindeForm(await echteKunden(), true)}</section><section class="ruhig"><h2>Deine Websites</h2>${l.length ? html`<ul class="postenliste">${l.map((s) => html`<li><a class="posten" href="#verbinden/${s.id}"><span class="mal foto">${s.cover ? html`<img src="${s.cover}" alt="">` : s.name[0]}</span><div><b><span>${s.name}</span>${bsp(s.demo)}</b><span class="status ${s.verbunden ? 'ok' : 'offen'}">${s.verbunden ? 'Verbunden' : 'Noch nicht verbunden'}</span></div>${ic('pfeil')}</a></li>`)}</ul>` : html`<p class="leer">Hier steht gleich deine erste Website.</p>`}</section></div>`;
  }
  const s = verbinde = await api('GET', '/sites/' + id); if (s.own) { location.replace('#websites/' + id + '/einstellungen'); return ''; }
  if (!s.demo) await api('POST', `/sites/${id}/scan`, {});
  const k = await api('GET', `/sites/${id}/connection`), zeile = (ok, bild, t, text) => html`<li><div class="posten still"><span class="mal ${ok ? 'fertig' : ''}" aria-hidden="true">${ic(ok ? 'haken' : bild)}</span><div><b>${t}</b><span class="kurz mehr">${text}</span></div></div></li>`; s.da = k.connected;
  return html`<a class="zurueck" href="#verbinden">${ic('links')}Alle Websites</a>${head(html`${s.name} verbinden ${bsp(s.demo)}`, s.url.replace(/^https?:\/\/(www\.)?/, '') === s.name ? 'Drei Schritte, dann läuft es.' : s.url.replace(/^https?:\/\//, ''), k.connected && html`<a class="btn haupt" href="#websites/${id}">Zur Website</a>`)}
  <div class="zwei"><div class="stapel">${nurHier && !s.demo && !k.connected && html`<div class="achtung ruhig"><p><b>Noch nicht einbauen.</b> ${nurHierText()}</p></div>`}
    <section class="ruhig pad stapel"><h2 id="bauart">1. Womit ist die Website gebaut?</h2><div class="wahl4" role="group" aria-labelledby="bauart">${Object.entries(BAU).map(([x, [t, u]]) => html`<button type="button" data-act="bauart" data-k="${x}" aria-pressed="${String(x === bauart)}"><b>${t}</b><span>${u}</span></button>`)}</div></section>
    <section class="ruhig pad stapel"><h2>2. Code einbauen</h2><div class="stapel" id="einbau">${einbau(s)}</div></section>
    <section class="ruhig pad stapel"><h2>3. Prüfen</h2><p id="verb" class="status ${k.connected ? 'ok' : 'offen'}" role="status">${s.demo ? 'Beispiel-Website, sie wird nicht geprüft' : k.connected ? BEFUND.verbunden : 'Warte auf das erste Signal der Website'}</p>${!s.demo && html`<div class="reihe"><button class="btn haupt" data-act="pruefen" data-id="${id}">Jetzt prüfen</button><a class="btn" href="${s.url}" target="_blank" rel="noopener">Website öffnen</a></div>`}
      <details class="extra"><summary>Es kommt kein Signal?</summary><ul class="tipps"><li>Lade die Website neu hoch, nachdem du den Code eingebaut hast.</li><li>Leere den Zwischenspeicher (Cache) der Website und öffne sie dann neu.</li><li>Stimmt die Webadresse in der App genau mit der Website überein?</li><li>Hat die Website eine Content-Security-Policy, muss sie die Adresse deiner App erlauben.</li></ul></details></section></div>
  <div class="stapel"><section class="ruhig"><h2>Was schon klappt</h2><ul class="postenliste">${zeile(k.connected, 'auge', 'Besucher zählen', k.connected ? 'Läuft, ohne Cookies' : 'Startet mit dem ersten Signal')}${zeile(k.fields > 0, 'stift', 'Texte und Preise ändern', k.fields ? `${plural(k.fields, 'Stelle', 'Stellen')} erkannt` : 'Noch keine Stelle markiert')}${zeile(k.anfragen > 0, 'post', 'Anfragen empfangen', k.anfragen ? `${plural(k.anfragen, 'Anfrage', 'Anfragen')} angekommen` : 'Schick dir über das Formular eine Probe')}</ul></section>
    <section class="ruhig pad stapel"><h2>Danach</h2><p class="klein">Die Website braucht einen Absatz in der Datenschutzerklärung. Und dein Kunde kann einen eigenen Zugang bekommen.</p><button class="btn" data-act="dsText">Text für die Datenschutzerklärung</button>${s.customer_id && html`<a class="btn" href="#kunden/${s.customer_id}">Kunden einladen</a>`}</section></div></div>`;
};
// Solange die Anleitung offen ist, fragt die App nach dem ersten Signal der Website.
setInterval(async () => {
  const s = verbinde; if (!s || s.demo || s.da || document.hidden || me.state !== 'app' || location.hash !== '#verbinden/' + s.id) return;
  const k = await api('GET', `/sites/${s.id}/connection`).catch(() => null); if (k?.connected && !s.da) { s.da = true; toast('Die Website ist verbunden'); render(); }
}, 3000);
let install = null; const alsApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install = e; if (location.hash === '#holen') render(); });
/** Der Browser bietet die Installation nur an, wenn die Agentur die App freigegeben hat. */
function installierbar() {
  let l = $('link[rel=manifest]'); if (demoApi || !me.app) { l?.remove(); return; } if (l) return;
  l = document.createElement('link'); l.rel = 'manifest'; l.crossOrigin = 'use-credentials'; l.href = '/app/manifest.webmanifest'; document.head.append(l);
}
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/* ---------- Aktionen ---------- */
const A = {
  search, close: () => dlg.close(), closeR: () => { dlg.close(); render(); }, reload: () => location.reload(), enter: () => boot(), forgot: () => door('forgot'), mfaMail: async () => { const r = await api('POST', '/2fa/forgot', {}); door('post', { text: `Wir haben dir einen Link an ${r.an} geschickt.` }); }, skip2fa: async () => { await api('POST', '/2fa/skip', {}); boot(); }, setup2fa: () => door('2fa-setup'), toLogin: () => door('login'),
  logout: async () => { await api('POST', '/logout', {}); me = {}; boot(); },
  wert: (d) => { bild.wert = d.k; neuBuehne(`[data-k=${d.k}]`); }, tage: async (d) => { bild.tage = Number(d.n); store.set('tage', d.n); await ladeBild(bild.fest); neuBuehne(`[data-n="${d.n}"]`); },
  tabelle: () => ask('tab', html`<div class="in"><h2>${bild.bericht?.titel || `Die letzten ${bild.tage} Tage`}</h2><div class="scroll" tabindex="0" style="max-height:55vh;overflow:auto;margin:0 -24px"><table><thead><tr><th>Tag</th>${Object.values(WERT).map(([t]) => html`<th>${t}</th>`)}</tr></thead><tbody>${[...bild.d.tage].reverse().map((x) => html`<tr><td>${day(x.day)}</td>${Object.keys(WERT).map((k) => html`<td>${num(x[k])}</td>`)}</tr>`)}</tbody></table></div><div class="reihe" style="justify-content:end"><button class="btn haupt" data-act="close">Schließen</button></div></div>`),
  heute: (d) => { heute = d.k; $('#heute').innerHTML = heuteListe(over).h; $(`#heute [data-k=${d.k}]`).focus({ preventScroll: true }); },
  filter: (d) => { filter = d.s; render(); },
  undo: async (d) => { await api('POST', `/history/${d.id}/revert`, {}); toast('Rückgängig gemacht'); render(); },
  inqStatus: async (d) => { await api('PATCH', '/inquiries/' + d.id, { status: d.s }); toast(`Status: ${ST[d.s]}`); render(); },
  delInq: (d) => confirmBox('Anfrage löschen?', 'Die Anfrage und alle Antworten werden endgültig gelöscht.', 'Löschen', async () => { await api('DELETE', '/inquiries/' + d.id, {}); location.hash = 'anfragen'; }),
  delSite: (d) => confirmBox(`${d.name} entfernen?`, 'Anfragen, Statistik und Verlauf dieser Website werden endgültig gelöscht.', 'Entfernen', async () => { await api('DELETE', '/sites/' + d.id, {}); location.hash = 'websites'; }),
  delCustomer: (d) => ask('d', html`<form data-form="delCustomer" data-id="${d.id}"><h2>${d.name} endgültig löschen?</h2><p>Zugänge, Websites, Anfragen, Bilder und Verlauf dieses Kunden werden gelöscht. Das lässt sich nicht rückgängig machen. Aus den automatischen Kopien verschwindet er nach sieben Tagen.</p><label>Zur Sicherheit „${d.name}“ eintippen<input name="confirm" autocomplete="off" required></label>${row('Endgültig löschen')}</form>`),
  viewAs: async (d) => { await api('POST', '/view-as', { customer_id: d.id || null }); me = await api('GET', '/me'); applyLook(); if (location.hash === '#start' || !location.hash) render(true); else location.hash = 'start'; },
  taskDone: async (d) => { const r = await api('PATCH', '/tasks/' + d.id, { done: true }), z = r.naechstes ? { due: r.due } : { done: false }; toast(r.naechstes ? `Erledigt. Nächstes Mal am ${day(r.naechstes)}` : 'Aufgabe erledigt', 'Rückgängig', async () => { await api('PATCH', '/tasks/' + d.id, z); render(); }); render(); },
  newTask: () => A.editTask({}),
  auge: (d, b) => { const i = b.previousElementSibling, an = i.type === 'password'; i.type = an ? 'text' : 'password'; b.setAttribute('aria-pressed', String(an)); i.focus(); },
  editTask: ({ id }) => { const t = over.tasks.find((x) => x.id === Number(id)) || { title: '', due: '', wieder: '' }, o = (l, w) => l.map(([k, n]) => html`<option value="${k}" ${String(k) === String(w ?? '') ? new Safe('selected') : ''}>${n}</option>`); ask('t', html`<form data-form="task" data-id="${id || ''}"><h2>${id ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}</h2><label>Was ist zu tun?<input name="title" value="${t.title}" maxlength="200" required></label><label>Website<select name="site_id">${o([['', 'Keine'], ...over.sites.map((s) => [s.id, s.name])], t.site_id)}</select></label><div class="zweit"><label>Fällig am<input type="date" name="due" value="${t.due}"></label><label>Wiederholen<select name="wieder">${o([['', 'Einmalig'], ...Object.entries(WIEDER).map(([k, n]) => [k, n[0].toUpperCase() + n.slice(1)])], t.wieder)}</select></label></div>${row(id ? 'Speichern' : 'Anlegen')}${id && html`<button type="button" class="textknopf rot" data-act="delTask" data-id="${id}">Aufgabe löschen</button>`}</form>`); },
  delTask: async (d) => { await api('DELETE', '/tasks/' + d.id, {}); dlg.close(); toast('Aufgabe gelöscht'); render(); },
  feldCodes: (d, e) => { codes = !codes; e.setAttribute('aria-pressed', codes); $('#felder').classList.toggle('codes', codes); },
  feldNeu: () => { $('#felder').insertAdjacentHTML('beforeend', feldZeile()); $('#felder').lastElementChild.querySelector('input').focus(); }, feldWeg: (d, e) => { const z = e.closest('.feldz'), n = z.nextElementSibling || z.previousElementSibling; z.remove(); (n ? $('input', n) : $('[data-act=feldNeu]')).focus(); },
  feldHoch: (d, e) => { const z = e.closest('.feldz'); z.previousElementSibling?.before(z); e.focus(); }, feldCode: async (d, e) => { await navigator.clipboard.writeText(e.textContent).then(() => toast('Code kopiert'), () => toast('Bitte markiere den Code und kopiere ihn.')); },
  drucken: () => { if (demoApi) throw new Error('Das geht erst in der echten App, nicht in der Vorschau.'); window.print(); },
  berichtAuto: async (d, e) => { try { await api('PATCH', '/customers/' + d.id, { bericht: e.checked }); toast(e.checked ? 'Der Bericht kommt ab jetzt jeden Monat' : 'Der Bericht ist aus'); } finally { render(); } },
  berichtSenden: (d) => ask('b', html`<form data-form="bericht" data-id="${d.id}" data-m="${d.m}"><h2>${monatText(d.m)} verschicken</h2><p class="klein">Die Zahlen stehen direkt in der E-Mail. Antworten landen bei dir.</p><label>Persönliche Nachricht (freiwillig)<textarea name="notiz" maxlength="1000" placeholder="z. B. Im Januar bringen wir die neue Speisekarte online."></textarea></label>${row('Senden')}</form>`),
  dsText: () => ask('ds', html`<div class="in"><h2>Text für die Datenschutzerklärung</h2><p class="klein">Er gehört auf die Website deines Kunden, weil sie Besucher zählt und Anfragen an deine App schickt. Lass ihn vorher prüfen und ergänze die Klammern.</p><pre id="dstext" class="lang" tabindex="0" role="group" aria-label="Text">${`Besucherzählung ohne Cookies\nDiese Website zählt, wie viele Menschen sie pro Tag besuchen. Aus IP-Adresse, Browserkennung und einem täglich neuen Zufallswert entsteht dafür eine Prüfsumme. Zufallswert und Prüfsummen werden am Folgetag gelöscht. Übrig bleiben nur Tagessummen: Besucher, geöffnete Seiten, die Website, über die jemand kam, und ob ein Handy oder ein Computer benutzt wurde. Solange die Seite offen ist, meldet sie sich alle 30 Sekunden, damit sichtbar ist, wie viele Menschen gerade online sind. Diese Angabe wird nicht gespeichert.\n\nAnfrageformular\nWenn du eine Anfrage schickst, werden deine Angaben gespeichert, um dir zu antworten. Sie werden gelöscht, sobald sie nicht mehr gebraucht werden, spätestens nach [Frist].\n\nTechnischer Dienstleister\nZählung und Formular laufen über den Server von ${me.agency}, [Anschrift]. Mit diesem Dienstleister besteht ein Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO.`}</pre><div class="reihe" style="justify-content:end"><button class="btn" data-act="close">Schließen</button><button class="btn haupt" data-act="copy" data-von="dstext">Text kopieren</button></div></div>`),
  newCustomer: () => ask('k', html`<form data-form="newCustomer"><h2>Neuer Kunde</h2><label>Firma<input name="name" required></label><label>Ansprechperson<input name="contact"></label><label>E-Mail<input name="email" type="email"></label>${row('Anlegen')}</form>`),
  pruefen: async (d, b) => { const e = $('#verb'); b.disabled = true; e.className = 'status offen'; e.textContent = 'Ich sehe auf der Website nach …'; try { const r = await api('POST', `/sites/${d.id}/pruefen`, {}); if (r.connected && verbinde && !verbinde.da) return render(); if (e.isConnected) { e.className = 'status ' + ({ verbunden: 'ok', da: 'ok' }[r.stand] || 'problem'); e.textContent = BEFUND[r.stand]; } } catch (x) { e.textContent = x.message; } finally { b.disabled = false; } },
  bauart: (d, b) => { bauart = d.k; b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); $('#einbau').innerHTML = String(einbau(verbinde)); }, nachsenden: async (d, e) => { e.disabled = true; try { await api('POST', `/inquiries/${d.id}/replies/${d.nr}/send`, {}); toast('Antwort gesendet'); } finally { render(); } }, copy: async (d) => { try { await navigator.clipboard.writeText($('#' + (d.von || 'snip')).textContent); toast('Kopiert'); } catch { toast('Bitte markiere den Text und kopiere ihn.'); } },
  newWish: () => ask('n', html`<form data-form="wish"><h2>Was sollen wir ändern?</h2>${over.sites.length > 1 ? html`<label>Website<select name="site_id">${over.sites.map((s) => html`<option value="${s.id}">${s.name}</option>`)}</select></label>` : html`<input type="hidden" name="site_id" value="${over.sites[0]?.id}">`}<label>Dein Wunsch<textarea name="text" required></textarea></label><div class="bildf"><span class="kein"></span><label class="btn">Bild anhängen<input type="file" class="sr" accept="image/*" data-up="image" data-private></label><input type="hidden" name="image"></div>${row('Absenden')}</form>`),
  wish: async (d) => { const w = (await api('GET', '/wishes')).find((x) => x.id === Number(d.id)); ask('e', html`<form data-form="wishEdit" data-id="${w.id}"><h2>Änderungswunsch</h2><p class="nachricht">${w.text}</p><label>Status<select name="status">${Object.entries(ST).map(([k, v]) => html`<option value="${k}" ${k === w.status ? new Safe('selected') : ''}>${v}</option>`)}</select></label><label>Antwort an den Kunden<textarea name="answer">${w.answer}</textarea></label>${row('Speichern')}</form>`); },
  discard: () => { draft = {}; saveDraft().then(() => render()).catch((e) => toast(e.message)); toast('Änderungen verworfen'); },
  openPreview: async () => { const w = open('about:blank', '_blank'); try { await saveDraft(); const { url } = await api('GET', `/sites/${edit.id}/preview`); if (w) { w.opener = null; w.location = url; } else location = url; } catch (e) { w?.close(); throw e; } },
  accent: async (d) => { me.prefs.accent = d.c; applyLook(); render(); await api('PATCH', '/me', { accent: d.c }); },
  theme: async (d) => { me.prefs.theme = d.t; applyLook(); render(); await api('PATCH', '/me', { theme: d.t }); },
  pref: async (d, e) => { me.prefs[d.k] = e.checked; await api('PATCH', '/me', { [d.k]: e.checked }); toast('Gespeichert'); },
  push: async (_, e) => {
    const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription();
    if (!e.checked) { if (old) { await api('DELETE', '/push', { endpoint: old.endpoint }); await old.unsubscribe(); } return toast('Mitteilungen sind aus'); }
    if ((await Notification.requestPermission()) !== 'granted') { e.checked = false; return toast('Dein Browser blockiert Mitteilungen. Erlaube sie in den Browser-Einstellungen.'); }
    try { const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(me.pushKey) }); await api('POST', '/push', s.toJSON()); toast('Mitteilungen sind an'); } catch (x) { e.checked = false; throw x; }
  },
  install: async () => { install.prompt(); const r = await install.userChoice; install = null; if (r?.outcome === 'accepted') toast('Die App wird installiert'); render(); },
  demo: async (d) => { await api('POST', '/demo', { on: !!d.on }); me = await api('GET', '/me'); toast(d.on ? 'Beispieldaten geladen' : 'Beispieldaten entfernt'); render(); },
  export: async (d) => { const j = await api('GET', '/export' + (d.id ? '?customer=' + d.id : '')); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' })); a.download = 'datenexport.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
};
const next = () => boot(); // fragt den Server neu, damit jede Seite weiß, wer da ist und ob E-Mails gehen
const F = {
  login: async (v) => next(await api('POST', '/login', v)), setup: async (v) => next(await api('POST', '/setup', { ...v, demo: !!v.demo })), code: async (v) => next(await api('POST', '/login/2fa', v)),
  confirm: async (v) => door('codes', await api('POST', '/2fa/confirm', v)), link: async (v, d) => next(await api('POST', '/link/' + d.t, v)),
  forgot: async (v) => { const r = await api('POST', '/forgot', v); if (!r.mailReady) throw new Error(nurHier ? 'Der E-Mail-Versand ist noch nicht eingerichtet. Leg stattdessen eine leere Datei rettung.txt in den Ordner %LOCALAPPDATA%\\AgenturApp\\data und starte die App neu.' : 'Der E-Mail-Versand ist noch nicht eingerichtet. Bitte melde dich direkt bei der Agentur.'); door('post', { text: `Falls es für ${v.email} einen Zugang gibt, ist eine E-Mail unterwegs.` }); },
  konto: async (v) => { await api('PATCH', '/me', v); me.name = v.name.trim(); tippt = false; toast('Gespeichert'); render(); },
  confirmed: async () => { dlg.close(); await confirmed(); render(); },
  publish: async () => { if (me.viewing) throw new Error('In der Kundenansicht ist Ändern aus.'); await saveDraft(); await api('POST', `/sites/${edit.id}/publish`, {}); toast('Veröffentlicht'); render(); },
  reply: async (v, d) => { const r = await api('POST', `/inquiries/${d.id}/reply`, v); entwurf.delete(d.id); toast(r.mailed ? 'Antwort gesendet' : { demo: 'Gespeichert. Beispiele werden nicht verschickt.', 'keine-adresse': 'Gespeichert. Es gibt keine E-Mail-Adresse.', fehler: 'Gespeichert, aber die E-Mail ging nicht raus.' }[r.reason] || 'Gespeichert. Der E-Mail-Versand ist noch nicht eingerichtet.'); render(); },
  site: async (v, d) => { await api('PATCH', '/sites/' + d.id, v); toast('Gespeichert'); render(); },
  fields: async (v, d, f) => {
    const alt = new Map((await api('GET', '/sites/' + d.id)).fields.map((x) => [x.key, x])), da = new Set(alt.keys());
    const fields = [...f.querySelectorAll('.feldz')].map((z) => {
      const label = $('input', z).value.trim(), group = $('select', z).value; let key = z.dataset.key;
      if (!key) { const kurz = label.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'feld'; key = `${group}.${kurz}`; for (let i = 2; da.has(key); i++) key = `${group}.${kurz}-${i}`; da.add(key); }
      const x = alt.get(key); if (!x) codes = true; return { key, group, label, value: x && (x.group === 'bild') === (group === 'bild') ? x.value : '' };
    });
    await api('PUT', `/sites/${d.id}/fields`, { fields }); toast('Felder gespeichert'); render();
  },
  customer: async (v, d) => { await api('PATCH', '/customers/' + d.id, v); toast('Gespeichert'); render(); },
  newCustomer: async (v) => { const r = await api('POST', '/customers', v); dlg.close(); location.hash = 'kunden/' + r.id; }, newSite: async (v) => { const s = await api('POST', '/sites', v); if (s.vorhanden) toast('Diese Website gibt es schon'); location.hash = 'verbinden/' + s.id; },
  invite: async (v, d) => { const r = await api('POST', `/customers/${d.id}/invite`, v); if (r.mailed) toast('Einladung gesendet'); else ask('i', html`<div class="in"><h2>Einladung ist bereit</h2><p>Der E-Mail-Versand ist hier nicht aktiv. Schick diesen Link selbst weiter, er gilt 7 Tage und nur einmal:</p><pre id="snip">${r.link}</pre><div class="reihe"><button class="btn haupt" data-act="copy">Link kopieren</button><button class="btn" data-act="closeR">Fertig</button></div></div>`); if (r.mailed) render(); },
  delCustomer: async (v, d) => { await api('DELETE', '/customers/' + d.id, v); dlg.close(); toast('Alle Daten gelöscht'); location.hash = 'kunden'; },
  task: async (v, d) => { await api(d.id ? 'PATCH' : 'POST', '/tasks' + (d.id ? '/' + d.id : ''), v); dlg.close(); render(); },
  bericht: async (v, d) => { const r = await api('POST', `/customers/${d.id}/bericht`, { monat: d.m, notiz: v.notiz }); dlg.close(); toast(`Bericht gesendet an ${plural(r.gesendet, 'Adresse', 'Adressen')}`); }, wish: async (v) => { await api('POST', '/wishes', v); dlg.close(); toast('Dein Wunsch ist angekommen'); render(); }, wishEdit: async (v, d) => { await api('PATCH', '/wishes/' + d.id, v); dlg.close(); render(); },
  password: async (v) => { await api('POST', '/password', v); toast('Passwort geändert'); render(); },
};
document.addEventListener('click', async (e) => {
  if (e.target === dlg) return dlg.close(); if (e.target.closest('#treffer a')) dlg.close();
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; if (b.tagName !== 'INPUT') e.preventDefault();
  try { await A[b.dataset.act](b.dataset, b); } catch (x) { toast(x.message); }
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault();
  const v = Object.fromEntries([...new FormData(f)].filter(([, x]) => typeof x === 'string')), er = $('.fehler', f), b = $('.btn:not([type=button]):is(button)', f); if (er) er.textContent = ''; if (b) b.disabled = true;
  try { await F[f.dataset.form](v, f.dataset, f); } catch (x) { if (er) er.textContent = x.message; else toast(x.message); } finally { if (b?.isConnected) b.disabled = false; }
});
document.addEventListener('input', (e) => {
  const t = e.target, er = t.form && $('.fehler', t.form); if (t.form) tippt = true; if (er?.textContent) er.textContent = ''; if (t.dataset.f) setDraft(t.dataset.f, t.value); if (t.form?.dataset.form === 'reply') entwurf.set(t.form.dataset.id, t.value);
  if (t.id === 'farbe') { me.prefs.accent = t.value; applyLook(); }
  if (t.id === 'such') { clearTimeout(sTimer); sTimer = setTimeout(async () => { const q = t.value.trim(), r = q ? await api('GET', '/search?q=' + encodeURIComponent(q)).catch(() => []) : []; if (t.value.trim() !== q || !t.isConnected) return; hits = [...r, ...pages(q)]; sel = 0; drawHits(); }, 140); }
});
async function shrink(file) { // verkleinert große Handyfotos vor dem Hochladen und entfernt Standortdaten
  try { const b = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = b.width * k; c.height = b.height * k; c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return await new Promise((r) => c.toBlob((x) => r(x || file), 'image/webp', 0.84)); } catch { throw new Error('Dieses Bild lässt sich nicht öffnen. Bitte nimm JPG, PNG oder WebP.'); }
}
document.addEventListener('change', async (e) => {
  const t = e.target; if (t.id === 'bildsite') { bild.site = t.value; return ladeBild().then(() => neuBuehne('#bildsite')).catch((x) => toast(x.message)); }
  if (t.id === 'monat') { location.hash = `bericht/${t.value}${t.dataset.k ? '/' + t.dataset.k : ''}`; return; }
  if (t.id === 'farbe') return api('PATCH', '/me', { accent: t.value }).then(() => render()).catch((x) => toast(x.message));
  if (!t.dataset.up || !t.files[0]) return;
  try {
    const f = t.closest('form'), k = t.dataset.up, site = edit?.id || (f.dataset.form === 'site' && f.dataset.id), cu = f.dataset.form === 'customer' && f.dataset.id;
    const { url } = await api('POST', `/uploads?public=${'private' in t.dataset ? 0 : 1}${me.role === 'agency' ? (cu ? '&customer=' + cu : site ? '&site=' + site : '') : ''}`, await shrink(t.files[0]));
    const box = t.closest('.bildf'), img = document.createElement('img'); img.src = url; img.alt = ''; box.firstElementChild.replaceWith(img);
    const h = f.elements[k]; if (h) h.value = url; else setDraft(k, url);
  } catch (x) { toast(x.message); }
});
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return dlg.open ? dlg.close() : search(); }
  if (e.target.id === 'such' && hits.length) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; drawHits(); } if (e.key === 'Enter') { e.preventDefault(); dlg.close(); location.hash = hits[sel].go; } }
});
addEventListener('hashchange', () => { if (dlg.open) dlg.close(); if (location.hash.startsWith('#link/')) boot(); else render(true); });
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => me.state === 'app' && applyLook());
// Live-Zahl alle 15 Sekunden, nur solange die App sichtbar ist.
setInterval(async () => {
  if (frei()) return location.reload();
  if (document.hidden || me.state !== 'app' || (!$('[data-live]') && Date.now() - kontakt < 45e3)) return; // sonst reicht ein kurzes Lebenszeichen: Es zeigt, wer online ist, und meldet Gesperrte ab
  const l = await api('GET', '/live').catch(() => null); if (!l) return;
  document.querySelectorAll('[data-live]').forEach((e) => { const n = num(e.dataset.live === 'alle' ? Object.values(l).reduce((a, b) => a + b, 0) : l[e.dataset.live]); if (e.textContent !== n) e.textContent = n; e.parentElement.classList.toggle('niemand', n === '0'); });
}, 15000);
addEventListener('offline', () => toast('Du bist offline. Speichern geht erst wieder mit Internet.')); addEventListener('online', () => toast('Wieder online'));
// Neue Anfragen erscheinen beim Zurückkehren in die App, ohne laufende Eingaben zu stören.
document.addEventListener('visibilitychange', () => { if (!document.hidden && me.state === 'app' && !dlg.open && !edit && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) render(); });
if (!demoApi && 'serviceWorker' in navigator) navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {});
boot();
