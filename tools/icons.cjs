// Erzeugt die App-Symbole neu: node tools/icons.cjs
const { chromium } = require('playwright'); (async () => { const b = await chromium.launch(), p = await b.newPage();
for (const [n, s, r, k] of [['icon-180', 180, 0, .56], ['icon-192', 192, 44, .56], ['icon-512', 512, 116, .56], ['icon-maske', 512, 0, .46]]) { await p.setViewportSize({ width: s, height: s });
await p.setContent(`<body style="margin:0;background:transparent"><div style="width:${s}px;height:${s}px;border-radius:${r}px;background:radial-gradient(circle at 85% 0,#22b38a,transparent 70%),radial-gradient(circle at 0 110%,#e79a70,transparent 55%),#0e3a30;display:grid;place-items:center"><svg width="${s*k}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="3.500"/><path d="M2 9h20M6 13.500h6M6 16.500h9" stroke-linecap="round"/></svg></div>`);
await p.screenshot({ path: `app/${n}.png`, omitBackground: true }); } await b.close(); })();
