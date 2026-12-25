import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { totpAt } from '../server/security.js';

let app, base, ag, kA, kB, sA, sB, cA, cB;
const PW = 'ein-langes-passwort';
function client() {
  let cookie = '';
  const f = async (method, path, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const r = await fetch(base + path, { method, redirect: 'manual', headers: { ...(cookie && { cookie }), ...(method !== 'GET' && { origin: base }), ...headers }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    const sc = r.headers.getSetCookie().find((x) => x.startsWith('sid=')); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { s: r.status, j, h: r.headers };
  };
  return f;
}
before(async () => {
  app = createApp({ env: { SETUP_CODE: 'code' }, dir: ':memory:' });
  await new Promise((r) => app.server.listen(0, r)); base = 'http://localhost:' + app.server.address().port;
  ag = client();
});
after(() => { app.server.closeAllConnections(); app.close(); });

test('Einrichtung verlangt Code und Zwei-Faktor', async () => {
  const d = { email: 'a@example.com', name: 'Agentur', password: PW, agency: 'Studio <Test>' };
  assert.equal((await ag('POST', '/api/setup', { ...d, code: 'falsch' })).s, 403);
  assert.equal((await ag('POST', '/api/setup', { ...d, code: 'code' })).j.next, '2fa-setup');
  assert.equal((await ag('GET', '/api/overview')).s, 401);
  assert.equal((await ag('POST', '/api/2fa/skip', {})).s, 403, 'Überspringen geht nur in der lokalen Testversion');
  const { secret } = (await ag('POST', '/api/2fa/start', {})).j;
  const code = totpAt(secret, Math.floor(Date.now() / 30000));
  const ok = await ag('POST', '/api/2fa/confirm', { code });
  assert.equal(ok.j.codes.length, 8);
  assert.equal((await ag('GET', '/api/overview')).s, 200);
  const x = client();
  assert.equal((await x('POST', '/api/login', { email: d.email, password: 'falsch' })).s, 401);
  assert.equal((await x('POST', '/api/login', { email: d.email, password: PW })).j.next, '2fa');
  assert.equal((await x('POST', '/api/login/2fa', { code })).s, 401, 'Code gilt nur einmal');
  assert.equal((await x('POST', '/api/2fa/start', {})).s, 409, '2FA lässt sich nicht mit halber Anmeldung ersetzen');
  assert.equal((await x('POST', '/api/login/2fa', { code: ok.j.codes[0] })).s, 200);
  const u = app.db.get('SELECT * FROM users'); assert.ok(!JSON.stringify(u).includes(PW) && !JSON.stringify(u).includes(secret));
});
test('Einladung legt Kundenzugang an', async () => {
  const mk = async (n) => {
    const k = (await ag('POST', '/api/customers', { name: 'Kunde ' + n, notes: 'geheim' })).j.id;
    const s = (await ag('POST', '/api/sites', { name: 'Seite ' + n, url: `https://${n}.example`, customer_id: k })).j;
    const l = (await ag('POST', `/api/customers/${k}/invite`, { email: n + '@example.com' })).j.link.split('/').pop();
    const c = client(); assert.equal((await c('POST', '/api/link/' + l, { name: n, password: PW })).j.next, 'app');
    assert.equal((await client()('POST', '/api/link/' + l, { name: n, password: PW })).s, 404, 'Link nur einmal');
    return [k, s, c];
  };
  await ag('PUT', '/api/admin/bereich', { bereich: 'browser' });
  [kA, sA, cA] = await mk('a1'); [kB, sB, cB] = await mk('b1');
  const f = [{ key: 'titel', group: 'text', label: 'Titel', value: 'Alt' }, { key: 'bild', group: 'bild', label: 'Bild', value: '' }];
  for (const s of [sA, sB]) assert.equal((await ag('PUT', `/api/sites/${s.id}/fields`, { fields: f })).s, 200);
});
test('Öffentliche Anfrage nur von der richtigen Adresse', async () => {
  const p = client(), b = { key: sB.key, name: 'Mika', email: 'm@example.com', message: 'Hallo' };
  assert.equal((await p('POST', '/api/public/inquiry', b, { origin: 'https://boese.example' })).s, 403);
  assert.equal((await p('POST', '/api/public/inquiry', b, { origin: 'https://www.b1.example' })).s, 200);
  assert.equal((await p('POST', '/api/public/inquiry', { ...b, website: 'spam' }, { origin: 'https://b1.example' })).s, 200);
  assert.equal((await ag('GET', '/api/inquiries')).j.length, 1);
  assert.equal((await p('POST', '/api/public/inquiry', { ...b, key: 'agentur' }, { origin: base })).s, 200);
  assert.equal((await ag('GET', '/api/inquiries')).j.length, 2);
});
test('Kunde sieht und ändert nichts Fremdes', async () => {
  const i = (await cB('GET', '/api/inquiries')).j; assert.equal(i.length, 1);
  assert.equal((await cA('GET', '/api/inquiries')).j.length, 0);
  assert.deepEqual((await cA('GET', '/api/sites')).j.map((s) => s.id), [sA.id]);
  assert.deepEqual((await cA('GET', '/api/search?q=Mika')).j, []);
  const id = sB.id, q = i[0].id;
  for (const [m, p, b] of [['GET', `/sites/${id}`], ['GET', `/stats?site=${id}`], ['GET', `/inquiries?site=${id}`], ['GET', `/history?site=${id}`], ['PUT', `/sites/${id}/draft`, { draft: { titel: 'X' } }], ['POST', `/sites/${id}/publish`, {}], ['GET', `/sites/${id}/preview`], ['PATCH', `/inquiries/${q}`, { status: 'erledigt' }], ['POST', `/inquiries/${q}/reply`, { text: 'x' }], ['DELETE', `/inquiries/${q}`, {}], ['POST', '/wishes', { site_id: id, text: 'x' }]])
    assert.equal((await cA(m, '/api' + p, b)).s, 404, m + ' ' + p);
  for (const [m, p, b] of [['GET', '/customers'], ['GET', `/customers/${kA}`], ['PATCH', `/customers/${kA}`, { plan: 'x' }], ['DELETE', `/customers/${kB}`, {}], ['POST', '/customers', { name: 'x' }], ['POST', `/customers/${kA}/invite`, { email: 'x@example.com' }], ['POST', '/sites', {}], ['PATCH', `/sites/${sA.id}`, { url: 'x.de' }], ['PUT', `/sites/${sA.id}/fields`, { fields: [] }], ['DELETE', `/sites/${sA.id}`, {}], ['POST', '/tasks', { title: 'x' }], ['POST', '/view-as', { customer_id: kB }], ['POST', '/demo', { on: 1 }], ['GET', `/sites/${sA.id}/connection`]])
    assert.equal((await cA(m, '/api' + p, b)).s, 403, m + ' ' + p);
  const e = (await cA('GET', '/api/export?customer=' + kB)).j; assert.equal(e.kunde.id, kA); assert.ok(!JSON.stringify(e).includes('geheim'));
  assert.ok(!JSON.stringify((await cA('GET', `/api/sites/${sA.id}`)).j).includes(sA.key));
});
test('Entwurf, Vorschau, Veröffentlichen, Rückgängig', async () => {
  const pub = (v = '') => client()('GET', `/api/public/content?key=${sB.key}${v}`, undefined, { origin: 'https://b1.example' }).then((r) => r.j.titel);
  await cB('PUT', `/api/sites/${sB.id}/draft`, { draft: { titel: 'Neu', fremd: 'x' } });
  assert.equal(await pub(), 'Alt');
  const url = (await cB('GET', `/api/sites/${sB.id}/preview`)).j.url;
  assert.equal(await pub('&' + url.split('?')[1]), 'Neu');
  assert.equal(await pub(`&vorschau=${sB.id}.9999999999999.falsch`), 'Alt');
  assert.equal((await cB('POST', `/api/sites/${sB.id}/publish`, {})).j.changed, 1);
  assert.equal(await pub(), 'Neu');
  const h = (await cB('GET', '/api/history')).j[0];
  assert.equal((await cA('POST', `/api/history/${h.id}/revert`, {})).s, 404);
  assert.equal((await cB('POST', `/api/history/${h.id}/revert`, {})).s, 200);
  assert.equal(await pub(), 'Alt');
  assert.equal((await cB('PUT', `/api/sites/${sB.id}/draft`, { draft: { bild: 'javascript:alert(1)' } })).s, 400);
});
test('Kundenansicht ist eingeschränkt und nur lesend', async () => {
  await ag('POST', '/api/view-as', { customer_id: kA });
  assert.equal((await ag('GET', '/api/customers')).s, 403);
  assert.equal((await ag('GET', `/api/sites/${sB.id}`)).s, 404);
  assert.equal((await ag('PUT', `/api/sites/${sA.id}/draft`, { draft: {} })).s, 403);
  await ag('POST', '/api/view-as', { customer_id: null });
  assert.equal((await ag('GET', '/api/customers')).s, 200);
});
test('Bilder: Typ wird geprüft, private bleiben privat', async () => {
  assert.equal((await cA('POST', '/api/uploads', Buffer.from('<svg onload=alert(1)>'))).s, 400);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(20)]);
  const { url } = (await cA('POST', '/api/uploads', png)).j;
  assert.equal((await cA('GET', url)).s, 200); assert.equal((await ag('GET', url)).s, 200);
  assert.equal((await cB('GET', url)).s, 404); assert.equal((await client()('GET', url)).s, 404);
  assert.equal((await cB('POST', '/api/wishes', { site_id: sB.id, text: 'x', image: url })).s, 400);
  assert.equal((await cA('POST', '/api/wishes', { site_id: sA.id, text: 'x', image: url })).s, 200);
});
test('Fremde Herkunft, Pfadtricks und HTML im Namen', async () => {
  assert.equal((await ag('POST', '/api/customers', { name: 'x' }, { origin: 'https://boese.example' })).s, 403);
  for (const p of ['/..%2f..%2fserver/db.js', '/%2e%2e/package.json', '/app/..%2fpackage.json']) assert.equal((await client()('GET', p)).s, 404, p);
  assert.equal((await client()('POST', '/api/push', {})).s, 401);
  assert.equal((await cA('POST', '/api/push', { endpoint: 'https://localhost/x', keys: { p256dh: 'a', auth: 'b' } })).s, 400);
});
test('Verbindung erkennt Felder und zählt Besucher einmal', async () => {
  const v = () => client()('POST', '/api/public/visit', { key: sA.key, found: [{ key: 'preis.a', group: 'preis', value: '5 €' }, { key: 'x"><', value: 'y' }] }, { origin: 'https://a1.example', 'user-agent': 'Test' });
  await v(); assert.equal((await cA('GET', '/api/live')).j[sA.id], 1, 'auch der erste Besucher des Tages zählt'); await v();
  assert.deepEqual((await cA('GET', '/api/live')).j, { [sA.id]: 1 }, 'Kunde sieht nur die eigene Live-Zahl');
  assert.equal((await client()('POST', '/api/public/live', { key: sA.key }, { origin: 'https://boese.example' })).s, 403);
  const s = (await ag('GET', `/api/sites/${sA.id}`)).j; assert.equal(s.online, 1); assert.equal(s.visitors, 1); assert.equal(s.status.code, 'ok');
  assert.deepEqual(s.fields.map((f) => f.key), ['titel', 'bild', 'preis.a']);
});
test('Löschen entfernt alles vom Kunden', async () => {
  assert.equal((await ag('DELETE', `/api/customers/${kB}`, { confirm: 'falsch' })).s, 400);
  assert.equal((await ag('DELETE', `/api/customers/${kB}`, { confirm: 'Kunde b1' })).s, 200);
  assert.equal((await cB('GET', '/api/sites')).s, 401);
  const d = app.db; for (const t of ['users', 'uploads']) assert.equal(d.get(`SELECT COUNT(*) n FROM ${t} WHERE customer_id=?`, kB).n, 0);
  assert.equal(d.get('SELECT COUNT(*) n FROM history WHERE site_id=?', sB.id).n, 0);
  assert.equal(d.get("SELECT COUNT(*) n FROM inquiries WHERE site_id=?", sB.id).n, 0);
});
test('Beispieldaten lassen sich laden und entfernen', async () => {
  await ag('POST', '/api/demo', { on: true }); assert.equal((await ag('GET', '/api/overview')).j.sites.filter((s) => s.demo).length, 3);
  await ag('POST', '/api/demo', { on: false }); assert.equal((await ag('GET', '/api/overview')).j.sites.filter((s) => s.demo).length, 0);
});
