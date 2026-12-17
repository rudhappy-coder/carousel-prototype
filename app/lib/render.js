// Рендер слайдов в PNG 1080×1350 через headless Chromium — одинаково на любом телефоне.
import { chromium } from 'playwright-core';

let browserP = null;
function browser() {
  browserP ||= chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  }).catch(e => { browserP = null; throw e; });
  return browserP;
}

const SCALE = 3; // #host увеличен zoom до 360×450 css px → ровно 1080×1350

/** slides: [{...}], tpl: {th,v}, o: {series,nick,mk}; вернёт массив Buffer PNG */
export async function renderSlides({ base, cookie, slides, tpl, o }) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 400, height: 520 }, deviceScaleFactor: SCALE });
  try {
    if (cookie) await ctx.addCookies([{ name: cookie.name, value: cookie.value, url: base }]);
    const page = await ctx.newPage();
    await page.goto(base + '/render.html', { waitUntil: 'load' });
    const out = [];
    for (let i = 0; i < slides.length; i++) {
      await page.evaluate(([s, i, t, o]) => window.show(s, i, t, o), [slides[i], slides[i].__i ?? i, tpl, { ...o, total: o.total || slides.length }]);
            out.push(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 360, height: 450 }, timeout: 30000 }));
    }
    return out;
  } finally {
    await ctx.close();
  }
}

export async function closeRenderer() { if (browserP) (await browserP).close().catch(() => {}); }
