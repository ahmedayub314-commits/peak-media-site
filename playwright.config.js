// Peak Media: responsive checks at the three widths the design-workflow asks for.
// Local runs serve the built site at the same subpath GitHub Pages uses, so the
// thing under test is the deploy artifact. Set BASE_URL to test the live preview.
const { defineConfig } = require('@playwright/test');

const LIVE = process.env.BASE_URL;
const viewport = (width, height) => ({ viewport: { width, height }, browserName: 'chromium' });

module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: LIVE || 'http://127.0.0.1:8898/peak-media-site/' },
  projects: [
    { name: 'mobile-375',  use: viewport(375, 812) },
    { name: 'tablet-768',  use: viewport(768, 1024) },
    { name: 'desktop-1280', use: viewport(1280, 900) },
  ],
  webServer: LIVE ? undefined : {
    command: 'python3 tests/serve.py 8898',
    url: 'http://127.0.0.1:8898/peak-media-site/',
    reuseExistingServer: false,
  },
});
