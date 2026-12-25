# Agentur-Website und Kunden-App

Ein Node-Server liefert beides aus: die Website unter `/` und die installierbare App unter `/app/`.
Die Daten liegen in einer SQLite-Datenbank im Ordner `data/`.

## Starten

    npm install
    npm start

Beim ersten Start steht ein **Einrichtungscode** im Protokoll. Öffne `http://localhost:3000/app/`, gib ihn ein,
lege deinen Zugang an und richte Zwei-Faktor ein. Den Namen der Agentur trägst du dabei ein, er ersetzt überall `[NAME]`.

## Online stellen

Du brauchst einen Anbieter, der Node 22.13+ oder Docker ausführt und einen **dauerhaften Speicher** anbietet.

| Variable | Wofür |
| --- | --- |
| `PUBLIC_URL` | Deine Adresse, z. B. `https://deine-agentur.de` (nötig) |
| `DATA_DIR` | Ordner auf dem dauerhaften Speicher, z. B. `/data` |
| `APP_SECRET` | Langer Zufallswert, verschlüsselt die Zwei-Faktor-Schlüssel. Nicht mehr ändern |
| `SETUP_CODE` | Eigener Einrichtungscode statt eines zufälligen |
| `SMTP_URL`, `MAIL_FROM` | E-Mail-Versand, falls du ihn nicht im Admin-Bereich einrichtest |
| `TRUST_PROXY` | `1`, wenn genau ein Proxy davor steht (bei den meisten Hosting-Anbietern) |

Push und Installation brauchen HTTPS. Sichere `DATA_DIR` regelmäßig. Ob der Server lebt, zeigt `/api/health`.

**Antworten:** Wer im Posteingang antwortet, schickt eine E-Mail an die Adresse aus der Anfrage. Absender ist der Name der Website, Rückantworten gehen an die Adresse des angemeldeten Benutzers. Ist der Versand aus oder schlägt er fehl, bleibt die Antwort gespeichert und lässt sich mit „Jetzt per E-Mail senden“ nachschicken. Mitgelieferte Beispiele (`@example.com`) werden nie verschickt.

**E-Mail:** Manche Anbieter sperren SMTP in kleinen Tarifen. Dafür gibt es im Admin-Bereich unter „E-Mail“ den Weg über Brevo (API-Schlüssel, läuft über HTTPS).

## Admin-Bereich

Es gibt eine Anmeldeseite für alle. Wer die Einrichtung gemacht hat, ist die Agentur und bekommt den Bereich „Admin“: Übersicht (wer ist online, was ist zuletzt passiert, läuft alles),
Personen (Zugänge mit Geräten, sperren, abmelden, Passwort-Link, löschen, Verlauf, Freigabe des Kundenbereichs), Website (Preise, Impressum, Kontaktwege, eigene Projekte) und Technik (E-Mail-Versand, Sicherung, Updates). Für alle anderen antwortet der Server auf `/api/admin/*` und `/app/admin.js` mit 404.

**Sicherung:** Täglich entsteht eine Kopie in `DATA_DIR/sicherungen`, sie bleibt sieben Tage. Zum Einspielen eine Sicherung als `einspielen.db` in `DATA_DIR` legen und neu starten.
Die heruntergeladene Datei enthält auch den Schlüssel für Zwei-Faktor und passt deshalb auf jeden Server. Also sicher aufbewahren.

**Handy oder Passwort weg:** Auf der Anmeldeseite lassen sich beide per E-Mail zurücksetzen, wenn der E-Mail-Versand eingerichtet ist. Wer das
Postfach hat, kommt damit in die App. Das Postfach braucht deshalb selbst Zwei-Faktor.

**Auch das Postfach weg:** Leere Datei `rettung.txt` in `DATA_DIR` legen und neu starten. Im Protokoll steht dann eine Stunde lang gültig ein Link, mit dem
die Agentur Passwort und Zwei-Faktor neu festlegt. Die Datei wird dabei gelöscht.

**Updates:** Das Windows-Programm sieht beim Start und alle vier Stunden nach, ob es unter der Update-Adresse (`windows/lauf.mjs`, `QUELLE`) eine neue Version gibt. Es lädt nur, es schickt keine Daten. Vor dem Wechsel entsteht eine Kopie der Datenbank (`data/sicherungen/vor-update-….db`). Startet eine neue Version nicht, läuft die alte weiter und die kaputte wird gesperrt.
Neue Version bauen: Versionsnummer in `package.json`, `windows/installer.nsi` und `server/neu.json` erhöhen (dort auch die Neuigkeiten), Programmordner mit `npm ci --omit=dev` bereitstellen, dann `node tools/paket.mjs <Ordner>`. Die beiden Dateien aus `update/` gehören an die Update-Adresse.

**Preise:** Starter 349 €, Business 649 €, Premium/Shop 999 €, Website-Betreuung 299 € im Monat. Ändern unter Admin, Angaben.

**Kontakt:** WhatsApp, Telefon, E-Mail, Instagram, TikTok, Telegram, Facebook und YouTube trägst du unter Admin, Kontakt ein. Sie erscheinen im Menü mit den drei Strichen und im Kontaktbereich. Leere Felder sieht kein Besucher. Es sind einfache Links, die Anbieter bekommen erst nach einem Klick Daten.

**Kundenbereich:** Er ist zu, bis du ihn unter Admin, Personen, Kundenbereich freigibst: nur im Browser oder zusätzlich als App. Solange er zu ist, zeigt die Website keine Anmeldung, die App lässt sich nicht holen, und der Server lehnt Anmeldungen, Einladungen und Passwort-Links von Kunden ab. Schließt du ihn wieder, sind angemeldete Kunden sofort draußen.

## Was von selbst läuft

- Alle zehn Minuten: Kunden-Websites erreichbar? Meldung nach zwei Fehlversuchen und wenn sie wieder da sind
- Einmal am Tag: Zertifikate der Kunden-Websites, Kopie der Datenbank
- In der ersten Woche des Monats: Monatsberichte an Kunden, bei denen das eingeschaltet ist (braucht `PUBLIC_URL` mit HTTPS und E-Mail-Versand)
- Anfragen über die eigene Website werden nach der Frist gelöscht, die im Admin-Bereich unter „Angaben“ steht. Ohne Frist wird nichts gelöscht
- Der Verlauf der Anmeldungen wird nach 90 Tagen gelöscht. Gespeichert werden Zeitpunkt, Browser und Art des Geräts, keine IP-Adressen

Gezählt werden nur Tagessummen: Besucher, Seiten, Herkunft (nur der Name der Website) und Handy oder Computer.

## Website eines Kunden verbinden

Auf der Startseite ganz oben oder im Menü unter „Verbinden“ die Webadresse eingeben. Die App zeigt dann den Code und die Schritte, je nachdem, womit die Website gebaut ist: ein fertiger Auftrag für eine KI, eigener Code, WordPress oder Baukasten. „Jetzt prüfen“ sieht auf der Website nach, ob der Code richtig eingebaut ist.
Zum Üben gibt es `/uebung`: eine Beispiel-Website, die nur die angemeldete Agentur sieht, solange die Beispieldaten da sind.

Markierungen auf der Website:

    <h1 data-inhalt="start.titel" data-name="Große Überschrift">…</h1>
    <img data-inhalt="start.bild" src="…">
    <span data-inhalt="preis.schnitt" data-art="preis" data-name="Haarschnitt">29 €</span>
    <form data-anfrage> … name, email, phone, message … <button>Senden</button></form>

Falls die Website eine Content-Security-Policy hat, muss sie deine Adresse bei `script-src`, `connect-src` und `img-src` erlauben.

## Vor dem Start

- Im Admin-Bereich „Startklar“ abarbeiten, Rechtstexte prüfen lassen
- Eigene Projekte im Admin-Bereich unter „Arbeiten“ eintragen, sie ersetzen die Entwürfe
- Den „Text für die Datenschutzerklärung“ (Website → Einstellungen) auf jede verbundene Kunden-Website setzen
- Mit jedem Kunden einen Vertrag zur Auftragsverarbeitung schließen

Tests: `npm test` · Anklickbare Vorschau ohne Server: `node tools/vorschau.mjs`

## Windows-Programm

`Agentur-App-Installer.exe` installiert Website und App auf einem Windows-Computer. Sie laufen nur dort, unter `http://localhost:47821`.
Die Daten liegen in `%LOCALAPPDATA%\AgenturApp\data`. Quellen: `windows/start.mjs` und `windows/installer.nsi` (gebaut mit `makensis`).
