import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { geraetName } from '../server/security.js';
const PW = 'ein-langes-passwort', B = 'http://localhost:47821', WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', IPH = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const auf = async () => {
  const a = createApp({ env: { SETUP_CODE: 'c', TEST_OHNE_2FA: '1', PUBLIC_URL: B }, dir: ':memory:' }); await new Promise((r) => a.server.listen(0, r));
  const wer = (ua = WIN) => { let cookie = ''; return async (m, x, b) => { const r = await fetch(`http://localhost:${a.server.address().port}${x.startsWith('/app') ? x : '/api' + x}`, { method: m, headers: { cookie, origin: B, 'user-agent': ua }, body: b && JSON.stringify(b) }), s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { t }; } return Array.isArray(j) ? j : { s: r.status, ...j }; }; };
  const ag = wer(); await ag('POST', '/setup', { code: 'c', name: 'Kim', email: 'a@example.com', password: PW }); await ag('POST', '/2fa/skip', {}); await ag('PUT', '/admin/bereich', { bereich: 'app' });
  const id = (await ag('POST', '/customers', { name: 'Friseur Test' })).id, laden = async (m) => (await ag('POST', `/customers/${id}/invite`, { email: m })).link.split('#link/')[1];
  const ina = wer(IPH), E = { email: 'ina@example.com', password: PW }; await ina('POST', '/link/' + (await laden(E.email)), { name: 'Ina', password: PW });
  return { ...a, wer, ag, ina, E, id, laden, person: async (m = E.email) => (await ag('GET', '/admin/status')).zugaenge.find((u) => u.email === m), zu() { a.server.closeAllConnections(); a.close(); } };
};
test('Geräte bekommen lesbare Namen', () => {
  assert.equal(geraetName(WIN), 'Chrome auf Windows'); assert.equal(geraetName(IPH), 'Safari auf iPhone'); assert.equal(geraetName(WIN + ' Edg/140.0'), 'Edge auf Windows'); assert.equal(geraetName('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'), 'Firefox auf Linux');
  assert.equal(geraetName(''), 'unbekanntem Gerät'); assert.equal(geraetName('<script>alert(1)</script>'), 'unbekanntem Gerät');
});
test('Wer ist da, mit welchem Gerät, und einzeln abmelden', async () => {
  const x = await auf(), pc = x.wer(); await pc('POST', '/login', x.E); let u = await x.person(); assert.deepEqual([u.online, u.geraete, u.kunde, !!u.zuletzt], [true, 2, 'Friseur Test', true]);
  const roh = JSON.stringify([await x.ag('GET', '/admin/status'), await x.ag('GET', '/admin/users/' + u.id), await x.ag('GET', '/admin/verlauf')]); for (const f of ['"pw"', '"hash"', '"totp"', '"recovery"', 'scrypt', PW]) assert.ok(!roh.includes(f), f + ' geht nie raus');
  let d = await x.ag('GET', '/admin/users/' + u.id); assert.deepEqual(d.geraete.map((g) => g.geraet).sort(), ['Chrome auf Windows', 'Safari auf iPhone']); assert.ok(d.geraete.every((g) => !g.hier));
  await x.ag('DELETE', `/admin/users/${u.id}/geraete/${d.geraete.find((g) => /iPhone/.test(g.geraet)).id}`, {}); assert.equal((await x.ina('GET', '/overview')).s, 401); assert.equal((await pc('GET', '/overview')).s, 200, 'das andere Gerät bleibt');
  const ich = await x.person('a@example.com'), m = (await x.ag('GET', '/admin/users/' + ich.id)).geraete[0]; assert.equal(m.hier, true); assert.equal((await x.ag('DELETE', `/admin/users/${ich.id}/geraete/${m.id}`, {})).s, 400); d = await x.ag('GET', '/admin/users/' + u.id); await x.ag('DELETE', `/admin/users/${ich.id}/geraete/${d.geraete[0].id}`, {}); assert.equal((await pc('GET', '/overview')).s, 200, 'fremde Nummer trifft niemanden');
  x.db.run('UPDATE sessions SET seen=seen-600000 WHERE user_id=?', u.id); assert.equal((await x.person()).online, false); await pc('GET', '/overview'); assert.equal((await x.person()).online, true, 'jeder Abruf zählt als Lebenszeichen'); await x.ag('PUT', '/admin/bereich', { bereich: '' }); assert.equal((await x.person()).online, false, 'Kundenbereich zu: niemand drin'); x.zu();
});
test('Rauswerfen und wieder hineinlassen', async () => {
  const x = await auf(), u = await x.person(); await x.ag('PATCH', '/admin/users/' + u.id, { locked: true }); assert.equal((await x.ina('GET', '/overview')).s, 401); assert.equal((await x.ina('POST', '/login', x.E)).s, 403); assert.deepEqual([(await x.person()).locked, (await x.person()).geraete], [1, 0]);
  await x.ag('PATCH', '/admin/users/' + u.id, { locked: false }); assert.equal((await x.ina('POST', '/login', x.E)).next, 'app'); assert.equal((await x.ag('PATCH', '/admin/users/' + (await x.person('a@example.com')).id, { locked: true })).s, 400, 'dich selbst kannst du nicht aussperren');
  assert.deepEqual((await x.ag('GET', '/admin/users/' + u.id)).verlauf.map((v) => v.text).reverse(), ['Einladung angenommen', 'Angemeldet mit Safari auf iPhone', 'Von dir gesperrt', 'Wollte trotz Sperre hinein', 'Von dir wieder hineingelassen', 'Angemeldet mit Safari auf iPhone']); x.zu();
});
test('Verlauf zählt Fehlversuche, räumt auf und verschwindet mit dem Zugang', async () => {
  const x = await auf(), z = x.wer(), u = await x.person(); for (let i = 0; i < 3; i++) await z('POST', '/login', { ...x.E, password: 'falsch-falsch-1' }); await z('POST', '/login', { email: 'niemand@example.com', password: 'falsch-falsch-1' });
  const f = (await x.ag('GET', '/admin/verlauf')).filter((v) => v.art === 'falsch'); assert.deepEqual(f.map((v) => [v.name, v.n]), [['Ina', 3]]); assert.equal((await x.ag('GET', '/admin/status')).falsch, 3);
  await x.ina('POST', '/password', { old: PW, password: 'ein-neues-passwort' }); await x.ina('POST', '/logout', {}); const t = (await x.ag('GET', '/admin/users/' + u.id)).verlauf.map((v) => v.text); assert.ok(t.includes('Passwort geändert') && t.includes('Abgemeldet')); assert.equal(t.filter((y) => /^Angemeldet/.test(y)).length, 1, 'Passwortwechsel ist keine neue Anmeldung');
  const ex = await x.ag('GET', '/export?customer=' + x.id); assert.ok(ex.anmeldungen.length > 3 && !JSON.stringify(ex).includes('"hash"')); const vorher = x.db.get('SELECT COUNT(*) n FROM protokoll').n; x.db.run('UPDATE protokoll SET created=? WHERE id=(SELECT MIN(id) FROM protokoll)', new Date(Date.now() - 91 * 864e5).toISOString()); await x.checks(); assert.equal(x.db.get('SELECT COUNT(*) n FROM protokoll').n, vorher - 1, 'nach 90 Tagen weg'); await x.ag('DELETE', '/admin/users/' + u.id, {}); assert.ok(!(await x.ag('GET', '/admin/verlauf')).some((v) => v.name === 'Ina')); x.zu();
});
test('Einladung zurückziehen', async () => {
  const x = await auf(), t = await x.laden('neu@example.com'), e = (await x.ag('GET', '/admin/status')).einladungen; assert.equal(e.length, 1); await x.ag('DELETE', '/admin/invites/' + e[0].id, {}); assert.equal((await x.wer()('GET', '/link/' + t)).s, 404); x.zu();
});
test('Kunden bekommen vom Admin-Bereich nichts zu sehen', async () => {
  const x = await auf(), u = await x.person('a@example.com'); for (const p of ['/admin/status', '/admin/verlauf', '/admin/users/' + u.id]) assert.equal((await x.ina('GET', p)).s, 404, p);
  assert.equal((await x.ina('PATCH', '/admin/users/' + u.id, { locked: true })).s, 404); assert.equal((await x.ina('GET', '/app/admin.js')).s, 404); assert.ok(!JSON.stringify([await x.ina('GET', '/me'), await x.ina('GET', '/overview'), await x.ina('GET', '/export')]).includes('"a@example.com')); x.zu();
});
