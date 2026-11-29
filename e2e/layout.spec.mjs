// Responsive layout: measures the DOM at each width. No screenshots.
import { test, expect } from '@playwright/test';

const WIDTHS = [320, 390, 768, 1024, 1440];
const PAGES = ['/en/', '/es/', '/en/workout?day=lower-b', '/es/workout?day=leg-day', '/es/missing-page'];
const SCROLLERS = '.days-scroll, .session-row'; // allowed to be wider than the screen: they scroll sideways

for (const width of WIDTHS) for (const path of PAGES) {
  test(`${path} @ ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    // Measure the settled layout: fonts loaded, entrance animations finished.
    await page.evaluate(() => Promise.all([document.fonts.ready, ...document.getAnimations().map((a) => a.finished)]));
    if (path.includes('workout')) {
      // Worst case for the top bar: session running and rest counter showing.
      await page.click('#start');
      await page.click('#log'); // warm-up (1 set) -> moves to the first exercise
      await page.click('#log'); // first set -> rest timer starts
      await expect(page.locator('#rest')).toBeVisible();
    }
    const problems = await page.evaluate((SCROLLERS) => {
      const out = [];
      const vw = document.documentElement.clientWidth;
      const name = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.classList.length ? '.' + [...e.classList].join('.') : ''}`;
      const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };

      if (document.documentElement.scrollWidth > vw) out.push(`page scrolls sideways: ${document.documentElement.scrollWidth}px > ${vw}px`);

      for (const e of document.querySelectorAll('body *')) {
        if (!shown(e) || e.closest('svg, .lens, .sticker, .nf-sticker, .skip') || e.closest(SCROLLERS)) continue;
        const r = e.getBoundingClientRect();
        if (r.right > vw + 1 || r.left < -1) out.push(`off screen: ${name(e)} (${Math.round(r.left)}..${Math.round(r.right)})`);
      }

      for (const e of document.querySelectorAll('button, .btn, .lang-switch, .seg button, .ex, .tier, .week a, .brand, .logo')) {
        if (!shown(e)) continue;
        const r = e.getBoundingClientRect();
        if (r.height < 44 && !e.classList.contains('logo')) out.push(`tap target ${Math.round(r.width)}×${Math.round(r.height)}: ${name(e)} "${e.textContent.trim().slice(0, 24)}"`);
        if (e.scrollWidth > e.clientWidth + 1) out.push(`text clipped: ${name(e)} "${e.textContent.trim().slice(0, 24)}"`);
      }

      const row = document.querySelector('.session-row');
      if (row) {
        if (row.scrollWidth > row.clientWidth && getComputedStyle(row).overflowX !== 'auto') out.push('session bar overflows but does not scroll');
        for (const c of row.children) if (shown(c) && c.getBoundingClientRect().height > 50) out.push(`session bar item wraps: ${name(c)}`);
        const rest = document.querySelector('#rest');
        if (rest && shown(rest) && rest.getBoundingClientRect().height > 30) out.push('rest counter wraps onto two lines');
      }
      return out;
    }, SCROLLERS);
    expect(problems).toEqual([]);
  });
}
