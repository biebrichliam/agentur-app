(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], doc = document.documentElement;
  const ruhe = doc.classList.contains('ruhe'), G = window.gsap, bewegt = !ruhe && !!G, vorschau = window.__VORSCHAU_SEITE;

  /* Seide im Hintergrund, in der gewählten Farbe. Sie wird einmal gerechnet und kostet danach nichts. */
  const seide = () => window.seide?.(window.farben[0], window.farben[1], false);
  seide(); addEventListener('farbe', seide);

  /* Farbwähler: im Beispiel-Fenster und im Menü */
  const FARBEN = { Smaragd: '#22b38a', Koralle: '#ff7a45', Honig: '#f2b134', Himmel: '#4cb8ff', Ultramarin: '#4a63ff', Magenta: '#f0529c' };
  const felder = $$('.punkte'), eigene = $('#eigene');
  if (felder.length) {
    const zeig = () => { $$('.punkte button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.f === window.farben[0])); if (eigene) eigene.value = window.farben[0]; };
    const setze = (f) => { window.farbe(f); try { localStorage.setItem('farbe', f); } catch {} zeig(); };
    felder.forEach((p) => { for (const [n, f] of Object.entries(FARBEN)) { const b = document.createElement('button'); b.type = 'button'; b.dataset.f = f; b.style.setProperty('--f', f); b.setAttribute('aria-label', n); b.onclick = () => setze(f); p.append(b); } });
    if (eigene) eigene.oninput = () => setze(eigene.value); zeig();
  }

  /* Menü mit den drei Strichen */
  const mk = $('#menueknopf'), menue = $('#menue'); let lenis = null;
  if (mk) {
    const zu = () => menue.close();
    mk.onclick = () => { menue.showModal(); menue.scrollTop = 0; mk.setAttribute('aria-expanded', true); lenis?.stop(); };
    menue.addEventListener('close', () => { mk.setAttribute('aria-expanded', false); lenis?.start(); });
    $('#menuezu').onclick = zu; menue.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.hash && a.pathname === location.pathname) zu(); });
  }

  /* Beispiel-Websites im Fenster: Der Besucher wählt, das Fenster baut um. */
  const reiter = $$('.reiter [role=tab]'), VON = [[0, -70, 0], [-90, 40, -5], [90, 60, 5], [0, 110, 4]]; let bau = null;
  const teile = (s) => [...s.children].filter((e) => !e.matches('.voll'));
  function aufbauen(s, erst) {
    if (!bewegt) return; bau?.progress(1); const bild = $$('.voll', s), k = innerWidth < 760 ? 0.5 : 1;
    bau = G.timeline({ defaults: { ease: 'expo.out', clearProps: 'transform,opacity,clipPath' } });
    if (bild.length) bau.fromTo(bild, { clipPath: 'inset(0% 0% 100% 0%)', scale: 1.18 }, { clipPath: 'inset(0% 0% 0% 0%)', scale: 1, duration: erst ? 1.5 : 0.9 }, erst ? 0.45 : 0);
    teile(s).forEach((e, i) => { const [x, y, r] = VON[i % VON.length], f = erst ? 1.6 : 1; bau.fromTo(e, { opacity: 0, x: x * k * f, y: y * k * f, rotation: r * f }, { opacity: 1, x: 0, y: 0, rotation: 0, duration: erst ? 1.3 : 0.8 }, (erst ? 0.8 : 0.12) + i * (erst ? 0.16 : 0.07)); });
    return bau;
  }
  const zeigSeite = (t, fokus) => {
    if (t.getAttribute('aria-selected') === 'true') return;
    reiter.forEach((r) => { const an = r === t, s = $('#' + r.getAttribute('aria-controls')); r.setAttribute('aria-selected', an); r.tabIndex = an ? 0 : -1; s.hidden = !an; if (an) { $$('img[data-src]', s).forEach((b) => { b.src = b.dataset.src; b.removeAttribute('data-src'); }); aufbauen(s); } });
    $('#adresse').textContent = t.id.slice(2) + (t.id === 'r-barbier' ? '' : 'laden'); if (fokus) t.focus();
  };
  reiter.forEach((t, i) => { t.onclick = () => zeigSeite(t); t.onkeydown = (e) => { const n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: reiter.length - 1 }[e.key]; if (n !== undefined) { e.preventDefault(); zeigSeite(reiter[(n + reiter.length) % reiter.length], true); } }; });
  if (reiter.length) addEventListener('load', () => $$('.site img[data-src]').forEach((b) => { new Image().src = b.dataset.src; }));

  /* Vorher und nachher */
  const regler = $('#regler');
  if (regler) { const r = $('input', regler); r.oninput = () => { regler.style.setProperty('--p', r.value + '%'); r.setAttribute('aria-valuetext', `${r.value} Prozent alt, ${100 - r.value} Prozent neu`); }; }

  /* Preis im Dashboard ändern, das Handy zieht mit */
  $('#preisform')?.addEventListener('submit', (e) => { e.preventDefault(); let n = 0; for (const [a, b] of [['#preis', '#z1'], ['#preis2', '#z2']]) { const v = $(a).value.trim() || '–', z = $(b); if (z.textContent !== v) { z.textContent = v; z.classList.remove('frisch'); void z.offsetWidth; z.classList.add('frisch'); n++; } } $('#live').textContent = n ? 'Veröffentlicht. So einfach geht das.' : 'Ändere zuerst einen Preis.'; });

  /* Formular in drei Schritten */
  const form = $('#formular');
  if (form) {
    const fs = $$('fieldset', form), err = $('.fehler', form), weiter = $('#weiter'), zurueck = $('#zurueck'); let n = 0;
    const zeig = (i, fokus) => { n = i; fs.forEach((f, k) => f.classList.toggle('an', k === i)); $$('.fortschritt i').forEach((x, k) => x.classList.toggle('an', k <= i)); $('#stand').textContent = `Schritt ${i + 1} von 3`; zurueck.hidden = !i; weiter.textContent = i === 2 ? 'Anfrage senden' : 'Weiter'; err.textContent = ''; if (fokus) ($(':checked', fs[i]) || $('input,textarea', fs[i])).focus({ preventScroll: true }); if (window.ScrollTrigger) ScrollTrigger.refresh(); };
    const ok = () => { $$('[aria-invalid]', form).forEach((e) => e.removeAttribute('aria-invalid')); const bad = $$('input,textarea', fs[n]).find((e) => !e.checkValidity()); if (!bad) return true; err.textContent = bad.type === 'radio' ? 'Bitte wähle aus, was du brauchst.' : bad.type === 'email' && bad.value ? 'Bitte prüfe deine E-Mail-Adresse.' : { message: 'Schreib bitte kurz, worum es geht.', name: 'Bitte gib deinen Namen an.', email: 'Bitte gib deine E-Mail-Adresse an.' }[bad.name]; bad.setAttribute('aria-invalid', true); bad.focus(); return false; };
    zurueck.onclick = () => zeig(n - 1, true); zeig(0);
    $$('[data-paket]').forEach((a) => a.addEventListener('click', () => { form.elements.paket.value = a.dataset.paket; if (a.dataset.paket === 'Website-Betreuung') $('[value="Betreuung"]', form).checked = true; }));
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); if (!ok()) return; if (n < 2) return zeig(n + 1, true);
      const v = Object.fromEntries(new FormData(form)); weiter.disabled = true; weiter.textContent = 'Wird gesendet …';
      try {
        if (vorschau) throw new Error('Das ist nur die Vorschau. Gesendet wird erst, wenn die Website auf deinem Server läuft.');
        const r = await fetch('/api/public/inquiry', { method: 'POST', body: JSON.stringify({ key: 'agentur', name: v.name, email: v.email, phone: v.phone, message: v.message, website: v.website, extra: { Art: v.art, Paket: v.paket } }) }).catch(() => { throw new Error('Keine Verbindung. Deine Angaben sind noch da, versuch es gleich noch einmal.'); }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Das hat nicht geklappt. Bitte versuch es noch einmal.');
        form.classList.add('danke'); form.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg><h3 tabindex="-1">Danke, deine Anfrage ist da!</h3><p>Ich melde mich bei dir.</p>'; $('h3', form).focus();
      } catch (x) { err.textContent = x.message; weiter.disabled = false; weiter.textContent = 'Anfrage senden'; }
    });
  }

  /* Kopfzeile: wird fest, sobald gescrollt wird, und zeigt den aktuellen Abschnitt */
  const leiste = $('.leiste'), hero = $('.hero');
  if (leiste) { const f = () => leiste.classList.toggle('zu', scrollY > 24); f(); addEventListener('scroll', f, { passive: true }); }
  const wege = $$('.wege a'); if (wege.length) { const io = new IntersectionObserver((es) => es.forEach((e) => { const a = wege.find((l) => l.hash === '#' + e.target.id); if (e.isIntersecting) wege.forEach((l) => l.setAttribute('aria-current', l === a)); else a?.setAttribute('aria-current', false); }), { rootMargin: '-45% 0px -50%' }); wege.forEach((l) => { const s = $(l.hash); s && io.observe(s); }); }
  if (location.pathname === '/' && !vorschau) {
    const melde = (p) => fetch('/api/public/' + p, { method: 'POST', body: JSON.stringify({ key: 'agentur', path: location.pathname, ref: document.referrer }), keepalive: true }).catch(() => {});
    melde('visit'); setInterval(() => document.hidden || melde('live'), 30000);
  }

  if (!bewegt) return $$('.schritte li').forEach((l) => l.classList.add('da'));

  /* ---------- Bewegung ---------- */
  G.registerPlugin(ScrollTrigger);
  if (window.Lenis) {
    lenis = new Lenis({ lerp: 0.12 }); lenis.on('scroll', ScrollTrigger.update); G.ticker.add((t) => lenis.raf(t * 1000)); G.ticker.lagSmoothing(0);
    document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (!a || a.hash.length < 2) return; const z = $(a.hash); if (!z) return; e.preventDefault(); lenis.start(); lenis.scrollTo(z, { offset: a.hash === '#start' ? 0 : a.hash === '#kontakt' ? -110 : -20, onComplete: () => { z.tabIndex = -1; z.style.outline = 'none'; z.focus({ preventScroll: true }); } }); try { history.replaceState(null, '', a.hash); } catch {} });
  }
  if (hero && $('#fenster')) {
    /* Das helle Blatt schiebt sich über die Startseite. Ist sie höher als der Bildschirm, bleibt erst ihr unteres Ende stehen. */
    const mass = () => hero.style.setProperty('--hoch', Math.min(0, innerHeight - hero.offsetHeight) + 'px'); mass(); new ResizeObserver(mass).observe(hero); addEventListener('resize', mass);
    G.from('h1,.hero-zeile', { opacity: 0, y: 34, duration: 1.1, stagger: 0.12, ease: 'expo.out', clearProps: 'all' });
    G.from('#fenster', { opacity: 0, y: 120, scale: 0.94, duration: 1.4, ease: 'expo.out', clearProps: 'all' }, 0.1); aufbauen($('.site'), true);
    G.fromTo('.hero>.w', { scale: 1, opacity: 1 }, { scale: 0.93, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.blatt', start: 'top 82%', end: 'top 8%', scrub: true } });
  }
  $$('.werk').forEach((w) => { const r = $('.rahmen', w); G.fromTo(r, { scale: 0.86, borderRadius: 56 }, { scale: 1, borderRadius: 28, ease: 'power2.out', scrollTrigger: { trigger: w, start: 'top 98%', end: 'top 45%', scrub: 0.3 } }); });
  if (regler) { const r = $('input', regler), o = { v: 88 }; let frei = true; r.addEventListener('pointerdown', () => { frei = false; }); r.addEventListener('keydown', () => { frei = false; }); r.value = 88; r.oninput(); G.to(o, { v: 42, duration: 1.6, ease: 'power3.inOut', scrollTrigger: { trigger: regler, start: 'top 60%' }, onUpdate: () => { if (frei) { r.value = o.v; r.oninput(); } } }); }
  $$('.schritte li').forEach((l, i) => ScrollTrigger.create({ trigger: l, start: 'top 80%', once: true, onEnter: () => setTimeout(() => l.classList.add('da'), innerWidth > 1000 ? i * 140 : 0) }));
  document.fonts?.ready.then(() => ScrollTrigger.refresh()); addEventListener('load', () => ScrollTrigger.refresh());
})();
