import test from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import { createApp } from '../server/app.js';
import { seite } from '../server/wachen.js';
const B = 'http://localhost:47821', PW = 'ein-langes-passwort';
const auf = async () => {
  const web = { text: '', netzDa: true, adressen: [] };
  const a = createApp({ env: { SETUP_CODE: 'c', TEST_OHNE_2FA: '1', PUBLIC_URL: B }, dir: ':memory:', netz: { erreichbar: async () => true, internetDa: async () => web.netzDa, zertifikat: async () => null, seite: async (u) => { web.adressen.push(u); if (web.text instanceof Error) throw web.text; return web.text; } } }); await new Promise((r) => a.server.listen(0, r));
  const wer = (von = B) => { let cookie = ''; return async (m, x, b) => { const r = await fetch(`http://localhost:${a.server.address().port}/api${x}`, { method: m, headers: { cookie, origin: von, 'user-agent': 'Mozilla/5.0 Chrome/140.0' }, body: b && JSON.stringify(b) }), s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; return { s: r.status, j: await r.json() }; }; };
  const ag = wer(); await ag('POST', '/setup', { code: 'c', name: 'Kim', email: 'a@example.com', password: PW }); await ag('POST', '/2fa/skip', {}); await ag('PUT', '/admin/bereich', { bereich: 'app' });
  return { ...a, web, wer, ag, zu() { a.server.closeAllConnections(); a.close(); } };
};
test('Eine Adresse genügt: Website und Kunde entstehen zusammen, doppelt gibt es nichts', async () => {
  const x = await auf(), { j: s } = await x.ag('POST', '/sites', { url: 'www.friseur-test.de' }); assert.equal(s.name, 'friseur-test.de'); assert.equal(s.customer, 'friseur-test.de'); assert.equal(s.verbunden, false);
  const z = (await x.ag('POST', '/sites', { url: 'https://www.friseur-test.de/' })).j; assert.equal(z.id, s.id); assert.equal(z.vorhanden, true); assert.equal((await x.ag('GET', '/customers')).j.length, 1);
  const n = (await x.ag('POST', '/sites', { url: 'zweite.de', name: 'Zweite', customer_id: s.customer_id })).j; assert.equal(n.name, 'Zweite'); assert.equal((await x.ag('GET', '/customers')).j.length, 1);
  for (const b of [{ url: '' }, { url: 'quatsch' }, { url: 'javascript:alert(1)' }, { url: 'dritte.de', customer_id: 999 }]) assert.equal((await x.ag('POST', '/sites', b)).s, 400, JSON.stringify(b)); assert.equal((await x.ag('GET', '/customers')).j.length, 1); x.zu();
});
test('Prüfen sagt genau, woran es liegt', async () => {
  const x = await auf(), { j: s } = await x.ag('POST', '/sites', { url: 'friseur-test.de' }), p = async (t) => { x.web.text = t; const r = await x.ag('POST', `/sites/${s.id}/pruefen`, {}); assert.equal(r.s, 200); return r.j.stand; };
  assert.equal(await p('<h1>Hallo</h1>'), 'fehlt'); assert.equal(await p(`<body>${s.snippet}</body>`), 'da'); assert.equal(await p(s.snippet.replace(B, 'https://alt.example')), 'adresse'); assert.equal(await p(s.snippet.replace(s.key, 'w_jemandanders')), 'anders');
  assert.equal(await p(null), 'privat'); assert.equal(await p(new Error('x')), 'weg'); x.web.netzDa = false; assert.equal(await p(new Error('x')), 'offline'); assert.ok(x.web.adressen.every((u) => u === 'https://friseur-test.de'));
  const besuch = await x.wer('https://friseur-test.de')('POST', '/public/visit', { key: s.key, path: '/', found: [{ key: 'start.titel', group: 'text', label: 'Titel', value: 'Hallo' }] }); assert.equal(besuch.s, 200);
  const r = (await x.ag('POST', `/sites/${s.id}/pruefen`, {})).j; assert.deepEqual([r.stand, r.connected, r.fields, r.anfragen], ['verbunden', true, 1, 0]);
  await x.wer('https://friseur-test.de')('POST', '/public/inquiry', { key: s.key, name: 'Probe', email: 'p@example.com', message: 'Hallo' }); assert.equal((await x.ag('GET', `/sites/${s.id}/connection`)).j.anfragen, 1); x.zu();
});
test('Kunden dürfen weder verbinden noch prüfen, und die Prüfung hat eine Grenze', async () => {
  const x = await auf(), { j: s } = await x.ag('POST', '/sites', { url: 'friseur-test.de' }), l = (await x.ag('POST', `/customers/${s.customer_id}/invite`, { email: 'b@example.com' })).j.link, ku = x.wer(); await ku('POST', '/link/' + l.split('#link/')[1], { name: 'Ina', password: PW });
  for (const [m, u, b] of [['POST', '/sites', { url: 'neu.de' }], ['POST', `/sites/${s.id}/pruefen`, {}], ['GET', `/sites/${s.id}/connection`]]) assert.equal((await ku(m, u, b)).s, 403, u); assert.equal((await x.wer()('POST', `/sites/${s.id}/pruefen`, {})).s, 401); assert.equal(x.web.adressen.length, 0);
  let letzte; for (let i = 0; i < 21; i++) letzte = (await x.ag('POST', `/sites/${s.id}/pruefen`, {})).s; assert.equal(letzte, 429); x.zu();
});
test('Die Prüfung ruft keine Adressen im eigenen Netz ab, auch nicht über eine Umleitung', async (t) => {
  for (const u of ['http://localhost:1/', 'http://127.0.0.1/', 'http://169.254.169.254/latest/', 'http://[::1]/', 'http://192.168.1.1/']) assert.equal(await seite(u), null, u);
  const geholt = []; t.mock.method(dns, 'lookup', async (h) => [{ address: h === 'intern.example' ? '10.0.0.5' : '93.184.216.34' }]);
  t.mock.method(globalThis, 'fetch', async (u) => { geholt.push(String(u)); return String(u).includes('weiter') ? new Response(null, { status: 302, headers: { location: 'http://intern.example/geheim' } }) : new Response('<p>da</p>'); });
  assert.equal(await seite('https://weiter.example/'), null); assert.equal(await seite('https://normal.example/'), '<p>da</p>'); assert.deepEqual(geholt, ['https://weiter.example/', 'https://normal.example/']);
});
