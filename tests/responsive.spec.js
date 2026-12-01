const { test, expect } = require('@playwright/test');

const PAGES = ['', 'apply.html', 'results.html', 'services.html', 'about.html',
               'thank-you.html', 'privacy.html', 'terms.html'];

for (const path of PAGES) {
  const name = path || 'index.html';

  test.describe(name, () => {
    let failed, consoleErrors;

    test.beforeEach(async ({ page }) => {
      failed = []; consoleErrors = [];
      page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
      page.on('requestfailed', r => failed.push(`FAILED ${r.url()}`));
      page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
      page.on('pageerror', e => consoleErrors.push(String(e)));
      await page.goto(path, { waitUntil: 'load' });
    });

    test('loads clean: no failed requests, no console errors', async () => {
      expect(failed, 'failed requests').toEqual([]);
      expect(consoleErrors, 'console errors').toEqual([]);
    });

    test('exactly one visible h1', async ({ page }) => {
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('h1')).toBeVisible();
    });

    test('no horizontal scroll', async ({ page }) => {
      const over = await page.evaluate(() => {
        const d = document.documentElement;
        return { scrollW: d.scrollWidth, innerW: window.innerWidth };
      });
      expect(over.scrollW, 'document wider than viewport').toBeLessThanOrEqual(over.innerW);
    });

    test('nothing with text is hidden on load', async ({ page }) => {
      // the scroll-reveal regression: content parked at opacity 0 until a script ran
      const hidden = await page.evaluate(() =>
        [...document.querySelectorAll('main *, header *, footer *')]
          .filter(e => e.textContent.trim() && getComputedStyle(e).opacity === '0'
                       && !e.closest('[hidden]'))
          .map(e => (e.className || e.tagName).toString().slice(0, 40)));
      expect(hidden).toEqual([]);
    });

    test('no leaked template objects', async ({ page }) => {
      const body = await page.locator('body').innerText();
      for (const leak of ['built-in method', 'bound method', 'generator object', 'Undefined', '{{', '}}'])
        expect(body, `leak: ${leak}`).not.toContain(leak);
    });

    test('text does not spill out of its box', async ({ page }) => {
      // a heading, label or button whose content is wider than the element clips or overlaps
      const spill = await page.evaluate(() =>
        [...document.querySelectorAll('h1,h2,h3,button,.btn,dt,dd,th,td,li,p,span')]
          .filter(e => {
            const r = e.getBoundingClientRect();
            if (!r.width || !e.textContent.trim()) return false;
            if (e.closest('.adm__scroll')) return false;      // scrolls by design
            return e.scrollWidth > e.clientWidth + 2 &&
                   getComputedStyle(e).overflowX === 'visible' &&
                   getComputedStyle(e).display !== 'inline';
          })
          .map(e => `${(e.className || e.tagName).toString().slice(0, 34)}: "${e.textContent.trim().slice(0, 30)}"`));
      expect(spill).toEqual([]);
    });

    test('nothing visible pokes past the right edge', async ({ page }) => {
      const out = await page.evaluate(() =>
        [...document.querySelectorAll('body *')]
          .filter(e => {
            const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
            if (!r.width || cs.position === 'fixed') return false;
            if (e.closest('.adm__scroll') || e.classList.contains('hero__glow')
                || e.classList.contains('phead__glow')) return false;
            return r.right > window.innerWidth + 1 || r.left < -1;
          })
          .map(e => (e.className || e.tagName).toString().slice(0, 40)));
      expect([...new Set(out)]).toEqual([]);
    });

    test('controls are at least 44px tall', async ({ page }) => {
      const small = await page.evaluate(() =>
        [...document.querySelectorAll('a,button,input:not([type=hidden]),select,textarea,summary,label.choice')]
          .filter(e => {
            const r = e.getBoundingClientRect();
            if (!r.width || !r.height) return false;
            if (e.closest('.prose') || e.closest('p')) return false;   // inline text links
            if (e.classList.contains('skip')) return false;             // off-screen until focused
            return r.height < 44;
          })
          .map(e => `${(e.className || e.tagName).toString().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px "${e.textContent.trim().slice(0, 20)}"`));
      expect(small).toEqual([]);
    });
  });
}

test.describe('homepage specifics', () => {
  test.beforeEach(async ({ page }) => { await page.goto(''); });

  test('the hero call to action is above the fold', async ({ page }) => {
    const box = await page.locator('.urlform__btn').boundingBox();
    const vh = page.viewportSize().height;
    expect(box.y + box.height, 'bottom edge of the hero button').toBeLessThan(vh);
  });

  test('proof numbers are real, never zero', async ({ page }) => {
    const values = await page.locator('.statband .metric__value').allInnerTexts();
    expect(values.length).toBe(4);
    for (const v of values) expect(v.trim(), 'stat value').not.toMatch(/^\$?0[^\d.]*$/);
  });

  test('the attribution bars are actually filled', async ({ page }) => {
    // shipped empty for two days: the width rule was removed along with the reveal system
    const bars = await page.evaluate(() => {
      const w = el => el.getBoundingClientRect().width;
      const stack = [...document.querySelectorAll('.gap__track--stack .gap__seg')].map(w);
      const track = w(document.querySelector('.gap__track--stack'));
      const real = w(document.querySelector('.gap__seg--real'));
      return { stack, track, real };
    });
    for (const s of bars.stack) expect(s, 'stacked segment width').toBeGreaterThan(20);
    const sum = bars.stack.reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - bars.track), 'claimed segments fill the track').toBeLessThan(3);
    expect(bars.real, 'banked bar').toBeGreaterThan(bars.track * 0.5);
    expect(bars.real, 'banked bar is shorter than what was claimed').toBeLessThan(bars.track * 0.8);
  });

  test('each client is listed once', async ({ page }) => {
    const names = (await page.locator('.logos__item').allInnerTexts()).map(s => s.trim());
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size, `duplicates in ${names.join(', ')}`).toBe(names.length);
  });

  test('the type scale is really applied', async ({ page }) => {
    // every fluid size was once silently dropped by an invalid clamp()
    const px = async sel => parseFloat(await page.locator(sel).first().evaluate(e => getComputedStyle(e).fontSize));
    const body = 16;
    expect(await px('.statband .metric__value'), 'stat numerals').toBeGreaterThanOrEqual(26);
    expect(await px('.leadquote__text'), 'pull quote').toBeGreaterThanOrEqual(1.3 * await px('.quotepair .quote__text'));
    expect(await px('.hero__h1'), 'hero headline').toBeGreaterThanOrEqual(2.4 * body);
    expect(await px('.svcrow2__name'), 'service name').toBeGreaterThanOrEqual(22);
    const pad = parseFloat(await page.locator('.hero').evaluate(e => getComputedStyle(e).paddingTop));
    expect(pad, 'hero top padding').toBeGreaterThanOrEqual(40);
  });

  test('dashboard header agrees with its own campaign table', async ({ page }) => {
    // recomputed here from the rendered rows, independently of the build
    const r = await page.evaluate(() => {
      const n = s => parseFloat(s.replace(/[$,%]/g, ''));
      const rows = [...document.querySelectorAll('.adm__table tbody tr')].map(tr =>
        [...tr.querySelectorAll('td')].map(td => td.textContent.trim()));
      const spend = rows.reduce((a, c) => a + n(c[1]), 0);
      const revenue = rows.reduce((a, c) => a + n(c[1]) * n(c[2]), 0);
      const purchases = rows.reduce((a, c) => a + n(c[5]), 0);
      const head = [...document.querySelectorAll('.adm .adm__kpis:not(.adm__kpis--sub) .adm__kpi-v')].map(e => n(e.textContent));
      const sub = [...document.querySelectorAll('.adm .adm__kpis--sub .adm__kpi-v')].map(e => n(e.textContent));
      const rowCpaOk = rows.every(c => Math.abs(n(c[1]) / n(c[5]) - n(c[3])) < 0.011);
      return { spend, roas: revenue / spend, cpa: spend / purchases, purchases, head, sub, rowCpaOk };
    });
    expect(r.head[0], 'spend').toBe(r.spend);
    expect(Math.abs(r.head[1] - r.roas), 'ROAS').toBeLessThan(0.006);
    expect(Math.abs(r.head[2] - r.cpa), 'CPA').toBeLessThan(0.006);
    expect(r.head[3], 'purchases').toBe(r.purchases);
    expect(r.rowCpaOk, 'each row: spend / purchases = its cost per purchase').toBe(true);
    const [impr, clicks, ctr, cpm] = r.sub;
    expect(Math.abs(clicks / impr * 100 - ctr), 'CTR').toBeLessThan(0.006);
    expect(Math.abs(r.spend / impr * 1000 - cpm), 'CPM').toBeLessThan(0.006);
  });

  test('sticky bar: absent at the top, present mid-page, gone at the footer', async ({ page }) => {
    test.skip(page.viewportSize().width > 760, 'phones only');
    const bar = page.locator('.stickycta');
    const onScreen = async () => (await bar.boundingBox()).y < page.viewportSize().height - 10;
    expect(await onScreen(), 'at the top').toBe(false);
    await page.evaluate(() => window.scrollTo(0, innerHeight * 3));
    await expect.poll(onScreen, { message: 'mid-page' }).toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(onScreen, { message: 'at the footer' }).toBe(false);
  });

  test('charts are drawn', async ({ page }) => {
    const d = await page.locator('svg.chart path.line').first().getAttribute('d');
    expect(d.length).toBeGreaterThan(50);
  });

  test('never more than 4.5 screens without a call to action', async ({ page }) => {
    const gap = await page.evaluate(() => {
      const ys = [...document.querySelectorAll('a[href*="apply"], .urlform__btn')]
        .filter(a => !a.closest('.stickycta') && !a.closest('.mnav') && a.getBoundingClientRect().width)
        .map(a => a.getBoundingClientRect().top + scrollY).sort((a, b) => a - b);
      return Math.max(...ys.slice(1).map((y, i) => (y - ys[i]) / innerHeight));
    });
    expect(gap).toBeLessThan(4.5);
  });

  test('menu opens and closes below 1040px', async ({ page }) => {
    test.skip(page.viewportSize().width > 1040, 'desktop shows the full nav');
    const burger = page.locator('[data-burger]');
    await expect(burger).toBeVisible();
    await burger.click();
    await expect(page.locator('.mnav')).toBeVisible();
    await expect(page.locator('.mnav__link').first()).toBeVisible();
    await burger.click();
    await expect(page.locator('.mnav')).toBeHidden();
  });

  test('desktop shows the full nav', async ({ page }) => {
    test.skip(page.viewportSize().width <= 1040, 'small screens use the menu');
    await expect(page.locator('.hdr__nav')).toBeVisible();
    await expect(page.locator('[data-burger]')).toBeHidden();
  });
});

test('full journey: hero field to application to confirmation', async ({ page }) => {
  await page.goto('');
  await page.locator('#hero-url').fill('acmestore.com');
  await page.locator('.urlform__btn').click();
  await expect(page).toHaveURL(/apply\.html\?site=acmestore\.com/);
  await expect(page.locator('#f-site')).toHaveValue('acmestore.com');

  // step 1: one tap, auto-advances
  await page.locator('label.choice', { hasText: 'Fix tracking and attribution' }).click();
  // step 2
  await expect(page.locator('#spend-lbl')).toBeVisible();
  await page.locator('label.choice', { hasText: '$25k to $75k / month' }).click();
  await page.locator('[data-next]').click();
  // step 3
  await expect(page.locator('#f-name')).toBeVisible();
  await page.locator('#f-name').fill('Test Person');
  await page.locator('#f-email').fill('test@acmestore.com');
  await page.locator('form[data-lead-form] [type=submit]').click();

  await expect(page).toHaveURL(/thank-you\.html/);
  await expect(page.locator('h1')).toBeVisible();
});

test('application refuses to advance with nothing chosen', async ({ page }) => {
  await page.goto('apply.html');
  await page.locator('[data-next]').click();
  await expect(page.locator('[data-step]').first()).toBeVisible();
  await expect(page.locator('.field.is-error').first()).toBeVisible();
});
