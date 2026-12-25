import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createECDH, randomBytes } from 'node:crypto';
import * as webpush from 'web-push';
import { openDb } from '../server/db.js';
import { notifier } from '../server/notify.js';

test('E-Mail geht über SMTP raus', async () => {
  let mail = ''; const srv = net.createServer((s) => { let data = false; s.write('220 x\r\n'); s.on('data', (d) => { const t = d.toString(); if (data) { mail += t; if (/\r\n\.\r\n$/.test(t)) { data = false; s.write('250 ok\r\n'); } return; } for (const l of t.split('\r\n').filter(Boolean)) { if (/^DATA/i.test(l)) { data = true; s.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) s.end('221 bye\r\n'); else s.write('250 ok\r\n'); } }); s.on('error', () => {}); });
  await new Promise((r) => srv.listen(0, r)); const db = openDb(':memory:');
  const n = notifier(db, { SMTP_URL: `smtp://127.0.0.1:${srv.address().port}`, MAIL_FROM: 'Studio <a@example.com>' });
  assert.equal(await n.mail('b@example.com', 'Neue Anfrage', 'Hallo'), true);
  assert.match(mail, /Subject: Neue Anfrage/); assert.equal(db.get('SELECT status FROM outbox').status, 'gesendet');
  srv.close(); db.close();
});
test('Push-Nachricht lässt sich mit den eigenen Schlüsseln bauen', async () => {
  const db = openDb(':memory:'), n = notifier(db, {}), e = createECDH('prime256v1'); e.generateKeys();
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: e.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') } };
  assert.equal(n.validSub(sub), true); assert.equal(n.validSub({ ...sub, endpoint: 'https://boese.example/x' }), false);
  const k = JSON.parse(db.setting('vapid')), r = await webpush.generateRequestDetails(sub, '{"title":"x"}', { TTL: 60, vapidDetails: { subject: 'mailto:a@example.com', ...k } });
  assert.equal(r.method, 'POST'); assert.ok(r.headers.Authorization); db.close();
});
test('Antworten kommen beim Besucher an, liegengebliebene lassen sich nachschicken', async () => {
  const { createApp } = await import('../server/app.js'), { totpAt } = await import('../server/security.js');
  const post = [], voll = /voll@/; // kleiner Mailserver, der ein Postfach ablehnt
  const srv = net.createServer((s) => { let data = false, t = ''; s.write('220 x\r\n'); s.on('error', () => {}); s.on('data', (d) => { d = d.toString(); if (data) { t += d; if (/\r\n\.\r\n$/.test(t)) { data = false; post.push(t.replace(/=\r\n/g, '')); t = ''; s.write('250 ok\r\n'); } return; } for (const l of d.split('\r\n').filter(Boolean)) { if (/^DATA/i.test(l)) { data = true; s.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) s.end('221 bye\r\n'); else s.write(/^RCPT/i.test(l) && voll.test(l) && sperre ? '550 voll\r\n' : '250 ok\r\n'); } }); });
  let sperre = true; await new Promise((r) => srv.listen(0, r));
  const app = createApp({ env: { SETUP_CODE: 'c', SMTP_URL: `smtp://127.0.0.1:${srv.address().port}`, MAIL_FROM: 'Studio <post@studio.example>' }, dir: ':memory:' });
  await new Promise((r) => app.server.listen(0, r)); const base = 'http://localhost:' + app.server.address().port;
  const client = () => { let ck = ''; return async (m, p, b, h = {}) => { const r = await fetch(base + p, { method: m, headers: { ...(ck && { cookie: ck }), origin: base, ...h }, body: b && JSON.stringify(b) }), sc = r.headers.getSetCookie().find((x) => x.startsWith('sid=')); if (sc) ck = sc.split(';')[0]; return { s: r.status, j: await r.json() }; }; };
  const ag = client(), PW = 'ein-langes-passwort'; await ag('POST', '/api/setup', { code: 'c', agency: 'Studio', name: 'Lo', email: 'chef@studio.example', password: PW, demo: true });
  const geheim = (await ag('POST', '/api/2fa/start', {})).j.secret;
  assert.equal((await ag('POST', '/api/2fa/confirm', { code: 'falsch' })).s, 400, 'Vertippt ist nicht abgemeldet'); await ag('POST', '/api/2fa/confirm', { code: totpAt(geheim, Math.floor(Date.now() / 30000)) });
  assert.equal((await ag('POST', '/api/password', { old: 'falsch', password: PW })).s, 400);
  const k = (await ag('POST', '/api/customers', { name: 'Friseur' })).j.id, s = (await ag('POST', '/api/sites', { name: 'Friseur', url: 'https://f.example', customer_id: k })).j.id, key = (await ag('GET', '/api/sites/' + s)).j.key;
  const frage = async (email) => { assert.equal((await client()('POST', '/api/public/inquiry', { key, name: 'Berta', email, phone: '1', message: 'Samstag frei?', extra: {} }, { origin: 'https://f.example' })).s, 200); return (await ag('GET', '/api/inquiries')).j.find((i) => i.email === email); };
  const mails = (an) => post.filter((t) => t.includes('To: ' + an));
  let i = await frage('berta@example.org'); assert.deepEqual((await ag('POST', `/api/inquiries/${i.id}/reply`, { text: 'Ja, um zehn.' })).j, { mailed: true, reason: '' });
  const m = mails('berta@example.org')[0]; assert.match(m, /^From: Friseur <post@studio\.example>/m); assert.match(m, /^Reply-To: chef@studio\.example/m); assert.match(m, /Ja, um zehn\.[^]*Samstag frei\?/);
  i = await frage('voll@example.org'); assert.equal((await ag('POST', `/api/inquiries/${i.id}/reply`, { text: 'Hallo' })).j.reason, 'fehler');
  const nr = (await ag('GET', '/api/inquiries')).j.find((x) => x.id === i.id).replies[0], weg = `/api/inquiries/${i.id}/replies/${nr.id}/send`; assert.equal(nr.mailed, 0);
  assert.equal((await ag('POST', weg, {})).s, 400); sperre = false; assert.equal((await ag('POST', weg, {})).s, 200); assert.equal(mails('voll@example.org').length, 1); assert.equal((await ag('POST', weg, {})).s, 409, 'nicht doppelt');
  // Andere Kunden kommen nicht heran, erfundene Beispiele werden nie verschickt
  await ag('PUT', '/api/admin/bereich', { bereich: 'browser' });
  const k2 = (await ag('POST', '/api/customers', { name: 'Fremd' })).j.id, link = (await ag('POST', `/api/customers/${k2}/invite`, { email: 'fremd@example.org' })).j.link.split('#link/')[1], fremd = client(); await fremd('POST', '/api/link/' + link, { name: 'F', password: PW });
  assert.equal((await fremd('POST', weg, {})).s, 404); assert.equal((await client()('POST', weg, {})).s, 401);
  const n = post.length, bsp = (await ag('GET', '/api/inquiries')).j.find((x) => x.demo && x.email); assert.equal((await ag('POST', `/api/inquiries/${bsp.id}/reply`, { text: 'x' })).j.reason, 'demo'); assert.equal(post.length, n);
  app.server.closeAllConnections(); app.close(); srv.close();
});
