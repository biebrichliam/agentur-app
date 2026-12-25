// Beispieldaten: jede Zeile ist mit demo=1 markiert und lässt sich im Admin-Bereich wieder entfernen.
import { heute, minus } from './zeit.js';
const f = (key, group, label, value) => ({ key, group, label, value });
const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const hours = (a) => DAYS.map((d, i) => f('zeiten.' + d.slice(0, 2).toLowerCase(), 'zeiten', d, a[i]));
const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();

export function removeDemo(db) {
  db.tx(() => { db.run('DELETE FROM tasks WHERE demo=1'); db.run('DELETE FROM customers WHERE demo=1'); db.run('DELETE FROM sites WHERE demo=1'); });
}
/** Seiten, Herkunft und Geräte zu den Beispiel-Besuchen. Läuft auch beim Start, weil ältere Beispieldaten das noch nicht haben. */
export function demoQuellen(db) {
  const S = db.all('SELECT id,name FROM sites WHERE demo=1 AND id IN (SELECT site_id FROM visits) AND id NOT IN (SELECT site_id FROM quellen)');
  if (S.length) db.tx(() => {
    for (const s of S) for (const { day, visitors, views } of db.all('SELECT * FROM visits WHERE site_id=?', s.id)) {
      const baeckerei = /Bäckerei/.test(s.name);
      const teile = (art, summe, L) => { let rest = summe; L.forEach(([wert, anteil], j) => { const n = j === L.length - 1 ? rest : Math.min(rest, Math.round(summe * anteil)); rest -= n; if (n) db.insert('quellen', { site_id: s.id, day, art, wert, n }); }); }; // Summen passen genau zu den Besuchen
      teile('seite', views, baeckerei ? [['/', 0.46], ['/brote', 0.25], ['/oeffnungszeiten', 0.17], ['/vorbestellen', 0]] : [['/', 0.52], ['/moebel', 0.3], ['/kontakt', 0]]);
      teile('her', visitors, baeckerei ? [['Google', 0.48], ['Instagram', 0.16], ['Direkt aufgerufen', 0]] : [['Google', 0.6], ['Direkt aufgerufen', 0]]); teile('geraet', visitors, [['Handy', 0.7], ['Computer', 0]]);
      if (baeckerei) db.run('INSERT OR IGNORE INTO messungen VALUES(?,?,144,144)', s.id, day);
    }
  });
}
export function seedDemo(db) {
  removeDemo(db);
  db.tx(() => {
    const mk = (c, s) => {
      const cid = db.insert('customers', { ...c, demo: 1, created: ago(900) });
      const id = db.insert('sites', { ...s, customer_id: cid, key: 'beispiel-' + cid + '-' + Math.random().toString(36).slice(2, 10), fields: JSON.stringify(s.fields), demo: 1, created: ago(890) });
      return id;
    };
    const a = mk({ name: 'Beispiel-Bäckerei', contact: 'Alex Beispiel', email: 'baeckerei@example.com', phone: '000 000000', plan: 'Betreuung Plus', notes: 'Beispielkunde. Mag kurze Texte und große Brotfotos.', color: '#e8a33d' },
      { name: 'Beispiel-Bäckerei', url: 'https://baeckerei.example', cover: '/img/brot.webp', last_seen: Date.now() - 6e5, check_ok: 1,
        fields: [f('start.titel', 'text', 'Große Überschrift', 'Brot, das Zeit hatte.'), f('start.text', 'text', 'Text darunter', 'Jede Nacht frisch, aus Sauerteig und Mehl aus der Region.'), f('start.bild', 'bild', 'Großes Bild', '/img/brot.webp'), f('laden.bild', 'bild', 'Bild vom Laden', '/img/theke.webp'),
          f('preis.krustenbrot', 'preis', 'Krustenbrot 1 kg', '5,40 €'), f('preis.croissant', 'preis', 'Croissant', '2,10 €'), f('preis.broetchen', 'preis', 'Brötchen', '0,65 €'), ...hours(['06:30–18:00', '06:30–18:00', '06:30–18:00', '06:30–18:00', '06:30–18:00', '07:00–13:00', 'geschlossen'])] });
    const b = mk({ name: 'Beispiel-Schreinerei', contact: 'Kim Muster', email: 'schreinerei@example.com', phone: '000 000001', plan: 'Betreuung Basis', notes: '', color: '#5aa9e6' },
      { name: 'Beispiel-Schreinerei', url: 'https://schreinerei.example', cover: '/img/schreiner.webp', last_seen: Date.now() - 9 * 864e5, check_ok: 0,
        fields: [f('start.titel', 'text', 'Große Überschrift', 'Möbel nach Maß.'), f('start.bild', 'bild', 'Großes Bild', '/img/schreiner.webp'), ...hours(['08:00–17:00', '08:00–17:00', '08:00–17:00', '08:00–17:00', '08:00–15:00', 'geschlossen', 'geschlossen'])] });
    const c = mk({ name: 'Beispiel-Keramik', contact: 'Robin Probe', email: 'keramik@example.com', phone: '', plan: 'Ohne Betreuung', notes: '', color: '#d9786c' },
      { name: 'Beispiel-Keramik', url: 'https://keramik.example', cover: '/img/becher.webp', fields: [f('start.titel', 'text', 'Große Überschrift', 'Aus Ton, von Hand.')] });
    const q = (site_id, name, message, status, h) => db.insert('inquiries', { site_id, name, email: name.split(' ')[0].toLowerCase() + '@example.com', message, status, created: ago(h) });
    q(a, 'Mika Beispiel', 'Hallo, macht ihr auch Torten für eine Hochzeit mit ungefähr 60 Gästen? Es wäre im Mai.', 'neu', 1.5);
    q(b, 'Toni Muster', 'Ich suche einen Einbauschrank für eine Dachschräge. Könnt ihr zum Ausmessen kommen?', 'neu', 5);
    const r = q(a, 'Jona Probe', 'Habt ihr glutenfreies Brot im Angebot?', 'arbeit', 28);
    db.insert('replies', { inquiry_id: r, author: 'Alex Beispiel', text: 'Danke für die Frage! Wir klären das mit der Backstube und melden uns morgen.', created: ago(26) });
    q(b, 'Sascha Beispiel', 'Was kostet ein Esstisch aus Eiche, 2 Meter lang?', 'erledigt', 90);
    db.insert('wishes', { site_id: a, text: 'Bitte ein Bild von unserer neuen Theke auf die Startseite.', image: '', status: 'neu', created: ago(8) });
    const w = db.insert('wishes', { site_id: a, text: 'Die Telefonnummer oben rechts größer machen.', answer: 'Ist umgesetzt.', status: 'erledigt', created: ago(200) });
    db.insert('history', { site_id: a, author: 'Beispiel', label: 'Änderungswunsch bearbeitet', tbl: 'wishes', row: w, before: '{"status":"neu","answer":""}', after: '{"status":"erledigt","answer":"Ist umgesetzt."}', created: ago(170) });
    const day = (n) => minus(heute(), -n);
    db.insert('tasks', { title: 'Bäckerei: Updates einspielen', site_id: a, due: day(6), wieder: 'monat', demo: 1, created: ago(40) });
    db.insert('tasks', { title: 'Schreinerei: Erreichbarkeit prüfen', site_id: b, due: day(0), demo: 1, created: ago(3) });
    db.insert('tasks', { title: 'Keramik: Code-Snippet einbauen', site_id: c, due: day(2), demo: 1, created: ago(30) });
    db.insert('history', { site_id: a, author: 'Alex Beispiel', label: 'Croissant geändert', tbl: 'content', row: a, before: JSON.stringify({ 'preis.croissant': '1,90 €' }), after: JSON.stringify({ 'preis.croissant': '2,10 €' }), created: ago(50) });
    for (let i = 0; i < 60; i++) for (const [s, base] of [[a, 46], [b, 17]]) {
      if (s === b && i < 9) continue;
      const v = Math.round(base * (1 + 0.35 * Math.sin(i * 0.9) + 0.2 * Math.sin(i * 2.3)) * (1 - i / 160));
      db.insert('visits', { site_id: s, day: day(-i), visitors: v, views: Math.round(v * 2.3) });
    }
  });
  demoQuellen(db);
}
