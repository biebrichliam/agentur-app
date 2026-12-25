// Starter: nimmt die neueste geladene Version. Läuft sie nicht an, kommt die vorige dran und die kaputte wird nicht mehr benutzt.
// Diese Datei bleibt klein und stabil. Alles andere liegt in den Versionsordnern und wird mit aktualisiert.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const basis = join(dirname(fileURLToPath(import.meta.url)), '..'), lager = join(basis, 'versionen'), sperre = join(lager, 'gesperrt.json'), merker = join(lager, 'startet.json');
const dir = process.env.DATA_DIR || join(process.env.LOCALAPPDATA || homedir(), 'AgenturApp', 'data');
const lies = (f, sonst) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return sonst; } };
const zahl = (v) => v.split('.').reduce((a, n) => a * 1000 + Number(n), 0), basisVersion = lies(join(basis, 'package.json'), {}).version;
const laden = (k) => import(pathToFileURL(join(k.ordner, 'windows', 'lauf.mjs')).href);
const sperren = (v) => { writeFileSync(sperre, JSON.stringify([...new Set([...lies(sperre, []), v])])); };
const protokoll = (e) => { try { mkdirSync(dir, { recursive: true }); appendFileSync(join(dir, 'fehler.txt'), `${new Date().toISOString()} ${e?.stack || e}\n`); } catch {} };
process.title = 'Agentur-App';
let aktiv = null, wechselt = false;

function kandidaten() {
  const zu = lies(sperre, []), l = existsSync(lager) ? readdirSync(lager).filter((v) => /^\d+\.\d+\.\d+$/.test(v) && zahl(v) > zahl(basisVersion) && !zu.includes(v) && existsSync(join(lager, v, 'windows', 'lauf.mjs'))) : [];
  return [...l.map((version) => ({ version, ordner: join(lager, version) })), { version: basisVersion, ordner: basis }].sort((a, b) => zahl(b.version) - zahl(a.version));
}
async function starte(erster) {
  const kaputt = []; let letzter;
  for (const k of kandidaten()) {
    if (k.ordner !== basis) { // Liegt der Merker noch da, ist diese Version beim letzten Starten abgestürzt
      if (lies(merker, {}).version === k.version) { sperren(k.version); rmSync(merker, { force: true }); continue; }
      writeFileSync(merker, JSON.stringify({ version: k.version }));
    }
    try {
      const a = await (await laden(k)).starten({ basis, version: k.version, dir, erster, wechseln });
      rmSync(merker, { force: true }); aktiv = a; if (!a) return; // null: Die App läuft schon, es ging nur ein Fenster auf
      kaputt.forEach(sperren); aufraeumen(k.version); return;
    } catch (e) { rmSync(merker, { force: true }); letzter = e; protokoll(e); if (k.ordner !== basis) kaputt.push(k.version); }
  }
  throw letzter; // Läuft gar keine Version an, liegt es nicht an der neuen: Dann wird nichts gesperrt
}
/** Wechselt auf die neueste geladene Version, ohne das Programm zu beenden. */
async function wechseln() {
  const k = kandidaten()[0]; if (wechselt || !aktiv || k.version === aktiv.version) return; wechselt = true;
  try {
    try { await laden(k); } catch (e) { protokoll(e); sperren(k.version); return; } // schon beim Laden kaputt: Die laufende Version merkt davon nichts
    await aktiv.stop(); await starte(false);
  } catch (e) { fehler(e); } finally { wechselt = false; }
}
function aufraeumen(jetzt) { // die laufende und die vorige Version bleiben liegen
  if (!existsSync(lager)) return; const alt = readdirSync(lager).filter((v) => /^\d+\.\d+\.\d+$/.test(v) && zahl(v) < zahl(jetzt)).sort((a, b) => zahl(b) - zahl(a));
  for (const v of alt.filter((x, i) => i > 0 || zahl(x) <= zahl(basisVersion))) try { rmSync(join(lager, v), { recursive: true, force: true }); } catch {}
}
function fehler(e) { protokoll(e); console.error(`\n  Die App konnte nicht starten: ${e?.message || e}\n  Details stehen in ${join(dir, 'fehler.txt')}\n`); setTimeout(() => process.exit(1), 60000); }
process.on('uncaughtException', fehler);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { try { aktiv?.close(); } catch {} process.exit(0); });
starte(true).catch(fehler);
