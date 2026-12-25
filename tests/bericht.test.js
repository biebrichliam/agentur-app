import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { heute, minus, plusMonate, tagVon } from '../server/zeit.js';
import { vormonat, gueltig } from '../server/bericht.js';

const PW = 'ein-langes-passwort', B = 'http://localhost:1', post = [];
let a, u, ag, A, C;
const client = () => { let cookie = ''; return async (m, p, b, h = {}) => { const r = await fetch(u + '/api' + p, { method: m, headers: { cookie, ...(m !== 'GET' && { origin: B }), ...h }, body: b && JSON.stringify(b) }); const s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }; };
before(async () => {
  a = createApp({ env: { SETUP_CODE: 'c', TEST_OHNE_2FA: '1', PUBLIC_URL: B }, dir: ':memory:' }); await new Promise((r) => a.server.listen(0, r)); u = 'http://localhost:' + a.server.address().port; ag = client();
  await ag('POST', '/setup', { code: 'c', name: 'x', agency: 'Studio', email: 'chef@example.com', password: PW }); await ag('POST', '/2fa/skip', {}); await ag('PUT', '/admin/bereich', { bereich: 'browser' });
  const mk = async (n) => { const k = (await ag('POST', '/customers', { name: 'Kunde ' + n })).j.id, s = (await ag('POST', '/sites', { name: 'Seite ' + n, url: `https://${n}.example`, customer_id: k })).j, c = client(), l = (await ag('POST', `/customers/${k}/invite`, { email: n + '@example.com' })).j.link.split('/').pop(); await c('POST', '/link/' + l, { name: n, password: PW }); return { k, s, c, o: { origin: `https://${n}.example` } }; };
  A = await mk('aa'); C = await mk('cc');
});
after(() => { a.server.closeAllConnections(); a.close(); });

test('Kalender: Monatsende, Schaltjahr und deutscher Tag', () => {
  assert.equal(plusMonate('2026-01-31', 1), '2026-02-28'); assert.equal(plusMonate('2028-01-31', 1), '2028-02-29'); assert.equal(plusMonate('2026-12-31', 3), '2027-03-31'); assert.equal(plusMonate('2026-03-31', -1), '2026-02-28');
  assert.equal(tagVon('2026-06-30T22:30:00Z'), '2026-07-01', 'Sommerzeit'); assert.equal(tagVon('2026-12-31T22:30:00Z'), '2026-12-31'); assert.equal(minus('2026-03-01', 1), '2026-02-28');
  assert.equal(gueltig('2999-01'), false); assert.equal(gueltig("2026-01' OR 1=1"), false); assert.equal(gueltig(heute().slice(0, 7)), true);
});
test('Herkunft, Seiten und Gerät als Tagessummen, ohne Parameter und Personenbezug', async () => {
  const v = (b, ua, c = A) => client()('POST', '/public/visit', { key: c.s.key, ...b }, { ...c.o, 'user-agent': ua }), H = 'Mozilla/5.0 (iPhone) Mobile', P = 'Mozilla/5.0 (Windows NT 10.0)';
  await v({ path: '/speisen/?mail=geheim@example.com', ref: 'https://www.google.de/search?q=geheim' }, H); await v({ path: '/speisen', ref: 'https://aa.example/' }, H); await v({ path: '/index.html', ref: 'https://blog.example/x?token=geheim' }, P); await v({ path: '<script>', ref: '' }, 'Mozilla/5.0 (X11)');
  const s = (await A.c('GET', '/stats?tage=7')).j, o = (l) => Object.fromEntries(l.map((x) => [x.wert, x.n]));
  assert.deepEqual(o(s.seiten), { '/speisen': 2, '/': 1 }); assert.deepEqual(o(s.her), { Google: 1, 'blog.example': 1, 'Direkt aufgerufen': 1 }); assert.deepEqual(o(s.geraete), { Handy: 1, Computer: 2 });
  assert.ok(!JSON.stringify(a.db.all('SELECT * FROM quellen')).includes('geheim')); assert.deepEqual((await C.c('GET', '/stats?tage=7')).j.seiten, []);
  assert.equal((await client()('POST', '/public/visit', { key: A.s.key, path: '/x' }, { origin: 'https://boese.example', 'user-agent': H })).s, 403);
});
test('Zu viele verschiedene Seiten werden zusammengefasst', async () => {
  for (let i = 0; i < 70; i++) a.db.run('INSERT OR IGNORE INTO quellen VALUES(?,?,?,?,1)', C.s.id, minus(heute(), 40), 'seite', '/s' + i);
  for (let i = 0; i < 65; i++) await client()('POST', '/public/visit', { key: C.s.key, path: '/p' + i }, { ...C.o, 'user-agent': 'Mozilla/5.0' });
  assert.ok(a.db.get("SELECT COUNT(*) n FROM quellen WHERE site_id=? AND day=? AND art='seite'", C.s.id, heute()).n <= 61);
});
test('Bericht: richtige Summen, Vergleich nur mit vollem Vormonat, Kunden getrennt', async () => {
  const m = vormonat(), mm = vormonat(m), tag = (x, t) => `${x}-${t}`;
  a.db.run('INSERT INTO visits VALUES(?,?,?,?)', A.s.id, tag(m, '03'), 20, 10); a.db.run('INSERT INTO visits VALUES(?,?,?,?)', A.s.id, tag(m, '28'), 10, 5);
  let b = (await A.c('GET', '/bericht?monat=' + m)).j; assert.equal(b.summe.visitors, 15); assert.equal(b.summe.views, 30); assert.equal(b.davor, null, 'ohne volle Daten kein Vergleich'); assert.equal(b.kunde, 'Kunde aa'); assert.equal(b.tage[0].day, m + '-01');
  a.db.run('INSERT INTO visits VALUES(?,?,?,?)', A.s.id, tag(mm, '01'), 9, 6); b = (await A.c('GET', '/bericht?monat=' + m)).j; assert.equal(b.davor.visitors, 6);
  assert.equal((await A.c('GET', '/bericht?monat=' + heute().slice(0, 7))).j.davor, null, 'laufender Monat wird nicht verglichen');
  assert.equal((await A.c('GET', `/bericht?monat=${m}&customer=${C.k}`)).j.kunde, 'Kunde aa', 'die Kundennummer eines anderen ändert nichts');
  assert.equal((await C.c('GET', '/bericht?monat=' + m)).j.summe.visitors, 0); assert.equal((await A.c('GET', '/bericht?monat=2999-01')).s, 400); assert.equal((await client()('GET', '/bericht')).s, 401); assert.equal((await ag('GET', '/bericht')).s, 404);
});
test('Erledigte Wünsche stehen im Bericht, zurückgenommene nicht', async () => {
  const w = async (t) => (await A.c('POST', '/wishes', { site_id: A.s.id, text: t }), a.db.get('SELECT id FROM wishes WHERE text=?', t).id), x = await w('Logo tauschen'), y = await w('Farbe ändern');
  await ag('PATCH', '/wishes/' + x, { status: 'erledigt' }); await ag('PATCH', '/wishes/' + y, { status: 'erledigt' }); await ag('PATCH', '/wishes/' + y, { status: 'neu' });
  assert.deepEqual((await A.c('GET', '/bericht?monat=' + heute().slice(0, 7))).j.wuensche, ['Logo tauschen']);
});
test('Senden: nur die Agentur, nur an den richtigen Kunden, mit HTML ohne fremden Code', async () => {
  const m = vormonat(), echt = globalThis.fetch;
  assert.equal((await A.c('POST', `/customers/${A.k}/bericht`, { monat: m })).s, 403); assert.equal((await ag('POST', `/customers/${A.k}/bericht`, { monat: m })).s, 400, 'ohne E-Mail-Versand');
  globalThis.fetch = async (x, o) => { if (!String(x).startsWith('https://api.brevo.com/')) return echt(x, o); post.push({ x, ...o, b: JSON.parse(o.body) }); return new Response('{"messageId":"1"}', { status: 201 }); };
  try {
    assert.equal((await ag('PUT', '/admin/mail', { art: 'brevo', key: 'xkeysib-0123456789abcdef', from: 'studio@example.com' })).s, 200);
    assert.deepEqual((await ag('POST', `/customers/${A.k}/bericht`, { monat: m, notiz: 'Hallo <img src=x>' })).j, { gesendet: 1, an: 1 });
    const p = post.at(-1); assert.deepEqual(p.b.to, [{ email: 'aa@example.com' }]); assert.deepEqual(p.b.replyTo, { email: 'chef@example.com' }); assert.equal(p.headers['api-key'], 'xkeysib-0123456789abcdef');
    assert.ok(p.b.htmlContent.includes('Kunde') || p.b.htmlContent.includes('Seite aa')); assert.ok(!p.b.htmlContent.includes('<img')); assert.ok(!p.b.htmlContent.includes('localhost'), 'kein Link, den der Kunde nicht öffnen kann');
    await A.c('PATCH', '/me', { bericht: false }); assert.equal((await ag('POST', `/customers/${A.k}/bericht`, { monat: m })).s, 400, 'abbestellt ist abbestellt');
    const n = post.length, id = (await C.c('POST', '/wishes', { site_id: C.s.id, text: 'Bitte' }), a.db.get("SELECT id FROM wishes WHERE text='Bitte'").id), vor = post.length;
    await ag('PATCH', '/wishes/' + id, { status: 'erledigt', answer: 'Fertig' }); const neu = post.slice(vor); assert.deepEqual(neu.map((x) => x.b.to[0].email), ['cc@example.com'], 'nur der betroffene Kunde'); assert.ok(n <= vor);
  } finally { globalThis.fetch = echt; }
  const st = JSON.stringify((await ag('GET', '/admin/status')).j); assert.ok(!st.includes('xkeysib') && !a.db.setting('smtp').includes('xkeysib'));
  assert.equal((await ag('GET', '/customers/' + A.k)).j.berichte[0].monat, m);
});
