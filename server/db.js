import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const SCHEMA = `
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000; PRAGMA secure_delete=ON;
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS customers(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact TEXT DEFAULT '', email TEXT DEFAULT '', phone TEXT DEFAULT '',
  plan TEXT DEFAULT 'Ohne Betreuung', notes TEXT DEFAULT '', color TEXT DEFAULT '', logo TEXT DEFAULT '',
  demo INTEGER DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT DEFAULT '',
  role TEXT NOT NULL CHECK(role IN ('agency','customer')),
  customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  pw TEXT NOT NULL, totp TEXT, totp_on INTEGER DEFAULT 0, totp_last INTEGER DEFAULT 0, recovery TEXT DEFAULT '[]',
  prefs TEXT DEFAULT '{}', created TEXT NOT NULL, locked INTEGER DEFAULT 0, last_login TEXT DEFAULT '', seen INTEGER DEFAULT 0,
  CHECK(role='agency' OR customer_id IS NOT NULL));
CREATE TABLE IF NOT EXISTS sessions(
  hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa INTEGER DEFAULT 0, view_as INTEGER REFERENCES customers(id) ON DELETE SET NULL, expires INTEGER NOT NULL,
  geraet TEXT DEFAULT '', created TEXT DEFAULT '', seen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS protokoll( -- Anmeldungen und Änderungen an Zugängen, verschwindet mit dem Zugang
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  art TEXT NOT NULL, text TEXT NOT NULL, n INTEGER DEFAULT 1, created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS protokoll_zeit ON protokoll(created);
CREATE TABLE IF NOT EXISTS invites(
  hash TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sites(
  id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  name TEXT NOT NULL, url TEXT DEFAULT '', key TEXT NOT NULL UNIQUE, own INTEGER DEFAULT 0,
  cover TEXT DEFAULT '', fields TEXT DEFAULT '[]', draft TEXT, scan_until INTEGER DEFAULT 0,
  last_seen INTEGER, check_ok INTEGER, fails INTEGER DEFAULT 0, demo INTEGER DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inquiries(
  id INTEGER PRIMARY KEY, site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  name TEXT NOT NULL, email TEXT DEFAULT '', phone TEXT DEFAULT '', message TEXT DEFAULT '', extra TEXT DEFAULT '{}',
  status TEXT DEFAULT 'neu' CHECK(status IN ('neu','arbeit','erledigt')), created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS replies(
  id INTEGER PRIMARY KEY, inquiry_id INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  author TEXT NOT NULL, text TEXT NOT NULL, mailed INTEGER DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS uploads(
  id TEXT PRIMARY KEY, customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  public INTEGER DEFAULT 0, mime TEXT NOT NULL, data BLOB NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS wishes(
  id INTEGER PRIMARY KEY, site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  text TEXT NOT NULL, image TEXT DEFAULT '', answer TEXT DEFAULT '',
  status TEXT DEFAULT 'neu' CHECK(status IN ('neu','arbeit','erledigt')), created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tasks(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, site_id INTEGER REFERENCES sites(id) ON DELETE CASCADE,
  due TEXT DEFAULT '', done INTEGER DEFAULT 0, demo INTEGER DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS history(
  id INTEGER PRIMARY KEY, site_id INTEGER REFERENCES sites(id) ON DELETE CASCADE,
  customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  author TEXT NOT NULL, label TEXT NOT NULL, tbl TEXT, row INTEGER, before TEXT, after TEXT,
  reverted INTEGER DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visits(
  site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE, day TEXT NOT NULL,
  views INTEGER DEFAULT 0, visitors INTEGER DEFAULT 0, PRIMARY KEY(site_id,day));
CREATE TABLE IF NOT EXISTS seen(day TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(day,hash));
CREATE TABLE IF NOT EXISTS push(
  endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, sub TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS outbox(
  id INTEGER PRIMARY KEY, recipient TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL, error TEXT DEFAULT '', created TEXT NOT NULL);
-- Woher Besucher kommen und welche Seiten sie öffnen: nur Tagessummen, nie einzelne Personen.
CREATE TABLE IF NOT EXISTS quellen(
  site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE, day TEXT NOT NULL, art TEXT NOT NULL, wert TEXT NOT NULL,
  n INTEGER DEFAULT 0, PRIMARY KEY(site_id,day,art,wert));
CREATE TABLE IF NOT EXISTS messungen(
  site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE, day TEXT NOT NULL, n INTEGER DEFAULT 0, ok INTEGER DEFAULT 0, PRIMARY KEY(site_id,day));
CREATE TABLE IF NOT EXISTS berichte(
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE, monat TEXT NOT NULL, gesendet TEXT NOT NULL, PRIMARY KEY(customer_id,monat));
CREATE INDEX IF NOT EXISTS i_inq ON inquiries(site_id,created);
CREATE INDEX IF NOT EXISTS i_his ON history(site_id,created);
`;

/** Liegt eine Sicherung als einspielen.db im Datenordner, ersetzt sie beim Start die Datenbank. Der alte Stand bleibt daneben liegen. */
function einspielen(dir) {
  const neu = join(dir, 'einspielen.db'), ziel = join(dir, 'agentur.db'); if (!existsSync(neu)) return;
  let ok = false; try { const d = new DatabaseSync(neu, { readOnly: true }); try { ok = d.prepare('PRAGMA integrity_check').get().integrity_check === 'ok' && !!d.prepare("SELECT id FROM users WHERE role='agency'").get(); } finally { d.close(); } } catch {}
  if (!ok) { renameSync(neu, join(dir, 'einspielen-ungueltig.db')); console.error('Die Sicherung in einspielen.db ist beschädigt und wurde nicht verwendet.'); return; }
  const zeit = new Date().toISOString().replace(/[:.]/g, '-');
  if (existsSync(ziel)) { const alt = new DatabaseSync(ziel); alt.exec('PRAGMA wal_checkpoint(TRUNCATE)'); alt.close(); renameSync(ziel, join(dir, `vor-einspielen-${zeit}.db`)); }
  for (const x of ['-wal', '-shm']) rmSync(ziel + x, { force: true });
  renameSync(neu, ziel); console.log('Die Sicherung wurde eingespielt.');
}
export function openDb(dir) {
  if (dir !== ':memory:') mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (dir !== ':memory:') einspielen(dir);
  const raw = new DatabaseSync(dir === ':memory:' ? dir : join(dir, 'agentur.db'));
  raw.exec(SCHEMA);
  // Ältere Datenbanken bekommen neue Spalten nachgetragen.
  for (const [tab, spalte, typ] of [['users', 'locked', 'INTEGER DEFAULT 0'], ['users', 'last_login', "TEXT DEFAULT ''"], ['users', 'seen', 'INTEGER DEFAULT 0'], ['sessions', 'geraet', "TEXT DEFAULT ''"], ['sessions', 'created', "TEXT DEFAULT ''"], ['sessions', 'seen', 'INTEGER DEFAULT 0'], ['tasks', 'wieder', "TEXT DEFAULT ''"], ['customers', 'bericht', "TEXT DEFAULT ''"], ['sites', 'cert_until', 'INTEGER'], ['sites', 'cert_knapp', 'INTEGER DEFAULT 0']])
    if (!raw.prepare(`PRAGMA table_info(${tab})`).all().some((x) => x.name === spalte)) raw.exec(`ALTER TABLE ${tab} ADD COLUMN ${spalte} ${typ}`);
  const cache = new Map();
  const st = (sql) => cache.get(sql) ?? (cache.set(sql, raw.prepare(sql)), cache.get(sql));
  const db = {
    all: (sql, ...a) => st(sql).all(...a).map((r) => ({ ...r })),
    get: (sql, ...a) => { const r = st(sql).get(...a); return r && { ...r }; },
    run: (sql, ...a) => st(sql).run(...a),
    // Spaltennamen kommen immer aus dem Code, nie aus einer Anfrage.
    insert(t, o) {
      const k = Object.keys(o);
      return Number(db.run(`INSERT INTO ${t}(${k}) VALUES(${k.map(() => '?')})`, ...Object.values(o)).lastInsertRowid);
    },
    update(t, id, o) {
      const k = Object.keys(o);
      if (k.length) db.run(`UPDATE ${t} SET ${k.map((x) => x + '=?')} WHERE id=?`, ...Object.values(o), id);
    },
    setting(key, val) {
      if (val !== undefined) db.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, val);
      return db.get('SELECT value FROM settings WHERE key=?', key)?.value;
    },
    tx(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
    offen: () => raw.isOpen, close: () => raw.close(),
  };
  if (!db.get('SELECT id FROM sites WHERE own=1'))
    db.insert('sites', { name: 'Meine Agentur-Website', key: 'agentur', own: 1, created: new Date().toISOString() });
  return db;
}
