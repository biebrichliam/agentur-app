import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
const lauf = async (env) => {
  const a = createApp({ env: { SETUP_CODE: 'c', ...env }, dir: ':memory:' }); await new Promise((r) => a.server.listen(0, r));
  const u = 'http://localhost:' + a.server.address().port, origin = env.PUBLIC_URL || u; let cookie = '';
  const p = async (m, x, b) => { const r = await fetch(u + '/api' + x, { method: m, headers: { cookie, ...(b && { origin }) }, body: b && JSON.stringify(b) }); const s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; return r.status; };
  await p('POST', '/setup', { code: 'c', name: 'x', email: 'a@example.com', password: 'ein-langes-passwort' });
  const out = [await p('GET', '/overview'), await p('POST', '/2fa/skip', {}), await p('GET', '/overview')]; a.server.closeAllConnections(); a.close(); return out;
};
test('Zwei-Faktor überspringen nur lokal', async () => {
  assert.deepEqual(await lauf({ TEST_OHNE_2FA: '1', PUBLIC_URL: 'http://localhost:47821' }), [401, 200, 200]);
  assert.deepEqual(await lauf({ TEST_OHNE_2FA: '1', PUBLIC_URL: 'https://agentur.example' }), [401, 403, 401]);
  assert.deepEqual(await lauf({}), [401, 403, 401]);
});
test('Angefangene Einrichtung: Der Eintrag auf dem Handy bleibt gültig, bis er bestätigt ist', async () => {
  const { totpAt } = await import('../server/security.js'), E = { email: 'a@example.com', password: 'ein-langes-passwort' }, B = 'http://localhost:47821';
  const a = createApp({ env: { SETUP_CODE: 'c', TEST_OHNE_2FA: '1', PUBLIC_URL: B }, dir: ':memory:' }); await new Promise((r) => a.server.listen(0, r)); let cookie = '';
  const p = async (x, b = {}) => { const r = await fetch(`http://localhost:${a.server.address().port}/api${x}`, { method: 'POST', headers: { cookie, origin: B }, body: JSON.stringify(b) }); const s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; return { s: r.status, ...(await r.json()) }; };
  const code = (s, d = 0) => totpAt(s, Math.floor(Date.now() / 30000) + d);
  await p('/setup', { code: 'c', name: 'x', ...E }); const { secret } = await p('/2fa/start'); await p('/2fa/skip'); assert.equal((await p('/login', E)).next, '2fa-setup');
  assert.equal((await p('/2fa/start')).secret, secret, 'gleicher Schlüssel beim nächsten Öffnen'); assert.equal((await p('/2fa/confirm', { code: '000000' })).s, 400); assert.equal((await p('/2fa/confirm', { code: code(secret, -1) })).codes.length > 0, true);
  assert.equal((await p('/2fa/start')).s, 409, 'fertig eingerichtet: Der Schlüssel wird nie wieder gezeigt'); assert.equal((await p('/login', E)).next, '2fa'); assert.equal((await p('/login/2fa', { code: code(secret) })).next, 'app');
  a.db.run("UPDATE users SET totp='kaputt', totp_on=0"); await p('/login', E); assert.notEqual((await p('/2fa/start')).secret, secret); a.server.closeAllConnections(); a.close();
});
