import * as webpush from 'web-push';
import nodemailer from 'nodemailer';
import { seal, unseal } from './security.js';
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
// Manche Server sperren den normalen Mailversand (SMTP). Brevo nimmt E-Mails stattdessen über HTTPS an.
const BREVO = 'https://api.brevo.com/v3/smtp/email';
const alsHtml = (t) => `<div style="font:16px/1.55 Arial,Helvetica,sans-serif;color:#0f1416;white-space:pre-line">${t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`)}</div>`;
const ZEIT = { connectionTimeout: 12000, greetingTimeout: 12000, socketTimeout: 20000 };

export function notifier(db, env, secret = '', agencyName = () => '') {
  let keys = db.setting('vapid');
  if (!keys) keys = db.setting('vapid', JSON.stringify(webpush.generateVAPIDKeys()));
  keys = JSON.parse(keys);
  const fest = !!env.SMTP_URL; // Einstellung auf dem Server geht vor
  let mailer = null, letzter = null;
  const gespeichert = () => { const s = db.setting('smtp'); if (!s) return null; try { return JSON.parse(unseal(s, secret)); } catch { return null; } };
  const lokal = (h) => /^(localhost|127\.0\.0\.1)$/.test(h);
  const brevo = (s) => ({ close() {}, async sendMail({ from, to, subject, text, html, replyTo }) {
    const r = await fetch(BREVO, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'api-key': s.key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: (from?.name || agencyName()).slice(0, 70), email: s.from }, to: [{ email: to }], subject, htmlContent: html || alsHtml(text), ...(replyTo && { replyTo: { email: replyTo } }) }) }).catch((e) => { throw Object.assign(new Error('Brevo ist nicht erreichbar: ' + (e.cause?.code || e.name)), { code: 'BREVO_NETZ' }); });
    if (r.ok) return; const j = await r.json().catch(() => ({})); throw Object.assign(new Error(`Brevo ${r.status}: ${j.message || j.code || 'abgelehnt'}`), { code: r.status === 401 ? 'BREVO_SCHLUESSEL' : 'BREVO_ABGELEHNT' });
  } });
  const laden = () => {
    mailer?.close(); const s = gespeichert();
    mailer = !fest && s?.art === 'brevo' ? brevo(s) : fest ? nodemailer.createTransport(env.SMTP_URL, ZEIT) : s ? nodemailer.createTransport({ host: s.host, port: s.port, secure: s.port === 465, requireTLS: s.port !== 465 && !lokal(s.host), auth: { user: s.user, pass: s.pass }, ...ZEIT }) : null;
  };
  laden();
  const absender = (name) => (fest ? (name && contact() ? { name, address: contact() } : env.MAIL_FROM) : { name: name || agencyName(), address: gespeichert().from });
  const contact = () => (fest ? env.MAIL_FROM?.match(/[^\s<>]+@[^\s<>]+/)?.[0] : gespeichert()?.from);
  return {
    pushKey: keys.publicKey, get mailReady() { return !!mailer; }, gespeichert,
    zustand() { const s = fest ? null : gespeichert(); return { an: !!mailer, fest, art: s?.art || 'smtp', host: s?.host || '', port: s?.port || 465, user: s?.user || '', from: s?.from || '' }; },
    speichern(s) { if (s) db.setting('smtp', seal(JSON.stringify(s), secret)); else db.run("DELETE FROM settings WHERE key='smtp'"); laden(); },
    grund() {
      const c = letzter?.code;
      if (c === 'EAUTH') return 'Der Anbieter lehnt Benutzername oder Passwort ab. Manche Anbieter verlangen ein eigenes App-Passwort oder dass du den Zugriff für E-Mail-Programme freischaltest.';
      if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'EDNS', 'ECONNREFUSED', 'ENOTFOUND', 'ETLS'].includes(c)) return 'Der Postausgangsserver ist nicht erreichbar. Prüfe Adresse und Port.';
      if (c === 'BREVO_SCHLUESSEL') return 'Brevo lehnt den Schlüssel ab. Kopiere ihn dort noch einmal unter „SMTP & API“. Manchmal musst du dort auch die Adresse deines Servers freigeben.';
      if (c === 'BREVO_NETZ') return 'Brevo ist gerade nicht erreichbar. Versuch es gleich noch einmal.';
      if (c === 'BREVO_ABGELEHNT') return `Brevo hat die E-Mail abgelehnt. Prüfe, ob du deine Absender-Adresse dort bestätigt hast. Antwort von dort: ${letzter.message.slice(0, 140)}`;
      if (c === 'EENVELOPE') return 'Der Anbieter lehnt die Absender- oder Empfängeradresse ab.';
      return 'Die E-Mail ging nicht raus. Details stehen unter „Zuletzt verschickt“.';
    },
    validSub: (s) => { try { const u = new URL(s.endpoint); return u.protocol === 'https:' && PUSH_HOSTS.test(u.hostname) && !!s.keys?.p256dh && !!s.keys?.auth; } catch { return false; } },
    async mail(to, subject, text, replyTo, html, name) { // name: so heißt der Absender, sonst wie die Agentur
      const row = db.insert('outbox', { recipient: to, subject, status: mailer ? 'wartet' : 'nicht eingerichtet', created: new Date().toISOString() });
      if (!mailer || !to) return false;
      try { await mailer.sendMail({ from: absender(name), to, subject, text, html, replyTo }); db.update('outbox', row, { status: 'gesendet' }); return true; }
      catch (e) { letzter = e; db.update('outbox', row, { status: 'fehlgeschlagen', error: String(e.message).slice(0, 200) }); return false; }
    },
    async push(userIds, msg) {
      for (const id of userIds) for (const p of db.all('SELECT * FROM push WHERE user_id=?', id))
        try {
          await webpush.sendNotification(JSON.parse(p.sub), JSON.stringify(msg), { TTL: 86400,
            vapidDetails: { subject: contact() ? 'mailto:' + contact() : env.PUBLIC_URL?.startsWith('https') ? env.PUBLIC_URL : 'mailto:noreply@example.com', ...keys } });
        } catch (e) { if ([404, 410].includes(e.statusCode)) db.run('DELETE FROM push WHERE endpoint=?', p.endpoint); }
    },
  };
}
