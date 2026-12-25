import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, writeFileSync, readdirSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/app.js';
import { totpAt } from '../server/security.js';

const PW = 'ein-langes-passwort', dir = mkdtempSync(join(tmpdir(), 'agt-')), dir2 = mkdtempSync(join(tmpdir(), 'agt-'));
let app, base, ag, ku, kunde, geheim, codes;
const start = async (d, env = {}) => { const a = createApp({ env: { SETUP_CODE: 'c', ...env }, dir: d }); await new Promise((r) => a.server.listen(0, r)); return [a, 'http://localhost:' + a.server.address().port]; };
const zu = (a) => { a.server.closeAllConnections(); a.close(); };
function client(b = () => base) {
  let cookie = '';
  return async (m, p, body) => {
    const r = await fetch(b() + p, { method: m, redirect: 'manual', headers: { cookie, ...(m !== 'GET' && { origin: b() }) }, body: body && JSON.stringify(body) });
    const s = r.headers.getSetCookie().find((x) => x.startsWith('sid=')); if (s) cookie = s.split(';')[0];
    const raw = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(raw); } catch { j = raw.toString(); } return { s: r.status, j, raw, h: r.headers };
  };
}
const ADMIN = [['POST', '/update', {}], ['GET', '/status'], ['GET', '/verlauf'], ['GET', '/users/1'], ['DELETE', '/users/1/geraete/1', {}], ['DELETE', '/invites/1', {}], ['PATCH', '/angaben', { name: 'x' }], ['PATCH', '/haken', { geprueft: 1 }], ['PUT', '/werke', { werke: [] }], ['PUT', '/bereich', { bereich: 'app' }], ['PUT', '/mail', {}], ['DELETE', '/mail', {}], ['POST', '/mail/test', {}], ['PATCH', '/users/1', { locked: 1 }], ['POST', '/users/1/logout', {}], ['POST', '/users/1/reset', {}], ['DELETE', '/users/1', {}], ['POST', '/ersatzcodes', { password: PW }], ['POST', '/sicherung', { password: PW }]];
before(async () => {
  [app, base] = await start(dir); ag = client(); ku = client();
  await ag('POST', '/api/setup', { code: 'c', email: 'chef@example.com', name: 'Chef', password: PW, agency: 'Studio' });
  geheim = (await ag('POST', '/api/2fa/start', {})).j.secret; codes = (await ag('POST', '/api/2fa/confirm', { code: totpAt(geheim, Math.floor(Date.now() / 30000)) })).j.codes;
  await ag('PUT', '/api/admin/bereich', { bereich: 'browser' }); kunde = (await ag('POST', '/api/customers', { name: 'Kunde' })).j.id;
  const l = (await ag('POST', `/api/customers/${kunde}/invite`, { email: 'k@example.com' })).j.link.split('/').pop(); await ku('POST', '/api/link/' + l, { name: 'K', password: PW });
});
after(() => { zu(app); for (const d of [dir, dir2]) rmSync(d, { recursive: true, force: true }); });

test('Der Admin-Bereich ist für alle anderen nicht vorhanden', async () => {
  const src = readFileSync(new URL('../server/admin.js', import.meta.url), 'utf8'); assert.equal(src.match(/^ {2}admin\('/gm).length, ADMIN.length, 'Diese Liste deckt jede Route ab');
  for (const [m, p, b] of ADMIN) { assert.equal((await ku(m, '/api/admin' + p, b)).s, 404, 'Kunde ' + m + p); assert.equal((await client()(m, '/api/admin' + p, b)).s, 401, 'Fremder ' + m + p); }
  assert.equal((await ku('GET', '/app/admin.js')).s, 404); assert.equal((await client()('GET', '/app/admin.js')).s, 404);
  assert.equal((await ku('GET', '/api/me')).j.role, 'customer'); assert.equal((await ku('GET', '/api/overview')).j.start, undefined);
  const r = await ag('GET', '/app/admin.js'); assert.equal(r.s, 200); assert.match(r.h.get('cache-control'), /no-store/);
  assert.equal((await ag('GET', '/api/me')).j.role, 'agency'); assert.equal((await ag('GET', '/api/admin/status')).s, 200);
  await ag('POST', '/api/view-as', { customer_id: kunde }); assert.equal((await ag('GET', '/api/admin/status')).s, 404, 'In der Kundenansicht ist er zu'); await ag('POST', '/api/view-as', {});
});
test('Halbe Anmeldung ohne zweiten Faktor reicht nicht', async () => {
  const x = client(); assert.equal((await x('POST', '/api/login', { email: 'chef@example.com', password: PW })).j.next, '2fa');
  assert.equal((await x('GET', '/api/admin/status')).s, 401); assert.equal((await x('GET', '/app/admin.js')).s, 404);
});
test('Angaben füllen Preise, Impressum und Datenschutz', async () => {
  const auf = async (p) => (await client()('GET', p)).j;
  assert.match(await auf('/impressum'), /\[PLZ und Ort\]/); const vor = await auf('/'); for (const x of ['349', '649', '999', '299']) assert.ok(vor.includes(`${x} €`), x); assert.ok(!vor.includes('[PREIS]')); await ag('PATCH', '/api/admin/angaben', { preis_shop: '' }); assert.match(await auf('/'), /\[PREIS\]/); assert.match(await auf('/impressum'), /enthält Platzhalter/);
  assert.equal((await ag('PATCH', '/api/admin/angaben', { mail: 'keine' })).s, 400);
  const a = { preis_start: '900', preis_business: '1.900', preis_shop: '3.900', preis_betreuung: '99', person: 'Lo <b>Muster</b>', strasse: 'Weg 1', ort: '12345 Ort', telefon: '000', mail: 'chef@example.com', hosting: 'Anbieter, Ort', maildienst: 'Post, Ort', monate: '6' };
  assert.equal((await ag('PATCH', '/api/admin/angaben', { monate: '99' })).s, 400);
  assert.equal((await ag('PATCH', '/api/admin/angaben', a)).s, 200);
  for (const p of ['/', '/impressum', '/datenschutz']) assert.ok(!/data-a=|enthält Platzhalter|ergänze die Platzhalter/.test(await auf(p)), p);
  const i = await auf('/impressum'); assert.ok(i.includes('12345 Ort') && !i.includes('<b>Muster') && !i.includes('Umsatzsteuer-Identifikationsnummer'));
  assert.match(await auf('/datenschutz'), /6 Monaten/); assert.ok(!(await auf('/')).includes('Umsatzsteuer.')); await ag('PATCH', '/api/admin/angaben', { steuer: 'klein' }); assert.match(await auf('/'), /§ 19 UStG/);
  await ag('PATCH', '/api/admin/angaben', { ust: 'DE000' }); assert.match(await auf('/impressum'), /DE000/);
  const p = Object.fromEntries((await ag('GET', '/api/admin/status')).j.punkte.map((x) => [x.k, x.ok])); assert.deepEqual([p.name, p.preise, p.recht, p.faktor, p.mail, p.online], [true, true, true, true, false, false]);
});
test('E-Mail-Versand einrichten, testen, Passwort bleibt geheim', async () => {
  const mails = [], srv = net.createServer((s) => { let d = false, m = ''; s.write('220 x\r\n'); s.on('error', () => {}); s.on('data', (b) => { const t = b.toString(); if (d) { m += t; if (/\r\n\.\r\n$/.test(t)) { d = false; mails.push(m); s.write('250 ok\r\n'); } return; } for (const l of t.split('\r\n').filter(Boolean)) { if (/^EHLO/i.test(l)) s.write('250-x\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/i.test(l)) s.write(Buffer.from(l.split(' ')[2], 'base64').toString().endsWith('richtig') ? '235 ok\r\n' : '535 nein\r\n'); else if (/^DATA/i.test(l)) { d = true; s.write('354 go\r\n'); } else s.write('250 ok\r\n'); } }); });
  await new Promise((r) => srv.listen(0, r)); const v = { host: '127.0.0.1', port: srv.address().port, user: 'chef', from: 'chef@example.com' };
  assert.equal((await ag('POST', '/api/admin/mail/test', {})).s, 400); assert.equal((await ag('PUT', '/api/admin/mail', v)).s, 400, 'ohne Passwort');
  await ag('PUT', '/api/admin/mail', { ...v, pass: 'falsch' }); const f = await ag('POST', '/api/admin/mail/test', {}); assert.equal(f.s, 502); assert.match(f.j.error, /Passwort/);
  await ag('PUT', '/api/admin/mail', { ...v, pass: 'ganz-richtig' }); assert.equal((await ag('POST', '/api/admin/mail/test', {})).s, 200); assert.match(mails[0], /From: Studio <chef@example.com>/);
  assert.equal((await ag('PUT', '/api/admin/mail', v)).s, 200, 'gleicher Server: Passwort bleibt'); assert.equal((await ag('PUT', '/api/admin/mail', { ...v, host: 'boese.example' })).s, 400, 'anderer Server: Passwort neu');
  assert.ok(!JSON.stringify((await ag('GET', '/api/admin/status')).j).includes('ganz-richtig')); assert.ok(!app.db.setting('smtp').includes('richtig'));
  assert.equal((await ag('GET', '/api/me')).j.mailReady, true); srv.close(); await ag('DELETE', '/api/admin/mail', {}); assert.equal((await ag('GET', '/api/me')).j.mailReady, false);
});
test('Zugang sperren, Passwort-Link, abmelden, löschen', async () => {
  const st = async () => (await ag('GET', '/api/admin/status')).j.zugaenge, u = (await st()).find((x) => x.role === 'customer'), ich = (await st()).find((x) => x.ich); assert.ok(u.last_login && u.geraete === 1 && !('pw' in u));
  const l1 = (await ag('POST', `/api/admin/users/${u.id}/reset`, {})).j.link.split('/').pop();
  assert.equal((await ag('PATCH', `/api/admin/users/${u.id}`, { locked: true })).s, 200); assert.equal((await ku('GET', '/api/overview')).s, 401);
  assert.equal((await client()('POST', '/api/login', { email: u.email, password: PW })).s, 403); assert.equal((await client()('POST', '/api/link/' + l1, { password: PW })).s, 403, 'Link umgeht die Sperre nicht');
  await ag('PATCH', `/api/admin/users/${u.id}`, { locked: false }); assert.equal((await ku('POST', '/api/login', { email: u.email, password: PW })).j.next, 'app');
  assert.equal((await ag('POST', `/api/admin/users/${u.id}/logout`, {})).s, 200); assert.equal((await ku('GET', '/api/overview')).s, 401);
  for (const [m, p] of [['PATCH', ''], ['DELETE', ''], ['POST', '/reset']]) assert.equal((await ag(m, `/api/admin/users/${ich.id}${p}`, { locked: true })).s, 400, 'du kannst dich nicht selbst aussperren');
  assert.equal((await ag('POST', `/api/admin/users/${ich.id}/logout`, {})).s, 200); assert.equal((await ag('GET', '/api/admin/status')).s, 200, 'dieses Gerät bleibt angemeldet');
  assert.equal((await ag('POST', '/api/admin/ersatzcodes', { password: 'falsch' })).s, 400); codes = (await ag('POST', '/api/admin/ersatzcodes', { password: PW })).j.codes; assert.equal(codes.length, 8);
  assert.equal((await ag('DELETE', `/api/admin/users/${u.id}`, {})).s, 200); assert.equal((await st()).length, 1);
});
test('Sicherung laden und auf einem anderen Server einspielen', async () => {
  assert.equal((await ag('POST', '/api/admin/sicherung', { password: 'falsch' })).s, 400);
  await ag('PUT', '/api/admin/mail', { host: 'mail.example.com', port: 465, user: 'chef', from: 'chef@example.com', pass: 'geheim-1' });
  const r = await ag('POST', '/api/admin/sicherung', { password: PW }); assert.equal(r.s, 200); assert.equal(r.raw.subarray(0, 15).toString(), 'SQLite format 3'); assert.equal(app.db.setting('schluessel_kopie'), undefined);
  writeFileSync(join(dir2, 'einspielen.db'), r.raw); const [b, u] = await start(dir2, { APP_SECRET: 'ganz-anderer-schluessel' }), x = client(() => u);
  assert.equal(b.setupCode, null); assert.equal((await x('POST', '/api/login', { email: 'chef@example.com', password: PW })).j.next, '2fa');
  assert.equal((await x('POST', '/api/login/2fa', { code: totpAt(geheim, Math.floor(Date.now() / 30000) + 1) })).s, 200, 'Zwei-Faktor passt weiter');
  assert.equal((await x('GET', '/api/customers')).j[0].name, 'Kunde'); assert.equal((await x('GET', '/api/admin/status')).j.mail.host, 'mail.example.com'); assert.equal(b.db.setting('schluessel_kopie'), undefined); zu(b);
  writeFileSync(join(dir2, 'einspielen.db'), 'kaputt'); const [c] = await start(dir2, { APP_SECRET: 'ganz-anderer-schluessel' }); assert.equal(c.setupCode, null, 'beschädigte Datei wird nicht übernommen'); zu(c);
});
test('Tägliche Kopie, sieben Tage lang', async () => {
  const { sicherungen } = await import('../server/admin.js'), s = sicherungen(app.db, dir); s.taeglich(); s.taeglich(); assert.equal(s.liste().length, 1);
  writeFileSync(join(dir, 'sicherungen', 'agentur-2020-01-01.db'), 'x'); s.taeglich(); assert.deepEqual(readdirSync(join(dir, 'sicherungen')).length, 1);
});
test('Ältere Datenbank bekommt die neuen Spalten', async () => {
  const d = mkdtempSync(join(tmpdir(), 'agt-')), q = new DatabaseSync(join(d, 'agentur.db'));
  q.exec("CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT DEFAULT '', role TEXT NOT NULL, customer_id INTEGER, pw TEXT NOT NULL, totp TEXT, totp_on INTEGER DEFAULT 0, totp_last INTEGER DEFAULT 0, recovery TEXT DEFAULT '[]', prefs TEXT DEFAULT '{}', created TEXT NOT NULL); INSERT INTO users(email,role,pw,created) VALUES('a@example.com','agency','x.y','2026-01-01')"); q.close();
  const [a] = await start(d); assert.equal(a.db.get('SELECT locked l FROM users').l, 0); zu(a); rmSync(d, { recursive: true, force: true });
});
test('Kundenbereich ist zu, bis die Agentur ihn freigibt', async () => {
  const e = mkdtempSync(join(tmpdir(), 'agt-')), [a, b] = await start(e), ag = client(() => b), ku = client(() => b), neu = client(() => b); const seite = async () => (await neu('GET', '/')).j;
  await ag('POST', '/api/setup', { code: 'c', email: 'chef@example.com', name: 'Chef', password: PW, agency: 'Studio' }); const g = (await ag('POST', '/api/2fa/start', {})).j.secret; await ag('POST', '/api/2fa/confirm', { code: totpAt(g, Math.floor(Date.now() / 30000)) });
  const k = (await ag('POST', '/api/customers', { name: 'Kunde' })).j.id, laden = (email = 'k@example.com') => ag('POST', `/api/customers/${k}/invite`, { email }), setze = async (x) => (await ag('PUT', '/api/admin/bereich', { bereich: x })).s;
  assert.equal((await ag('GET', '/api/admin/status')).j.bereich, ''); assert.equal((await laden()).s, 409, 'keine Einladung, solange zu ist'); let s = await seite();
  assert.deepEqual(s.match(/href="\/app\/(?!icon)[^"]*"|id="kundenbereich"/g), null, 'Besucher sehen keinen Zugang'); assert.equal((await neu('GET', '/app/manifest.webmanifest')).s, 404); assert.equal((await ag('GET', '/app/manifest.webmanifest')).s, 200, 'die Agentur darf ihre App immer holen');
  assert.equal(await setze('quatsch'), 400); assert.equal(await setze('browser'), 200); s = await seite(); assert.ok(s.includes('Im Browser anmelden') && !s.includes('App holen')); assert.equal((await neu('GET', '/app/manifest.webmanifest')).s, 404);
  const l = (await laden()).j.link.split('/').pop(), l2 = (await laden()).j.link.split('/').pop(); assert.equal((await ku('POST', '/api/link/' + l2, { name: 'K', password: PW })).j.next, 'app'); assert.equal((await ku('GET', '/api/me')).j.app, false);
  assert.equal(await setze('app'), 200); s = await seite(); assert.ok(s.includes('Im Browser anmelden') && s.includes('App holen')); assert.equal((await neu('GET', '/app/manifest.webmanifest')).s, 200); assert.equal((await ku('GET', '/api/me')).j.app, true);
  const l3 = (await laden('zwei@example.com')).j.link.split('/').pop(); assert.equal(await setze(''), 200); assert.notEqual((await ku('GET', '/api/me')).j.state, 'app', 'angemeldete Kunden sind sofort draußen'); assert.equal((await ku('GET', '/api/sites')).s, 401);
  assert.equal((await ku('POST', '/api/login', { email: 'k@example.com', password: PW })).s, 403); for (const x of [l, l3]) assert.notEqual((await neu('POST', '/api/link/' + x, { name: 'K', password: PW })).s, 200); assert.equal((await ag('GET', '/api/customers')).s, 200, 'die Agentur bleibt drin');
  assert.equal(await setze('browser'), 200); assert.equal((await ku('GET', '/api/sites')).s, 401, 'alte Anmeldung lebt nicht wieder auf'); assert.equal((await ku('POST', '/api/login', { email: 'k@example.com', password: PW })).s, 200); zu(a); rmSync(e, { recursive: true, force: true });
});
test('Kontaktwege: nur eingetragene erscheinen, fremde Adressen und Code nie', async () => {
  const { lesen, liste } = await import('../server/kontakt.js'), { createApp } = await import('../server/app.js'); assert.ok(createApp);
  for (const [k, v, u] of [['whatsapp', '0170 1234567', '+491701234567'], ['whatsapp', 'https://wa.me/491701234567', '+491701234567'], ['instagram', '@mein.name', 'mein.name'], ['instagram', 'https://www.instagram.com/mein.name/?hl=de', 'mein.name'], ['tiktok', 'https://www.tiktok.com/@mein.name', 'mein.name'], ['telegram', 't.me/mein_name', 'mein_name'], ['instagram', 'https://boese.example/x', null], ['instagram', '"><script>', null], ['whatsapp', 'abc', null], ['instagram', '', '']]) assert.equal(lesen(k, v), u, k + ' ' + v);
  const vorher = (await client()('GET', '/')).j; assert.ok(!vorher.includes('wa.me') && !vorher.includes('instagram.com')); const agentur = (await ag('GET', '/')).j; assert.match(agentur, /admin\/kontakt/); assert.ok(!vorher.includes('admin/kontakt'), 'Hinweise sieht nur die Agentur');
  assert.equal((await ag('PATCH', '/api/admin/angaben', { instagram: 'https://boese.example/x' })).s, 400); assert.equal((await ag('PATCH', '/api/admin/angaben', { whatsapp: '0170 1234567', instagram: '@mein.name', tiktok: 'mein.name' })).s, 200);
  const h = (await client()('GET', '/')).j; for (const x of ['https://wa.me/491701234567', 'https://www.instagram.com/mein.name', 'https://www.tiktok.com/@mein.name']) assert.ok(h.includes(x), x); assert.ok(!h.includes('t.me/') && !/<!--\/?(kanaele|kontakt|nurdu|agentur|bereich|app)-->/.test(h));
  assert.equal(liste({}, String).html.includes('<a'), false);
});
test('Preisliste wird einmal eingetragen, eigene Änderungen bleiben', async () => {
  const d = mkdtempSync(join(tmpdir(), 'agt-')), lies = (a) => JSON.parse(a.db.setting('angaben')); let [a] = await start(d); zu(a);
  let r = new DatabaseSync(join(d, readdirSync(d).find((f) => f.endsWith('.db')))); r.exec("DELETE FROM settings WHERE key='preisliste'"); r.prepare("UPDATE settings SET value=? WHERE key='angaben'").run(JSON.stringify({ preis_start: '1', ort: 'Ort' })); r.close();
  [a] = await start(d); assert.deepEqual([lies(a).preis_start, lies(a).preis_betreuung, lies(a).ort], ['349', '299', 'Ort'], 'Update setzt die Preise und lässt den Rest'); a.db.setting('angaben', JSON.stringify({ ...lies(a), preis_start: '400' })); zu(a);
  [a] = await start(d); assert.equal(lies(a).preis_start, '400'); zu(a); rmSync(d, { recursive: true, force: true });
});
