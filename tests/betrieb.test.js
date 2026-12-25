import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../server/app.js';
import { totpAt } from '../server/security.js';
import { heute, plusMonate, minus } from '../server/zeit.js';
import { erreichbar } from '../server/wachen.js';

const PW = 'ein-langes-passwort';
async function start({ dir = ':memory:', netz, env = {} } = {}) {
  const a = createApp({ env: { SETUP_CODE: 'c', ...env }, dir, ...(netz && { netz }) }); await new Promise((r) => a.server.listen(0, r)); const u = 'http://localhost:' + a.server.address().port; let cookie = '';
  const f = async (m, p, b, h = {}) => { const r = await fetch(u + p, { method: m, redirect: 'manual', headers: { cookie, ...(m !== 'GET' && { origin: env.PUBLIC_URL || u }), ...h }, body: b && JSON.stringify(b) }); const s = r.headers.getSetCookie().find((x) => x.startsWith('sid=')); if (s) cookie = s.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, j, h: r.headers }; };
  return { a, f, u, zu: () => { a.server.closeAllConnections(); a.close(); } };
}
const LOKAL = { TEST_OHNE_2FA: '1', PUBLIC_URL: 'http://localhost:1' }, setup = { code: 'c', name: 'x', agency: 'Studio', email: 'chef@example.com', password: PW };

test('Überwachung: Ausfall, Rückkehr, eigenes Netz weg, Zertifikat', async () => {
  const z = { ok: true, netz: true, knapp: false }, netz = { erreichbar: async () => z.ok, internetDa: async () => z.netz, zertifikat: async () => ({ bis: Date.now() + 5 * 864e5, knapp: z.knapp }) };
  const { a, f, zu } = await start({ netz, env: LOKAL }); await f('POST', '/api/setup', setup); await f('POST', '/api/2fa/skip', {});
  const k = (await f('POST', '/api/customers', { name: 'K' })).j.id, s = (await f('POST', '/api/sites', { name: 'Seite', url: 'https://a.example', customer_id: k })).j; a.db.update('sites', s.id, { last_seen: Date.now() });
  const post = () => a.db.all('SELECT subject FROM outbox').map((x) => x.subject), seite = async () => (await f('GET', '/api/sites/' + s.id)).j;
  z.ok = false; z.netz = false; await a.checks(); await a.checks(); assert.equal(a.db.get('SELECT fails FROM sites WHERE id=?', s.id).fails, 0, 'eigenes Netz weg zählt nicht');
  z.netz = true; await a.checks(); assert.equal(post().length, 0, 'einmal ist kein Ausfall'); await a.checks(); assert.equal(post().filter((x) => /nicht erreichbar/.test(x)).length, 1); await a.checks(); assert.equal(post().length, 1, 'nur eine Meldung');
  z.ok = true; z.knapp = true; await a.checks(); assert.ok(post().some((x) => /wieder erreichbar/.test(x))); assert.ok(post().some((x) => /Zertifikat/.test(x)));
  assert.match((await seite()).status.text, /Zertifikat/); await f('POST', '/api/view-as', { customer_id: k }); const kd = await seite(); assert.ok(!/Zertifikat/.test(kd.status.text) && !('cert_until' in kd) && !('erreichbar' in kd), 'der Kunde sieht nur seinen Status');
  assert.deepEqual({ ...a.db.get('SELECT n,ok FROM messungen') }, { n: 4, ok: 1 }); zu();
});
test('Private Adressen werden nie abgefragt', async () => { for (const x of ['http://127.0.0.1/', 'http://localhost/', 'http://10.0.0.1/', 'http://169.254.169.254/', 'http://[::1]/']) assert.equal(await erreichbar(x), null, x); });
test('Wiederkehrende Aufgaben, bearbeiten, rückgängig, löschen', async () => {
  const { a, f, zu } = await start({ env: LOKAL }); await f('POST', '/api/setup', setup); await f('POST', '/api/2fa/skip', {}); const eins = () => a.db.get('SELECT * FROM tasks');
  assert.equal((await f('POST', '/api/tasks', { title: 'x', due: '', wieder: 'monat' })).s, 400); assert.equal((await f('POST', '/api/tasks', { title: 'x', due: '2026-02-31x' })).s, 400);
  const id = (await f('POST', '/api/tasks', { title: 'Updates', due: heute(), wieder: 'monat' })).j.id; let r = await f('PATCH', '/api/tasks/' + id, { done: true });
  assert.equal(r.j.naechstes, plusMonate(heute(), 1)); assert.equal(eins().done, 0); await f('PATCH', '/api/tasks/' + id, { due: r.j.due }); assert.equal(eins().due, heute());
  await f('PATCH', '/api/tasks/' + id, { due: '2020-01-31' }); r = await f('PATCH', '/api/tasks/' + id, { done: true }); assert.ok(r.j.naechstes > heute(), 'lange überfällig springt in die Zukunft');
  await f('PATCH', '/api/tasks/' + id, { title: 'Neu', wieder: '', due: '' }); await f('PATCH', '/api/tasks/' + id, { done: true }); assert.equal(eins().done, 1); await f('PATCH', '/api/tasks/' + id, { done: false }); assert.equal(eins().done, 0);
  assert.equal((await f('DELETE', '/api/tasks/' + id, {})).s, 200); assert.equal(eins(), undefined); zu();
});
test('Aufgaben gehören nur der Agentur', async () => {
  const { a, f, u, zu } = await start({ env: LOKAL }); await f('POST', '/api/setup', setup); await f('POST', '/api/2fa/skip', {}); await f('PUT', '/api/admin/bereich', { bereich: 'browser' }); const k = (await f('POST', '/api/customers', { name: 'K' })).j.id, id = (await f('POST', '/api/tasks', { title: 'geheim' })).j.id, l = (await f('POST', `/api/customers/${k}/invite`, { email: 'k@example.com' })).j.link.split('/').pop();
  const r = await fetch(u + '/api/link/' + l, { method: 'POST', headers: { origin: LOKAL.PUBLIC_URL }, body: JSON.stringify({ name: 'K', password: PW }) }), cookie = r.headers.getSetCookie()[0].split(';')[0], q = (m, p, b) => fetch(u + p, { method: m, headers: { cookie, origin: LOKAL.PUBLIC_URL }, body: JSON.stringify(b) });
  for (const [m, p] of [['POST', '/api/tasks'], ['PATCH', '/api/tasks/' + id], ['DELETE', '/api/tasks/' + id]]) assert.equal((await q(m, p, { title: 'x' })).status, 403, m); assert.equal(a.db.get('SELECT title FROM tasks').title, 'geheim'); zu();
});
test('Notfall-Datei: neuer Zugang ohne Handy, alte Codes sind tot', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agt-')); let x = await start({ dir }); await x.f('POST', '/api/setup', setup); const g = (await x.f('POST', '/api/2fa/start', {})).j.secret, codes = (await x.f('POST', '/api/2fa/confirm', { code: totpAt(g, Math.floor(Date.now() / 30000)) })).j.codes; assert.equal(x.a.rettung, ''); x.zu();
  writeFileSync(join(dir, 'rettung.txt'), ''); x = await start({ dir }); assert.ok(x.a.rettung); assert.equal(existsSync(join(dir, 'rettung.txt')), false, 'gilt nur einmal');
  assert.equal((await x.f('POST', '/api/link/' + x.a.rettung, { password: 'ein-neues-passwort' })).s, 200); assert.equal((await x.f('POST', '/api/login', { email: 'chef@example.com', password: PW })).s, 401);
  assert.equal((await x.f('POST', '/api/login', { email: 'chef@example.com', password: 'ein-neues-passwort' })).j.next, '2fa-setup', 'Zwei-Faktor muss neu eingerichtet werden'); assert.notEqual((await x.f('POST', '/api/login/2fa', { code: codes[0] })).s, 200); assert.equal((await x.f('GET', '/api/overview')).s, 401);
  x.zu(); rmSync(dir, { recursive: true, force: true });
});
test('Eigene Projekte ersetzen die Entwürfe, ohne fremden Code', async () => {
  const { f, zu } = await start({ env: LOKAL }); await f('POST', '/api/setup', setup); await f('POST', '/api/2fa/skip', {}); const auf = async () => (await f('GET', '/')).j;
  assert.match(await auf(), /beispiel-/i); const w = { titel: 'Bäcker <script>alert(1)</script>', text: 'Mit $& und Preisen', bild: 'https://example.com/b.jpg', link: 'example.com' };
  for (const x of [{ ...w, bild: '' }, { ...w, bild: 'javascript:alert(1)' }, { ...w, link: 'javascript:alert(1)' }, { ...w, titel: '' }, null]) assert.equal((await f('PUT', '/api/admin/werke', { werke: [x] })).s, 400, JSON.stringify(x)); assert.equal((await f('PUT', '/api/admin/werke', { werke: Array(10).fill(w) })).s, 400);
  assert.equal((await f('PUT', '/api/admin/werke', { werke: [w] })).s, 200); const h = await auf(); assert.ok(!h.includes('<script>alert') && h.includes('Mit $&#38; und') && h.includes('https://example.com/b.jpg')); assert.ok(!h.includes('<!--werke-->'));
  assert.equal((await f('GET', '/api/admin/status')).j.punkte.find((p) => p.k === 'projekte').ok, true); await f('PUT', '/api/admin/werke', { werke: [] }); assert.ok((await auf()).includes('<!--werke-->')); zu();
});
test('Fehlerseite, Suchmaschinen-Dateien, Komprimierung und Zustand', async () => {
  const { f, a, zu } = await start({ env: { PUBLIC_URL: 'https://studio.example', AGENCY_NAME: 'Studio' } });
  const n = await f('GET', '/gibt-es-nicht'); assert.equal(n.s, 404); assert.match(n.j, /<main[^>]*><h1>/); assert.equal((await f('GET', '/404')).s, 404); assert.deepEqual((await f('GET', '/api/health')).j, { ok: true });
  assert.match((await f('GET', '/robots.txt')).j, /Sitemap: https:\/\/studio\.example\/sitemap\.xml/); assert.match((await f('GET', '/sitemap.xml')).j, /<loc>https:\/\/studio\.example\/<\/loc>/);
  const h = await f('GET', '/', undefined, { 'accept-encoding': 'br' }); assert.equal(h.h.get('content-encoding'), 'br'); assert.match(h.j, /rel="canonical" href="https:\/\/studio\.example\/"/); JSON.parse(h.j.match(/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(a.db.get('SELECT COUNT(*) n FROM users').n, 0); zu(); const l = await start(); assert.match((await l.f('GET', '/')).j, /noindex/); l.zu();
});
test('Löschfrist gilt für die eigene Website, nicht für Kunden', async () => {
  const { a, f, zu } = await start({ env: LOKAL, netz: { erreichbar: async () => true, internetDa: async () => true, zertifikat: async () => null } }); await f('POST', '/api/setup', setup); await f('POST', '/api/2fa/skip', {});
  const own = a.db.get('SELECT id FROM sites WHERE own=1').id, k = (await f('POST', '/api/customers', { name: 'K' })).j.id, s = (await f('POST', '/api/sites', { name: 'S', url: 'https://a.example', customer_id: k })).j.id;
  for (const [id, t] of [[own, 200], [own, 10], [s, 200]]) a.db.insert('inquiries', { site_id: id, name: 'x', email: 'x@example.com', message: 'y', created: minus(heute(), t) + 'T10:00:00Z' });
  await a.checks(); assert.equal(a.db.get('SELECT COUNT(*) n FROM inquiries').n, 3, 'ohne Frist wird nichts gelöscht'); await f('PATCH', '/api/admin/angaben', { monate: '6' }); await a.checks();
  assert.deepEqual(a.db.all('SELECT site_id FROM inquiries ORDER BY site_id').map((x) => x.site_id).sort(), [own, s].sort()); zu();
});
test('Beispieldaten: ältere bekommen Quellen nach, beim Entfernen bleibt nichts übrig', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agt-')); let x = await start({ dir, env: LOKAL }); await x.f('POST', '/api/setup', { ...setup, demo: true }); const n = (t) => x.a.db.get(`SELECT COUNT(*) n FROM ${t}`).n; assert.ok(n('quellen') > 0);
  x.a.db.run('DELETE FROM quellen'); x.zu(); x = await start({ dir, env: LOKAL }); assert.ok(n('quellen') > 0);
  const q = (art) => x.a.db.get('SELECT SUM(n) n FROM quellen WHERE art=?', art).n, v = x.a.db.get('SELECT SUM(visitors) v, SUM(views) a FROM visits'); assert.deepEqual([q('seite'), q('her'), q('geraet')], [v.a, v.v, v.v], 'die Summen passen zusammen');
  await x.f('POST', '/api/login', { email: setup.email, password: PW }); await x.f('POST', '/api/2fa/skip', {}); await x.f('POST', '/api/demo', { on: false }); for (const t of ['quellen', 'messungen', 'visits', 'tasks', 'customers']) assert.equal(n(t), 0, t); x.zu(); rmSync(dir, { recursive: true, force: true });
});
test('Übungs-Website: nur für die Agentur, nur mit Beispieldaten, verbunden wie eine echte', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agt-')), x = await start({ dir, env: LOKAL }); await x.f('POST', '/api/setup', { ...setup, demo: true }); await x.f('POST', '/api/2fa/skip', {});
  const sites = (await x.f('GET', '/api/sites')).j, b = sites.find((s) => s.uebung); assert.equal(b.name, 'Beispiel-Bäckerei'); assert.equal(sites.filter((s) => s.uebung).length, 1);
  const key = x.a.db.get('SELECT key FROM sites WHERE id=?', b.id).key, seite = await x.f('GET', '/uebung'); assert.equal(seite.s, 200); assert.ok(seite.j.includes(`data-key="${key}"`)); assert.ok(!/\[(BASIS|SCHLUESSEL|NUMMER)\]/.test(seite.j));
  await x.f('PUT', `/api/sites/${b.id}/draft`, { draft: { 'preis.croissant': '2,40 €' } }); assert.equal((await x.f('POST', `/api/sites/${b.id}/publish`, {})).s, 200);
  assert.equal((await x.f('GET', '/api/public/content?key=' + key, undefined, { referer: LOKAL.PUBLIC_URL + '/uebung' })).j['preis.croissant'], '2,40 €');
  assert.equal((await x.f('POST', '/api/public/inquiry', { key, name: 'Probe', email: 'probe@example.com', message: 'Hallo' })).s, 200); assert.ok((await x.f('GET', '/api/inquiries')).j.some((i) => i.name === 'Probe'));
  const andere = x.a.db.get("SELECT key FROM sites WHERE name='Beispiel-Keramik'").key; assert.equal((await x.f('POST', '/api/public/visit', { key: andere })).s, 403, 'andere Beispiele bleiben zu');
  const fremd = async (m, p, b) => ({ s: (await fetch(x.u + p, { method: m, headers: { origin: LOKAL.PUBLIC_URL }, body: b && JSON.stringify(b) })).status }); assert.equal((await fremd('GET', '/uebung')).s, 404); assert.equal((await fremd('GET', '/uebung.html')).s, 404); assert.equal((await fremd('POST', '/api/public/inquiry', { key, name: 'X', email: 'x@example.com' })).s, 403);
  await x.f('POST', '/api/demo', { on: false }); assert.equal((await x.f('GET', '/uebung')).s, 404); x.zu(); rmSync(dir, { recursive: true, force: true });
});
