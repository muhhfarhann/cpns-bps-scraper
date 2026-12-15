// Analisis instansi CPNS BPS: perbandingan persentase pelamar, rekomendasi
// (submit/pelamar), dan hasil model machine learning (k-NN) untuk matching
// profil. Data diambil real-time dari API (refresh=1), lalu fallback ke
// file data publik.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchInstances, matchJabatan } from './ml-model.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const API_BASE = process.env.API_BASE || 'http://localhost:3210';

const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? '–' : Number(n).toLocaleString('id-ID'));
const pct = (x) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(1) + '%');
const pctOf = (n, d) => (d > 0 ? ((n / d) * 100).toFixed(1) + '%' : '–');

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function loadData() {
  try {
    return await fetchJson(`${API_BASE}/api/data?refresh=1`);
  } catch {}
  try {
    return await fetchJson(`${API_BASE}/data.json`);
  } catch {}
  for (const f of ['public/data.json', 'data/cache.json']) {
    try {
      return JSON.parse(await fs.readFile(path.join(ROOT, f), 'utf8'));
    } catch {}
  }
  throw new Error('Tidak bisa memuat data: API tidak tersedia dan file data tidak ditemukan');
}

function buildReport(data) {
  const total = data.pelamar?.nasional?.totalPelamar || 0;
  const totalSubmit = data.pelamar?.nasional?.totalSubmit || 0;
  const instansi = data.pelamar?.nasional?.instansi || [];
  const formasiMap = new Map((data.formasi?.nasional?.byInstansi || []).map((x) => [x.nama, x.total]));

  // Model: match tiap instance terhadap profil agregat web.
  const matches = matchInstances(data);
  const rows = instansi.map((a, i) => {
    const m = matches.find((x) => x.index === i) || matches[i] || null;
    const rekom = a.pelamar > 0 ? (a.submit / a.pelamar) * 100 : null;
    return {
      no: i + 1,
      nama: a.nama,
      formasi: formasiMap.get(a.nama) || null,
      pelamar: a.pelamar,
      submit: a.submit,
      percentPelamar: total > 0 ? (a.pelamar / total) * 100 : null,
      rekomendasi: rekom,
      matchPercent: m ? m.matchPercent : null,
    };
  });

  const best = matches[0] || null;
  const jabatanMatches = (data.formasi?.byJabatan || []).map((j) => {
    const list = matchJabatan(data, j.nama);
    const top = list[0] || null;
    return {
      jabatan: j.nama,
      best: top ? top.nama : null,
      matchPercent: top ? top.matchPercent : null,
    };
  });

  return {
    generatedAt: data.generatedAt || null,
    totalPelamar: total,
    totalSubmit,
    totalInstansi: instansi.length,
    rows,
    best,
    jabatanMatches,
  };
}

function printReport(r) {
  console.log('CPNS BPS — Analisis instansi & model matching');
  console.log('Data terakhir: ' + (r.generatedAt || '–'));
  console.log(`TOTAL: ${fmt(r.totalPelamar)} pelamar · ${fmt(r.totalSubmit)} submit · ${fmt(r.totalInstansi)} instansi`);
  console.log('');
  console.log('PERBANDINGAN INSTANSI (rekomendasi % = submit/pelamar):');
  console.log('# | Instansi | Formasi | Pelamar | % Pelamar | Submit | Rekomendasi % | Match%');
  for (const x of r.rows) {
    console.log(
      `${x.no} | ${x.nama} | ${fmt(x.formasi)} | ${fmt(x.pelamar)} | ${pctOf(x.pelamar, r.totalPelamar)} | ${fmt(x.submit)} | ${pct(x.rekomendasi)} | ${pct(x.matchPercent)}`
    );
  }
  console.log('');
  if (r.best) {
    console.log(`MODEL: profil agregat cocok dengan "${r.best.nama}" (match ${pct(r.best.matchPercent)}).`);
  }
  console.log('');
  console.log('MODEL PER JABATAN (terbaik instansi):');
  for (const j of r.jabatanMatches) {
    console.log(`- ${j.jabatan} → ${j.best} (match ${pct(j.matchPercent)})`);
  }
}

async function main() {
  const data = await loadData();
  const r = buildReport(data);
  printReport(r);
  const out = path.join(ROOT, 'data', 'analysis.json');
  await fs.writeFile(out, JSON.stringify(r, null, 2) + '\n', 'utf8');
  console.log('');
  console.log(`Laporan tersimpan: ${path.relative(ROOT, out)}`);
}

main().catch((e) => {
  console.error('Error:', e.message || e);
  process.exit(1);
});
