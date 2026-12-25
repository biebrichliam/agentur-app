// Admin-Bereich. Jede Route hat den Zugang 'admin': Der Server antwortet allen anderen mit "Nicht gefunden".
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as sec from './security.js';
import { heute, minus } from './zeit.js';
import { KANAELE, lesen, liste } from './kontakt.js';

const DAY = 864e5, BEHALTEN = 7, NEU = JSON.parse(readFileSync(new URL('./neu.json', import.meta.url), 'utf8'));
/* Angaben, die auf der Website stehen: Schlüssel, Höchstlänge */
export const ANGABEN = { preis_start: 12, preis_business: 12, preis_shop: 12, preis_betreuung: 12, person: 100, strasse: 120, ort: 120, telefon: 60, mail: 200, ust: 40, hosting: 200, maildienst: 200, monate: 2, steuer: 10, whatsapp: 120, telegram: 120, instagram: 200, tiktok: 200, facebook: 200, youtube: 200 };
export const PREISLISTE = { preis_start: '349', preis_business: '649', preis_shop: '999', preis_betreuung: '299' };
const PREISE = Object.keys(PREISLISTE), RECHT = ['person', 'strasse', 'ort', 'telefon', 'mail', 'hosting', 'maildienst', 'monate'];
/** Wer in den Kundenbereich darf. Leer heißt: noch zu. */
export const BEREICH = ['', 'browser', 'app'];
const STEUER = { netto: 'Alle Preise zuzüglich gesetzlicher Umsatzsteuer.', brutto: 'Alle Preise inklusive gesetzlicher Umsatzsteuer.', klein: 'Als Kleinunternehmer weise ich nach § 19 UStG keine Umsatzsteuer aus.' };
// Preisliste der Agentur, wird einmal eingetragen und ist danach unter Admin, Angaben änderbar
export function preiseEintragen(db) { if (!db.setting('preisliste')) db.tx(() => { db.setting('angaben', JSON.stringify({ ...angaben(db), ...PREISLISTE })); db.setting('preisliste', '1'); }); }
export const angaben = (db) => ({ ...Object.fromEntries(Object.keys(ANGABEN).map((k) => [k, ''])), ...JSON.parse(db.setting('angaben') || '{}') });

/** Setzt die Angaben in eine Seite der Website ein. Was fehlt, bleibt als markierter Platzhalter stehen. */
export function einsetzen(seite, a, esc) {
  const w = { ...a, anschrift: a.person && a.strasse && a.ort ? `${a.person}, ${a.strasse}, ${a.ort}` : '' }; w.verantwortlich = w.anschrift && a.mail ? `${w.anschrift}, ${a.mail}` : ''; w.frist = a.monate ? `${a.monate} ${a.monate === '1' ? 'Monat' : 'Monaten'}` : '';
  const L = a.werke || [], url = (a.url || '').replace(/\/$/, ''), https = url.startsWith('https:');
  if (L.length) seite = seite.replace(/<!--werke-->[\s\S]*?<!--\/werke-->/, () => `<div class="kopf"><h2>${L.length === 1 ? 'Meine Arbeit' : 'Meine Arbeiten'}</h2><p>${L.length === 1 ? 'Diese Website habe' : 'Diese Websites habe'} ich gestaltet und gebaut.</p></div><div class="werke">` + L.map((x) => `
  <article class="werk"><div class="rahmen"><div class="mini echt"><img src="${esc(x.bild)}" alt="Website von ${esc(x.titel)}" loading="lazy"></div></div><div class="werk-text"><h3>${esc(x.titel)}</h3><p>${esc(x.text)}</p>${x.link ? `<a class="marke" href="${esc(x.link)}" target="_blank" rel="noopener">Website ansehen</a>` : ''}</div></article>`).join('') + '</div>');
  const k = liste(a, esc), auf = a.bereich === 'browser' || a.bereich === 'app', weg = (n) => { seite = seite.replace(new RegExp(`<!--${n}-->[\\s\\S]*?<!--/${n}-->`, 'g'), ''); };
  if (!k.html) weg('kontakt'); if (!k.fehlt) weg('nurdu'); if (!a.agentur) weg('agentur');
  if (!auf) weg('bereich'); if (a.bereich !== 'app') weg('app'); // erst zu sehen, wenn die Agentur den Kundenbereich freigibt
  seite = seite.replace(/<!--\/?(?:kontakt|nurdu|agentur|bereich|app)-->/g, '').replaceAll('<!--kanaele-->', () => k.html);
  seite = seite.replace('<!--steuer-->', () => (STEUER[a.steuer] ? `<p class="steuer">${STEUER[a.steuer]}</p>` : ''));
  seite = seite.replace('<!--kopfdaten-->', () => { // Vorschau beim Teilen und Angaben für Suchmaschinen, nur mit echter Adresse
    if (!https || a.name === '[NAME]') return '<meta name="robots" content="noindex">';
    const profile = ['instagram', 'tiktok', 'facebook', 'youtube'].filter((x) => a[x]).map((x) => KANAELE[x].url(a[x]));
    const d = { '@context': 'https://schema.org', '@type': 'ProfessionalService', name: a.name, url: url + '/', image: url + '/img/teilen.jpg', ...(a.telefon && { telephone: a.telefon }), ...(a.mail && { email: a.mail }), ...(profile.length && { sameAs: profile }), ...(a.strasse && a.ort && { address: { '@type': 'PostalAddress', streetAddress: a.strasse, ...(/^\d{4,5}\b/.test(a.ort) && { postalCode: a.ort.match(/^\d{4,5}/)[0] }), addressLocality: a.ort.replace(/^\d{4,5}\s*/, '') } }) };
    return `<link rel="canonical" href="${esc(url)}/"><meta property="og:type" content="website"><meta property="og:locale" content="de_DE"><meta property="og:url" content="${esc(url)}/"><meta property="og:title" content="${esc(a.name)} – Websites für kleine Unternehmen"><meta property="og:description" content="Ich gestalte, baue und betreue Websites für kleine Unternehmen."><meta property="og:image" content="${esc(url)}/img/teilen.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`;
  });
  seite = seite.replace(/<mark data-a="(\w+)">([^<]*)<\/mark>/g, (m, k) => (w[k] ? esc(w[k]) : m));
  if (a.person && !a.ust) seite = seite.replace(/<!--ust-->[\s\S]*?<!--\/ust-->/g, ''); // ohne USt-IdNr. entfällt der Abschnitt
  return seite.includes('<mark data-a=') ? seite : seite.replace(/<!--offen-->[\s\S]*?<!--\/offen-->/g, '');
}

export function sicherungen(db, dir) {
  const ziel = join(dir, 'sicherungen'), aus = dir === ':memory:';
  const liste = () => (aus || !existsSync(ziel) ? [] : readdirSync(ziel).filter((f) => /^agentur-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().reverse().map((f) => ({ tag: f.slice(8, 18), groesse: statSync(join(ziel, f)).size })));
  const kopie = (pfad) => { rmSync(pfad, { force: true }); db.run('VACUUM INTO ?', pfad); chmodSync(pfad, 0o600); };
  return {
    liste,
    /** Einmal am Tag eine Kopie, älter als sieben Tage wird gelöscht. */
    taeglich() {
      if (aus) return; mkdirSync(ziel, { recursive: true, mode: 0o700 });
      const f = join(ziel, `agentur-${heute()}.db`); if (!existsSync(f)) kopie(f);
      const grenze = minus(heute(), BEHALTEN);
      for (const s of liste()) if (s.tag <= grenze) rmSync(join(ziel, `agentur-${s.tag}.db`), { force: true });
    },
    /** Kopie direkt vor einem Update, die letzten zwei bleiben liegen. */
    vorUpdate(version) {
      if (aus) return; mkdirSync(ziel, { recursive: true, mode: 0o700 }); kopie(join(ziel, `vor-update-${version}.db`));
      readdirSync(ziel).filter((f) => /^vor-update-[\d.]+\.db$/.test(f)).map((f) => ({ f, t: statSync(join(ziel, f)).mtimeMs })).sort((a, b) => b.t - a.t).slice(2).forEach(({ f }) => rmSync(join(ziel, f), { force: true }));
    },
    /** Kopie zum Mitnehmen. Der Schlüssel liegt bei, damit Zwei-Faktor auch auf einem anderen Server wieder passt. */
    datei(secret) {
      const p = join(tmpdir(), `agentur-${sec.token(9)}.db`);
      try { db.setting('schluessel_kopie', secret); try { kopie(p); } finally { db.run("DELETE FROM settings WHERE key='schluessel_kopie'"); } return readFileSync(p); } finally { rmSync(p, { force: true }); }
    },
  };
}
/** Nach dem Einspielen einer Sicherung: verschlüsselte Werte vom alten auf den neuen Schlüssel umstellen. */
export function schluesselUebernehmen(db, secret) {
  const alt = db.setting('schluessel_kopie'); if (!alt) return;
  db.tx(() => {
    const neu = (v) => sec.seal(sec.unseal(v, alt), secret);
    if (alt !== secret) { for (const u of db.all('SELECT id,totp FROM users WHERE totp IS NOT NULL')) db.update('users', u.id, { totp: neu(u.totp) }); const s = db.setting('smtp'); if (s) db.setting('smtp', neu(s)); }
    db.run('DELETE FROM sessions'); db.run("DELETE FROM settings WHERE key='schluessel_kopie'");
  });
}

export function adminRoutes({ on, db, env, dir, secret, note, limit, fail, str, email, imgUrl, webUrl, invite, agencyName, sicherung, testLokal, update, version, merke }) {
  const admin = (m, p, fn) => on(m, '/admin' + p, fn, 'admin');
  const pruefePasswort = async (c) => {
    if (!limit('p:' + c.user.id, 8, 9e5)) fail(429, 'Zu viele Versuche. Bitte warte 15 Minuten.');
    if (!(await sec.checkPw(str(c.body.password, 200), c.user.pw))) fail(400, 'Das Passwort stimmt nicht.');
  };
  const haken = () => JSON.parse(db.setting('haken') || '{}'), werke = () => JSON.parse(db.setting('werke') || '[]');
  /** Was vor dem Start noch fehlt. Wird aus dem echten Zustand berechnet, nur einen Punkt hakst du selbst ab. */
  const punkte = (c) => {
    const a = angaben(db), h = haken(), n = werke().length, name = db.setting('agency_name') || env.AGENCY_NAME, demo = !!db.get('SELECT id FROM customers WHERE demo=1');
    return [
      { k: 'name', ok: !!name, titel: 'Name der Agentur', text: name || 'Fehlt noch', go: 'admin/angaben' },
      { k: 'preise', ok: PREISE.every((k) => a[k]), titel: 'Preise auf der Website', text: PREISE.every((k) => a[k]) ? 'Eingetragen' : 'Mindestens ein Preis fehlt noch', go: 'admin/angaben' },
      { k: 'kontakt', ok: !!(a.whatsapp || a.telefon || a.mail), titel: 'Kontakt auf der Website', text: (() => { const l = Object.entries(KANAELE).filter(([x]) => a[x]).map(([, x]) => x.t); return l.length ? l.join(', ') : 'WhatsApp, Telefon, Instagram und TikTok im Menü zeigen'; })(), go: 'admin/kontakt' },
      { k: 'recht', ok: RECHT.every((k) => a[k]), titel: 'Impressum und Datenschutz', text: RECHT.every((k) => a[k]) ? 'Vollständig ausgefüllt' : `${RECHT.filter((k) => !a[k]).length} Angaben fehlen`, go: 'admin/angaben' },
      { k: 'mail', ok: note.mailReady, titel: 'E-Mail-Versand', text: note.mailReady ? 'Eingerichtet' : 'Ohne ihn gehen Antworten und Einladungen nicht von selbst raus', go: 'admin/email' },
      { k: 'faktor', ok: !!c.user.totp_on, titel: 'Zwei-Faktor für dich', text: c.user.totp_on ? 'Aktiv' : 'Dein Zugang öffnet alle Kundendaten. Schütze ihn mit deinem Handy', go: 'einstellungen' },
      { k: 'demo', ok: !demo, titel: 'Beispieldaten entfernen', text: demo ? 'Die Beispielkunden sind noch da' : 'Entfernt', act: demo ? 'demoWeg' : '' },
      { k: 'projekte', ok: n > 0, titel: 'Echte Arbeiten zeigen', text: n ? `${n} ${n === 1 ? 'Projekt' : 'Projekte'} auf der Website` : 'Auf der Website stehen noch die Beispiel-Entwürfe', go: 'admin/arbeiten' },
      { k: 'geprueft', ok: !!h.geprueft, titel: 'Rechtstexte prüfen lassen', text: 'Impressum, Datenschutz und der Vertrag zur Auftragsverarbeitung', selbst: true },
      { k: 'bereich', ok: !!db.setting('bereich'), titel: 'Kundenbereich freigeben', text: { browser: 'Offen im Browser', app: 'Offen im Browser und als App' }[db.setting('bereich')] || 'Noch zu. Kunden sehen keine Anmeldung und keine App', go: 'admin/bereich' },
      { k: 'online', ok: /^https:/.test(env.PUBLIC_URL || ''), titel: 'Online stellen', text: /^https:/.test(env.PUBLIC_URL || '') ? env.PUBLIC_URL : 'Läuft bisher nur auf diesem Computer. Kunden kommen erst danach dran' },
    ];
  };
  const DA = 15e4; // wer sich in den letzten zweieinhalb Minuten gemeldet hat, gilt als online
  const verlauf = (id, n) => db.all(`SELECT p.id,p.user_id,p.art,p.text,p.n,p.created,u.name,u.role,k.name kunde FROM protokoll p JOIN users u ON u.id=p.user_id LEFT JOIN customers k ON k.id=u.customer_id ${id ? 'WHERE p.user_id=?' : ''} ORDER BY p.created DESC, p.id DESC LIMIT ?`, ...(id ? [id] : []), n);
  const nutzer = (id) => db.get('SELECT * FROM users WHERE id=?', Number(id)) || fail(404, 'Nicht gefunden.');
  const fremder = (c, id) => { const u = nutzer(id); if (u.role === 'agency') fail(400, 'Das geht nur bei Kundenzugängen.'); return u; };

  admin('GET', '/status', (c) => ({
    punkte: punkte(c), angaben: angaben(db), werke: werke(), name: db.setting('agency_name') || env.AGENCY_NAME || '', mail: note.zustand(), bereich: db.setting('bereich') || '', demo: !!db.get('SELECT id FROM customers WHERE demo=1'),
    post: db.all('SELECT id,recipient,subject,status,error,created FROM outbox ORDER BY id DESC LIMIT 20'),
    sicherungen: sicherung.liste(), geladen: db.setting('sicherung_geladen') || '', lokal: testLokal, version, neu: NEU.version === version ? NEU.punkte : [], update: update?.status() || null,
    zugaenge: db.all('SELECT u.id,u.name,u.email,u.role,u.totp_on,u.locked,u.last_login,u.created,u.seen,u.customer_id,k.name kunde,(SELECT COUNT(*) FROM sessions x WHERE x.user_id=u.id AND x.mfa=1 AND x.expires>?) geraete,(SELECT COUNT(*) FROM sessions x WHERE x.user_id=u.id AND x.mfa=1 AND x.expires>? AND x.seen>?) da FROM users u LEFT JOIN customers k ON k.id=u.customer_id ORDER BY u.role, k.name, u.name', Date.now(), Date.now(), Date.now() - DA).map(({ da, seen, ...u }) => ({ ...u, online: !!da && (u.role === 'agency' || !!db.setting('bereich')), zuletzt: seen ? new Date(seen).toISOString() : u.last_login, ich: u.id === c.user.id })),
    verlauf: verlauf('', 6), falsch: db.get("SELECT COALESCE(SUM(n),0) n FROM protokoll WHERE art='falsch' AND created>?", new Date(Date.now() - 7 * DAY).toISOString()).n, stoerungen: db.all('SELECT name FROM sites WHERE own=0 AND demo=0 AND check_ok=0').map((s) => s.name),
    einladungen: db.all("SELECT i.rowid id,i.email,i.expires,i.customer_id,k.name kunde FROM invites i JOIN customers k ON k.id=i.customer_id WHERE i.kind='invite' AND i.expires>? ORDER BY i.expires", Date.now()),
  }));
  admin('PATCH', '/angaben', (c) => {
    const a = angaben(db);
    for (const [k, max] of Object.entries(ANGABEN)) if (k in c.body) {
      a[k] = k === 'mail' ? email(c.body[k]) : str(c.body[k], max);
      if (KANAELE[k]?.lies) a[k] = lesen(k, a[k]) ?? fail(400, KANAELE[k].hilfe);
    }
    if (a.monate && !/^([1-9]|[12]\d|3[0-6])$/.test(a.monate)) fail(400, 'Bitte wähle eine Frist zwischen 1 und 36 Monaten.');
    if (a.steuer && !STEUER[a.steuer]) fail(400, 'Unbekannte Angabe zur Umsatzsteuer.');
    if ('name' in c.body) db.setting('agency_name', str(c.body.name, 80, 'Name der Agentur'));
    db.setting('angaben', JSON.stringify(a)); return {};
  });
  admin('PUT', '/bereich', (c) => { // Kundenbereich öffnen oder schließen; beim Schließen werden Kunden abgemeldet
    const b = c.body.bereich; if (!BEREICH.includes(b)) fail(400, 'Bitte wähle aus, wer hineindarf.');
    db.tx(() => { db.setting('bereich', b); if (!b) db.run("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='customer')"); }); return { bereich: b };
  });
  admin('PATCH', '/haken', (c) => { const h = haken(); if ('geprueft' in c.body) h.geprueft = !!c.body.geprueft; db.setting('haken', JSON.stringify(h)); return {}; });
  admin('PUT', '/werke', (c) => { // Eigene Projekte ersetzen auf der Website die Beispiel-Entwürfe
    if (!Array.isArray(c.body.werke) || c.body.werke.length > 9) fail(400, 'Es gehen höchstens neun Projekte.');
    db.setting('werke', JSON.stringify(c.body.werke.map((x) => ({ titel: str(x?.titel, 80, 'Name'), text: str(x.text, 240), link: webUrl(x.link), bild: imgUrl(x.bild) || fail(400, 'Bitte wähle ein Bild aus.') })))); return {};
  });

  /* E-Mail-Versand: Das Passwort liegt verschlüsselt in der Datenbank und wird nie wieder ausgegeben. */
  admin('PUT', '/mail', (c) => {
    if (note.zustand().fest) fail(409, 'Der E-Mail-Versand ist auf dem Server fest eingestellt.');
    const alt = note.gespeichert();
    if (c.body.art === 'brevo') {
      const key = str(c.body.key, 300) || (alt?.art === 'brevo' && alt.key) || fail(400, 'Bitte ausfüllen: Schlüssel'); if (!/^[\w-]{16,}$/.test(key)) fail(400, 'Der Schlüssel stimmt nicht ganz.');
      note.speichern({ art: 'brevo', key, from: email(c.body.from, true) }); return {};
    }
    const host = str(c.body.host, 200, 'Postausgangsserver'), port = Number(c.body.port), user = str(c.body.user, 200, 'Benutzername'), from = email(c.body.from, true);
    if (!/^[a-z0-9.-]+$/i.test(host)) fail(400, 'Der Postausgangsserver stimmt nicht ganz.');
    if (!Number.isInteger(port) || port < 1 || port > 65535) fail(400, 'Der Port ist eine Zahl, meistens 465 oder 587.');
    // Ein gespeichertes Passwort gilt nur für denselben Server und Nutzer, sonst ließe es sich an eine fremde Adresse schicken.
    const neu = typeof c.body.pass === 'string' ? c.body.pass.slice(0, 300) : ''; // Google zeigt App-Passwörter in Vierergruppen, die Leerzeichen gehören nicht dazu
    const pass = (host === 'smtp.gmail.com' ? neu.replace(/\s/g, '') : neu) || (alt?.host === host && alt.user === user ? alt.pass : '') || fail(400, 'Bitte ausfüllen: Passwort');
    note.speichern({ host, port, user, pass, from }); return {};
  });
  admin('DELETE', '/mail', () => { note.speichern(null); return {}; });
  admin('POST', '/mail/test', async (c) => {
    if (!note.mailReady) fail(400, 'Richte zuerst den E-Mail-Versand ein.');
    if (!limit('mt:' + c.user.id, 10, 36e5)) fail(429, 'Zu viele Versuche. Bitte warte etwas.');
    if (!(await note.mail(c.user.email, 'Test aus deiner Agentur-App', 'Hallo,\n\nwenn du das liest, funktioniert der E-Mail-Versand.'))) fail(502, note.grund());
    return { an: c.user.email };
  });

  /* Zugänge */
  admin('GET', '/verlauf', () => verlauf('', 200));
  admin('GET', '/users/:id', (c) => {
    const u = nutzer(c.p.id);
    return { geraete: db.all('SELECT rowid id,hash,geraet,created,seen FROM sessions WHERE user_id=? AND mfa=1 AND expires>? ORDER BY seen DESC', u.id, Date.now()).map(({ hash, seen, ...s }) => ({ ...s, geraet: s.geraet || 'Gerät von vor dem letzten Update', online: seen > Date.now() - DA, zuletzt: seen ? new Date(seen).toISOString() : '', hier: hash === c.session.hash })), verlauf: verlauf(u.id, 30) };
  });
  admin('DELETE', '/users/:id/geraete/:g', (c) => {
    const u = nutzer(c.p.id), s = db.get('SELECT hash,geraet FROM sessions WHERE rowid=? AND user_id=?', Number(c.p.g), u.id); if (!s) return {}; // war schon abgemeldet
    if (s.hash === c.session.hash) fail(400, 'Das ist dieses Gerät. Melde dich dafür in den Einstellungen ab.');
    db.run('DELETE FROM sessions WHERE hash=?', s.hash); merke(u.id, 'raus', `Von dir abgemeldet: ${s.geraet || 'ein Gerät'}`); return {};
  });
  admin('DELETE', '/invites/:id', (c) => { db.run("DELETE FROM invites WHERE rowid=? AND kind='invite'", Number(c.p.id)); return {}; });
  admin('PATCH', '/users/:id', (c) => {
    const u = fremder(c, c.p.id), zu = c.body.locked ? 1 : 0;
    db.tx(() => { db.update('users', u.id, { locked: zu }); if (zu) { db.run('DELETE FROM sessions WHERE user_id=?', u.id); db.run('DELETE FROM push WHERE user_id=?', u.id); } if (zu !== u.locked) merke(u.id, 'raus', zu ? 'Von dir gesperrt' : 'Von dir wieder hineingelassen'); }); return {};
  });
  admin('POST', '/users/:id/logout', (c) => { const u = nutzer(c.p.id), n = db.run('DELETE FROM sessions WHERE user_id=? AND hash<>?', u.id, c.session.hash).changes; if (n) merke(u.id, 'raus', u.id === c.user.id ? 'Alle anderen Geräte abgemeldet' : 'Von dir auf allen Geräten abgemeldet'); return {}; });
  admin('POST', '/users/:id/reset', async (c) => {
    const u = fremder(c, c.p.id); if (u.locked) fail(400, 'Dieser Zugang ist gesperrt. Entsperre ihn zuerst.');
    db.run("DELETE FROM invites WHERE kind='reset' AND user_id=?", u.id);
    const link = `${c.base}/app/#link/${invite({ kind: 'reset', email: u.email, user_id: u.id, expires: Date.now() + DAY })}`;
    return { link, mailed: await note.mail(u.email, 'Neues Passwort festlegen', `Hallo,\n\n${agencyName()} hat dir einen Link geschickt, mit dem du ein neues Passwort festlegst (24 Stunden gültig):\n${link}`) };
  });
  admin('DELETE', '/users/:id', (c) => { const u = fremder(c, c.p.id); db.run('DELETE FROM users WHERE id=?', u.id); merke(c.user.id, 'raus', 'Einen Kundenzugang gelöscht'); return {}; });
  admin('POST', '/ersatzcodes', async (c) => {
    await pruefePasswort(c); if (!c.user.totp_on) fail(400, 'Richte zuerst Zwei-Faktor ein.');
    const codes = sec.recoveryCodes(); db.update('users', c.user.id, { recovery: JSON.stringify(codes.map(sec.sha)) }); return { codes };
  });

  /* Sicherung */
  admin('POST', '/update', () => { if (!update) fail(400, 'Diese App wird auf dem Server aktualisiert.'); update.suchen().catch(() => {}); return update.status(); });
  admin('POST', '/sicherung', async (c) => {
    await pruefePasswort(c); const d = sicherung.datei(secret), tag = new Date().toISOString();
    db.setting('sicherung_geladen', tag);
    c.res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': d.length, 'cache-control': 'no-store', 'content-disposition': `attachment; filename="agentur-${heute()}.db"` }); c.res.end(d);
  });
  return { offen: (c) => { const p = punkte(c); return { gesamt: p.length, fertig: p.filter((x) => x.ok).length, naechstes: p.find((x) => !x.ok)?.titel || '' }; } };
}
