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
