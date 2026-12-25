import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { packen, auspacken, aktualisierer } from '../windows/aktualisieren.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), warte = (ms) => new Promise((r) => setTimeout(r, ms)), sha = (b) => createHash('sha256').update(b).digest('hex');
const jetzt = JSON.parse(readFileSync(join(ROOT, 'package.json'))).version, [gross, klein] = jetzt.split('.').map(Number), NEU = `${gross}.${klein + 1}.0`, NEUER = `${gross}.${klein + 2}.0`;
const bis = async (fn, was, ms = 20000) => { const e = Date.now() + ms; let x; while (Date.now() < e) { x = await fn().catch(() => null); if (x) return x; await warte(100); } throw new Error('Kam nicht: ' + was); };

function programm(version, aendern = (p, d) => d) { // alle Dateien des Programms, ohne node_modules
  const l = []; for (const t of ['app', 'server', 'website', 'windows']) for (const e of readdirSync(join(ROOT, t), { recursive: true, withFileTypes: true })) if (e.isFile()) { const f = join(e.parentPath, e.name), p = f.slice(ROOT.length + 1); l.push([p, Buffer.from(aendern(p, readFileSync(f)))]); }
  return [['package.json', Buffer.from(JSON.stringify({ version, type: 'module' }))], ...l];
}
async function quelle() { // steht für den Ort, an dem die Updates liegen
  const Q = { dateien: {}, abrufe: [], stelle(version, l, extra = {}) { const p = packen(l, 1), datei = `agentur-app-${version}.paket`; Q.dateien = { [datei]: p, 'update.json': JSON.stringify({ version, datei, sha256: sha(p), ...extra }) }; } };
  const s = http.createServer((q, r) => { const f = q.url.slice(1); Q.abrufe.push({ f, h: q.headers }); if (!(f in Q.dateien)) { r.statusCode = 404; return r.end(); } r.end(Q.dateien[f]); }); await new Promise((r) => s.listen(0, r));
  Q.url = `http://localhost:${s.address().port}/`; Q.zu = () => { s.closeAllConnections(); s.close(); }; return Q;
}
function installiert() { // Programmordner wie nach dem Installer, node_modules liegt eine Ebene höher und gilt für alle Versionen
  const wurzel = mkdtempSync(join(tmpdir(), 'upd-')), ziel = join(wurzel, 'programm'); mkdirSync(ziel); symlinkSync(join(ROOT, 'node_modules'), join(wurzel, 'node_modules'));
  for (const t of ['app', 'server', 'website', 'windows', 'package.json']) cpSync(join(ROOT, t), join(ziel, t), { recursive: true }); return { wurzel, ziel, daten: join(wurzel, 'daten') };
}
const PORT = 30000 + Math.floor(Math.random() * 9000); let zaehler = 0;
function start(o, Q, nach = 300) {
  const port = PORT + zaehler++, u = `http://localhost:${port}`, p = spawn(process.execPath, ['--no-warnings', join(o.ziel, 'windows', 'start.mjs')], { env: { PATH: process.env.PATH, HOME: o.wurzel, DATA_DIR: o.daten, AGENTUR_PORT: String(port), NICHT_OEFFNEN: '1', UPDATE_QUELLE: Q.url, UPDATE_NACH: String(nach) } }); let aus = ''; p.stdout.on('data', (d) => { aus += d; }); p.stderr.on('data', (d) => { aus += d; }); let cookie = o.cookie || '';
  const f = async (m, w, b) => { const r = await fetch(u + '/api' + w, { method: m, headers: { cookie, connection: 'close', ...(m !== 'GET' && { origin: u }) }, body: b && JSON.stringify(b) }); const s = r.headers.getSetCookie().find((x) => x.startsWith('sid=')); if (s) o.cookie = cookie = s.split(';')[0]; return { s: r.status, v: r.headers.get('x-version'), j: await r.json() }; };
  return { f, u, p, aus: () => aus, laeuft: () => bis(async () => (await f('GET', '/me')).j.state, 'Start\n' + aus), zu: async () => { const e = new Promise((r) => p.once('exit', r)); p.kill('SIGTERM'); await e; } };
}
const anmelden = async (a, o) => { await a.laeuft(); assert.equal((await a.f('POST', '/setup', { code: readFileSync(join(o.daten, 'einrichtung.txt'), 'utf8').trim(), name: 'Du', agency: 'Studio Test', email: 'a@example.com', password: 'ein-langes-passwort' })).s, 200); await a.f('POST', '/2fa/skip', {}); };

test('Update kommt von selbst: neue Version läuft, Daten und Anmeldung bleiben', { timeout: 60000 }, async () => {
  const Q = await quelle(), o = installiert(); let a = start(o, Q, 60000);
  try {
    await anmelden(a, o); const k = await a.f('POST', '/customers', { name: 'Mein Kunde' }); assert.equal(k.s, 200); assert.equal((await a.f('GET', '/admin/status')).j.version, jetzt);
    Q.stelle(NEU, programm(NEU, (p, d) => (p === 'server/neu.json' ? JSON.stringify({ version: NEU, punkte: ['Probe'] }) : d))); assert.equal((await a.f('POST', '/admin/update', {})).j.stand, 'sucht');
    const s = await bis(async () => { const x = await a.f('GET', '/admin/status'); return x.v === NEU && x; }, 'neue Version\n' + a.aus()); assert.equal(s.j.version, NEU); assert.deepEqual(s.j.neu, ['Probe']);
    assert.ok((await a.f('GET', '/customers')).j.some((x) => x.name === 'Mein Kunde')); assert.equal(a.p.exitCode, null, 'das Programm lief die ganze Zeit'); assert.ok(existsSync(join(o.daten, 'sicherungen', `vor-update-${NEU}.db`)));
    assert.ok(Q.abrufe.length >= 2 && Q.abrufe.every((x) => /^(update\.json|agentur-app-[\d.]+\.paket)$/.test(x.f) && !x.h.cookie && !x.h.origin), 'es geht nichts nach draußen');
    await a.zu(); a = start(o, Q, 60000); await a.laeuft(); assert.equal((await a.f('GET', '/admin/status')).j.version, NEU, 'auch nach einem Neustart'); assert.equal((await fetch(a.u + '/')).status, 200);
    Q.stelle(NEUER, programm(NEUER)); await a.f('POST', '/admin/update', {}); await bis(async () => (await a.f('GET', '/me')).v === NEUER, 'zweites Update'); assert.deepEqual(readdirSync(join(o.ziel, 'versionen')).filter((x) => /^\d/.test(x)).sort((a, b) => a.localeCompare(b, 'de', { numeric: true })), [NEU, NEUER]);
  } finally { await a.zu(); Q.zu(); rmSync(o.wurzel, { recursive: true, force: true }); }
});
test('Kaputte Updates: die laufende Version bleibt und die kaputte wird nicht noch einmal versucht', { timeout: 90000 }, async () => {
  const Q = await quelle(), o = installiert(), a = start(o, Q, 60000);
  const versuche = async () => { await a.f('POST', '/admin/update', {}); return bis(async () => { const s = (await a.f('GET', '/admin/status')).j.update; return !/sucht|laedt|bereit|neu/.test(s.stand) && s; }, 'Ergebnis'); };
  try {
    await anmelden(a, o); assert.equal((await versuche()).stand, 'offline', 'noch kein Ort für Updates');
    Q.stelle(NEU, programm(NEU)); const g = Q.dateien[`agentur-app-${NEU}.paket`]; Q.dateien[`agentur-app-${NEU}.paket`] = g.subarray(0, -9); assert.equal((await versuche()).stand, 'offline', 'halb angekommen'); assert.ok(!existsSync(join(o.ziel, 'versionen', NEU)));
    Q.stelle(NEU, programm(NEU), { node: '99.0.0' }); assert.equal((await versuche()).stand, 'installer');
    Q.stelle(NEU, programm(NEU, (p, d) => (p === 'server/app.js' ? 'export const createApp = (;' : d))); assert.equal((await versuche()).stand, 'gesperrt', 'lässt sich nicht laden'); assert.equal((await a.f('GET', '/admin/status')).j.version, jetzt);
    Q.stelle(NEUER, programm(NEUER, (p, d) => (p === 'server/app.js' ? d.toString().replace('export function createApp(', "export function createApp() { throw new Error('Probe: startet nicht'); }\nfunction alt(") : d))); await a.f('POST', '/admin/update', {});
    await bis(async () => JSON.parse(readFileSync(join(o.ziel, 'versionen', 'gesperrt.json'))).includes(NEUER), 'Sperre'); await a.laeuft(); assert.equal((await a.f('GET', '/admin/status')).j.version, jetzt, 'die alte Version läuft wieder'); assert.match(readFileSync(join(o.daten, 'fehler.txt'), 'utf8'), /Probe: startet nicht/);
    const n = Q.abrufe.length; assert.equal((await versuche()).stand, 'gesperrt'); assert.equal(Q.abrufe.length, n + 1, 'das Paket wird nicht noch einmal geladen');
    Q.stelle(jetzt, programm(jetzt)); assert.equal((await versuche()).stand, 'aktuell');
  } finally { await a.zu(); Q.zu(); rmSync(o.wurzel, { recursive: true, force: true }); }
});
test('Stürzt eine neue Version beim Starten ganz ab, läuft nach dem nächsten Öffnen wieder die alte', { timeout: 60000 }, async () => {
  const Q = await quelle(), o = installiert(); let a = start(o, Q, 60000);
  try {
    await anmelden(a, o); Q.stelle(NEU, programm(NEU, (p, d) => (p === 'server/app.js' ? d.toString().replace('export function createApp(', 'export function createApp() { process.exit(3); }\nfunction alt(') : d)));
    const weg = new Promise((r) => a.p.once('exit', r)); await a.f('POST', '/admin/update', {}); assert.equal(await weg, 3); a = start(o, Q, 60000); await a.laeuft(); assert.equal((await a.f('GET', '/admin/status')).j.version, jetzt); assert.deepEqual(JSON.parse(readFileSync(join(o.ziel, 'versionen', 'gesperrt.json'))), [NEU]);
  } finally { await a.zu(); Q.zu(); rmSync(o.wurzel, { recursive: true, force: true }); }
});
test('Paket: Pfade nach draußen und fremde Angaben werden abgelehnt', async () => {
  assert.deepEqual(auspacken(packen([['a/b.js', Buffer.from('x')], ['.x/@y-z', Buffer.alloc(0)]])).map(([p, d]) => [p, d.toString()]), [['a/b.js', 'x'], ['.x/@y-z', '']]);
  for (const p of ['../x', 'a/../../x', '/etc/x', 'C:/x', 'a\\b', 'a//b', '.', 'a/', 'a.']) assert.throws(() => auspacken(packen([[p, Buffer.from('x')]])), /ungültig/, p);
  const lager = mkdtempSync(join(tmpdir(), 'lager-')), sehen = async (m) => { const u = aktualisierer({ lager, version: '1.0.0', quelle: 'http://x/', holen: async () => new Response(typeof m === 'string' ? m : JSON.stringify(m)) }); await u.suchen(); return u.status().stand; };
  for (const m of ['kein json', {}, { version: '../2', sha256: 'a'.repeat(64) }, { version: '2.0.0', sha256: 'a'.repeat(64), datei: '../boese.paket' }, { version: '2.0.0', sha256: 'zu kurz', datei: 'agentur-app-2.0.0.paket' }]) assert.equal(await sehen(m), 'offline'); assert.deepEqual(readdirSync(lager), []); rmSync(lager, { recursive: true });
});
test('Ohne Starter, zum Beispiel auf einem Server, gibt es keinen Update-Knopf; die Neuigkeiten passen zur Version', async () => {
  const { createApp } = await import('../server/app.js'), a = createApp({ env: { SETUP_CODE: 'c', TEST_OHNE_2FA: '1', PUBLIC_URL: 'http://localhost:1' }, dir: ':memory:' }); await new Promise((r) => a.server.listen(0, r)); const u = `http://localhost:${a.server.address().port}/api`; let cookie = '';
  const f = async (m, w, b) => { const r = await fetch(u + w, { method: m, headers: { cookie, origin: 'http://localhost:1' }, body: b && JSON.stringify(b) }); const s = r.headers.getSetCookie()[0]; if (s) cookie = s.split(';')[0]; return r; };
  assert.equal((await f('GET', '/me')).headers.get('x-version'), null, 'Fremde sehen die Version nicht'); assert.equal((await f('POST', '/admin/update', {})).status, 401);
  await f('POST', '/setup', { code: 'c', name: 'x', agency: 'S', email: 'a@example.com', password: 'ein-langes-passwort' }); await f('POST', '/2fa/skip', {}); const s = await (await f('GET', '/admin/status')).json(); assert.equal(s.update, null); assert.equal(s.version, jetzt); assert.ok(s.neu.length, 'server/neu.json gehört zur aktuellen Version');
  assert.equal((await f('POST', '/admin/update', {})).status, 400); a.server.closeAllConnections(); a.close();
});
