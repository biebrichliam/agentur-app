// Baut aus einem fertigen Programmordner (mit node_modules ohne Entwicklungspakete) das Update: node tools/paket.mjs <Ordner> [Ziel]
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { packen, auspacken } from '../windows/aktualisieren.mjs';
const von = process.argv[2], ziel = process.argv[3] || new URL('../update/', import.meta.url).pathname; if (!von) throw new Error('Welcher Ordner?');
const teile = ['app', 'server', 'website', 'windows', 'node_modules'], { version } = JSON.parse(readFileSync(join(von, 'package.json')));
const pfade = teile.flatMap((t) => readdirSync(join(von, t), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(von, join(e.parentPath, e.name)).split(sep).join('/'))).filter((p) => !/^node_modules\/.*(\.map|\.d\.ts|\.md)$/i.test(p) && !p.startsWith('node_modules/.bin/') && p !== 'windows/installer.nsi').sort();
const p = packen(['package.json', ...pfade].map((f) => [f, readFileSync(join(von, f))])), datei = `agentur-app-${version}.paket`; auspacken(p);
mkdirSync(ziel, { recursive: true }); for (const f of readdirSync(ziel)) if (/^agentur-app-[\d.]+\.paket$/.test(f)) rmSync(join(ziel, f));
writeFileSync(join(ziel, datei), p); writeFileSync(join(ziel, 'update.json'), JSON.stringify({ version, datei, sha256: createHash('sha256').update(p).digest('hex'), node: '22.13.0' }, null, 2) + '\n');
console.log(`${datei}: ${pfade.length + 1} Dateien, ${(p.length / 1048576).toFixed(1)} MB`);
