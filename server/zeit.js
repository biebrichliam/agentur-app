// Ein Tag beginnt um Mitternacht in Deutschland, egal wo der Server steht.
const F = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
export const tagVon = (d) => F.format(new Date(d));
export const heute = () => tagVon(Date.now());
export const minus = (tag, n) => new Date(Date.parse(tag + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
/** Datum plus Monate. Gibt es den Tag im Zielmonat nicht, gilt der letzte des Monats. */
export function plusMonate(tag, n) {
  const [j, m, t] = tag.split('-').map(Number), ende = new Date(Date.UTC(j, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(j, m - 1 + n, Math.min(t, ende))).toISOString().slice(0, 10);
}
export const monatName = (m) => new Date(m + '-15T12:00:00Z').toLocaleDateString('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
