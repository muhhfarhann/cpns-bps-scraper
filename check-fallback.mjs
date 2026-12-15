// Uji fallback: blokir /api/data, data harus dimuat dari /data.json.
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await b.newPage();
await p.route('**/api/data', (r) => r.abort());
await p.goto('http://localhost:3210', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => {
  const meta = document.getElementById('meta')?.textContent || '';
  return meta.includes('Terakhir di-scrape');
}, null, { timeout: 30000 });
const text = (await p.locator('#cards').innerText()).replace(/\s+/g, ' ');
console.log(text.slice(0, 160));
const ok = text.includes('121.824') && text.includes('63.441');
console.log(ok ? 'PASS fallback /data.json' : 'FAIL fallback /data.json');
await b.close();
process.exitCode = ok ? 0 : 1;
