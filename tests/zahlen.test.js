import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { heute } from '../server/zeit.js';
test('Verlauf: Summen, Vergleich und Trennung der Kunden', async () => {
  const a = createApp({ env: { SETUP_CODE: 'c', TEST_OHNE_2FA: '1', PUBLIC_URL: 'http://localhost:1' }, dir: ':memory:' }); await new Promise((r) => a.server.listen(0, r));
  const u = 'http://localhost:' + a.server.address().port + '/api'; let cookie = '';
  const p = async (m, x, b) => { const r = await fetch(u + x, { method: m, headers: { cookie, ...(b && { origin: 'http://localhost:1' }) }, body: b && JSON.stringify(b) }); const s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; return { s: r.status, j: await r.json() }; };
  await p('POST', '/setup', { code: 'c', name: 'x', email: 'a@example.com', password: 'ein-langes-passwort', demo: true }); await p('POST', '/2fa/skip', {});
  const sites = (await p('GET', '/sites')).j, sum = (r, k = 'visitors') => r.reduce((n, x) => n + x[k], 0), all = (await p('GET', '/stats?tage=30')).j;
  assert.equal(all.tage.length, 30); assert.equal(all.davor.length, 30); assert.equal(all.tage.at(-1).day, heute());
  assert.equal(sum(all.tage), sites.reduce((n, s) => n + s.visitors, 0)); assert.equal(sum(all.tage, 'inquiries'), 4);
  assert.ok(all.seit < heute()); assert.equal((await p('GET', '/stats?tage=90')).j.davor, null, 'kein Vergleich ohne vollständige Daten davor');
  const [b, k] = [/Bäckerei/, /Schreinerei/].map((n) => sites.find((s) => n.test(s.name)));
  await p('POST', '/view-as', { customer_id: b.customer_id });
  assert.equal(sum((await p('GET', '/stats?tage=30')).j.tage), b.visitors, 'Kunde sieht nur die eigene Summe'); assert.equal((await p('GET', '/stats?site=' + k.id)).s, 404);
  a.server.closeAllConnections(); a.close();
});
