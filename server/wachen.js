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
