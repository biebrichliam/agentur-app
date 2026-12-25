// Holt neue Versionen. Gefragt wird nur nach einer Datei mit der Versionsnummer, Daten aus der App gehen nie mit.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, constants as Z } from 'node:zlib';
export const zahl = (v) => v.split('.').reduce((a, n) => a * 1000 + Number(n), 0);
const NAME = /^(?:[\w@+-][\w@.+-]*|\.[\w@+-][\w@.+-]*)$/, GRENZE = 60e6;
/* Paket: 4 Byte Länge, Inhaltsverzeichnis als JSON [[Pfad, Größe], …], danach alle Dateien hintereinander. Das Ganze gepackt. */
export function packen(dateien, guete = 11) {
  const kopf = Buffer.from(JSON.stringify(dateien.map(([p, d]) => [p, d.length]))), n = Buffer.alloc(4); n.writeUInt32BE(kopf.length); const roh = Buffer.concat([n, kopf, ...dateien.map(([, d]) => d)]);
  return brotliCompressSync(roh, { params: { [Z.BROTLI_PARAM_QUALITY]: guete, [Z.BROTLI_PARAM_LGWIN]: 24, [Z.BROTLI_PARAM_SIZE_HINT]: roh.length } });
}
export function auspacken(buf) {
  const roh = brotliDecompressSync(buf, { maxOutputLength: 2 * GRENZE }), n = roh.readUInt32BE(0); let i = 4 + n;
  const l = JSON.parse(roh.subarray(4, i)).map(([p, g]) => {
    if (typeof p !== 'string' || !p.split('/').every((t) => NAME.test(t) && !t.endsWith('.')) || !Number.isSafeInteger(g) || g < 0 || i + g > roh.length) throw new Error('Das Paket enthält einen ungültigen Eintrag.');
    return [p, roh.subarray(i, (i += g))];
  });
  if (i !== roh.length) throw new Error('Das Paket ist unvollständig.'); return l;
}
export function aktualisierer({ lager, version, quelle, fertig, holen = fetch }) {
  let stand = { stand: 'neu' }, lauf = null;
  const gesperrt = () => { try { return JSON.parse(readFileSync(join(lager, 'gesperrt.json'), 'utf8')); } catch { return []; } };
  const lade = async (datei, ms) => { const r = await holen(quelle + datei, { signal: AbortSignal.timeout(ms), headers: { 'cache-control': 'no-cache' } }); if (!r.ok) throw new Error(`${datei}: Antwort ${r.status}`); const b = Buffer.from(await r.arrayBuffer()); if (b.length > GRENZE) throw new Error('Das Paket ist zu groß.'); return b; };
  async function suchen() {
    const zuletzt = new Date().toISOString(); stand = { stand: 'sucht' };
    let m; try { m = JSON.parse(await lade('update.json', 15000)); if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(m.version) || !/^[0-9a-f]{64}$/.test(m.sha256) || m.datei !== `agentur-app-${m.version}.paket`) throw new Error('Die Angaben zur neuen Version sind ungültig.'); } catch (e) { stand = { stand: 'offline', zuletzt, grund: e.message }; return; }
    if (zahl(m.version) <= zahl(version)) { stand = { stand: 'aktuell', zuletzt }; return; }
    if (gesperrt().includes(m.version)) { stand = { stand: 'gesperrt', version: m.version, zuletzt }; return; }
    if (m.node && zahl(m.node) > zahl(process.versions.node)) { stand = { stand: 'installer', version: m.version, zuletzt }; return; }
    const ziel = join(lager, m.version), neu = join(lager, 'neu-' + m.version);
    try {
      if (!existsSync(ziel)) {
        stand = { stand: 'laedt', version: m.version }; const p = await lade(m.datei, 3e5);
        if (createHash('sha256').update(p).digest('hex') !== m.sha256) throw new Error('Das Paket ist nicht vollständig angekommen.');
        const l = auspacken(p); if (JSON.parse(l.find(([n]) => n === 'package.json')[1]).version !== m.version) throw new Error('Das Paket passt nicht zur Version.');
        rmSync(neu, { recursive: true, force: true }); for (const [n, d] of l) { const f = join(neu, ...n.split('/')); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, d); }
        for (let i = 0; ; i++) try { renameSync(neu, ziel); break; } catch (e) { if (i > 9) throw e; await new Promise((r) => setTimeout(r, 500)); } // Virenscanner halten frische Dateien kurz fest
      }
    } catch (e) { rmSync(neu, { recursive: true, force: true }); stand = { stand: 'offline', zuletzt, grund: e.message }; return; }
    stand = { stand: 'bereit', version: m.version, zuletzt }; await fertig?.(m.version);
    if (gesperrt().includes(m.version)) stand = { stand: 'gesperrt', version: m.version, zuletzt };
  }
  return { status: () => stand, suchen: () => (lauf ||= suchen().finally(() => { lauf = null; })) };
}
