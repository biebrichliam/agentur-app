/* Admin-Bereich. Diese Datei gibt der Server nur an angemeldete Agentur-Zugänge heraus. */
export default ({ html, Safe, ic, head, api, toast, ask, row, confirmBox, render, when, day, plural, num, A, F, me, demoApi, bsp }) => {
  const TABS = { start: 'Startklar', angaben: 'Angaben', kontakt: 'Kontakt', arbeiten: 'Arbeiten', zugaenge: 'Zugänge', email: 'E-Mail', sicherung: 'Sicherung', updates: 'Updates' };
  const ANBIETER = { 'Gmail': ['smtp.gmail.com', 465], 'GMX': ['mail.gmx.net', 465], 'WEB.DE': ['smtp.web.de', 587], 'IONOS': ['smtp.ionos.de', 465], 'Strato': ['smtp.strato.de', 465] };
  const BILD = { name: 'stift', preise: 'tabelle', recht: 'schild', mail: 'post', faktor: 'schild', demo: 'leute', kontakt: 'post', bereich: 'leute', online: 'web', projekte: 'web' };
  const err = html`<p class="fehler" role="alert"></p>`, mb = (n) => (n / 1048576).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' MB';
  const feld = (n, t, v, x = '', hilfe = '') => html`<label>${t}<input name="${n}" value="${v}" ${new Safe(x)}>${hilfe && html`<small>${hilfe}</small>`}</label>`;
  const wahl = (n, t, v, l, hilfe = '') => html`<label>${t}<select name="${n}">${l.map(([k, x]) => html`<option value="${k}" ${String(k) === String(v) ? new Safe('selected') : ''}>${x}</option>`)}</select>${hilfe && html`<small>${hilfe}</small>`}</label>`;
  let D = null;

  const B = {
    start() {
      const P = D.punkte, ok = P.filter((p) => p.ok).length, rest = P.length - ok;
      const zeile = (p) => {
        const mal = html`<span class="mal ${p.ok ? 'fertig' : ''}" aria-hidden="true">${ic(p.ok ? 'haken' : BILD[p.k] || 'stift')}</span>`, t = html`<div><b>${p.titel}</b><span class="kurz mehr">${p.text}</span></div>`;
        if (p.selbst) return html`<li><label class="posten"><span class="mal hak"><input type="checkbox" data-act="haken" data-k="${p.k}" ${p.ok ? new Safe('checked') : ''}></span>${t}</label></li>`;
        if (!p.ok && p.act) return html`<li><button class="posten" data-act="${p.act}">${mal}${t}${ic('pfeil')}</button></li>`;
        return p.go ? html`<li><a class="posten" href="#${p.go}">${mal}${t}${!p.ok && ic('pfeil')}</a></li>` : html`<li><div class="posten still">${mal}${t}</div></li>`;
      };
      const teil = (t, l) => l.length ? html`<section class="ruhig"><h2>${t}</h2><ul class="postenliste">${l.map(zeile)}</ul></section>` : '';
      return html`<section class="buehne fort" aria-label="Fortschritt"><div><b class="gross">${ok} von ${P.length}</b><p>${rest ? `${plural(rest, 'Punkt fehlt', 'Punkte fehlen')} noch, bis echte Kunden kommen können.` : 'Alles erledigt. Du kannst loslegen.'}</p></div><div class="balken" aria-hidden="true">${P.map((_, i) => html`<i class="${i < ok ? 'an' : ''}"></i>`)}</div></section>
      <div class="zwei">${teil('Noch offen', P.filter((p) => !p.ok))}${teil('Erledigt', P.filter((p) => p.ok))}</div>
      ${!D.demo && html`<p class="klein" style="margin-top:20px">Du willst dich umsehen? <button class="textknopf" data-act="demo" data-on="1">Beispieldaten laden</button></p>`}`;
    },
    angaben() {
      const a = D.angaben;
      return html`<div class="zwei gleich"><form class="ruhig pad stapel" data-form="angaben"><h2>Agentur und Preise</h2>${feld('name', 'Name der Agentur', D.name, 'required maxlength="80"', 'Steht auf der Website, in der App und in E-Mails.')}
        <div class="drei preise">${[['preis_start', 'Starter ab'], ['preis_business', 'Business ab'], ['preis_shop', 'Premium/Shop ab'], ['preis_betreuung', 'Betreuung im Monat']].map(([k, t]) => html`<label>${t}<span class="euro"><input name="${k}" value="${a[k]}" inputmode="decimal" maxlength="12"></span></label>`)}</div>${wahl('steuer', 'Hinweis zur Umsatzsteuer', a.steuer, [['', 'Keiner'], ['netto', 'Preise zuzüglich Umsatzsteuer'], ['brutto', 'Preise inklusive Umsatzsteuer'], ['klein', 'Kleinunternehmer nach § 19 UStG']], 'Steht unter deinen Paketen.')}${err}<div class="reihe"><button class="btn haupt">Speichern</button><a class="btn" href="/#pakete" target="_blank" rel="noopener">Auf der Website ansehen</a></div></form>
      <form class="ruhig pad stapel" data-form="angaben"><h2>Impressum und Datenschutz</h2><p class="klein">Deine Angaben werden in beide Seiten eingesetzt. Lass die Texte vor dem Start rechtlich prüfen.</p>
        ${feld('person', 'Vor- und Nachname', a.person, 'autocomplete="name"')}${feld('strasse', 'Straße und Hausnummer', a.strasse, 'autocomplete="street-address"')}${feld('ort', 'PLZ und Ort', a.ort)}<p class="klein">Telefon und E-Mail kommen aus <a href="#admin/kontakt">Kontakt</a>: ${a.telefon || 'Telefon fehlt'}, ${a.mail || 'E-Mail fehlt'}.</p>${feld('ust', 'USt-IdNr. (falls vorhanden)', a.ust, '', 'Leer lassen, wenn du keine hast. Der Abschnitt entfällt dann.')}${feld('hosting', 'Hosting-Anbieter mit Anschrift', a.hosting, '', 'Trägst du ein, sobald du dich entschieden hast.')}${feld('maildienst', 'E-Mail-Anbieter mit Anschrift', a.maildienst, '', 'Über den deine Antworten rausgehen.')}${wahl('monate', 'Anfragen automatisch löschen nach', a.monate, [['', 'Bitte wählen'], ['3', '3 Monaten'], ['6', '6 Monaten'], ['12', '12 Monaten'], ['24', '24 Monaten']], 'Steht so in der Datenschutzerklärung, und die App hält sich daran. Gilt für Anfragen über deine eigene Website.')}
        ${err}<div class="reihe"><button class="btn haupt">Speichern</button><a class="btn" href="/impressum" target="_blank" rel="noopener">Impressum ansehen</a><a class="btn" href="/datenschutz" target="_blank" rel="noopener">Datenschutz ansehen</a></div></form></div>`;
    },
    kontakt() {
      const a = D.angaben, bild = (k) => html`<img src="/img/kanal-${k}.svg" alt="" width="40" height="40">`, zeile = ([k, t, ph, x = '']) => html`<label class="kanal">${bild(k)}<span>${t}</span><input name="${k}" value="${a[k]}" placeholder="${ph}" ${new Safe(x)}></label>`;
      return html`<div class="zwei"><form class="ruhig pad stapel" data-form="angaben"><h2>Kontakt auf deiner Website</h2><p class="klein">Was du hier einträgst, erscheint im Menü mit den drei Strichen und im Kontaktbereich. Leere Felder sieht kein Besucher.</p>
        ${[['whatsapp', 'WhatsApp', '0170 1234567', 'type="tel" autocomplete="tel"'], ['telefon', 'Telefon', '0170 1234567', 'type="tel" autocomplete="tel"'], ['mail', 'E-Mail', 'du@adresse.de', 'type="email" autocomplete="email"'], ['instagram', 'Instagram', '@name'], ['tiktok', 'TikTok', '@name'], ['telegram', 'Telegram', '@name'], ['facebook', 'Facebook', 'Link zu deiner Seite'], ['youtube', 'YouTube', '@name']].map(zeile)}${err}<div class="reihe"><button class="btn haupt">Speichern</button><a class="btn" href="/#kontakt" target="_blank" rel="noopener">Auf der Website ansehen</a></div></form>
      <section class="ruhig pad stapel eng"><h2>Gut zu wissen</h2><p class="klein">Telefon und E-Mail stehen auch im Impressum. Das ist für eine Firmenwebsite Pflicht.</p><p class="klein">Bei Instagram, TikTok und den anderen reicht dein Name. Ein ganzer Link geht auch.</p><p class="klein">Es sind einfache Links. Erst wenn jemand darauf klickt, bekommt der Anbieter Daten.</p></section></div>`;
    },
    arbeiten() {
      const L = D.werke;
      return html`<div class="zwei"><section class="ruhig"><div class="titel"><h2>${L.length ? plural(L.length, 'Projekt', 'Projekte') : 'Deine Projekte'}</h2>${L.length < 9 && html`<button class="btn haupt" data-act="werk" data-i="${L.length}">${ic('plus')}Projekt</button>`}</div>${L.length ? html`<ul class="postenliste">${L.map((w, i) => html`<li><div class="posten still"><span class="mal foto"><img src="${w.bild}" alt=""></span><div><b>${w.titel}</b><span class="kurz">${w.text || w.link.replace(/^https?:\/\//, '') || 'Ohne Text'}</span></div><span class="reihe eng2">${i > 0 && html`<button class="klick" data-act="werkHoch" data-i="${i}" aria-label="${w.titel} nach oben">${ic('hoch')}</button>`}<button class="klick" data-act="werk" data-i="${i}" aria-label="${w.titel} bearbeiten">${ic('stift')}</button><button class="klick" data-act="werkWeg" data-i="${i}" aria-label="${w.titel} entfernen">${ic('weg')}</button></span></div></li>`)}</ul>` : html`<p class="leer">Auf der Website stehen noch drei erfundene Entwürfe. Sobald du dein erstes Projekt anlegst, verschwinden sie.</p>`}</section>
      <section class="ruhig pad stapel eng"><h2>So wirkt es gut</h2><p class="klein">Ein Bildschirmfoto der Startseite im Querformat, der Name des Betriebs und ein Satz dazu, was die Website kann. Frag deinen Kunden vorher, ob du ihn zeigen darfst.</p><a class="btn" style="margin-top:10px" href="/#arbeiten" target="_blank" rel="noopener">Auf der Website ansehen</a></section></div>`;
    },
    zugaenge() {
      const z = (u) => html`<li><button class="posten" data-act="zugang" data-id="${u.id}"><span class="mal" aria-hidden="true">${(u.name || u.email)[0].toUpperCase()}</span><div><b>${u.name || u.email}${u.ich ? ' (du)' : ''}</b><span class="kurz">${u.kunde ? u.kunde + ' · ' : ''}${u.email}</span></div><small>${u.locked ? html`<span class="status problem">Gesperrt</span>` : html`${u.last_login ? 'Zuletzt ' + when(u.last_login) : 'Noch nie angemeldet'}`}${u.role === 'agency' && html`<br>${u.totp_on ? 'Zwei-Faktor aktiv' : 'Zwei-Faktor aus'}`}</small></button></li>`;
      const ag = D.zugaenge.filter((u) => u.role === 'agency'), ku = D.zugaenge.filter((u) => u.role !== 'agency');
      const stufe = (k, t, p) => html`<button class="stufe" data-act="bereich" data-k="${k}" aria-pressed="${String(D.bereich === k)}"><i aria-hidden="true"></i><span><b>${t}</b><small>${p}</small></span></button>`;
      return html`<section class="ruhig pad stapel freigabe"><h2>Wer darf in den Kundenbereich?</h2><div class="stufen" role="group" aria-label="Kundenbereich">${stufe('', 'Noch niemand', 'Auf deiner Website steht keine Anmeldung. Kunden kommen nicht hinein.')}${stufe('browser', 'Im Browser', 'Kunden melden sich über deine Website an und nutzen das Dashboard im Browser.')}${stufe('app', 'Im Browser und als App', 'Zusätzlich können sie die App auf Handy und Computer holen.')}</div></section>
      <div class="zwei"><section class="ruhig"><div class="titel"><h2>Kunden</h2><a href="#kunden">Kunden einladen</a></div>${ku.length ? html`<ul class="postenliste">${ku.map(z)}</ul>` : html`<p class="leer">Noch kein Kunde hat einen Zugang. Öffne einen Kunden und schick ihm eine Einladung.</p>`}${D.einladungen.length > 0 && html`<h2 class="zwischen">Eingeladen, noch nicht angenommen</h2><ul class="postenliste">${D.einladungen.map((e) => html`<li><a class="posten" href="#kunden/${e.customer_id}"><span class="mal zwei-f" aria-hidden="true">${ic('post')}</span><div><b>${e.email}</b><span class="kurz">${e.kunde}</span></div><small>gültig bis ${day(new Date(e.expires).toISOString().slice(0, 10))}</small></a></li>`)}</ul>`}</section>
      <div class="stapel"><section class="ruhig"><h2>Admin</h2><ul class="postenliste">${ag.map(z)}</ul></section><section class="ruhig pad stapel eng"><h2>Wer sieht was?</h2><p class="klein">Alle melden sich auf derselben Seite an. Der Server erkennt am Zugang, wer du bist: Du bekommst alles samt Admin-Bereich, Kunden sehen nur ihre eigene Website.</p></section></div></div>`;
    },
    email() {
      const m = D.mail, an = m.art === 'brevo' ? 'Brevo' : Object.entries(ANBIETER).find(([, v]) => v[0] === m.host)?.[0] || (m.host ? 'Anderer' : ''), br = an === 'Brevo', zu = (x) => new Safe(x ? 'hidden disabled' : '');
      const st = { gesendet: 'ok', wartet: 'offen' };
      return html`<div class="zwei"><div class="stapel">${m.fest ? html`<section class="ruhig pad stapel"><h2>E-Mail-Versand</h2><span class="status ok">Auf dem Server fest eingestellt</span></section>` : html`<form class="ruhig pad stapel" data-form="smtp"><h2>E-Mail-Versand</h2><span class="status ${m.an ? 'ok' : 'offen'}">${m.an ? 'Eingerichtet' : 'Noch nicht eingerichtet'}</span><p class="klein">Damit gehen Antworten, Einladungen und Hinweise auf neue Anfragen von deiner eigenen Adresse raus.</p>
        <label>Dein E-Mail-Anbieter<select id="anbieter"><option value="">Bitte wählen</option>${[...Object.keys(ANBIETER), 'Brevo', 'Anderer'].map((n) => html`<option ${n === an ? new Safe('selected') : ''}>${n}</option>`)}</select></label>
        <p class="klein">Manche Server sperren den normalen Versand, zum Beispiel Railway in den kleinen Tarifen. Dann nimm Brevo, das läuft auch dort.</p>
        ${feld('from', 'Absender-Adresse', m.from || me.email, 'type="email" required')}
        <fieldset class="stapel nackt" data-weg="brevo" ${zu(!br)}><label>API-Schlüssel<input type="password" name="key" autocomplete="off" ${m.an && br ? new Safe('placeholder="Gespeichert, zum Ändern neu eingeben"') : new Safe('required')}><small>Findest du bei Brevo unter „SMTP & API“. Bestätige dort zuerst deine Absender-Adresse. Er wird verschlüsselt gespeichert.</small></label></fieldset>
        <fieldset class="stapel nackt" data-weg="smtp" ${zu(br)}>${feld('user', 'Benutzername', m.user || me.email, 'required autocomplete="off"', 'Meistens deine E-Mail-Adresse.')}<label>Passwort<input type="password" name="pass" autocomplete="off" ${m.an && !br ? new Safe('placeholder="Gespeichert, zum Ändern neu eingeben"') : new Safe('required')}><small>Bei Gmail brauchst du ein App-Passwort, bei GMX und WEB.DE musst du den Zugriff für E-Mail-Programme vorher freischalten. Es wird verschlüsselt gespeichert.</small></label>
        <div class="server">${feld('host', 'Postausgangsserver', m.host, 'required')}${feld('port', 'Port', m.port, 'required inputmode="numeric"')}</div></fieldset>${err}<div class="reihe"><button class="btn haupt">Speichern und testen</button>${m.an && html`<button type="button" class="btn gefahr" data-act="mailWeg">Entfernen</button>`}</div></form>`}</div>
      <section class="ruhig"><div class="titel"><h2>Zuletzt verschickt</h2>${m.an && html`<button class="textknopf" data-act="mailTest">Test an mich</button>`}</div>${D.post.length ? html`<ul class="postenliste">${D.post.map((p) => html`<li><div class="posten still"><div><b>${p.subject}</b><span class="kurz">${p.recipient} · ${when(p.created)}</span>${p.error && html`<span class="klein">${p.error}</span>`}</div><span class="status ${st[p.status] || 'problem'}">${{ gesendet: 'Gesendet', wartet: 'Unterwegs', fehlgeschlagen: 'Fehlgeschlagen' }[p.status] || 'Nicht verschickt'}</span></div></li>`)}</ul>` : html`<p class="leer">Noch keine E-Mails.</p>`}</section></div>`;
    },
    updates() {
      const u = D.update, v = u?.version, S = {
        neu: 'Die App sieht gleich nach, ob es eine neue Version gibt.', sucht: 'Die App sieht gerade nach …', laedt: `Version ${v} wird geladen …`, bereit: `Version ${v} startet gleich.`, aktuell: 'Du hast die neueste Version.',
        offline: 'Die Update-Adresse war nicht erreichbar. Die App versucht es von selbst wieder.', gesperrt: `Version ${v} lief hier nicht richtig an. Du arbeitest mit deiner bisherigen Version weiter.`, installer: `Für Version ${v} brauchst du einmal den neuen Installer.`,
      };
      return html`<div class="zwei gleich"><section class="ruhig pad stapel"><h2>Version ${D.version}</h2>${u ? html`<p id="stand" role="status">${S[u.stand]}</p>${u.zuletzt && html`<p class="klein">Zuletzt nachgesehen: ${when(u.zuletzt).replace(/\.$/, '')}.</p>`}<button class="btn haupt" style="justify-self:start" data-act="nachsehen" ${/sucht|laedt|bereit/.test(u.stand) ? new Safe('disabled') : ''}>Jetzt nachsehen</button><p class="klein">Neue Versionen kommen von selbst, auch während die App läuft. Deine Daten bleiben, und vorher wird eine Kopie davon angelegt.</p>` : html`<p>Neue Versionen erscheinen hier von selbst, sobald sie auf dem Server sind.</p>`}</section>
      ${D.neu.length ? html`<section class="ruhig pad stapel"><h2>Neu in dieser Version</h2><ul class="tipps">${D.neu.map((p) => html`<li>${p}</li>`)}</ul></section>` : ''}</div>`;
    },
    sicherung() {
      return html`<div class="zwei gleich"><section class="ruhig pad stapel"><h2>Sicherung herunterladen</h2><p>Eine Datei mit allem: Kunden, Anfragen, Inhalte, Bilder und Einstellungen.</p><p class="klein">${D.geladen ? `Zuletzt heruntergeladen: ${when(D.geladen).replace(/\.$/, '')}.` : 'Du hast noch keine heruntergeladen.'} Bewahre sie so sicher auf wie einen Schlüssel, am besten nicht auf demselben Gerät.</p><button class="btn haupt" style="justify-self:start" data-act="sicherung">Sicherung herunterladen</button>
        <h2 style="margin-top:8px">So spielst du sie wieder ein</h2><ol class="klein nummern"><li>App beenden.</li><li>Die Datei in den Datenordner legen${D.lokal && html`: <code>%LOCALAPPDATA%\\AgenturApp\\data</code>`}.</li><li>In <code>einspielen.db</code> umbenennen.</li><li>App starten. Der alte Stand bleibt daneben erhalten.</li></ol>
        <h2 style="margin-top:8px">Handy und Ersatzcodes weg?</h2><p class="klein">Leg eine leere Datei mit dem Namen <code>rettung.txt</code> in den Datenordner und starte die App neu. Danach legst du Passwort und Zwei-Faktor neu fest. Auf Windows öffnest du den Ordner mit Windows-Taste und R und dieser Zeile: <code>%LOCALAPPDATA%\\AgenturApp\\data</code></p></section>
      <section class="ruhig"><h2>Automatische Kopien</h2>${D.sicherungen.length ? html`<ul class="postenliste">${D.sicherungen.map((s) => html`<li><div class="posten still"><span class="mal fertig" aria-hidden="true">${ic('haken')}</span><div><b>${new Date(s.tag + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</b></div><small>${mb(s.groesse)}</small></div></li>`)}</ul>` : html`<p class="leer">Die erste Kopie entsteht kurz nach dem Start.</p>`}<p class="klein fuss">Einmal am Tag, sieben Tage lang. Sie liegen auf demselben Gerät und helfen bei Fehlern, aber nicht, wenn das Gerät kaputtgeht.</p></section></div>`;
    },
  };

  const passwort = (form, titel, text, ok) => ask('p', html`<form data-form="${form}"><h2>${titel}</h2><p>${text}</p><label>Dein Passwort<input type="password" name="password" autocomplete="current-password" required></label>${row(ok)}</form>`);
  const wer = (id) => D.zugaenge.find((u) => u.id === Number(id)), linkBox = (l) => ask('i', html`<div class="in"><h2>Link ist bereit</h2><p>Schick ihn selbst weiter. Er gilt 24 Stunden und nur einmal.</p><pre id="snip">${l}</pre><div class="reihe"><button class="btn haupt" data-act="copy">Link kopieren</button><button class="btn" data-act="closeR">Fertig</button></div></div>`);
  const speichereWerke = async (l) => { await api('PUT', '/admin/werke', { werke: l }); render(); };
  Object.assign(A, {
    werk: ({ i }) => { const w = D.werke[i] || { titel: '', text: '', link: '', bild: '' }; ask('w', html`<form data-form="werk" data-i="${i}"><h2>${D.werke[i] ? 'Projekt bearbeiten' : 'Neues Projekt'}</h2><div class="bildf">${w.bild ? html`<img src="${w.bild}" alt="">` : html`<span class="kein"></span>`}<label class="btn">Bild wählen<input type="file" class="sr" accept="image/*" data-up="bild"></label><input type="hidden" name="bild" value="${w.bild}"></div><label>Name des Betriebs<input name="titel" value="${w.titel}" maxlength="80" required></label><label>Ein Satz dazu<textarea name="text" maxlength="240">${w.text}</textarea></label><label>Webadresse (freiwillig)<input name="link" value="${w.link}" inputmode="url" placeholder="www.adresse.de"></label>${row('Speichern')}</form>`); },
    werkHoch: ({ i }) => { const l = [...D.werke], n = Number(i); [l[n - 1], l[n]] = [l[n], l[n - 1]]; return speichereWerke(l); },
    werkWeg: ({ i }) => confirmBox(`${D.werke[i].titel} entfernen?`, 'Das Projekt verschwindet von deiner Website.', 'Entfernen', () => api('PUT', '/admin/werke', { werke: D.werke.filter((_, j) => j !== Number(i)) })),
    bereich: async ({ k: b }) => {
      if (b === D.bereich) return; if (!b && D.zugaenge.some((u) => u.role !== 'agency')) { return confirmBox('Kundenbereich schließen?', 'Alle Kunden werden abgemeldet und kommen nicht mehr hinein. Ihre Daten bleiben, und du kannst ihn jederzeit wieder öffnen.', 'Schließen', () => api('PUT', '/admin/bereich', { bereich: '' })); }
      await api('PUT', '/admin/bereich', { bereich: b }); toast({ browser: 'Freigegeben im Browser', app: 'Freigegeben im Browser und als App' }[b] || 'Der Kundenbereich ist zu'); render();
    },
    haken: async (d, e) => { await api('PATCH', '/admin/haken', { [d.k]: e.checked }); render(); },
    demoWeg: () => confirmBox('Beispieldaten entfernen?', 'Die Beispielkunden mit ihren Websites und Anfragen verschwinden. Echte Daten bleiben unberührt.', 'Entfernen', () => api('POST', '/demo', { on: false })),
    zugang: ({ id }) => { const u = wer(id); ask('z', html`<div class="in"><h2>${u.name || u.email}</h2><p class="klein">${u.email}<br>Angemeldet auf ${plural(u.geraete, 'Gerät', 'Geräten')}</p><div class="stapel eng aktionen">${u.ich ? html`<button class="btn" data-act="abmelden" data-id="${id}">Alle anderen Geräte abmelden</button>${u.totp_on ? html`<button class="btn" data-act="ersatz">Neue Ersatzcodes</button>` : html`<a class="btn haupt" href="#einstellungen">Zwei-Faktor einrichten</a>`}` : html`<button class="btn" data-act="pwLink" data-id="${id}" ${u.locked ? new Safe('disabled') : ''}>Link für neues Passwort</button><button class="btn" data-act="abmelden" data-id="${id}">Auf allen Geräten abmelden</button><button class="btn" data-act="sperren" data-id="${id}" data-zu="${u.locked ? '' : '1'}">${u.locked ? 'Zugang entsperren' : 'Zugang sperren'}</button><button class="btn gefahr" data-act="zugangWeg" data-id="${id}">Zugang löschen</button>`}</div><div class="reihe" style="justify-content:end"><button class="btn" data-act="close">Schließen</button></div></div>`); },
    abmelden: async ({ id }) => { await api('POST', `/admin/users/${id}/logout`, {}); A.close(); toast('Abgemeldet'); render(); },
    pwLink: async ({ id }) => { const r = await api('POST', `/admin/users/${id}/reset`, {}); if (r.mailed) { A.close(); toast('Link ist per E-Mail unterwegs'); render(); } else linkBox(r.link); },
    sperren: async ({ id, zu }) => { await api('PATCH', '/admin/users/' + id, { locked: !!zu }); A.close(); toast(zu ? 'Zugang gesperrt' : 'Zugang entsperrt'); render(); },
    zugangWeg: ({ id }) => confirmBox('Zugang löschen?', `${wer(id).email} kann sich danach nicht mehr anmelden. Die Website und ihre Inhalte bleiben.`, 'Löschen', () => api('DELETE', '/admin/users/' + id, {})),
    ersatz: () => passwort('ersatz', 'Neue Ersatzcodes', 'Die alten Codes gelten danach nicht mehr.', 'Codes erstellen'),
    mailTest: async () => { try { const r = await api('POST', '/admin/mail/test', {}); toast(`Test gesendet an ${r.an}`); } finally { render(); } },
    mailWeg: () => confirmBox('E-Mail-Versand entfernen?', 'Antworten und Einladungen werden danach nur noch in der App gespeichert.', 'Entfernen', async () => { await api('DELETE', '/admin/mail', {}); me.mailReady = false; }),
    nachsehen: async (_, e) => {
      e.disabled = true; await api('POST', '/admin/update', {}); const ende = Date.now() + 3e5;
      while (Date.now() < ende && location.hash === '#admin/updates') { // beim Wechsel ist der Server kurz weg, das ist hier kein Fehler
        const s = await api('GET', '/admin/status').catch(() => null); if (s && (s.version !== D.version || !/neu|sucht|laedt|bereit/.test(s.update?.stand))) return render();
        if (s?.update?.stand === 'laedt') $('#stand').textContent = `Version ${s.update.version} wird geladen …`; await new Promise((r) => setTimeout(r, 1000));
      }
    },
    sicherung: () => passwort('sicherung', 'Sicherung herunterladen', 'Die Datei enthält alle Kundendaten. Bestätige deshalb kurz, dass du es bist.', 'Herunterladen'),
  });
  Object.assign(F, {
    werk: async (v, d) => { const l = [...D.werke]; l[Number(d.i)] = v; await api('PUT', '/admin/werke', { werke: l }); A.close(); toast('Steht jetzt auf deiner Website'); render(); },
    angaben: async (v) => { await api('PATCH', '/admin/angaben', v); if (v.name) me.agency = v.name; toast('Gespeichert'); render(); },
    smtp: async (v) => { await api('PUT', '/admin/mail', v.key !== undefined ? { ...v, art: 'brevo' } : v); me.mailReady = true; const r = await api('POST', '/admin/mail/test', {}).catch((e) => { throw new Error('Gespeichert, aber der Test ging schief. ' + e.message); }); toast(`Test gesendet an ${r.an}`); render(); },
    ersatz: async (v) => { const { codes } = await api('POST', '/admin/ersatzcodes', v); ask('i', html`<div class="in"><h2>Deine neuen Ersatzcodes</h2><p>Bewahre sie sicher auf. Du siehst sie nur jetzt.</p><pre>${codes.join('\n')}</pre><div class="reihe" style="justify-content:end"><button class="btn haupt" data-act="closeR">Gespeichert</button></div></div>`); },
    sicherung: async (v) => {
      if (demoApi) throw new Error('Das geht erst in der echten App, nicht in der Vorschau.');
      const r = await fetch('/api/admin/sicherung', { method: 'POST', body: JSON.stringify(v) }).catch(() => { throw new Error('Keine Verbindung. Prüfe dein Internet.'); });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Das hat nicht geklappt.');
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `agentur-${new Date().toLocaleDateString('sv-SE')}.db`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      A.close(); toast('Sicherung wird gespeichert'); render();
    },
  });
  document.addEventListener('change', (e) => {
    if (e.target.id !== 'anbieter') return; const f = e.target.form, br = e.target.value === 'Brevo', v = ANBIETER[e.target.value];
    f.querySelectorAll('[data-weg]').forEach((x) => { x.hidden = x.disabled = (x.dataset.weg === 'brevo') !== br; });
    if (!br) { f.elements.host.value = v?.[0] || ''; f.elements.port.value = v?.[1] || 465; } f.elements[br ? 'key' : v ? 'pass' : 'host'].focus();
  });

  return async ([tab]) => {
    if (!B[tab]) tab = 'start'; D = await api('GET', '/admin/status');
    const offen = D.punkte.filter((p) => !p.ok).length;
    return html`${head('Admin', 'Diesen Bereich siehst nur du.', html`<a class="btn nur-handy kurzer" href="#einstellungen">${ic('rad')}<span>Einstellungen</span></a>`)}<nav class="tabs glas" aria-label="Admin-Bereiche">${Object.entries(TABS).map(([k, t]) => html`<a href="#admin/${k}" aria-current="${k === tab ? 'page' : 'false'}">${t}${k === 'start' && offen ? html`<span class="zahl" aria-label="${offen} offen">${offen}</span>` : ''}</a>`)}</nav>${B[tab]()}`;
  };
};
