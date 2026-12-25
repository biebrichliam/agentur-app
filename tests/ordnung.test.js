import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { unseal } from '../server/security.js';
const B = 'http://localhost:47821';
const auf = async (dir = ':memory:') => {
  const a = createApp({ env: { SETUP_CODE: 'c', TEST_OHNE_2FA: '1', PUBLIC_URL: B }, dir }); await new Promise((r) => a.server.listen(0, r)); let cookie = '';
  const ag = async (m, x, b) => { const r = await fetch(`http://localhost:${a.server.address().port}/api${x}`, { method: m, headers: { cookie, origin: B }, body: b && JSON.stringify(b) }), s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; return r.json(); };
  await ag('POST', '/setup', { code: 'c', name: 'Kim', email: 'a@example.com', password: 'ein-langes-passwort', demo: true }); await ag('POST', '/2fa/skip', {});
  return { ...a, ag, zu() { a.server.closeAllConnections(); a.close(); } };
};
test('Posteingang: Neues steht oben, erledigte Wünsche unten', async () => {
  const x = await auf(), i = await x.ag('GET', '/inquiries'), w = await x.ag('GET', '/wishes');
  assert.ok(i.length > 2); assert.deepEqual(i.map((e) => e.created), i.map((e) => e.created).sort((a, b) => b - a));
  assert.ok(w.length > 1); const fertig = w.map((e) => e.status === 'erledigt'); assert.deepEqual(fertig, [...fertig].sort((a, b) => a - b)); x.zu();
});
test('Startklar nennt den nächsten offenen Punkt', async () => {
  const x = await auf(), { start } = await x.ag('GET', '/overview'), { punkte } = await x.ag('GET', '/admin/status');
  assert.equal(start.naechstes, punkte.find((p) => !p.ok).titel); assert.equal(start.fertig, punkte.filter((p) => p.ok).length); x.zu();
});
test('App-Passwort von Google: Leerzeichen fallen weg, bei anderen Anbietern nicht', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentur-')), x = await auf(dir), v = { port: 465, user: 'a@example.com', from: 'a@example.com' }, pass = () => JSON.parse(unseal(x.db.setting('smtp'), readFileSync(join(dir, 'secret.key')))).pass;
  await x.ag('PUT', '/admin/mail', { ...v, host: 'smtp.gmail.com', pass: 'abcd efgh ijkl mnop' }); assert.equal(pass(), 'abcdefghijklmnop');
  await x.ag('PUT', '/admin/mail', { ...v, host: 'mail.example.com', pass: 'mit leer zeichen' }); assert.equal(pass(), 'mit leer zeichen'); x.zu();
});
