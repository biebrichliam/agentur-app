import { createApp } from './app.js';
const { server, setupCode, rettung, close } = createApp({ env: process.env });
const port = Number(process.env.PORT || 3000);
server.listen(port, () => {
  console.log(`Website:  http://localhost:${port}/\nApp:      http://localhost:${port}/app/`);
  if (rettung) console.log(`\nNotfall-Zugang, eine Stunde gültig. Danach richtest du Zwei-Faktor neu ein:\n${(process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, '')}/app/#link/${rettung}\n`);
  if (setupCode) console.log(`\nErste Einrichtung – dein Einrichtungscode: ${setupCode}\n`);
});
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { close(); process.exit(0); });
