// Erreichbarkeit und Zertifikate der Kunden-Websites prüfen.
import dns from 'node:dns/promises';
import tls from 'node:tls';
import { isIP } from 'node:net';

export const privateIp = (ip) => /^(0|10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|192\.0\.0|198\.1[89]|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./.test(ip) || (isIP(ip) === 6 && !/^[23]/.test(ip));

/** true = erreichbar, false = nicht, null = private Adresse, wird nicht geprüft */
export async function erreichbar(url) {
  const u = new URL(url), ips = await dns.lookup(u.hostname.replace(/^\[|\]$/g, ''), { all: true }); if (ips.some((i) => privateIp(i.address))) return null;
  const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(15000) }); r.body?.cancel(); return r.status < 500;
}
/** Quelltext einer Website, höchstens 1,5 MB. null = private Adresse. Jede Umleitung wird einzeln geprüft, damit keine ins eigene Netz führt. */
export async function seite(url) {
  let u = new URL(url);
  for (let i = 0; i < 5; i++) {
    if (!/^https?:$/.test(u.protocol)) throw new Error('Unbekannte Adresse');
    const ips = await dns.lookup(u.hostname.replace(/^\[|\]$/g, ''), { all: true }); if (ips.some((x) => privateIp(x.address))) return null;
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 (compatible; Agentur-App)' } }), ziel = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (ziel) { r.body?.cancel(); u = new URL(ziel, u); continue; }
    if (!r.ok) { r.body?.cancel(); throw new Error('Status ' + r.status); }
    const d = new TextDecoder(); let t = '', n = 0; for await (const x of r.body || []) { t += d.decode(x, { stream: true }); if ((n += x.length) > 15e5) break; } return t;
  }
  throw new Error('Zu viele Umleitungen');
}
/** Hat dieser Computer selbst Internet? Sonst wäre jede Website scheinbar kaputt. */
export const internetDa = () => fetch('https://example.com/', { method: 'HEAD', signal: AbortSignal.timeout(8000) }).then(() => true, () => false);

/** Ablaufdatum des Zertifikats. "knapp" heißt: weniger als 14 Tage und weniger als ein Fünftel der Laufzeit übrig. */
export function zertifikat(host, port = 443) {
  return new Promise((ok, no) => {
    const s = tls.connect({ host, port, servername: isIP(host) ? undefined : host, rejectUnauthorized: false, timeout: 10000 }, () => {
      const c = s.getPeerCertificate(); s.end(); const bis = Date.parse(c?.valid_to), von = Date.parse(c?.valid_from); if (!bis) return no(new Error('Kein Zertifikat'));
      const rest = bis - Date.now(); ok({ bis, knapp: rest < Math.min(14 * 864e5, (bis - von) / 5) });
    });
    s.on('timeout', () => s.destroy(new Error('Zeit abgelaufen'))); s.on('error', no);
  });
}
