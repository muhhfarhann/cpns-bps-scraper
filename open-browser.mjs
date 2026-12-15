// Buka dashboard di jendela Chrome yang terlihat (mode Playwright headed).
import { chromium } from 'playwright';

const URL = process.env.URL || 'http://localhost:3210';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: false,
  args: ['--start-maximized'],
});
const context = await browser.newContext({ viewport: null });
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('[console error]', m.text()); });
page.on('pageerror', (e) => console.log('[page error]', e.message));

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForFunction(() => {
  const meta = document.getElementById('meta')?.textContent || '';
  return meta.includes('Terakhir di-scrape') && !meta.includes('Memuat');
}, null, { timeout: 60000 });

console.log(`Jendela Chrome terbuka di ${URL} — judul: ${await page.title()}`);
console.log('Kartu:', (await page.locator('#cards').innerText()).replace(/\s+/g, ' '));

browser.on('disconnected', () => {
  console.log('Jendela ditutup pengguna.');
  process.exit(0);
});
// Biarkan jendela tetap terbuka sampai pengguna menutupnya.
await new Promise(() => {});
