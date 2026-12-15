// Uji UI dengan Playwright: buka dashboard, tunggu data, cek render & interaksi.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const URL = process.env.URL || 'http://localhost:3210';
const SHOT_DIR = path.join(import.meta.dirname, 'screenshots');
await fs.mkdir(SHOT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const consoleErrors = [];
const pageErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('response', (r) => { if (r.status() >= 400) consoleErrors.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('pageerror', (e) => pageErrors.push(e.message));

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

// 1) Buka halaman dan tunggu data selesai dimuat.
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForFunction(() => {
  const meta = document.getElementById('meta')?.textContent || '';
  return meta.includes('Terakhir di-scrape') && !meta.includes('Memuat');
}, null, { timeout: 60000 });
check('Halaman termuat & data tampil', true, await page.title());

// 2) Kartu ringkasan.
const cards = await page.locator('#cards .card').allInnerTexts();
check('Kartu ringkasan dirender', cards.length >= 5, `${cards.length} kartu`);
const cardsText = cards.join(' | ').replace(/\s+/g, ' ');
check('Angka pelamar BPS 121.824 tampil', cardsText.includes('121.824'), cardsText.slice(0, 220));
check('Formasi 7.285 tampil', /7\.285/.test(await page.locator('#cards').innerText()));
check('Peringkat nasional #4 tampil', (await page.locator('#cards').innerText()).includes('#4'));

// 3) Tabel pelamar & nasional.
const pelamarText = (await page.locator('#pelamar-box').innerText()).replace(/\s+/g, ' ');
check('Tabel pelamar berisi submit 63.441', pelamarText.includes('63.441'));
check('Tabel pelamar berisi belum submit 58.383', pelamarText.includes('58.383'));
const nasionalRows = await page.locator('#nasional tbody tr').count();
const nasionalHead = (await page.locator('#nasional thead').innerText()).replace(/\s+/g, ' ');
check('Tabel nasional punya kolom % Pelamar & Rekomendasi %', nasionalHead.includes('% Pelamar') && nasionalHead.includes('Rekomendasi %'), nasionalHead);
const firstRowText = (await page.locator('#nasional tbody tr').first().innerText()).replace(/\s+/g, ' ');
check('Baris instansi pertama punya % pelamar & rekomendasi', firstRowText.includes('15.8%') && firstRowText.includes('52.9%'), firstRowText);
check('Tabel peringkat nasional 23 baris', nasionalRows === 23, `${nasionalRows} baris`);
const bpsRow = page.locator('#nasional tbody tr.highlight');
check('Baris BPS ditandai di tabel nasional', (await bpsRow.count()) === 1, (await bpsRow.innerText()).replace(/\s+/g, ' '));

// 4) Formasi.
check('Formasi per jabatan tampil', (await page.locator('#jabatan tbody tr').count()) === 2, `${await page.locator('#jabatan tbody tr').count()} baris`);
check('Jenis formasi 3 baris', (await page.locator('#jenis tbody tr').count()) === 3);
check('Sebaran lokasi 35 baris', (await page.locator('#lokasi tbody tr').count()) === 35, `${await page.locator('#lokasi tbody tr').count()} baris`);
const rincianRows = await page.locator('#rincian tbody tr').count();
check('Rincian formasi 135 baris', rincianRows === 135, `${rincianRows} baris`);
check('Sumber & verifikasi tampil', (await page.locator('#sumber li').count()) >= 3, `${await page.locator('#sumber li').count()} item`);
check('Tidak ada alert error', await page.locator('#alert').isHidden());

// 5) Interaksi filter.
await page.locator('#filter').fill('Statistisi');
await page.waitForFunction(() => document.querySelectorAll('#rincian tbody tr').length < 135);
const filtered = await page.locator('#rincian tbody tr').count();
check('Filter "Statistisi" menyaring rincian', filtered > 0 && filtered < 135, `${filtered} baris`);
await page.locator('#filter').fill('lokasi-yang-tidak-ada');
await page.waitForFunction(() => document.querySelectorAll('#rincian tbody tr').length === 1);
check('Filter tanpa hasil menampilkan pesan kosong', (await page.locator('#rincian').innerText()).includes('Data tidak tersedia'));
await page.locator('#filter').fill('');
await page.waitForFunction(() => document.querySelectorAll('#rincian tbody tr').length === 135);
check('Filter dikosongkan kembali ke 135 baris', true);

// Filter khusus jabatan via dropdown.
const options = await page.locator('#jabatanFilter option').allTextContents();
check('Select filter jabatan punya Semua + 2 jabatan', options.length === 3, options.join(', '));
await page.locator('#jabatanFilter').selectOption('Pranata Komputer Ahli Pertama');
await page.waitForFunction(() => document.querySelectorAll('#rincian tbody tr').length === 71);
const allPranata = await page.evaluate(() =>
  [...document.querySelectorAll('#rincian tbody tr')].every((tr) => (tr.querySelectorAll('td')[1] || {}).textContent === 'Pranata Komputer Ahli Pertama'));
check('Filter "Pranata Komputer Ahli Pertama" → 71 baris semua Pranata', allPranata);
check('Filter input ikut diisi dengan nama jabatan', (await page.locator('#filter').inputValue()).includes('Pranata Komputer'));
await page.locator('#jabatanFilter').selectOption({ label: 'Semua' });
await page.waitForFunction(() => document.querySelectorAll('#rincian tbody tr').length === 135);
check('Kembalikan ke Semua → 135 baris', true);

// 6) Tombol Scrape ulang (POST /api/scrape) — tunggu data segar kembali.
const refresh = page.locator('#refresh');
check('Tombol Scrape ulang aktif', await refresh.isEnabled());
const t0 = Date.now();
await Promise.all([
  page.waitForResponse((r) => r.url().includes('/api/scrape') && r.request().method() === 'POST' && r.status() === 200, { timeout: 90000 }),
  refresh.click(),
]);
await page.waitForFunction(() => !document.getElementById('refresh')?.disabled, null, { timeout: 90000 });
check('Scrape ulang berhasil', true, `${((Date.now() - t0) / 1000).toFixed(1)} detik`);
check('Tidak ada alert error setelah scrape ulang', await page.locator('#alert').isHidden());

// 7) Responsif: viewport ponsel, cek tidak ada scroll horizontal halaman.
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('Tampilan ponsel tanpa scroll horizontal', overflow <= 1, `selisih ${overflow}px`);
await page.screenshot({ path: path.join(SHOT_DIR, 'mobile.png'), fullPage: false });

// 8) Tangkapan layar desktop.
await page.setViewportSize({ width: 1440, height: 1000 });
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(SHOT_DIR, 'desktop.png'), fullPage: true });
check('Tangkapan layar disimpan', true, SHOT_DIR);

check('Tanpa error konsol', consoleErrors.length === 0, consoleErrors.join(' ; '));
check('Tanpa error JavaScript halaman', pageErrors.length === 0, pageErrors.join(' ; '));

await browser.close();
const failed = checks.filter((c) => !c.ok);
console.log(`\nRINGKASAN: ${checks.length - failed.length}/${checks.length} lulus`);
if (failed.length) process.exitCode = 1;
