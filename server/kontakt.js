// Kontaktwege auf der Website: Eingaben prüfen, vereinheitlichen und als Links ausgeben.
const nr = (v) => { // Telefonnummer mit Ländervorwahl; ohne Vorwahl gilt Deutschland
  let n = v.replace(/\(0\)/, '').replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (/^0/.test(n)) n = '+49' + n.slice(1); else if (!n.startsWith('+')) n = '+' + n;
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
};
/** Name aus „@name“, „name“ oder einem ganzen Link lesen. */
const name = (v, hosts, muster) => {
  let s = v.trim(); const m = s.match(/^(?:https?:\/\/)?(?:[\w-]+\.)*?([\w-]+\.[a-z]{2,})\/(.*)$/i);
  if (m) { if (!hosts.includes(m[1].toLowerCase())) return null; s = m[2]; }
  s = s.replace(/^@/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  return muster.test(s) ? s : null;
};
export const KANAELE = {
  whatsapp: { t: 'WhatsApp', lies: (v) => nr(v.replace(/^.*(?:wa\.me\/|phone=)\+?/i, '+')), url: (w) => 'https://wa.me/' + w.slice(1), text: () => 'Chat starten', hilfe: 'Bitte gib deine WhatsApp-Nummer an, zum Beispiel 0170 1234567.' },
  telefon: { t: 'Telefon', url: (w) => 'tel:' + (nr(w) || w.replace(/[^\d+]/g, '')), text: (w) => w },
  mail: { t: 'E-Mail', url: (w) => 'mailto:' + w, text: () => 'Mail schreiben' },
  instagram: { t: 'Instagram', lies: (v) => name(v, ['instagram.com'], /^[a-z0-9._]{1,30}$/i), url: (w) => `https://www.instagram.com/${w}/`, text: (w) => '@' + w, hilfe: 'Bitte gib deinen Instagram-Namen an, zum Beispiel @name.' },
  tiktok: { t: 'TikTok', lies: (v) => name(v, ['tiktok.com'], /^[a-z0-9._]{2,24}$/i), url: (w) => 'https://www.tiktok.com/@' + w, text: (w) => '@' + w, hilfe: 'Bitte gib deinen TikTok-Namen an, zum Beispiel @name.' },
  telegram: { t: 'Telegram', lies: (v) => name(v, ['t.me', 'telegram.me'], /^[a-z]\w{3,31}$/i), url: (w) => 'https://t.me/' + w, text: (w) => '@' + w, hilfe: 'Bitte gib deinen Telegram-Namen an, zum Beispiel @name.' },
  facebook: { t: 'Facebook', lies: (v) => (/facebook\.com\/profile\.php\?id=(\d{5,20})/i.exec(v) || [])[1] || name(v, ['facebook.com', 'fb.com'], /^[a-z0-9.-]{3,60}$/i), url: (w) => 'https://www.facebook.com/' + w, text: (w) => (/^\d+$/.test(w) ? 'Seite ansehen' : w), hilfe: 'Bitte gib den Link zu deiner Facebook-Seite an.' },
  youtube: { t: 'YouTube', lies: (v) => { const w = name(v, ['youtube.com'], /^((channel|c|user)\/[\w-]{2,60}|[\w.-]{3,60})$/i); return w && (w.includes('/') ? w : '@' + w); }, url: (w) => 'https://www.youtube.com/' + w, text: (w) => (w.startsWith('@') ? w : 'Kanal ansehen'), hilfe: 'Bitte gib deinen YouTube-Namen an, zum Beispiel @name.' },
};
/** Eingabe eines Kontaktwegs in die gespeicherte Form bringen. Leer bleibt leer, Unbrauchbares ergibt null. */
export const lesen = (k, v) => (v ? KANAELE[k].lies(v) : '');
export const kanaele = (a) => Object.entries(KANAELE).filter(([k]) => a[k]).map(([k, x]) => ({ k, titel: x.t, text: x.text(a[k]), url: x.url(a[k]) }));

/** Liste für Menü und Kontaktbereich. Was fehlt, sieht nur die angemeldete Agentur, mit Link zum Eintragen. */
export function liste(a, esc) {
  const da = kanaele(a), bild = (k) => `<img src="/img/kanal-${k}.svg" alt="" width="48" height="48">`;
  const punkte = da.map((x) => `<li><a href="${esc(x.url)}"${/^https:/.test(x.url) ? ' target="_blank" rel="noopener"' : ''}>${bild(x.k)}<span><b>${x.titel}</b><small>${esc(x.text)}</small></span></a></li>`);
  if (a.agentur) for (const [k, x] of Object.entries(KANAELE)) if (!a[k] && !['facebook', 'youtube'].includes(k)) punkte.push(`<li class="fehlt"><a href="/app/#admin/kontakt">${bild(k)}<span><b>${x.t}</b><small>Hier eintragen</small></span></a></li>`);
  return { html: punkte.length ? `<ul class="kanaele">${punkte.join('')}</ul>` : '', fehlt: punkte.length > da.length };
}
