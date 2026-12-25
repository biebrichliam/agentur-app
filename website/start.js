// Läuft vor dem Zeichnen: gespeicherte Farbe setzen, damit nichts springt.
(function () {
  var d = document.documentElement; d.classList.add('js');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) d.classList.add('ruhe');
  window.farbe = function (hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
    var c = [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; }), l = c.map(function (x) { return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    var warm = Math.max(c[0], c[1], c[2]) === c[0] && c[1] >= c[2], zwei = warm ? '#8fe0c0' : '#ffb184';
    d.style.setProperty('--accent', hex); d.style.setProperty('--zwei', zwei);
    d.style.setProperty('--on', 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] > 0.179 ? '#0d0d10' : '#ffffff');
    window.farben = [hex, zwei]; dispatchEvent(new Event('farbe'));
  };
  var f = null; try { f = localStorage.getItem('farbe'); } catch (e) {}
  window.farbe(f || '#22b38a'); if (!window.farben) window.farbe('#22b38a');
})();
