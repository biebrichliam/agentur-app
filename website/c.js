/* Verbindet eine Website mit der Agentur-App: Inhalte, Anfragen, Besucher. Ohne Cookies.
   data-inhalt="start.titel"  → Text, Bild, Preis oder Öffnungszeit aus der App
   data-art="preis|zeiten"    → optional, data-name="Bezeichnung" optional
   <form data-anfrage>        → Felder name, email, phone, message landen im Posteingang */
(function () {
  // Manche WordPress-Plugins laden Skripte verspätet, dann gibt es kein currentScript mehr
  var me = document.currentScript || document.querySelector('script[data-key][src*="/c.js"]'); if (!me) return;
  var key = me.dataset.key, api = new URL(me.src).origin + '/api/public/';
  function post(p, o) { o.key = key; return fetch(api + p, { method: 'POST', body: JSON.stringify(o), keepalive: true }); }
  function start() {
    var els = [].slice.call(document.querySelectorAll('[data-inhalt]')), seen = {};
    var found = els.filter(function (e) { return !seen[e.dataset.inhalt] && (seen[e.dataset.inhalt] = 1); }).map(function (e) {
      var img = e.tagName === 'IMG';
      return { key: e.dataset.inhalt, group: img ? 'bild' : e.dataset.art || 'text', label: e.dataset.name || '', value: img ? e.src : e.textContent.trim() };
    });
    var v = new URLSearchParams(location.search).get('vorschau');
    if (!v) { // die eigene Vorschau zählt nicht als Besuch
      post('visit', { found: found, path: location.pathname, ref: document.referrer }).catch(function () {});
      setInterval(function () { if (!document.hidden) post('live', {}).catch(function () {}); }, 30000); // für „gerade online“
    }
    if (els.length) fetch(api + 'content?key=' + encodeURIComponent(key) + (v ? '&vorschau=' + encodeURIComponent(v) : '')).then(function (r) { return r.ok ? r.json() : {}; }).then(function (c) {
      els.forEach(function (e) {
        var x = c[e.dataset.inhalt]; if (x === undefined || x === '') return;
        if (e.tagName === 'IMG') { e.removeAttribute('srcset'); e.src = x; } else if (e.textContent.trim() !== x) e.textContent = x;
      });
    }).catch(function () {});
    document.querySelectorAll('form[data-anfrage]').forEach(function (f) {
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var o = { extra: {} }, b = f.querySelector('[type=submit],button:not([type])'), out = f.querySelector('[role=status]');
        if (!out) { out = document.createElement('p'); out.setAttribute('role', 'status'); f.appendChild(out); }
        new FormData(f).forEach(function (val, k) { if (typeof val === 'string') { if (/^(name|email|phone|message|website)$/.test(k)) o[k] = val; else o.extra[k] = val; } });
        if (b) b.disabled = true;
        post('inquiry', o).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error); }); })
          .then(function () { f.reset(); out.textContent = f.dataset.danke || 'Danke! Deine Nachricht ist angekommen.'; })
          .catch(function (e) { out.textContent = e.message || 'Das hat nicht geklappt. Bitte versuch es noch einmal.'; })
          .then(function () { if (b) b.disabled = false; });
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
