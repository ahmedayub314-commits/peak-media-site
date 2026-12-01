// Capture what a person sees at each width. Run: node tests/shots.js
const { chromium } = require('@playwright/test');
const { spawn } = require('child_process');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8897/peak-media-site/';
(async () => {
  const srv = process.env.BASE_URL ? null : spawn('python3', [__dirname + '/serve.py', '8897'], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 700));
  const browser = await chromium.launch();
  const sizes = [['375', 375, 812], ['768', 768, 1024], ['1280', 1280, 900]];
  for (const [name, w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.screenshot({ path: `test-shots/home-${name}-full.png`, fullPage: true });
    for (const p of ['apply.html', 'results.html', 'services.html']) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      await page.screenshot({ path: `test-shots/${p.replace('.html','')}-${name}.png` });
    }
    await page.close();
  }
  await browser.close();
  if (srv) srv.kill();
})();
