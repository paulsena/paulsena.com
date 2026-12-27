// Makes the PDF résumé and the social preview image from the page itself.
//   npm install --no-save playwright && npx playwright install chromium
//   python3 -m http.server 8123   (in another terminal)
//   node tools/render.mjs
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8123/';
const out = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const browser = await chromium.launch();

const page = await browser.newPage();
await page.goto(url);
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: out('Paul Senatillaka Online Resume.pdf'), preferCSSPageSize: true, printBackground: true });

const og = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
await og.goto(url);
await og.addStyleTag({ content: '.bar,.actions{display:none!important}' });
await og.evaluate(() => dispatchEvent(new Event('resize')));
await og.waitForTimeout(800);
await og.screenshot({ path: out('img/og.png') });
await browser.close();
