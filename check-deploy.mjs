// Uji halaman yang di-deploy di Vercel.
import { chromium } from 'playwright';
const URL = process.env.URL || 'https://cpns-bps-scraper.vercel.app';
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await b.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForFunction(() => {
  const meta = document.getElementById('meta')?.textContent || '';
  return meta.includes('Terakhir di-scrape') && !meta.includes('Memuat');
}, null, { timeout: 60000 });
const text = (await p.locator('#cards').innerText()).replace(/\s+/g, ' ');
console.log(text.slice(0, 160));
const ok = text.includes('121.824') && text.includes('7.285');
console.log(ok ? 'PASS data termuat dari /data.json di Vercel' : 'FAIL data tidak termuat');
if (errors.length) console.log('page errors:', errors.join(' ; '));
await b.close();
process.exitCode = ok ? 0 : 1;
