import { randomBytes, scrypt, timingSafeEqual, createHash, createHmac, createCipheriv, createDecipheriv } from 'node:crypto';
import { promisify } from 'node:util';
const kdf = promisify(scrypt);
const N = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };

/** Aus der Browserkennung wird nur ein lesbarer Name, zum Beispiel „Chrome auf Windows“. Mehr hebt die App nicht auf. */
export function geraetName(ua) {
  const s = String(ua || ''), f = (l) => l.find(([r]) => r.test(s))?.[1];
  const b = f([[/Edg/, 'Edge'], [/OPR|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']]) || 'Browser';
  const o = f([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X|Macintosh/, 'Mac'], [/Linux|CrOS/, 'Linux']]);
  return o ? `${b} auf ${o}` : b === 'Browser' ? 'unbekanntem Gerät' : b;
}
export const token = (n = 32) => randomBytes(n).toString('base64url');
export const sha = (s) => createHash('sha256').update(s).digest('hex');
export const same = (a, b) => { const x = Buffer.from(sha(String(a))), y = Buffer.from(sha(String(b))); return timingSafeEqual(x, y); };

export async function hashPw(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${(await kdf(pw.normalize('NFKC'), salt, 32, N)).toString('base64')}`;
}
const DUMMY = await hashPw(token());
export async function checkPw(pw, stored) {
  const [s, h] = (stored || DUMMY).split('.');
  const got = await kdf(String(pw).normalize('NFKC'), Buffer.from(s, 'base64'), 32, N);
  return timingSafeEqual(got, Buffer.from(h, 'base64')) && !!stored;
}

export function seal(text, secret) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), iv);
  return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
export function unseal(b64, secret) {
  const b = Buffer.from(b64, 'base64'), d = createDecipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(-16));
  return d.update(b.subarray(12, -16), undefined, 'utf8') + d.final('utf8');
}
export const sign = (text, secret) => createHmac('sha256', secret).update(text).digest('base64url');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newTotp = () => [...randomBytes(32)].map((b) => B32[b & 31]).join('');
export function totpAt(secret, step) {
  let bits = ''; for (const c of secret) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2)));
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', key).update(m).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Liefert den Zeitschritt des gültigen Codes oder 0. Ein Schritt gilt nur einmal. */
export function checkTotp(secret, code, last = 0) {
  const now = Math.floor(Date.now() / 30000);
  for (const s of [now, now - 1, now + 1]) if (s > last && same(totpAt(secret, s), String(code).replace(/\s/g, ''))) return s;
  return 0;
}

export const recoveryCodes = () => Array.from({ length: 8 }, () => token(9).toLowerCase().replace(/[-_]/g, 'x'));
export function limiter() {
  const m = new Map();
  setInterval(() => { const t = Date.now(); for (const [k, v] of m) if (v.t < t) m.delete(k); }, 60000).unref();
  return (key, max, ms) => {
    const t = Date.now(); let v = m.get(key);
    if (!v || v.t < t) m.set(key, (v = { n: 0, t: t + ms }));
    return ++v.n <= max;
  };
}
export function imageType(b) {
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}
