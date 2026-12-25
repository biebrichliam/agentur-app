import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { createApp } from '../server/app.js';
import { totpAt } from '../server/security.js';
const PW = 'ein-langes-passwort', B = 'http://localhost:47821', code = (s, d = 0) => totpAt(s, Math.floor(Date.now() / 30000) + d);
const postamt = async () => { // kleiner Mailserver, der alles annimmt
  const post = [], server = createServer((s) => { let daten = null; s.on('error', () => {}); s.write('220 test\r\n'); s.on('data', (d) => { for (const z of String(d).split('\r\n')) { if (daten !== null) { if (z === '.') { post.push(Buffer.from(daten.split('\n\n').slice(1).join('\n\n').replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString()); daten = null; s.write('250 ok\r\n'); } else daten += z + '\n'; } else if (/^DATA/i.test(z)) { daten = ''; s.write('354 los\r\n'); } else if (/^QUIT/i.test(z)) s.end('221 bis bald\r\n'); else if (z) s.write('250 ok\r\n'); } }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); return { post, server, url: `smtp://127.0.0.1:${server.address().port}` };
};
const link = async (post, n) => { for (let i = 0; i < 60 && post.length <= n; i++) await new Promise((r) => setTimeout(r, 25)); return post[n]?.match(/#link\/([\w-]+)/)?.[1]; };
const auf = async (env = {}) => {
  const amt = await postamt(), a = createApp({ env: { SETUP_CODE: 'c', TEST_OHNE_2FA: '1', PUBLIC_URL: B, SMTP_URL: amt.url, MAIL_FROM: 'Studio <studio@example.com>', ...env }, dir: ':memory:' }); await new Promise((r) => a.server.listen(0, r));
  const wer = () => { let cookie = ''; return async (m, x, b) => { const r = await fetch(`http://localhost:${a.server.address().port}/api${x}`, { method: m, headers: { cookie, origin: B }, body: b && JSON.stringify(b) }), s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; return { s: r.status, ...(await r.json()) }; }; };
  return { ...a, wer, post: amt.post, zu() { a.server.closeAllConnections(); a.close(); amt.server.close(); } };
};
const einrichten = async (p) => { const { secret } = await p('POST', '/2fa/start', {}); const r = await p('POST', '/2fa/confirm', { code: code(secret, -1) }); assert.equal(r.s, 200); return secret; };

test('Name ändern: nur der eigene, leer geht nicht', async () => {
  const x = await auf(), p = x.wer(); await p('POST', '/setup', { code: 'c', name: 'Kim Alt', email: 'a@example.com', password: PW });
  assert.equal((await p('PATCH', '/me', { name: 'Zu früh' })).s, 401); await p('POST', '/2fa/skip', {});
  await p('PATCH', '/me', { accent: '#123456' }); assert.equal((await p('PATCH', '/me', { name: '  Kim Neu ' })).accent, '#123456'); const me = await p('GET', '/me'); assert.equal(me.name, 'Kim Neu'); assert.equal(me.prefs.accent, '#123456');
  assert.equal((await p('PATCH', '/me', { name: '  ' })).s, 400); assert.equal((await p('PATCH', '/me', { name: 5 })).s, 400); assert.equal((await p('GET', '/me')).name, 'Kim Neu'); x.zu();
});
test('Agentur: Handy weg, dann Passwort und Handy weg', async () => {
  const x = await auf(), p = x.wer(), q = x.wer(), v = x.wer(), E = { email: 'a@example.com', password: PW }; await p('POST', '/setup', { code: 'c', name: 'Kim', ...E }); const alt = await einrichten(p);
  assert.equal((await v('POST', '/2fa/forgot', {})).s, 401, 'ohne Passwort gibt es keinen Link'); assert.equal((await q('POST', '/login', E)).next, '2fa'); const m = await q('GET', '/me'); assert.equal(m.mailReady && m.role, 'agency');
  assert.equal((await q('POST', '/2fa/forgot', {})).an, E.email); const t = await link(x.post, 0); assert.match(x.post[0], /Öffne den Link an dem Computer/); assert.equal((await v('GET', '/link/' + t)).kind, 'mfa');
  assert.equal((await v('POST', '/link/' + t, { password: 'falsch-falsch-1' })).s, 400, 'Link allein reicht nicht'); assert.equal((await p('GET', '/overview')).s, 200, 'bis dahin ändert sich nichts');
  assert.equal((await v('POST', '/link/' + t, { password: PW })).next, '2fa-setup'); assert.equal((await p('GET', '/overview')).s, 401, 'alle Geräte abgemeldet'); assert.equal((await v('POST', '/link/' + t, { password: PW })).s, 404, 'nur einmal');
  const neu = await einrichten(v); assert.notEqual(neu, alt); await link(x.post, 1); assert.match(x.post[1], /wurde gerade zurückgesetzt/); assert.doesNotMatch(x.post[1], /#link/);
  // Passwort vergessen, Handy noch da: Zwei-Faktor bleibt
  await v('POST', '/forgot', { email: 'A@example.com' }); const t2 = await link(x.post, 2); assert.match(x.post[2], /auch dein Handy weg/); assert.equal((await q('GET', '/link/' + t2)).totp, true); assert.equal((await q('POST', '/link/' + t2, { password: 'zweites-passwort' })).next, '2fa'); assert.equal((await q('GET', '/overview')).s, 401);
  // Beides weg
  await v('POST', '/forgot', { email: E.email }); const t3 = await link(x.post, 3); assert.equal((await q('POST', '/link/' + t3, { password: 'kurz', handy: 'on' })).s, 400); assert.equal((await q('POST', '/link/' + t3, { password: 'drittes-passwort', handy: 'on' })).next, '2fa-setup'); assert.equal((await q('GET', '/overview')).s, 401, 'erst neu einrichten'); await einrichten(q); assert.equal((await q('GET', '/overview')).s, 200);
  assert.equal((await v('POST', '/login', { ...E, password: 'zweites-passwort' })).s, 401); await v('POST', '/forgot', { email: 'niemand@example.com' }); await new Promise((r) => setTimeout(r, 80)); assert.equal(x.post.length, 5, 'unbekannte Adresse bekommt nichts');
  for (let i = 0; i < 2; i++) assert.equal((await q('POST', '/2fa/forgot', {})).s, 200); assert.equal((await q('POST', '/2fa/forgot', {})).s, 429); x.zu();
});
test('Kunde: neuer Zugang, eigener Name, Zwei-Faktor freiwillig und zurücksetzbar', async () => {
  const x = await auf(), p = x.wer(), k = x.wer(), z = x.wer(), E = { email: 'b@example.com', password: 'ein-kunden-passwort' }; await p('POST', '/setup', { code: 'c', name: 'Kim', email: 'a@example.com', password: PW }); await p('POST', '/2fa/skip', {}); await p('PUT', '/admin/bereich', { bereich: 'app' });
  const id = (await p('POST', '/customers', { name: 'Friseur Test' })).id, t = (await p('POST', `/customers/${id}/invite`, { email: E.email })).link.split('#link/')[1];
  assert.equal((await k('POST', '/link/' + t, { name: 'Ina Haber', password: E.password })).next, 'app'); let me = await k('GET', '/me'); assert.deepEqual([me.name, me.role, me.customer.name, me.totp], ['Ina Haber', 'customer', 'Friseur Test', false]);
  await k('PATCH', '/me', { name: 'Ina Neu' }); assert.equal((await k('GET', '/me')).name, 'Ina Neu'); assert.equal((await p('GET', '/me')).name, 'Kim'); const s = await einrichten(k);
  assert.equal((await z('POST', '/login', E)).next, '2fa'); assert.equal((await z('GET', '/overview')).s, 401); assert.equal((await z('POST', '/login/2fa', { code: code(s) })).next, 'app');
  await z('POST', '/2fa/forgot', {}); const u = await link(x.post, 2); assert.match(x.post[1], /Ina Haber \(Friseur Test\) hat die Einladung angenommen/); assert.equal((await k('POST', '/link/' + u, { password: E.password })).next, 'app'); assert.equal((await k('GET', '/me')).totp, false); assert.equal((await z('GET', '/overview')).s, 401);
  x.db.run('UPDATE users SET locked=1 WHERE email=?', E.email); await z('POST', '/forgot', { email: E.email }); assert.equal((await z('POST', '/link/' + (await link(x.post, 4)), { password: 'neues-kunden-passwort' })).s, 403, 'gesperrt bleibt gesperrt'); x.zu();
});
test('Ohne Versand oder ohne feste Adresse geht kein Link raus', async () => {
  const x = await auf({ SMTP_URL: '' }), p = x.wer(); await p('POST', '/setup', { code: 'c', name: 'Kim', email: 'a@example.com', password: PW }); await einrichten(p); const r = await p('POST', '/2fa/forgot', {}); assert.equal(r.s, 400); assert.match(r.error, /E-Mail-Versand/); assert.equal((await p('POST', '/forgot', { email: 'a@example.com' })).mailReady, false); x.zu();
  const y = await auf({ PUBLIC_URL: '' }), { request } = await import('node:http'); const s = await new Promise((r) => { const q = request({ port: y.server.address().port, method: 'POST', path: '/api/forgot', headers: { host: 'boese.example', origin: 'http://boese.example' } }, (a) => { a.resume(); r(a.statusCode); }); q.end(JSON.stringify({ email: 'a@example.com' })); }); assert.equal(s, 400); y.zu();
});
