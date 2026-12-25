// Startet Website und App auf diesem Computer. Nur von hier aus erreichbar, nicht aus dem Netz.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { aktualisierer } from './aktualisieren.mjs';
const PORT = Number(process.env.AGENTUR_PORT) || 47821, URL_ = `http://localhost:${PORT}`;
const QUELLE = process.env.UPDATE_QUELLE || 'https://raw.githubusercontent.com/biebrichliam/agentur-app/main/update/', NACH = Number(process.env.UPDATE_NACH) || 3000;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
/** Fragt die eigene App ab, immer über eine frische Verbindung. null heißt: Der Computer lässt die Abfrage nicht zu, zum Beispiel wegen eines Virenscanners. Das ist kein Fehler der App. */
const antwort = (pfad) => new Promise((r) => {
  const q = http.get({ host: '127.0.0.1', port: PORT, path: pfad, agent: false, headers: { host: 'localhost:' + PORT }, timeout: 15000 }, (x) => { x.resume(); x.on('end', () => r(x.statusCode)); x.on('error', () => r(null)); });
  q.on('timeout', () => { r('keine Antwort'); q.destroy(); }); q.on('error', () => r(null));
});
function oeffnen(url) {
  if (process.env.NICHT_OEFFNEN) return console.log(url);
  if (process.platform !== 'win32') return spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).on('error', () => console.log(url)).unref();
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((p) => join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(existsSync);
  const p = edge ? spawn(edge, ['--app=' + url], { stdio: 'ignore', detached: true }) : spawn('rundll32', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', detached: true });
  p.on('error', () => console.log('Bitte öffne diese Adresse im Browser: ' + url)); p.unref();
}
export async function starten({ basis, version, dir, erster, wechseln }) {
  mkdirSync(dir, { recursive: true });
  const f = join(dir, 'einrichtung.txt'); if (!existsSync(f)) writeFileSync(f, randomBytes(12).toString('hex'));
  const code = readFileSync(f, 'utf8').trim();
  if (erster) { // Läuft das Programm schon? Dann nur das Fenster öffnen.
    const da = await fetch(URL_ + '/api/me', { signal: AbortSignal.timeout(1500) }).then((r) => r.json()).catch(() => null);
    if (da?.state) { oeffnen(URL_ + '/app/' + (da.state === 'setup' ? '#einrichten/' + code : '')); setTimeout(() => process.exit(0), 800); return null; }
  }
  let uhr, zu = false;
  const update = aktualisierer({ lager: join(basis, 'versionen'), version, quelle: QUELLE, fertig: async (neu) => { await warte(400); try { app.kopieVorUpdate(neu); } catch (e) { console.error('Kopie vor dem Update ging nicht: ' + e.message); return; } await wechseln(); } });
  const app = createApp({ env: { ...process.env, DATA_DIR: dir, PUBLIC_URL: URL_, SETUP_CODE: code, TRUST_PROXY: '', TEST_OHNE_2FA: '1' }, update });
  const close = () => { zu = true; clearTimeout(uhr); app.close(); };
  try {
    await new Promise((ok, no) => { app.server.once('error', no); app.server.listen(PORT, '127.0.0.1', () => { app.server.off('error', no); ok(); }); });
    for (const p of ['/api/me', '/app/', '/']) { const x = await antwort(p); if (x !== null && x !== 200) throw new Error(`Version ${version} antwortet nicht richtig auf ${p} (${x})`); }
  } catch (e) { app.server.closeAllConnections(); close(); throw e; }
  if (erster) {
    console.log(`\n  Die Agentur-App läuft (Version ${version}).\n\n  App:      ${URL_}/app/\n  Website:  ${URL_}/\n\n  Lass dieses Fenster offen, solange du die App benutzt.\n  Zum Beenden schließt du es einfach.\n`);
    oeffnen(URL_ + '/app/' + (app.setupCode ? '#einrichten/' + code : app.rettung ? '#link/' + app.rettung : ''));
  } else console.log(`  Jetzt läuft Version ${version}.\n`);
  const plan = (ms) => { if (!zu) uhr = setTimeout(async () => { await update.suchen(); plan(update.status().stand === 'offline' ? 6e5 : 4 * 36e5); }, ms); };
  plan(NACH);
  return { version, close, async stop() { // laufende Anfragen dürfen noch fertig werden
    zu = true; clearTimeout(uhr); let t; await Promise.race([new Promise((r) => app.server.close(r)), new Promise((r) => { t = setTimeout(r, 4000); })]); clearTimeout(t); app.server.closeAllConnections(); app.close();
  } };
}
