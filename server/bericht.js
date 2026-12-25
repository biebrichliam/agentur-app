// Monatsbericht für einen Kunden: nur gezählte Werte, Vergleiche nur mit vollständigem Vormonat.
import { heute, minus, monatName, plusMonate, tagVon } from './zeit.js';

export const gueltig = (m) => /^20\d\d-(0[1-9]|1[0-2])$/.test(m) && m <= heute().slice(0, 7);
export const vormonat = (m = heute().slice(0, 7)) => plusMonate(m + '-01', -1).slice(0, 7);
const pro = (n) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });

export function bericht(db, kunde, monat) {
  const S = db.all('SELECT id,name,demo FROM sites WHERE customer_id=? ORDER BY name', kunde.id), ids = S.map((s) => s.id), IN = `(${ids.map(() => '?')})`;
  const erster = monat + '-01', naechster = plusMonate(erster, 1), laufend = naechster > heute(), letzter = laufend ? heute() : minus(naechster, 1);
  const leer = { visitors: 0, views: 0, inquiries: 0 };
  const zahlen = (von, bis) => {
    if (!ids.length) return [];
    const v = new Map(db.all(`SELECT day,SUM(visitors) visitors,SUM(views) views FROM visits WHERE site_id IN ${IN} AND day BETWEEN ? AND ? GROUP BY day`, ...ids, von, bis).map((x) => [x.day, x])), q = new Map();
    for (const i of db.all(`SELECT created FROM inquiries WHERE site_id IN ${IN} AND created>=? AND created<?`, ...ids, minus(von, 1), minus(bis, -2))) { const t = tagVon(i.created); q.set(t, (q.get(t) || 0) + 1); }
    const l = []; for (let t = von; t <= bis; t = minus(t, -1)) l.push({ day: t, visitors: v.get(t)?.visitors || 0, views: v.get(t)?.views || 0, inquiries: q.get(t) || 0 }); return l;
  };
  const summe = (l) => l.reduce((a, x) => ({ visitors: a.visitors + x.visitors, views: a.views + x.views, inquiries: a.inquiries + x.inquiries }), leer);
  const seit = ids.length ? db.get(`SELECT MIN(day) d FROM visits WHERE site_id IN ${IN}`, ...ids).d : null, vm = vormonat(monat), tage = zahlen(erster, letzter);
  const top = (art, n) => (ids.length ? db.all(`SELECT wert,SUM(n) n FROM quellen WHERE site_id IN ${IN} AND art=? AND day BETWEEN ? AND ? GROUP BY wert ORDER BY 2 DESC,1 LIMIT ${n}`, ...ids, art, erster, letzter) : []);
  const m = ids.length ? db.get(`SELECT SUM(n) n,SUM(ok) ok FROM messungen WHERE site_id IN ${IN} AND day BETWEEN ? AND ?`, ...ids, erster, letzter) : {};
  const imMonat = (sql) => (ids.length ? db.all(sql, ...ids, minus(erster, 1), minus(letzter, -2)).filter((x) => { const t = tagVon(x.created); return t >= erster && t <= letzter; }) : []);
  const wuensche = [...new Map(imMonat(`SELECT w.id,w.text,h.created FROM history h JOIN wishes w ON w.id=h.row WHERE h.site_id IN ${IN} AND h.tbl='wishes' AND h.after LIKE '%"status":"erledigt"%' AND w.status='erledigt' AND h.created>=? AND h.created<? ORDER BY h.id`).map((x) => [x.id, x.text])).values()];
  const monate = []; for (let x = heute().slice(0, 7), ab = (seit || tagVon(kunde.created)).slice(0, 7); x >= ab && monate.length < 24; x = vormonat(x)) monate.push(x);
  return { monat, titel: monatName(monat), kunde: kunde.name, demo: !!kunde.demo, seit, websites: S.map((s) => s.name), laufend, tage, summe: summe(tage), davor: !laufend && seit && seit <= vm + '-01' ? { titel: monatName(vm), ...summe(zahlen(vm + '-01', minus(erster, 1))) } : null,
    seiten: ids.length === 1 ? top('seite', 6) : [], her: top('her', 6), geraete: top('geraet', 2), erreichbar: m.n >= 100 ? { prozent: Math.floor((m.ok / m.n) * 1000) / 10, messungen: m.n } : null,
    aenderungen: imMonat(`SELECT created FROM history WHERE site_id IN ${IN} AND tbl='content' AND created>=? AND created<?`).length, wuensche, monate: monate.length ? monate : [heute().slice(0, 7)] };
}

const wandel = (b, k) => { const v = b.davor?.[k]; if (!v) return ''; const p = Math.round((b.summe[k] / v - 1) * 100); return p ? `${pro(Math.abs(p))} % ${p < 0 ? 'weniger' : 'mehr'} als im Monat davor` : 'so viele wie im Monat davor'; };
export function berichtMail(b, { agentur, link, notiz = '', esc }) {
  const n = (x) => x.toLocaleString('de-DE'), Z = [['Besucher', n(b.summe.visitors), wandel(b, 'visitors')], ['Seitenaufrufe', n(b.summe.views), wandel(b, 'views')], ['Anfragen', n(b.summe.inquiries), wandel(b, 'inquiries')]];
  if (b.erreichbar) Z.push(['Erreichbar', pro(b.erreichbar.prozent) + ' %', 'der Zeit, alle zehn Minuten geprüft']);
  const L = [['Meistbesuchte Seiten', b.seiten.slice(0, 4).map((x) => `${x.wert === '/' ? 'Startseite' : x.wert}: ${n(x.n)}`)], ['Woher deine Besucher kamen', b.her.slice(0, 4).map((x) => `${x.wert}: ${n(x.n)}`)], ['Erledigt', [...b.wuensche.slice(0, 6), ...(b.aenderungen ? [`${b.aenderungen} ${b.aenderungen === 1 ? 'Änderung' : 'Änderungen'} an Texten, Bildern oder Preisen`] : [])]]].filter(([, l]) => l.length);
  const text = [`Hallo,`, `so lief ${b.websites.join(' und ')} im ${b.titel}.`, notiz, Z.map(([a, z, w]) => `${a}: ${z}${w ? ` (${w})` : ''}`).join('\n'), ...L.map(([t, l]) => `${t}\n${l.map((x) => '- ' + x).join('\n')}`), link && `Alle Zahlen ansehen: ${link}`, `Viele Grüße\n${agentur}`].filter(Boolean).join('\n\n');
  const zelle = 'padding:14px 0;border-top:1px solid #dfe7e3', html = `<!doctype html><html lang="de"><body style="margin:0;background:#eef4f1;color:#0f1416;font:16px/1.55 Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px"><tr><td style="padding:30px 30px 26px">
<h1 style="margin:0 0 6px;font-size:26px;line-height:1.2">${esc(b.titel)}</h1><p style="margin:0 0 20px;color:#45514c">${esc(b.websites.join(' und '))}</p>${notiz ? `<p style="margin:0 0 20px;white-space:pre-line">${esc(notiz)}</p>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${Z.map(([a, z, w]) => `<tr><td style="${zelle}"><b>${a}</b>${w ? `<br><span style="font-size:14px;color:#45514c">${esc(w)}</span>` : ''}</td><td align="right" style="${zelle};font-size:24px">${z}</td></tr>`).join('')}</table>
${L.map(([t, l]) => `<h2 style="margin:24px 0 6px;font-size:17px">${t}</h2><ul style="margin:0;padding-left:20px">${l.map((x) => `<li style="margin:4px 0">${esc(x)}</li>`).join('')}</ul>`).join('')}
${link ? `<p style="margin:28px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#123f33;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 24px;border-radius:99px">Alle Zahlen ansehen</a></p>` : ''}<p style="margin:26px 0 0;color:#45514c">Viele Grüße<br>${esc(agentur)}</p></td></tr></table><p style="font-size:13px;color:#45514c;margin:16px 0 0">Du möchtest diesen Bericht nicht mehr? ${link ? 'Schalte ihn in der App unter „Einstellungen“ aus.' : 'Antworte kurz auf diese E-Mail.'}</p></td></tr></table></body></html>`;
  return { subject: `Deine Website im ${b.titel}`, text, html };
}
