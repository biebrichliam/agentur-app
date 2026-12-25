import http from 'node:http';
import { brotliCompressSync, gzipSync, constants as Z } from 'node:zlib';
import { readFileSync, existsSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { join, extname, normalize, sep } from 'node:path';
import QRCode from 'qrcode';
import { openDb } from './db.js';
import { notifier } from './notify.js';
import { seedDemo, removeDemo, demoQuellen } from './demo.js';
import { adminRoutes, angaben, einsetzen, sicherungen, schluesselUebernehmen, preiseEintragen } from './admin.js';
import { heute, minus, plusMonate, tagVon } from './zeit.js';
import * as wachen from './wachen.js';
import { bericht, berichtMail, gueltig, vormonat } from './bericht.js';
import * as sec from './security.js';

const ROOT = join(import.meta.dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const DAY = 864e5, SESSION = 14 * DAY;
const OHNE_2FA = { totp: null, totp_on: 0, totp_last: 0, recovery: '[]' };
class Fail extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const fail = (c, m) => { throw new Fail(c, m); };
const str = (v, max = 500, need) => { const s = typeof v === 'string' ? v.trim().slice(0, max) : ''; if (need && !s) fail(400, `Bitte ausfüllen: ${need}`); return s; };
const email = (v, need) => { const s = str(v, 200, need && 'E-Mail'); if (s && !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s)) fail(400, 'Diese E-Mail-Adresse stimmt nicht ganz.'); return s; };
const color = (v) => { const s = str(v, 7); if (s && !/^#[0-9a-f]{6}$/i.test(s)) fail(400, 'Ungültige Farbe.'); return s; };
const webUrl = (v) => { const s = str(v, 300); if (!s) return ''; try { const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') && u.hostname !== 'localhost') throw 0; return u.origin + (u.pathname === '/' ? '' : u.pathname); } catch { fail(400, 'Diese Webadresse stimmt nicht ganz.'); } };
const imgUrl = (v) => { const s = str(v, 500); if (s && !/^\/(u|img)\/[\w.-]+$/.test(s) && !/^https:\/\/[^\s"'<>]+$/.test(s)) fail(400, 'Dieses Bild kann nicht verwendet werden.'); return s; };
const now = () => new Date().toISOString();
const today = heute;
const host = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; } };
const datumOk = (d) => { const t = /^\d{4}-\d\d-\d\d$/.test(d) ? Date.parse(d) : NaN; return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; }; // der 31. Februar fällt sonst durch
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
export function createApp({ env = {}, dir = env.DATA_DIR || join(ROOT, 'data'), netz = wachen, update = null } = {}) {
  const db = openDb(dir); preiseEintragen(db);
  let secret = env.APP_SECRET;
  if (!secret) {
    const p = join(dir, 'secret.key');
    if (dir === ':memory:') secret = sec.token();
    else { if (!existsSync(p)) writeFileSync(p, sec.token(48), { mode: 0o600 }); secret = readFileSync(p, 'utf8'); }
  }
  const hasAgency = () => !!db.get("SELECT id FROM users WHERE role='agency'");
  const setupCode = hasAgency() ? null : env.SETUP_CODE || sec.token(9);
  // Zwei-Faktor überspringen: nur zum Testen und nur, wenn die App ausschließlich auf diesem Computer läuft.
  const testLokal = env.TEST_OHNE_2FA === '1' && /^http:\/\/localhost(:\d+)?$/.test(env.PUBLIC_URL || '');
  // Notausgang, falls Handy und Ersatzcodes weg sind: Wer eine Datei rettung.txt in den Datenordner legen kann, dem gehört der Server.
  let rettung = '';
  const zettel = dir === ':memory:' ? [] : ['rettung.txt', 'rettung.txt.txt', 'rettung'].map((f) => join(dir, f)).filter((f) => existsSync(f) && statSync(f).isFile()); // Windows blendet Endungen gern aus
  if (zettel.length) {
    zettel.forEach((f) => rmSync(f)); const u = db.get("SELECT * FROM users WHERE role='agency' ORDER BY id");
    if (u) { db.tx(() => { db.update('users', u.id, { ...OHNE_2FA, locked: 0 }); db.run('DELETE FROM sessions WHERE user_id=?', u.id); }); rettung = sec.token(); db.insert('invites', { hash: sec.sha(rettung), kind: 'reset', email: u.email, user_id: u.id, expires: Date.now() + 36e5 }); }
  }
  const hierOeffnen = testLokal ? '\n\nÖffne den Link an dem Computer, auf dem die App läuft. Auf dem Handy geht er nicht.' : '';
  // Ohne feste Adresse könnte jemand über eine gefälschte Anfrage bestimmen, wohin der Link in der E-Mail führt.
  const mailBasis = (c) => (env.PUBLIC_URL || /^http:\/\/localhost(:\d+)?$/.test(c.base) ? c.base : fail(400, 'Auf dem Server fehlt noch die Adresse der App (PUBLIC_URL). Vorher gehen keine Links raus.'));
  const agencyName = () => db.setting('agency_name') || env.AGENCY_NAME || '[NAME]';
  schluesselUebernehmen(db, secret); demoQuellen(db);
  const note = notifier(db, env, secret, agencyName), limit = sec.limiter(), sicherung = sicherungen(db, dir);

  /* ---------- Rechte ---------- */
  // Jede Abfrage läuft durch diese Funktionen. Ein Kunde bekommt für fremde Daten immer "nicht gefunden".
  const agency = (c) => { if (c.who.role !== 'agency') fail(403, 'Das darf nur die Agentur.'); };
  const siteOf = (c, id) => {
    const s = db.get('SELECT * FROM sites WHERE id=?', Number(id));
    if (!s || (c.who.role !== 'agency' && s.customer_id !== c.who.customer_id)) fail(404, 'Nicht gefunden.');
    return s;
  };
  const scope = (c, col = 's.customer_id') => (c.who.role === 'agency' ? ['1=1', []] : [`${col}=?`, [c.who.customer_id]]);
  const childOf = (c, tbl, id) => { const r = db.get(`SELECT * FROM ${tbl} WHERE id=?`, Number(id)); if (!r) fail(404, 'Nicht gefunden.'); siteOf(c, r.site_id); return r; };

  const log = (c, o) => db.insert('history', { author: c.user.name || c.user.email, created: now(), ...o, before: o.before ? JSON.stringify(o.before) : null, after: o.after ? JSON.stringify(o.after) : null });
  function change(c, tbl, row, patch, label, ref) {
    const keys = Object.keys(patch).filter((k) => patch[k] !== row[k]);
    if (!keys.length) return;
    const pick = (o) => Object.fromEntries(keys.map((k) => [k, o[k]]));
    db.tx(() => { db.update(tbl, row.id, pick(patch)); log(c, { ...ref, label, tbl, row: row.id, before: pick(row), after: pick(patch) }); });
  }

  /* ---------- Darstellung ---------- */
  const status = (s, agentur) => {
    if (s.own) return { code: 'ok', text: 'Online' };
    if (!s.last_seen) return { code: 'offen', text: 'Noch nicht verbunden' };
    if (s.check_ok === 0) return { code: 'problem', text: 'Nicht erreichbar' };
    if (agentur && s.cert_until && s.cert_until < Date.now()) return { code: 'problem', text: 'Zertifikat ist abgelaufen' };
    if (agentur && s.cert_knapp) { const t = Math.floor((s.cert_until - Date.now()) / DAY); return { code: 'offen', text: `Zertifikat läuft ${t < 1 ? 'heute' : t === 1 ? 'morgen' : `in ${t} Tagen`} ab` }; }
    if (Date.now() - s.last_seen > 7 * DAY) return { code: 'problem', text: 'Seit über 7 Tagen kein Signal' };
    return { code: 'ok', text: 'Online' };
  };
  // Gerade online: nur im Arbeitsspeicher, wird nie gespeichert. Die Websites melden sich alle 30 Sekunden.
  const live = new Map(), LIVE = 75e3;
  const online = (s) => {
    if (s.demo) return { 'Beispiel-Bäckerei': 3 }[s.name] || 0;
    const m = live.get(s.id); if (!m) return 0;
    for (const [k, t] of m) if (Date.now() - t > LIVE) m.delete(k);
    return m.size;
  };
  function daySalt() { // Zufallswert wechselt täglich; der alte und seine Prüfsummen werden gelöscht
    const day = today(); let salt = JSON.parse(db.setting('salt') || '{}');
    if (salt.day !== day) { salt = { day, v: sec.token() }; db.setting('salt', JSON.stringify(salt)); db.run('DELETE FROM seen WHERE day<>?', day); live.clear(); }
    return salt.v;
  }
  const visitorHash = (c, s) => sec.sha([daySalt(), s.id, c.ip, c.req.headers['user-agent']].join('|'));
  const isBot = (c) => /bot|crawl|spider|headless/i.test(c.req.headers['user-agent'] || '');
  function touch(c, s) { const h = visitorHash(c, s); let m = live.get(s.id); if (!m) live.set(s.id, (m = new Map())); if (m.size < 20000) m.set(h, Date.now()); } // Prüfsumme zuerst: ein Tageswechsel leert die Liste
  const visitors = (id, days) => db.get('SELECT COALESCE(SUM(visitors),0) n FROM visits WHERE site_id=? AND day>?', id, minus(today(), days)).n;
  const istUebung = (c, s) => !!s.demo && s.name === 'Beispiel-Bäckerei' && !!c.session?.mfa && c.user.role === 'agency';
  function siteView(c, s, full) {
    const o = { id: s.id, name: s.name, url: s.url, own: !!s.own, cover: s.cover, demo: !!s.demo, status: status(s, c.who.role === 'agency'), verbunden: !!(s.own || s.last_seen), visitors: visitors(s.id, 30), online: online(s), customer_id: s.customer_id,
      customer: s.customer_id && db.get('SELECT name FROM customers WHERE id=?', s.customer_id)?.name, fresh: db.get("SELECT COUNT(*) n FROM inquiries WHERE site_id=? AND status='neu'", s.id).n };
    if (c.who.role === 'agency' && istUebung(c, s)) o.uebung = '/uebung';
    if (full) {
      o.fields = JSON.parse(s.fields); o.draft = s.draft ? JSON.parse(s.draft) : null;
      if (c.who.role === 'agency') { const m = db.get('SELECT SUM(n) n, SUM(ok) ok FROM messungen WHERE site_id=? AND day>?', s.id, minus(today(), 30)); o.erreichbar = m.n >= 100 ? Math.floor((m.ok / m.n) * 1000) / 10 : null; o.cert_until = s.cert_until; o.key = s.key; o.last_seen = s.last_seen; o.snippet = `<script async src="${c.base}/c.js" data-key="${s.key}"></script>`; }
    }
    return o;
  }
  const inqView = (r) => ({ ...r, extra: JSON.parse(r.extra || '{}'), replies: db.all('SELECT id,author,text,mailed,created FROM replies WHERE inquiry_id=? ORDER BY id', r.id) });

  /* ---------- Sitzung ---------- */
  const cookie = (c, v, age) => c.res.appendHeader('set-cookie', `sid=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${c.base.startsWith('https') ? '; Secure' : ''}`);
  const ZEILE = { geraet: '', created: '' };
  /** Hält fest, wer sich wann anmeldet. Gleiche Fehlversuche innerhalb einer Stunde zählen in einer Zeile hoch. */
  const merke = (id, art, text) => {
    const a = art === 'falsch' && db.get("SELECT id FROM protokoll WHERE user_id=? AND art='falsch' AND text=? AND created>?", id, text, new Date(Date.now() - 36e5).toISOString());
    if (a) db.run('UPDATE protokoll SET n=n+1, created=? WHERE id=?', now(), a.id); else db.insert('protokoll', { user_id: id, art, text, created: now() });
  };
  function startSession(c, u, mfa) {
    const alt = c.session?.mfa && c.session.user_id === u.id ? c.session : ZEILE, geraet = sec.geraetName(c.req.headers['user-agent']);
    if (c.sid) db.run('DELETE FROM sessions WHERE hash=?', sec.sha(c.sid));
    const t = sec.token();
    db.insert('sessions', { hash: sec.sha(t), user_id: u.id, mfa: mfa ? 1 : 0, expires: Date.now() + (mfa ? SESSION : 15 * 6e4), geraet, created: alt.created || now(), seen: Date.now() });
    if (mfa) db.update('users', u.id, { last_login: now(), seen: Date.now() });
    if (mfa && alt === ZEILE) merke(u.id, 'an', `Angemeldet mit ${geraet}`);
    cookie(c, t, mfa ? SESSION / 1000 : 900);
  }
  const bereich = () => db.setting('bereich') || '', ZU = 'Der Kundenbereich ist noch nicht freigegeben. Bitte melde dich bei deiner Agentur.'; // '', 'browser' oder 'app'
  function auth(c) {
    c.sid = /(?:^|;\s*)sid=([\w-]+)/.exec(c.req.headers.cookie || '')?.[1];
    const s = c.sid && db.get('SELECT * FROM sessions WHERE hash=? AND expires>?', sec.sha(c.sid), Date.now());
    if (!s) return;
    const u = db.get('SELECT * FROM users WHERE id=?', s.user_id); if (u.locked || (u.role === 'customer' && !bereich())) return;
    c.session = s; c.user = u;
    if (s.mfa && Date.now() - s.seen > 5e4) { s.seen = Date.now(); db.run('UPDATE sessions SET seen=? WHERE hash=?', s.seen, s.hash); db.run('UPDATE users SET seen=? WHERE id=?', s.seen, u.id); }
    c.viewing = c.user.role === 'agency' && s.view_as;
    c.who = c.viewing ? { role: 'customer', customer_id: s.view_as } : { role: c.user.role, customer_id: c.user.customer_id };
  }
  const password = (v) => { if (typeof v !== 'string' || v.length < 12 || v.length > 200) fail(400, 'Das Passwort braucht mindestens 12 Zeichen.'); return v; };
  const invite = (o) => { const t = sec.token(); db.insert('invites', { hash: sec.sha(t), ...o }); return t; };
  const getInvite = (t) => db.get('SELECT * FROM invites WHERE hash=? AND expires>?', sec.sha(str(t, 100)), Date.now()) || fail(404, 'Dieser Link ist abgelaufen. Bitte fordere einen neuen an.');

  /* ---------- Routen: [Methode, Pfad, Funktion, Zugang] ---------- */
  const R = [];
  const on = (m, path, fn, access = 'user') => R.push([m, new RegExp('^/api' + path.replace(/:(\w+)/g, '(?<$1>[\\w-]+)') + '$'), fn, access]);

  on('POST', '/setup', async (c) => {
    if (hasAgency()) fail(409, 'Die Einrichtung ist schon abgeschlossen.');
    if (!sec.same(c.body.code || '', setupCode)) fail(403, 'Der Einrichtungscode stimmt nicht.');
    const u = { email: email(c.body.email, true), name: str(c.body.name, 100, 'Dein Name'), role: 'agency', pw: await sec.hashPw(password(c.body.password)), created: now() };
    if (hasAgency()) fail(409, 'Die Einrichtung ist schon abgeschlossen.');
    const id = db.insert('users', u);
    if (c.body.agency) db.setting('agency_name', str(c.body.agency, 80));
    if (c.body.demo) seedDemo(db);
    startSession(c, { id }, false);
    return { next: '2fa-setup' };
  }, 'public');
  on('POST', '/login', async (c) => {
    const mail = str(c.body.email, 200).toLowerCase();
    // Pro Adresse und Anschluss eng, insgesamt weit: So kann dich niemand mit falschen Passwörtern aussperren.
    if (!limit(`l:${mail}|${c.ip}`, 8, 9e5) || !limit('l:' + mail, 80, 9e5)) fail(429, 'Zu viele Versuche. Bitte warte 15 Minuten.');
    const u = db.get('SELECT * FROM users WHERE email=?', mail);
    // Erst nach der Antwort notieren, sonst ließe sich an der Dauer ablesen, ob es einen Zugang gibt.
    if (!(await sec.checkPw(str(c.body.password, 200), u?.pw))) { if (u) c.res.once('finish', () => merke(u.id, 'falsch', 'Falsches Passwort')); fail(401, 'E-Mail oder Passwort stimmt nicht.'); }
    if (u.locked) merke(u.id, 'falsch', 'Wollte trotz Sperre hinein');
    if (u.locked) fail(403, 'Dieser Zugang ist gesperrt. Bitte melde dich bei deiner Agentur.');
    if (u.role === 'customer' && !bereich()) fail(403, ZU);
    const needs = u.role === 'agency' || u.totp_on;
    startSession(c, u, !needs);
    return { next: !needs ? 'app' : u.totp_on ? '2fa' : '2fa-setup' };
  }, 'public');
  on('POST', '/login/2fa', (c) => {
    if (c.session.mfa) return { next: 'app' };
    const u = c.user;
    if (!u.totp_on) fail(400, 'Zwei-Faktor ist noch nicht eingerichtet.');
    if (!limit('2:' + u.id, 8, 9e5)) fail(429, 'Zu viele Versuche. Bitte warte 15 Minuten.');
    const code = str(c.body.code, 30), step = sec.checkTotp(sec.unseal(u.totp, secret), code, u.totp_last), rec = JSON.parse(u.recovery), h = sec.sha(code.toLowerCase());
    if (step) db.update('users', u.id, { totp_last: step });
    else if (rec.includes(h)) { db.update('users', u.id, { recovery: JSON.stringify(rec.filter((x) => x !== h)) }); merke(u.id, 'faktor', 'Ersatzcode benutzt'); }
    else { merke(u.id, 'falsch', 'Falscher Zwei-Faktor-Code'); fail(401, 'Der Code stimmt nicht.'); }
    startSession(c, u, true);
    return { next: 'app' };
  }, 'half');
  on('POST', '/2fa/start', async (c) => {
    if (c.user.totp_on) fail(409, 'Zwei-Faktor ist schon aktiv.');
    // Ein angefangener Schlüssel bleibt gültig, bis er bestätigt ist. Sonst passt der Eintrag auf dem Handy nach dem nächsten Öffnen der Seite nicht mehr.
    let s = ''; try { s = c.user.totp ? sec.unseal(c.user.totp, secret) : ''; } catch {}
    if (!s) { s = sec.newTotp(); db.update('users', c.user.id, { totp: sec.seal(s, secret) }); }
    const uri = `otpauth://totp/${encodeURIComponent(agencyName() + ':' + c.user.email)}?secret=${s}&issuer=${encodeURIComponent(agencyName())}`;
    return { secret: s, qr: 'data:image/svg+xml;base64,' + Buffer.from(await QRCode.toString(uri, { type: 'svg', margin: 1 })).toString('base64') };
  }, 'half');
  on('POST', '/2fa/confirm', (c) => {
    if (c.user.totp_on || !c.user.totp) fail(409, 'Bitte starte die Einrichtung neu.');
    if (!limit('2:' + c.user.id, 8, 9e5)) fail(429, 'Zu viele Versuche. Bitte warte 15 Minuten.');
    const step = sec.checkTotp(sec.unseal(c.user.totp, secret), str(c.body.code, 10));
    if (!step) fail(400, 'Der Code stimmt nicht. Hast du auf dem Handy noch einen älteren Eintrag? Lösch ihn und scanne den QR-Code hier neu. Prüfe sonst die Uhrzeit deines Handys.');
    const codes = sec.recoveryCodes();
    db.update('users', c.user.id, { totp_on: 1, totp_last: step, recovery: JSON.stringify(codes.map(sec.sha)) }); merke(c.user.id, 'faktor', 'Zwei-Faktor eingerichtet');
    db.run('DELETE FROM sessions WHERE user_id=?', c.user.id);
    startSession(c, c.user, true);
    return { codes };
  }, 'half');
  // Handy weg: Der Link geht an die E-Mail des Zugangs. Wer ihn benutzt, braucht zusätzlich das Passwort.
  on('POST', '/2fa/forgot', async (c) => {
    const u = c.user, basis = mailBasis(c); if (!u.totp_on) fail(409, 'Zwei-Faktor ist nicht eingerichtet.');
    if (!note.mailReady) fail(400, 'Der E-Mail-Versand ist noch nicht eingerichtet.');
    if (!limit('h:' + u.id, 3, 36e5)) fail(429, 'Du hast schon mehrere E-Mails bekommen. Bitte warte eine Stunde.');
    db.run("DELETE FROM invites WHERE kind='mfa' AND user_id=?", u.id);
    const t = invite({ kind: 'mfa', email: u.email, user_id: u.id, expires: Date.now() + 36e5 });
    if (!(await note.mail(u.email, 'Zwei-Faktor zurücksetzen', `Hallo,\n\nhier kannst du Zwei-Faktor zurücksetzen und danach mit deinem neuen Handy einrichten (1 Stunde gültig):\n${basis}/app/#link/${t}${hierOeffnen}\n\nWenn du das nicht warst, kennt jemand dein Passwort. Ändere es dann bitte sofort.`))) fail(502, 'Die E-Mail ging nicht raus. Bitte versuch es später noch einmal.');
    return { an: u.email };
  }, 'half');
  on('POST', '/2fa/skip', (c) => {
    if (!testLokal || c.user.totp_on) fail(403, 'Zwei-Faktor ist hier Pflicht.');
    startSession(c, c.user, true); return { next: 'app' };
  }, 'half');
  on('POST', '/logout', (c) => { if (c.session?.mfa) merke(c.user.id, 'ab', 'Abgemeldet'); if (c.sid) db.run('DELETE FROM sessions WHERE hash=?', sec.sha(c.sid)); cookie(c, '', 0); return {}; }, 'public');
  on('POST', '/forgot', async (c) => {
    const basis = mailBasis(c);
    const u = db.get('SELECT * FROM users WHERE email=?', str(c.body.email, 200));
    if (u && limit('f:' + u.id, 3, 36e5)) {
      const t = invite({ kind: 'reset', email: u.email, user_id: u.id, expires: Date.now() + 36e5 });
      note.mail(u.email, 'Neues Passwort festlegen', `Hallo,\n\nhier kannst du ein neues Passwort festlegen (1 Stunde gültig):\n${basis}/app/#link/${t}${hierOeffnen}${u.totp_on ? '\n\nIst auch dein Handy weg? Auf der Seite kannst du Zwei-Faktor gleich mit zurücksetzen.' : ''}\n\nWenn du das nicht warst, ignoriere diese E-Mail.`);
    }
    return { mailReady: note.mailReady };
  }, 'public');
  on('GET', '/link/:t', (c) => { const i = getInvite(c.p.t); return { kind: i.kind, email: i.email, agency: agencyName(), totp: !!(i.user_id && db.get('SELECT totp_on FROM users WHERE id=?', i.user_id)?.totp_on) }; }, 'public');
  on('POST', '/link/:t', async (c) => {
    const i = getInvite(c.p.t), wer = i.user_id && db.get('SELECT * FROM users WHERE id=?', i.user_id); if (wer?.locked) fail(403, 'Dieser Zugang ist gesperrt. Bitte melde dich bei deiner Agentur.');
    if (!bereich() && (i.kind === 'invite' || wer?.role === 'customer')) fail(403, ZU);
    if (i.kind === 'mfa') {
      if (!limit('p:' + wer.id, 8, 9e5)) fail(429, 'Zu viele Versuche. Bitte warte 15 Minuten.');
      if (!(await sec.checkPw(str(c.body.password, 200), wer.pw))) fail(400, 'Das Passwort stimmt nicht.');
    }
    const ohne = !!wer?.totp_on && (i.kind === 'mfa' || !!c.body.handy);
    const pw = i.kind === 'mfa' ? wer.pw : await sec.hashPw(password(c.body.password)), name = i.kind === 'invite' ? str(c.body.name, 100, 'Dein Name') : '';
    const u = db.tx(() => {
      if (!db.run('DELETE FROM invites WHERE hash=?', i.hash).changes) fail(404, 'Dieser Link wurde schon benutzt.');
      if (wer) { db.update('users', wer.id, { pw, ...(ohne && OHNE_2FA) }); for (const t of ['sessions', 'invites']) db.run(`DELETE FROM ${t} WHERE user_id=?`, wer.id); return db.get('SELECT * FROM users WHERE id=?', i.user_id); }
      if (db.get('SELECT id FROM users WHERE email=?', i.email)) fail(409, 'Für diese E-Mail gibt es schon einen Zugang.');
      return db.get('SELECT * FROM users WHERE id=?', db.insert('users', { email: i.email, name, role: 'customer', customer_id: i.customer_id, pw, created: now() }));
    });
    if (ohne) note.mail(u.email, 'Zwei-Faktor wurde zurückgesetzt', `Hallo,\n\nZwei-Faktor für deinen Zugang bei ${agencyName()} wurde gerade zurückgesetzt. Alle Geräte sind abgemeldet.\n\nWarst du das nicht? Dann ändere sofort das Passwort deines E-Mail-Postfachs und danach dein Passwort in der App.`);
    merke(u.id, ...(!wer ? ['neu', 'Einladung angenommen'] : i.kind === 'mfa' ? ['faktor', 'Zwei-Faktor zurückgesetzt'] : ['pw', ohne ? 'Passwort und Zwei-Faktor zurückgesetzt' : 'Neues Passwort über einen Link festgelegt']));
    if (!wer) alertUsers(agenturen(), 'Neuer Zugang', `${u.name} (${db.get('SELECT name FROM customers WHERE id=?', u.customer_id).name}) hat die Einladung angenommen.`, `/app/#admin/zugaenge/${u.id}`, c.base);
    const needs = u.role === 'agency' || u.totp_on;
    startSession(c, u, !needs);
    return { next: !needs ? 'app' : u.totp_on ? '2fa' : '2fa-setup' };
  }, 'public');

  on('GET', '/me', (c) => {
    if (!hasAgency()) return { state: 'setup', agency: agencyName() };
    if (!c.user) return { state: 'login', agency: agencyName(), app: bereich() === 'app' };
    if (!c.session.mfa) return { state: c.user.totp_on ? '2fa' : '2fa-setup', agency: agencyName(), skip: testLokal, role: c.user.role, mailReady: note.mailReady };
    const cu = c.who.customer_id && db.get('SELECT id,name,color,logo FROM customers WHERE id=?', c.who.customer_id);
    return { state: 'app', version: VERSION, app: c.user.role === 'agency' || bereich() === 'app', role: c.who.role, viewing: !!c.viewing, name: c.user.name, email: c.user.email, agency: agencyName(), prefs: JSON.parse(c.user.prefs), customer: cu || null,
      totp: !!c.user.totp_on, pushKey: note.pushKey, mailReady: note.mailReady, demo: c.who.role === 'agency' && !!db.get('SELECT id FROM customers WHERE demo=1') };
  }, 'public');
  on('PATCH', '/me', (c) => {
    const p = JSON.parse(c.user.prefs), b = c.body;
    if ('accent' in b) p.accent = color(b.accent);
    if ('theme' in b) p.theme = ['hell', 'dunkel', 'auto'].includes(b.theme) ? b.theme : 'auto';
    for (const k of ['mails', 'bericht']) if (k in b) p[k] = !!b[k];
    db.update('users', c.user.id, { prefs: JSON.stringify(p), ...('name' in b && { name: str(b.name, 100, 'Dein Name') }) });
    return p;
  }, 'any');
  on('POST', '/password', async (c) => {
    if (!limit('p:' + c.user.id, 8, 9e5)) fail(429, 'Zu viele Versuche. Bitte warte 15 Minuten.');
    if (!(await sec.checkPw(str(c.body.old, 200), c.user.pw))) fail(400, 'Das aktuelle Passwort stimmt nicht.');
    db.update('users', c.user.id, { pw: await sec.hashPw(password(c.body.password)) });
    db.run('DELETE FROM sessions WHERE user_id=?', c.user.id); startSession(c, c.user, true); merke(c.user.id, 'pw', 'Passwort geändert');
    return {};
  });
  on('POST', '/view-as', (c) => {
    if (c.user.role !== 'agency') fail(403, 'Das darf nur die Agentur.');
    const id = c.body.customer_id ? Number(c.body.customer_id) : null;
    if (id && !db.get('SELECT id FROM customers WHERE id=?', id)) fail(404, 'Nicht gefunden.');
    db.run('UPDATE sessions SET view_as=? WHERE hash=?', id, c.session.hash);
    return {};
  }, 'any');
  on('POST', '/demo', (c) => { agency(c); c.body.on ? seedDemo(db) : removeDemo(db); return {}; });

  /* Übersicht und Suche */
  on('GET', '/overview', (c) => {
    const [w, a] = scope(c);
    const sites = db.all(`SELECT s.* FROM sites s WHERE ${w} ORDER BY own, name`, ...a).map((s) => siteView(c, s));
    const o = { sites, inquiries: db.all(`SELECT i.*, s.name site, s.demo demo FROM inquiries i JOIN sites s ON s.id=i.site_id WHERE ${w} AND i.status='neu' ORDER BY i.created DESC LIMIT 20`, ...a).map(inqView),
      wishes: db.all(`SELECT x.*, s.name site FROM wishes x JOIN sites s ON s.id=x.site_id WHERE ${w} AND x.status<>'erledigt' ORDER BY x.created DESC LIMIT 20`, ...a) };
    if (c.who.role === 'agency') { o.tasks = db.all('SELECT t.*, s.name site FROM tasks t LEFT JOIN sites s ON s.id=t.site_id WHERE done=0 ORDER BY due=\'\', due'); o.customers = db.get('SELECT COUNT(*) n FROM customers').n; o.start = verwaltung.offen(c); }
    return o;
  });
  on('GET', '/stats', (c) => { // Tageswerte für einen Zeitraum und den gleich langen davor
    const [w, a] = scope(c), site = c.q.get('site') ? siteOf(c, c.q.get('site')).id : 0, n = Math.min(90, Math.max(7, Number(c.q.get('tage')) || 30));
    const tag = (i) => minus(today(), i), ab = tag(2 * n - 1), P = [...a, site, site], W = `${w} AND (?=0 OR s.id=?)`, m = new Map(), q = new Map();
    for (const v of db.all(`SELECT v.day, SUM(v.visitors) visitors, SUM(v.views) views FROM visits v JOIN sites s ON s.id=v.site_id WHERE ${W} AND v.day>=? GROUP BY v.day`, ...P, ab)) m.set(v.day, v);
    for (const i of db.all(`SELECT i.created FROM inquiries i JOIN sites s ON s.id=i.site_id WHERE ${W} AND i.created>=?`, ...P, minus(ab, 1))) { const d = tagVon(i.created); q.set(d, (q.get(d) || 0) + 1); }
    const seit = db.get(`SELECT MIN(v.day) d FROM visits v JOIN sites s ON s.id=v.site_id WHERE ${W}`, ...P).d, eine = db.get(`SELECT COUNT(*) n FROM sites s WHERE ${W}`, ...P).n === 1;
    const reihe = (von) => Array.from({ length: n }, (_, i) => { const day = tag(von - i); return { day, visitors: m.get(day)?.visitors || 0, views: m.get(day)?.views || 0, inquiries: q.get(day) || 0 }; });
    const top = (art, l) => db.all(`SELECT x.wert, SUM(x.n) n FROM quellen x JOIN sites s ON s.id=x.site_id WHERE ${W} AND x.art=? AND x.day>=? GROUP BY x.wert ORDER BY 2 DESC, 1 LIMIT ${l}`, ...P, art, tag(n - 1));
    return { seit, tage: reihe(n - 1), davor: seit && seit <= ab ? reihe(2 * n - 1) : null, seiten: eine ? top('seite', 6) : [], her: top('her', 6), geraete: top('geraet', 2) }; // ohne vollständigen Zeitraum davor wäre ein Vergleich irreführend
  });
  on('GET', '/search', (c) => {
    const q = '%' + str(c.q.get('q'), 60).replace(/[%_\\]/g, '\\$&') + '%', [w, a] = scope(c), L = "LIKE ? ESCAPE '\\'";
    if (q === '%%') return [];
    const r = [
      ...db.all(`SELECT s.id, s.name FROM sites s WHERE ${w} AND (s.name ${L} OR s.url ${L}) LIMIT 6`, ...a, q, q).map((x) => ({ kind: 'Website', title: x.name, go: c.who.role === 'agency' ? `websites/${x.id}` : 'inhalte' })),
      ...db.all(`SELECT i.id, i.name, i.message, s.name site FROM inquiries i JOIN sites s ON s.id=i.site_id WHERE ${w} AND (i.name ${L} OR i.message ${L} OR i.email ${L}) ORDER BY i.id DESC LIMIT 8`, ...a, q, q, q).map((x) => ({ kind: 'Anfrage', title: x.name, sub: x.message.slice(0, 70), go: `anfragen/${x.id}` })),
    ];
    if (c.who.role === 'agency') r.push(...db.all(`SELECT id,name,contact FROM customers WHERE name ${L} OR contact ${L} OR email ${L} LIMIT 6`, q, q, q).map((x) => ({ kind: 'Kunde', title: x.name, sub: x.contact, go: `kunden/${x.id}` })));
    return r;
  });

  /* Websites */
  on('GET', '/sites', (c) => { const [w, a] = scope(c); return db.all(`SELECT s.* FROM sites s WHERE ${w} ORDER BY own, name`, ...a).map((s) => siteView(c, s)); });
  on('GET', '/live', (c) => { const [w, a] = scope(c); return Object.fromEntries(db.all(`SELECT s.* FROM sites s WHERE ${w}`, ...a).map((s) => [s.id, online(s)])); });
  on('POST', '/sites', (c) => {
    agency(c);
    const url = webUrl(c.body.url); if (!url) fail(400, 'Bitte ausfüllen: Webadresse');
    const da = db.get('SELECT * FROM sites WHERE url=? AND own=0 AND demo=0', url); if (da) return { ...siteView(c, da, true), vorhanden: true };
    const name = str(c.body.name, 100) || host(url).slice(0, 100); let cid = Number(c.body.customer_id) || 0;
    if (cid && !db.get('SELECT id FROM customers WHERE id=?', cid)) fail(400, 'Bitte wähle einen Kunden.');
    if (!cid) { cid = db.insert('customers', { ...custPatch({ name }), created: now() }); log(c, { customer_id: cid, label: 'Kunde angelegt' }); } // Eine Adresse genügt, der Rest kommt später
    const id = db.insert('sites', { customer_id: cid, name, url, key: 'w_' + sec.token(12), scan_until: Date.now() + 36e5, created: now() });
    log(c, { site_id: id, label: 'Website angelegt' });
    return siteView(c, siteOf(c, id), true);
  });
  on('GET', '/sites/:id', (c) => siteView(c, siteOf(c, c.p.id), true));
  on('PATCH', '/sites/:id', (c) => {
    agency(c); const s = siteOf(c, c.p.id), b = c.body, p = {};
    if ('name' in b) p.name = str(b.name, 100, 'Name');
    if ('url' in b) p.url = webUrl(b.url);
    if ('cover' in b) p.cover = imgUrl(b.cover);
    change(c, 'sites', s, p, 'Einstellungen geändert', { site_id: s.id });
    return siteView(c, siteOf(c, s.id), true);
  });
  on('DELETE', '/sites/:id', (c) => { agency(c); const s = siteOf(c, c.p.id); if (s.own) fail(400, 'Deine eigene Website kann nicht gelöscht werden.'); db.run('DELETE FROM sites WHERE id=?', s.id); return {}; });
  const verbindung = (s) => ({ connected: !!s.last_seen, last_seen: s.last_seen, fields: JSON.parse(s.fields).length, anfragen: db.get('SELECT COUNT(*) n FROM inquiries WHERE site_id=?', s.id).n });
  on('GET', '/sites/:id/connection', (c) => { agency(c); return verbindung(siteOf(c, c.p.id)); });
  // Sieht auf der Website nach, ob der Code wirklich eingebaut ist, und sagt sonst genau, woran es liegt.
  on('POST', '/sites/:id/pruefen', async (c) => {
    agency(c); const s = siteOf(c, c.p.id); if (s.own || s.demo) fail(400, 'Diese Website wird nicht geprüft.');
    if (!limit('pr:' + c.user.id, 20, 6e5)) fail(429, 'Bitte warte ein paar Minuten, bevor du wieder prüfst.');
    db.update('sites', s.id, { scan_until: Date.now() + 15 * 6e4 });
    if (s.last_seen > Date.now() - 36e5) return { stand: 'verbunden', ...verbindung(s) };
    const t = await netz.seite(s.url).catch(() => undefined);
    const stand = t === undefined ? ((await netz.internetDa()) ? 'weg' : 'offline') : t === null ? 'privat' : t.includes(s.key) ? (t.includes(c.base + '/c.js') ? 'da' : 'adresse') : /\/c\.js[^>]*data-key|data-key=["']?w_/.test(t) ? 'anders' : 'fehlt';
    return { stand, ...verbindung(siteOf(c, s.id)) };
  });
  on('POST', '/sites/:id/scan', (c) => { agency(c); const s = siteOf(c, c.p.id); db.update('sites', s.id, { scan_until: Date.now() + 15 * 6e4 }); return {}; });

  /* Inhalte */
  const cleanVal = (f, v) => (f.group === 'bild' ? imgUrl(v) : str(v, f.group === 'text' ? 4000 : 120));
  on('PUT', '/sites/:id/fields', (c) => { // Struktur legt nur die Agentur fest
    agency(c); const s = siteOf(c, c.p.id);
    if (!Array.isArray(c.body.fields) || c.body.fields.length > 300) fail(400, 'Ungültige Felder.');
    const seen = new Set(), out = c.body.fields.map((f) => {
      const key = str(f.key, 80, 'Kennung'), group = ['text', 'bild', 'preis', 'zeiten'].includes(f.group) ? f.group : 'text';
      if (!/^[\w.-]+$/.test(key) || key === '__proto__' || seen.has(key)) fail(400, `Kennung "${key}" ist doppelt oder enthält unerlaubte Zeichen.`);
      seen.add(key); return { key, group, label: str(f.label, 80, 'Bezeichnung'), value: cleanVal({ group }, f.value) };
    });
    change(c, 'sites', s, { fields: JSON.stringify(out) }, 'Bearbeitbare Felder geändert', { site_id: s.id });
    return siteView(c, siteOf(c, s.id), true);
  });
  on('PUT', '/sites/:id/draft', (c) => {
    const s = siteOf(c, c.p.id), d = {}, b = c.body.draft || {};
    for (const f of JSON.parse(s.fields)) if (Object.hasOwn(b, f.key)) { const v = cleanVal(f, b[f.key]); if (v !== f.value) d[f.key] = v; }
    db.update('sites', s.id, { draft: Object.keys(d).length ? JSON.stringify(d) : null });
    return { draft: d };
  });
  function applyFields(c, s, vals, label) {
    const before = {}, after = {}, fields = JSON.parse(s.fields).map((f) => {
      if (!Object.hasOwn(vals, f.key) || vals[f.key] === f.value) return f;
      before[f.key] = f.value; after[f.key] = vals[f.key]; return { ...f, value: vals[f.key] };
    });
    const names = fields.filter((f) => f.key in after).map((f) => f.label);
    if (!names.length) return 0;
    db.update('sites', s.id, { fields: JSON.stringify(fields) });
    log(c, { site_id: s.id, label: label || (names.length > 2 ? `${names.slice(0, 2).join(', ')} und ${names.length - 2} weitere geändert` : names.join(' und ') + ' geändert'), tbl: 'content', row: s.id, before, after });
    return names.length;
  }
  on('POST', '/sites/:id/publish', (c) => {
    const s = siteOf(c, c.p.id); if (!s.draft) fail(400, 'Es gibt nichts zu veröffentlichen.');
    return db.tx(() => { const n = applyFields(c, s, JSON.parse(s.draft)); db.update('sites', s.id, { draft: null }); return { changed: n }; });
  });
  on('GET', '/sites/:id/preview', (c) => {
    const s = siteOf(c, c.p.id), ueben = istUebung(c, s); if (!s.url || (s.demo && !ueben)) fail(400, 'Für diese Website gibt es noch keine Adresse zum Ansehen.');
    const x = `${s.id}.${Date.now() + 36e5}`;
    return { url: `${ueben ? c.base + '/uebung' : s.url}?vorschau=${x}.${sec.sign('vorschau' + x, secret)}` };
  });

  /* Verlauf */
  on('GET', '/history', (c) => {
    const [w, a] = scope(c), site = Number(c.q.get('site')) || 0, cu = Number(c.q.get('customer')) || 0;
    if (site) siteOf(c, site);
    if (c.who.role !== 'agency') return db.all(`SELECT h.id,h.site_id,h.author,h.label,h.before,h.after,h.reverted,h.created,h.tbl FROM history h JOIN sites s ON s.id=h.site_id WHERE ${w} AND h.tbl='content' ${site ? 'AND s.id=' + site : ''} ORDER BY h.id DESC LIMIT 100`, ...a).map(hist);
    return db.all(`SELECT h.*, s.name site FROM history h LEFT JOIN sites s ON s.id=h.site_id WHERE (?=0 OR h.site_id=?) AND (?=0 OR h.customer_id=?) ORDER BY h.id DESC LIMIT 200`, site, site, cu, cu).map(hist);
  });
  const hist = (h) => ({ ...h, before: h.tbl === 'content' ? JSON.parse(h.before) : undefined, after: h.tbl === 'content' ? JSON.parse(h.after) : undefined, canRevert: !!h.tbl && !h.reverted });
  on('POST', '/history/:id/revert', (c) => {
    const h = db.get('SELECT * FROM history WHERE id=?', Number(c.p.id)); if (!h) fail(404, 'Nicht gefunden.');
    if (c.who.role !== 'agency' && (h.tbl !== 'content' || !h.site_id)) fail(404, 'Nicht gefunden.');
    if (h.site_id) siteOf(c, h.site_id);
    if (!h.tbl || h.reverted) fail(400, 'Das wurde schon rückgängig gemacht.');
    const label = `Rückgängig: ${h.label.replace(/^Rückgängig: /, '')}`, before = JSON.parse(h.before);
    if (h.tbl === 'content') db.tx(() => { applyFields(c, siteOf(c, h.row), before, label); db.update('history', h.id, { reverted: 1 }); });
    else {
      if (!['sites', 'customers', 'inquiries', 'wishes', 'tasks'].includes(h.tbl)) fail(400, 'Nicht möglich.');
      const row = db.get(`SELECT * FROM ${h.tbl} WHERE id=?`, h.row); if (!row) fail(404, 'Der Eintrag existiert nicht mehr.');
      change(c, h.tbl, row, before, label, { site_id: h.site_id, customer_id: h.customer_id }); db.update('history', h.id, { reverted: 1 });
    }
    return {};
  });

  /* Anfragen */
  on('GET', '/inquiries', (c) => {
    const [w, a] = scope(c), site = Number(c.q.get('site')) || 0; if (site) siteOf(c, site);
    return db.all(`SELECT i.*, s.name site, s.demo demo FROM inquiries i JOIN sites s ON s.id=i.site_id WHERE ${w} AND (?=0 OR s.id=?) ORDER BY i.created DESC, i.id DESC LIMIT 500`, ...a, site, site).map(inqView);
  });
  on('PATCH', '/inquiries/:id', (c) => {
    const i = childOf(c, 'inquiries', c.p.id), n = { neu: 'Neu', arbeit: 'In Arbeit', erledigt: 'Erledigt' }[c.body.status]; if (!n) fail(400, 'Unbekannter Status.');
    change(c, 'inquiries', i, { status: c.body.status }, `Anfrage auf „${n}“ gesetzt`, { site_id: i.site_id }); return {};
  });
  // Die mitgelieferten Beispiele haben erfundene Adressen. Wer auf der Übungs-Website seine eigene einträgt, bekommt die Antwort wirklich.
  const erfunden = (i, s) => !!s.demo && /@example\.com$/i.test(i.email);
  const warumNicht = (i, s) => (!i.email ? 'keine-adresse' : erfunden(i, s) ? 'demo' : note.mailReady ? 'fehler' : 'kein-versand');
  const antwortMail = async (c, i, s, text) => { const von = s.own ? agencyName() : s.name; return !!i.email && !erfunden(i, s) && note.mail(i.email, `Deine Anfrage bei ${von}`, `${text}\n\n—\nDeine Nachricht war:\n${i.message}`, c.user.email, undefined, von); };
  on('POST', '/inquiries/:id/reply', async (c) => {
    const i = childOf(c, 'inquiries', c.p.id), text = str(c.body.text, 5000, 'Antwort'), s = siteOf(c, i.site_id);
    if (!limit('r:' + c.user.id, 60, 36e5)) fail(429, 'Zu viele Antworten in kurzer Zeit.');
    const mailed = await antwortMail(c, i, s, text);
    db.insert('replies', { inquiry_id: i.id, author: c.user.name || c.user.email, text, mailed: mailed ? 1 : 0, created: now() });
    if (i.status === 'neu') change(c, 'inquiries', i, { status: 'arbeit' }, 'Anfrage beantwortet', { site_id: i.site_id });
    return { mailed, reason: mailed ? '' : warumNicht(i, s) };
  });
  on('POST', '/inquiries/:id/replies/:nr/send', async (c) => { // nachschicken, was beim ersten Mal nicht rausging
    const i = childOf(c, 'inquiries', c.p.id), s = siteOf(c, i.site_id), r = db.get('SELECT * FROM replies WHERE id=? AND inquiry_id=?', Number(c.p.nr) || 0, i.id) || fail(404, 'Nicht gefunden.');
    if (r.mailed) fail(409, 'Diese Antwort ist schon verschickt.');
    if (!limit('r:' + c.user.id, 60, 36e5)) fail(429, 'Zu viele Antworten in kurzer Zeit.');
    if (!(await antwortMail(c, i, s, r.text))) fail(400, { demo: 'Beispiele werden nicht verschickt.', 'keine-adresse': 'Es gibt keine E-Mail-Adresse.', 'kein-versand': 'Der E-Mail-Versand ist noch nicht eingerichtet.' }[warumNicht(i, s)] || 'Die E-Mail ging nicht raus. Versuch es später noch einmal.');
    db.update('replies', r.id, { mailed: 1 }); return {};
  });
  on('DELETE', '/inquiries/:id', (c) => { const i = childOf(c, 'inquiries', c.p.id); db.run('DELETE FROM inquiries WHERE id=?', i.id); return {}; });

  /* Änderungswünsche und Aufgaben */
  on('GET', '/wishes', (c) => { const [w, a] = scope(c); return db.all(`SELECT x.*, s.name site FROM wishes x JOIN sites s ON s.id=x.site_id WHERE ${w} ORDER BY x.status='erledigt', x.created DESC, x.id DESC LIMIT 200`, ...a); });
  on('POST', '/wishes', (c) => {
    const s = siteOf(c, c.body.site_id), image = str(c.body.image, 100);
    if (image && !db.get('SELECT id FROM uploads WHERE id=? AND customer_id=?', image.replace('/u/', ''), s.customer_id)) fail(400, 'Das Bild wurde nicht gefunden.');
    const id = db.insert('wishes', { site_id: s.id, text: str(c.body.text, 4000, 'Dein Wunsch'), image, created: now() });
    log(c, { site_id: s.id, label: 'Änderungswunsch gesendet' });
    alertUsers(db.all("SELECT * FROM users WHERE role='agency'"), 'Neuer Änderungswunsch', `Von ${s.name}`, '/app/#wuensche', c.base);
    return { id };
  });
  on('PATCH', '/wishes/:id', (c) => {
    agency(c); const x = childOf(c, 'wishes', c.p.id), p = {};
    if ('status' in c.body) { if (!['neu', 'arbeit', 'erledigt'].includes(c.body.status)) fail(400, 'Unbekannter Status.'); p.status = c.body.status; }
    if ('answer' in c.body) p.answer = str(c.body.answer, 2000);
    change(c, 'wishes', x, p, 'Änderungswunsch bearbeitet', { site_id: x.site_id });
    const fertig = p.status === 'erledigt' && x.status !== 'erledigt', antwort = p.answer && p.answer !== x.answer; // Der Kunde erfährt es, ohne nachsehen zu müssen
    if (fertig || antwort) alertUsers(db.all('SELECT * FROM users WHERE locked=0 AND customer_id=(SELECT customer_id FROM sites WHERE id=?)', x.site_id), fertig ? 'Dein Änderungswunsch ist erledigt' : 'Antwort auf deinen Änderungswunsch', `„${x.text.slice(0, 160)}“${antwort ? `\n\n${p.answer}` : ''}`, '/app/#wuensche', c.base);
    return {};
  });
  const MONATE = { monat: 1, quartal: 3, jahr: 12 };
  const aufgabe = (c, b, p = {}) => {
    if ('title' in b) p.title = str(b.title, 200, 'Aufgabe');
    if ('site_id' in b) p.site_id = b.site_id ? siteOf(c, b.site_id).id : null;
    if ('due' in b) { p.due = str(b.due, 10); if (p.due && !datumOk(p.due)) fail(400, 'Ungültiges Datum.'); }
    if ('wieder' in b) p.wieder = MONATE[b.wieder] ? b.wieder : '';
    if (p.wieder && 'due' in b && !p.due) fail(400, 'Eine wiederkehrende Aufgabe braucht ein Datum.');
    return p;
  };
  const taskOf = (c) => { agency(c); return db.get('SELECT * FROM tasks WHERE id=?', Number(c.p.id)) || fail(404, 'Nicht gefunden.'); };
  on('POST', '/tasks', (c) => { agency(c); return { id: db.insert('tasks', { ...aufgabe(c, { title: '', due: '', wieder: '', ...c.body }), created: now() }) }; });
  on('PATCH', '/tasks/:id', (c) => {
    const t = taskOf(c), p = aufgabe(c, c.body), ref = { site_id: t.site_id };
    if (c.body.done && t.wieder) { // Wiederkehrende Aufgaben springen auf den nächsten Termin
      let d = t.due || today(); const start = d; for (let i = 1; d <= today() || d === start; i++) d = plusMonate(start, i * MONATE[t.wieder]);
      change(c, 'tasks', t, { due: d }, `Aufgabe erledigt: ${t.title}`, ref); return { naechstes: d, due: t.due };
    }
    if ('done' in c.body) p.done = c.body.done ? 1 : 0;
    change(c, 'tasks', t, p, 'done' in p && p.done !== t.done ? `Aufgabe ${p.done ? 'erledigt' : 'wieder geöffnet'}: ${t.title}` : 'Aufgabe geändert', ref); return {};
  });
  on('DELETE', '/tasks/:id', (c) => { const t = taskOf(c); db.run('DELETE FROM tasks WHERE id=?', t.id); return {}; });

  /* Kunden */
  const cust = (id) => db.get('SELECT * FROM customers WHERE id=?', Number(id)) || fail(404, 'Nicht gefunden.');
  const custPatch = (b) => {
    const p = {}; if ('name' in b) p.name = str(b.name, 100, 'Name');
    for (const k of ['contact', 'phone', 'plan']) if (k in b) p[k] = str(b[k], 100);
    if ('email' in b) p.email = email(b.email); if ('notes' in b) p.notes = str(b.notes, 10000);
    if ('color' in b) p.color = color(b.color); if ('logo' in b) p.logo = imgUrl(b.logo); return p;
  };
  on('GET', '/customers', (c) => { agency(c); return db.all('SELECT c.*, (SELECT COUNT(*) FROM sites WHERE customer_id=c.id) sites, (SELECT COUNT(*) FROM users WHERE customer_id=c.id) logins FROM customers c ORDER BY name'); });
  on('POST', '/customers', (c) => { agency(c); const p = custPatch({ name: '', ...c.body }), id = db.insert('customers', { ...p, created: now() }); log(c, { customer_id: id, label: 'Kunde angelegt' }); return { id }; });
  on('GET', '/customers/:id', (c) => { agency(c); const k = cust(c.p.id); return { ...k, sites: db.all('SELECT * FROM sites WHERE customer_id=?', k.id).map((s) => siteView(c, s)), berichte: db.all('SELECT monat,gesendet FROM berichte WHERE customer_id=? ORDER BY monat DESC LIMIT 12', k.id), users: db.all('SELECT id,name,email FROM users WHERE customer_id=?', k.id), invites: db.all("SELECT email,expires FROM invites WHERE customer_id=? AND kind='invite' AND expires>?", k.id, Date.now()) }; });
  on('PATCH', '/customers/:id', (c) => {
    agency(c); const k = cust(c.p.id), p = custPatch(c.body);
    if ('bericht' in c.body) p.bericht = c.body.bericht ? k.bericht || today().slice(0, 7) : ''; // gemerkt wird der erste Monat, der verschickt wird
    change(c, 'customers', k, p, 'bericht' in p && Object.keys(p).length === 1 ? `Monatsbericht ${p.bericht ? 'eingeschaltet' : 'ausgeschaltet'}` : 'Kundendaten geändert', { customer_id: k.id }); return {};
  });
  /* Monatsbericht */
  on('GET', '/bericht', (c) => {
    const k = cust(c.who.role === 'agency' ? c.q.get('customer') : c.who.customer_id), m = c.q.get('monat') || (today().slice(8) < '08' ? vormonat() : today().slice(0, 7));
    if (!gueltig(m)) fail(400, 'Diesen Monat gibt es nicht.'); return bericht(db, k, m);
  });
  const empfaenger = (k) => { const u = db.all('SELECT email,prefs FROM users WHERE customer_id=? AND locked=0', k.id); return u.length ? u.filter((x) => JSON.parse(x.prefs).bericht !== false).map((x) => x.email) : k.email ? [k.email] : []; };
  async function berichtSenden(k, monat, base, notiz) {
    // Ein Link gehört nur hinein, wenn der Kunde einen Zugang hat und die App im Netz steht.
    const an = empfaenger(k), link = base.startsWith('https:') && db.get('SELECT 1 x FROM users WHERE customer_id=? AND locked=0', k.id) ? `${base}/app/#bericht/${monat}` : '';
    const m = berichtMail(bericht(db, k, monat), { agentur: agencyName(), link, notiz, esc }), von = agenturen()[0]?.email; let n = 0;
    for (const x of an) if (await note.mail(x, m.subject, m.text, von, m.html)) n++;
    if (n) db.run('INSERT OR REPLACE INTO berichte VALUES(?,?,?)', k.id, monat, now()); return { gesendet: n, an: an.length };
  }
  on('POST', '/customers/:id/bericht', async (c) => {
    agency(c); const k = cust(c.p.id), m = str(c.body.monat, 7); if (!gueltig(m)) fail(400, 'Diesen Monat gibt es nicht.');
    if (k.demo) fail(400, 'Beispielkunden bekommen keine E-Mails.'); if (!note.mailReady) fail(400, 'Richte zuerst den E-Mail-Versand ein, im Admin-Bereich unter „E-Mail“.');
    if (!limit('b:' + c.user.id, 60, 36e5)) fail(429, 'Zu viele Berichte in kurzer Zeit.');
    const r = await berichtSenden(k, m, c.base, str(c.body.notiz, 1000));
    if (!r.an) fail(400, 'Es gibt keine Adresse. Lade den Kunden ein oder trage seine E-Mail ein.'); if (!r.gesendet) fail(502, note.grund()); return r;
  });
  on('POST', '/customers/:id/invite', async (c) => {
    agency(c); const k = cust(c.p.id), to = email(c.body.email, true);
    if (!bereich()) fail(409, 'Der Kundenbereich ist noch zu. Gib ihn zuerst frei: Admin, Personen, Kundenbereich.');
    if (db.get('SELECT id FROM users WHERE email=?', to)) fail(409, 'Für diese E-Mail gibt es schon einen Zugang.');
    db.run("DELETE FROM invites WHERE kind='invite' AND customer_id=? AND email=?", k.id, to);
    const link = `${c.base}/app/#link/${invite({ kind: 'invite', email: to, customer_id: k.id, expires: Date.now() + 7 * DAY })}`;
    const mailed = !k.demo && await note.mail(to, `Dein Zugang zu deiner Website`, `Hallo,\n\n${agencyName()} hat dir einen Zugang eingerichtet. Damit kannst du Texte, Bilder, Preise und Öffnungszeiten deiner Website ändern und Anfragen lesen.\n\nHier startest du (7 Tage gültig):\n${link}`, c.user.email);
    return { mailed, link };
  });
  // DSGVO: Auskunft und Löschung
  const exportFor = (id) => {
    const k = cust(id), sites = db.all('SELECT * FROM sites WHERE customer_id=?', k.id);
    return { erstellt: now(), kunde: k, zugaenge: db.all('SELECT name,email,created,last_login FROM users WHERE customer_id=?', k.id), geraete: db.all('SELECT u.email,s.geraet,s.created FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.customer_id=? AND s.mfa=1', k.id), anmeldungen: db.all('SELECT u.email,p.text,p.n,p.created FROM protokoll p JOIN users u ON u.id=p.user_id WHERE u.customer_id=? ORDER BY p.created', k.id), websites: sites.map((s) => ({ ...s, fields: JSON.parse(s.fields), draft: s.draft && JSON.parse(s.draft), anfragen: db.all('SELECT * FROM inquiries WHERE site_id=?', s.id).map(inqView), wuensche: db.all('SELECT * FROM wishes WHERE site_id=?', s.id), besuche: db.all('SELECT day,views,visitors FROM visits WHERE site_id=?', s.id), quellen: db.all('SELECT day,art,wert,n FROM quellen WHERE site_id=?', s.id), verlauf: db.all('SELECT author,label,before,after,created FROM history WHERE site_id=?', s.id) })),
      bilder: db.all('SELECT id,mime,data,created FROM uploads WHERE customer_id=?', k.id).map((u) => ({ ...u, data: Buffer.from(u.data).toString('base64') })), verlauf: db.all('SELECT author,label,before,after,created FROM history WHERE customer_id=?', k.id) };
  };
  on('GET', '/export', (c) => {
    const id = c.who.role === 'agency' ? Number(c.q.get('customer')) : c.who.customer_id, e = exportFor(id);
    if (c.who.role !== 'agency') { delete e.kunde.notes; delete e.verlauf; for (const s of e.websites) { delete s.key; s.verlauf = s.verlauf.filter((h) => h.before); } }
    c.res.setHeader('content-disposition', 'attachment; filename="datenexport.json"'); return e;
  });
  on('DELETE', '/customers/:id', (c) => {
    agency(c); const k = cust(c.p.id); if (c.body.confirm !== k.name) fail(400, 'Zur Sicherheit bitte den Namen genau eintippen.');
    db.tx(() => {
      const mails = [k.email, ...db.all('SELECT email FROM users WHERE customer_id=?', k.id).map((u) => u.email), ...db.all('SELECT i.email FROM inquiries i JOIN sites s ON s.id=i.site_id WHERE s.customer_id=?', k.id).map((i) => i.email)];
      for (const m of mails) if (m) db.run('DELETE FROM outbox WHERE recipient=?', m);
      db.run('DELETE FROM customers WHERE id=?', k.id);
    });
    return {};
  });

  /* Bilder und Push */
  on('POST', '/uploads', (c) => {
    const type = sec.imageType(c.raw); if (!type) fail(400, 'Bitte ein Bild als JPG, PNG oder WebP wählen.');
    if (!limit('u:' + c.user.id, 100, 36e5)) fail(429, 'Zu viele Bilder in kurzer Zeit.');
    let cid = c.who.customer_id;
    if (c.who.role === 'agency') cid = c.q.get('site') ? siteOf(c, c.q.get('site')).customer_id : c.q.get('customer') ? cust(c.q.get('customer')).id : null;
    const id = sec.token(18); db.insert('uploads', { id, customer_id: cid, public: c.q.get('public') === '1' ? 1 : 0, mime: type, data: c.raw, created: now() });
    return { url: '/u/' + id };
  });
  on('POST', '/push', (c) => { if (!note.validSub(c.body)) fail(400, 'Dieses Gerät wird leider nicht unterstützt.'); db.run('INSERT OR REPLACE INTO push VALUES(?,?,?)', c.body.endpoint, c.user.id, JSON.stringify({ endpoint: c.body.endpoint, keys: { p256dh: String(c.body.keys.p256dh), auth: String(c.body.keys.auth) } })); return {}; });
  on('DELETE', '/push', (c) => { db.run('DELETE FROM push WHERE endpoint=? AND user_id=?', str(c.body.endpoint, 1000), c.user.id); return {}; });
  async function alertUsers(users, title, body, url, base) {
    note.push(users.map((u) => u.id), { title, body, url }).catch(() => {});
    for (const u of users) if (JSON.parse(u.prefs).mails !== false) await note.mail(u.email, title, `${body}\n\nHier ansehen: ${base}${url}`);
  }

  const verwaltung = adminRoutes({ on, db, env, dir, secret, note, limit, fail, str, email, imgUrl, webUrl, invite, agencyName, sicherung, testLokal, update, version: VERSION, merke });

  /* ---------- Öffentlich: Verbindung der Kunden-Websites ---------- */
  function publicSite(c, key) {
    const s = db.get('SELECT * FROM sites WHERE key=?', str(key, 60)); if (!s) fail(404, 'Unbekannte Website.');
    const o = host(c.req.headers.origin || c.req.headers.referer || ''), want = s.own ? host(c.base) : host(s.url);
    if (s.demo) auth(c); // Beispiele nehmen nur Signale der Übungs-Website an, und nur von der Agentur selbst
    if (!o || o !== (s.demo && istUebung(c, s) ? host(c.base) : want) || (s.demo && !istUebung(c, s))) fail(403, 'Diese Adresse passt nicht zur Website.');
    if (c.req.headers.origin) { c.res.setHeader('access-control-allow-origin', c.req.headers.origin); c.res.setHeader('vary', 'origin'); }
    return s;
  }
  const NAMEN = [[/(^|\.)google\./, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'], [/(^|\.)ecosia\.org$/, 'Ecosia'], [/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)facebook\.com$/, 'Facebook'], [/(^|\.)tiktok\.com$/, 'TikTok'], [/(^|\.)youtube\.com$/, 'YouTube'], [/(^|\.)linkedin\.com$/, 'LinkedIn'], [/(^|\.)pinterest\./, 'Pinterest'], [/^t\.co$|(^|\.)x\.com$/, 'X'], [/(^|\.)(chatgpt|openai)\.com$/, 'ChatGPT']];
  function herkunft(c, s, day, neu) { // nur Tagessummen, ohne Verbindung zu einer Person
    const plus = (art, wert) => {
      if (!db.get('SELECT 1 x FROM quellen WHERE site_id=? AND day=? AND art=? AND wert=?', s.id, day, art, wert) && db.get('SELECT COUNT(*) n FROM quellen WHERE site_id=? AND day=? AND art=?', s.id, day, art).n >= 60) wert = 'Andere';
      db.run('INSERT INTO quellen VALUES(?,?,?,?,1) ON CONFLICT(site_id,day,art,wert) DO UPDATE SET n=n+1', s.id, day, art, wert);
    };
    let p = str(c.body.path, 300).split(/[?#]/)[0]; try { p = decodeURI(p); } catch {} p = p.replace(/\/index\.html?$/, '/').replace(/(.)\/$/, '$1').slice(0, 120);
    if (/^\/[^\s<>"]*$/.test(p)) plus('seite', p);
    if (!neu) return;
    const h = host(str(c.body.ref, 500)), eigen = s.own ? host(c.base) : host(s.url); // eigene Seiten zählen nicht als Herkunft
    plus('her', !h || h === eigen ? 'Direkt aufgerufen' : NAMEN.find(([r]) => r.test(h))?.[1] || h.slice(0, 80));
    plus('geraet', /Mobi|Android|iPhone|iPad/i.test(c.req.headers['user-agent'] || '') ? 'Handy' : 'Computer');
  }
  on('GET', '/health', () => { db.get('SELECT 1 x'); return { ok: true }; }, 'open');
  on('POST', '/public/visit', (c) => {
    const s = publicSite(c, c.body.key); if (!limit('v:' + c.ip, 120, 6e4)) return {};
    if (isBot(c)) return {};
    touch(c, s);
    const day = today();
    const isNew = db.run('INSERT OR IGNORE INTO seen VALUES(?,?)', day, visitorHash(c, s)).changes;
    db.run('INSERT INTO visits VALUES(?,?,1,?) ON CONFLICT(site_id,day) DO UPDATE SET views=views+1, visitors=visitors+excluded.visitors', s.id, day, Number(isNew));
    herkunft(c, s, day, isNew);
    const p = { last_seen: Date.now() };
    if (!s.last_seen) p.check_ok = 1;
    if (s.scan_until > Date.now() && Array.isArray(c.body.found)) {
      const f = JSON.parse(s.fields), have = new Set(f.map((x) => x.key));
      for (const x of c.body.found.slice(0, 200)) { const key = str(x?.key, 80); if (!/^[\w.-]+$/.test(key) || key === '__proto__' || have.has(key) || f.length >= 300) continue; have.add(key); const group = ['text', 'bild', 'preis', 'zeiten'].includes(x.group) ? x.group : 'text'; let value = ''; try { value = cleanVal({ group }, x.value); } catch {} f.push({ key, group, label: str(x.label, 80) || key, value }); }
      p.fields = JSON.stringify(f);
    }
    db.update('sites', s.id, p); return {};
  }, 'open');
  on('POST', '/public/live', (c) => { const s = publicSite(c, c.body.key); if (!isBot(c) && limit('o:' + c.ip, 120, 6e4)) touch(c, s); return {}; }, 'open');
  on('GET', '/public/content', (c) => {
    const s = publicSite(c, c.q.get('key')), out = Object.fromEntries(JSON.parse(s.fields).map((f) => [f.key, f.value]));
    const [id, exp, sig] = (c.q.get('vorschau') || '').split('.');
    if (sig && Number(id) === s.id && Number(exp) > Date.now() && sec.same(sig, sec.sign('vorschau' + id + '.' + exp, secret))) Object.assign(out, JSON.parse(s.draft || '{}'));
    for (const k in out) if (/^\/(u|img)\//.test(out[k])) out[k] = c.base + out[k];
    return out;
  }, 'open');
  on('POST', '/public/inquiry', (c) => {
    const s = publicSite(c, c.body.key);
    if (str(c.body.website)) return { ok: true }; // Falle für Spam-Programme
    if (!limit('i:' + c.ip, 6, 6e5) || !limit('is:' + s.id, 100, 36e5)) fail(429, 'Das waren viele Anfragen auf einmal. Bitte versuch es in ein paar Minuten noch einmal.');
    const mail = email(c.body.email), phone = str(c.body.phone, 60); if (!mail && !phone) fail(400, 'Bitte gib eine E-Mail oder Telefonnummer an.');
    const extra = {}; for (const [k, v] of Object.entries(c.body.extra || {}).slice(0, 12)) extra[str(k, 40)] = str(String(v), 300);
    const id = db.insert('inquiries', { site_id: s.id, name: str(c.body.name, 120, 'Name'), email: mail, phone, message: str(c.body.message, 5000), extra: JSON.stringify(extra), created: now() });
    alertUsers(db.all("SELECT * FROM users WHERE role='agency' OR (customer_id IS NOT NULL AND customer_id=?)", s.customer_id), 'Neue Anfrage', `Über ${s.name}`, '/app/#anfragen/' + id, c.base);
    return { ok: true };
  }, 'open');

  /* ---------- Server ---------- */
  const readBody = (req, max) => new Promise((ok, no) => { const b = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > max) { no(new Fail(413, 'Die Datei ist zu groß (höchstens 5 MB).')); req.removeAllListeners('data'); req.resume(); } else b.push(d); }).on('end', () => ok(Buffer.concat(b))).on('error', no); });
  const CSP = "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

  const pakete = new Map();
  function senden(c, data, h, code = 200) { // Text wird komprimiert ausgeliefert, das Ergebnis bleibt im Arbeitsspeicher
    const w = /\bbr\b/.test(c.req.headers['accept-encoding'] || '') ? 'br' : /\bgzip\b/.test(c.req.headers['accept-encoding'] || '') ? 'gzip' : '';
    if (/^(text|application)\//.test(h['content-type'])) h.vary = 'accept-encoding';
    if (w && h.vary && data.length > 900) {
      const k = w + sec.sha(data); let z = pakete.get(k);
      if (!z) { z = w === 'br' ? brotliCompressSync(data, { params: { [Z.BROTLI_PARAM_QUALITY]: 6 } }) : gzipSync(data); if (pakete.size > 120) pakete.clear(); pakete.set(k, z); }
      data = z; h['content-encoding'] = w;
    }
    c.res.writeHead(code, { ...h, 'content-length': data.length }); c.res.end(c.req.method === 'HEAD' ? undefined : data);
  }
  const istAgentur = (c) => !!c.session?.mfa && c.user.role === 'agency' && !c.viewing;
  const seite = (c, text) => einsetzen(text.replaceAll('[NAME]', esc(agencyName())), { ...angaben(db), name: agencyName(), url: c.base, werke: JSON.parse(db.setting('werke') || '[]'), bereich: bereich(), agentur: istAgentur(c) }, esc);
  const nichtDa = (c) => { // darf selbst nie scheitern, sonst bekäme die Anfrage gar keine Antwort
    let t; try { t = seite(c, readFileSync(join(ROOT, 'website', '404.html'), 'utf8')); } catch (e) { console.error(e); t = '<!doctype html><html lang="de"><title>404</title><p>Diese Seite gibt es nicht.</p><a href="/">Zur Startseite</a>'; }
    senden(c, Buffer.from(t), { 'content-type': MIME['.html'], 'cache-control': 'no-cache' }, 404);
  };
  function staticFile(c) {
    let p; try { p = decodeURIComponent(c.url.pathname); } catch { fail(400, 'Ungültige Adresse.'); }
    if (p === '/robots.txt') return senden(c, Buffer.from(`User-agent: *\nDisallow: /api/\nSitemap: ${c.base}/sitemap.xml\n`), { 'content-type': MIME['.txt'] });
    if (p === '/sitemap.xml') return senden(c, Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(c.base)}/</loc></url></urlset>`), { 'content-type': 'application/xml; charset=utf-8' });
    if (p.startsWith('/u/')) {
      const u = db.get('SELECT * FROM uploads WHERE id=?', p.slice(3)); auth(c);
      if (!u || (!u.public && !(c.session?.mfa && (c.who.role === 'agency' || c.who.customer_id === u.customer_id)))) fail(404, 'Nicht gefunden.');
      c.res.writeHead(200, { 'content-type': u.mime, 'cache-control': u.public ? 'public, max-age=31536000, immutable' : 'private, no-store', 'cross-origin-resource-policy': u.public ? 'cross-origin' : 'same-origin' }); return c.res.end(u.data);
    }
    if (p === '/app') { c.res.writeHead(302, { location: '/app/' }); return c.res.end(); }
    const base = p.startsWith('/app/') ? join(ROOT, 'app') : join(ROOT, 'website');
    let rel = p.startsWith('/app/') ? p.slice(5) : p.slice(1); if (!rel || rel.endsWith('/')) rel += 'index.html'; if (!extname(rel)) rel += '.html';
    const file = normalize(join(base, rel));
    if (!file.startsWith(base + sep) || !MIME[extname(file)] || !existsSync(file) || !statSync(file).isFile() || rel === '404.html') fail(404, 'Diese Seite gibt es nicht.');
    if (p === '/app/admin.js') /* auch der Code der Verwaltung geht nur an die Agentur */ { auth(c); if (!(c.session?.mfa && c.user.role === 'agency')) fail(404, 'Diese Seite gibt es nicht.'); }
    if (p === '/app/manifest.webmanifest') { auth(c); if (bereich() !== 'app' && !(c.session?.mfa && c.user.role === 'agency')) fail(404, 'Diese Seite gibt es nicht.'); } // ohne Freigabe lässt sich die App nicht installieren
    if (p === '/') auth(c); // die Agentur sieht auf ihrer Website, was noch fehlt
    const ueben = rel === 'uebung.html' && base.endsWith('website') && (auth(c), db.all('SELECT * FROM sites WHERE demo=1').find((s) => istUebung(c, s))); if (rel === 'uebung.html' && !ueben) fail(404, 'Diese Seite gibt es nicht.');
    const ext = extname(file), long = /^\/(vendor|img)\//.test(p); let data = readFileSync(file);
    if (ext === '.webmanifest') data = Buffer.from(data.toString().replaceAll('[NAME]', JSON.stringify(agencyName()).slice(1, -1)));
    if (ext === '.html') data = Buffer.from(p.startsWith('/app/') ? data.toString().replaceAll('[NAME]', esc(agencyName())) : seite(c, data.toString()));
    if (ueben) data = Buffer.from(data.toString().replaceAll('[BASIS]', esc(c.base)).replaceAll('[SCHLUESSEL]', esc(ueben.key)).replaceAll('[NUMMER]', ueben.id));
    const tag = `"${sec.sha(data).slice(0, 20)}"`, h = { 'content-type': MIME[ext], etag: tag, 'cache-control': p === '/app/admin.js' || p === '/app/manifest.webmanifest' || ueben || istAgentur(c) && ext === '.html' ? 'private, no-store' : long && !testLokal ? 'public, max-age=604800' : 'no-cache' };
    if (p === '/c.js') h['cross-origin-resource-policy'] = 'cross-origin';
    if (c.req.headers['if-none-match'] === tag) { c.res.writeHead(304, h); return c.res.end(); }
    senden(c, data, h);
  }

  const server = http.createServer(async (req, res) => {
    const proxy = env.TRUST_PROXY === '1', last = (h) => String(req.headers[h] || '').split(',').pop().trim();
    const c = { req, res, ip: (proxy && last('x-forwarded-for')) || req.socket.remoteAddress, base: env.PUBLIC_URL?.replace(/\/$/, '') || `${(proxy && last('x-forwarded-proto')) || 'http'}://${req.headers.host}` };
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'strict-origin-when-cross-origin'); res.setHeader('content-security-policy', CSP); res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    if (c.base.startsWith('https')) res.setHeader('strict-transport-security', 'max-age=31536000');
    const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(c.session?.mfa && { 'x-version': VERSION }) }); res.end(JSON.stringify(o)); };
    try {
      c.url = new URL(req.url, 'http://x'); c.q = c.url.searchParams;
      if (!c.url.pathname.startsWith('/api/')) { if (!['GET', 'HEAD'].includes(req.method)) fail(405, 'Nicht erlaubt.'); return staticFile(c); }
      let hit; for (const r of R) { const m = r[0] === req.method && r[1].exec(c.url.pathname); if (m) { hit = r; c.p = m.groups || {}; break; } }
      if (!hit) fail(404, 'Nicht gefunden.');
      const [, , fn, access] = hit, write = req.method !== 'GET';
      if (access !== 'open') {
        if (write && host(req.headers.origin || '') !== host(c.base)) fail(403, 'Anfrage von fremder Adresse abgelehnt.');
        if (write && access === 'public' && !limit('a:' + c.ip, 40, 9e5)) fail(429, 'Zu viele Versuche. Bitte warte etwas.');
        auth(c);
        if (access !== 'public' && !c.session) fail(401, 'Bitte melde dich an.');
        if (['user', 'any', 'admin'].includes(access) && !c.session.mfa) fail(401, 'Bitte schließe die Anmeldung ab.');
        if (access === 'admin' && c.who.role !== 'agency') fail(404, 'Nicht gefunden.');
        if (write && access === 'user' && c.viewing) fail(403, 'Du siehst dir die Kundenansicht nur an. Änderungen sind hier aus.');
      }
      if (write) {
        const up = c.url.pathname === '/api/uploads'; c.raw = await readBody(req, up ? 5e6 : 3e5);
        if (!up) { try { c.body = c.raw.length ? JSON.parse(c.raw) : {}; } catch { fail(400, 'Ungültige Anfrage.'); } if (!c.body || typeof c.body !== 'object' || Array.isArray(c.body)) fail(400, 'Ungültige Anfrage.'); }
      }
      const r = await fn(c); if (!res.headersSent) json(200, r);
    } catch (e) {
      if (res.headersSent) return res.end();
      if (!(e instanceof Fail)) console.error(e);
      const code = e.code >= 400 && e instanceof Fail ? e.code : 500, msg = code === 500 ? 'Da ist etwas schiefgelaufen. Bitte versuch es noch einmal.' : e.message;
      if (req.url.startsWith('/api/')) json(code, { error: msg }); else if (code === 404 && c.url) nichtDa(c); else { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><html lang="de"><meta name="viewport" content="width=device-width"><title>${code}</title><body style="background:#0b0d12;color:#fff;font:18px system-ui;display:grid;place-content:center;height:90vh;text-align:center"><p>${esc(msg)}</p><a style="color:inherit" href="/">Zur Startseite</a>`); }
    }
  });

  /* ---------- Regelmäßig: Erreichbarkeit prüfen, Berichte senden, Altes löschen ---------- */
  const agenturen = () => db.all("SELECT * FROM users WHERE role='agency'"), basis = env.PUBLIC_URL?.replace(/\/$/, '') || '';
  async function websitesPruefen() {
    const L = db.all("SELECT * FROM sites WHERE demo=0 AND own=0 AND url<>'' AND last_seen IS NOT NULL"), E = new Map();
    for (let i = 0; i < L.length; i += 8) await Promise.all(L.slice(i, i + 8).map(async (s) => E.set(s.id, await netz.erreichbar(s.url).catch(() => false))));
    if ([...E.values()].includes(false) && !(await netz.internetDa())) return; // hier ist das Netz weg, nicht die Website
    for (const { id } of L) {
      const s = db.get('SELECT * FROM sites WHERE id=?', id), ok = E.get(id); if (!s || ok === null) continue;
      const fails = ok ? 0 : s.fails + 1, link = `/app/#websites/${s.id}`; db.update('sites', s.id, { fails, ...(ok ? { check_ok: 1 } : fails >= 2 ? { check_ok: 0 } : {}) });
      db.run('INSERT INTO messungen VALUES(?,?,1,?) ON CONFLICT(site_id,day) DO UPDATE SET n=n+1, ok=ok+excluded.ok', s.id, today(), ok ? 1 : 0);
      if (fails === 2) await alertUsers(agenturen(), 'Website nicht erreichbar', s.name, link, basis);
      if (ok && s.check_ok === 0) await alertUsers(agenturen(), 'Website ist wieder erreichbar', s.name, link, basis);
      if (!ok || !s.url.startsWith('https:') || !limit('z:' + s.id, 1, DAY)) continue;
      const u = new URL(s.url), z = await netz.zertifikat(u.hostname, Number(u.port) || 443).catch(() => null); if (!z) continue;
      db.update('sites', s.id, { cert_until: z.bis, cert_knapp: z.knapp ? 1 : 0 });
      if (z.knapp && !s.cert_knapp) await alertUsers(agenturen(), 'Zertifikat läuft bald ab', `${s.name}: gültig bis ${new Date(z.bis).toLocaleDateString('de-DE')}. Danach warnen Browser vor der Website.`, link, basis);
    }
  }
  async function berichteSenden() { // für den abgelaufenen Monat, in der ersten Woche
    if (!note.mailReady || !basis.startsWith('https:') || today().slice(8) > '07') return; const m = vormonat();
    for (const k of db.all("SELECT * FROM customers WHERE demo=0 AND bericht<>'' AND bericht<=? AND id NOT IN (SELECT customer_id FROM berichte WHERE monat=?) AND id IN (SELECT customer_id FROM sites WHERE last_seen IS NOT NULL)", m, m))
      if (limit('ba:' + k.id, 1, 6 * 36e5)) await berichtSenden(k, m, basis);
  }
  function aufraeumen() {
    db.run('DELETE FROM sessions WHERE expires<?', Date.now()); db.run('DELETE FROM invites WHERE expires<?', Date.now());
    db.run('DELETE FROM outbox WHERE created<?', new Date(Date.now() - 30 * DAY).toISOString()); db.run('DELETE FROM protokoll WHERE created<?', new Date(Date.now() - 90 * DAY).toISOString());
    const n = Number(angaben(db).monate); // Löschfrist aus der Datenschutzerklärung, gilt für Anfragen über die eigene Website
    if (n) db.run('DELETE FROM inquiries WHERE created<? AND site_id IN (SELECT id FROM sites WHERE own=1)', plusMonate(today(), -n));
  }
  let laeuft = false;
  async function checks() {
    if (laeuft) return; laeuft = true;
    try { for (const f of [aufraeumen, () => sicherung.taeglich(), websitesPruefen, berichteSenden]) try { await f(); } catch (e) { if (db.offen()) console.error('Prüfung fehlgeschlagen:', e.message); } } finally { laeuft = false; }
  }
  const bald = setTimeout(checks, 20000); bald.unref();
  const timer = setInterval(checks, 10 * 6e4); timer.unref();
  return { server, db, setupCode, rettung, checks, kopieVorUpdate: sicherung.vorUpdate, close: () => { clearTimeout(bald); clearInterval(timer); server.close(); db.close(); } };
}
