// Scraper data publik CPNS BPS 2026.
// Hanya memakai endpoint publik resmi (tanpa login, tanpa bypass keamanan):
// 1. api-rekrutmen.bkn.go.id/portal/api/event + /portal/api/spf/:eventId  -> formasi CPNS seluruh instansi
// 2. casn.bps.go.id/index.php/formasi/data                                -> formasi CPNS BPS (verifikasi silang)
// 3. Halaman berita publik yang mengutip infografis resmi BKN             -> jumlah pelamar & submit BPS
// Catatan: BKN tidak membuka jumlah pelamar lewat API publik; angka pelamar hanya dirilis
// lewat infografis (@bkngoidofficial) yang dikutip media. Data pribadi pelamar tidak diambil.

import https from 'node:https';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const BKN_BASE = 'https://api-rekrutmen.bkn.go.id';
const BKN_HEADERS = {
  'User-Agent': UA,
  Accept: 'application/json',
  Origin: 'https://sscasn.bkn.go.id',
  Referer: 'https://sscasn.bkn.go.id/',
};
const WEB_HEADERS = {
  'User-Agent': UA,
  Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
};

async function fetchText(url, headers, timeoutMs = 180000) {
  const res = await fetch(url, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} dari ${url}`);
  return res.text();
}

const toNum = (s) => {
  const n = Number(String(s).replace(/\./g, '').replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// ---------- 1. Formasi BPS dari API publik BKN ----------

export async function scrapeBknFormasi() {
  const eventsJson = JSON.parse(await fetchText(`${BKN_BASE}/portal/api/event`, BKN_HEADERS, 30000));
  const events = eventsJson.data || [];
  const event =
    events.find((e) => /Seleksi CASN Nasional/i.test(e.nama_event)) ||
    events.find((e) => /nasional/i.test(e.nama_event)) ||
    events[0];
  if (!event) throw new Error('Event CASN tidak ditemukan di API BKN');

  const raw = JSON.parse(await fetchText(`${BKN_BASE}/portal/api/spf/${event.event_id}`, BKN_HEADERS, 180000));
  const all = raw.data || [];
  const bps = all.filter(
    (r) => /badan pusat statistik/i.test(r.instansi || '') && /cpns/i.test(r.jenis_pengadaan || '')
  );

  // Agregat formasi per instansi (seluruh instansi, bukan hanya BPS).
  const instansiMap = new Map();
  for (const r of all) {
    if (!/cpns/i.test(r.jenis_pengadaan || '')) continue;
    const key = r.instansi || '-';
    const cur = instansiMap.get(key) || { nama: key, total: 0, baris: 0 };
    cur.total += Number(r.jumlah) || 0;
    cur.baris += 1;
    instansiMap.set(key, cur);
  }
  const byInstansi = [...instansiMap.values()].sort((a, b) => b.total - a.total);
  const totalNasional = byInstansi.reduce((a, x) => a + x.total, 0);
  if (!bps.length) throw new Error('Data formasi BPS tidak ditemukan di event ' + event.nama_event);

  const rows = bps.map((r) => ({
    id: r.id,
    jabatan: r.nama_jabatan,
    jenis: r.jenis_formasi,
    lokasi: r.lokasi_formasi,
    pendidikan: r.group_pendidikan,
    pendidikanDetail: r.nama_pendidikan,
    jumlah: Number(r.jumlah) || 0,
    gajiMin: Number(r.penghasilan_min) || null,
    gajiMax: Number(r.penghasilan_max) || null,
    usiaMin: r.usia_min,
    usiaMax: r.usia_max,
    jumlahSyarat: Array.isArray(r.persyaratan) ? r.persyaratan.length : 0,
  }));

  const sum = (arr, key) => arr.reduce((a, r) => a + (Number(r[key]) || 0), 0);
  const group = (key) => {
    const map = new Map();
    for (const r of rows) {
      const k = String(r[key] ?? '-');
      const cur = map.get(k) || { nama: k, jumlah: 0, baris: 0 };
      cur.jumlah += r.jumlah;
      cur.baris += 1;
      map.set(k, cur);
    }
    return [...map.values()].sort((a, b) => b.jumlah - a.jumlah);
  };

  const pendidikanSet = new Set();
  for (const r of bps) {
    String(r.nama_pendidikan || '')
      .split(' | ')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => pendidikanSet.add(s));
  }

  return {
    sumber: {
      nama: 'API publik SSCASN BKN',
      url: `${BKN_BASE}/portal/api/spf/${event.event_id}`,
      halaman: 'https://sscasn.bkn.go.id/daftar-formasi/',
    },
    event: { id: event.event_id, nama: event.nama_event },
    total: sum(rows, 'jumlah'),
    jumlahBaris: rows.length,
    totalFormasiNasional: all.length,
    jumlahLokasi: new Set(rows.map((r) => r.lokasi)).size,
    jumlahPendidikan: pendidikanSet.size,
    nasional: {
      jumlahInstansi: byInstansi.length,
      totalFormasi: totalNasional,
      totalBaris: all.length,
      byInstansi,
    },
    byJabatan: group('jabatan'),
    byJenis: group('jenis'),
    byLokasi: group('lokasi'),
    rows,
  };
}

// ---------- 2. Verifikasi silang dari situs resmi CASN BPS ----------

function fetchTextInsecure(url, timeoutMs = 60000) {
  // Situs casn.bps.go.id mengirim rantai sertifikat yang tidak lengkap, sehingga verifikasi TLS ketat gagal di beberapa lingkungan (mis. Vercel). Data publik tetap diambil, tetapi verifikasi sertifikat dimatikan khusus untuk host ini.
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: WEB_HEADERS,
        agent: new https.Agent({ rejectUnauthorized: false }),
        timeout: timeoutMs,
      },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`HTTP ${res.statusCode} dari ${url}`));
          res.resume();
          return;
        }
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => resolve(data));
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error(`Timeout ${timeoutMs}ms dari ${url}`)));
  });
}

export async function scrapeBpsFormasi() {
  const raw = JSON.parse(await fetchTextInsecure('https://casn.bps.go.id/index.php/formasi/data', 60000));
  if (!Array.isArray(raw) || !raw.length) throw new Error('Data formasi casn.bps.go.id tidak valid');
  const sum = (k) => raw.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  return {
    sumber: {
      nama: 'Situs resmi CASN BPS',
      url: 'https://casn.bps.go.id/index.php/formasi/data',
      halaman: 'https://casn.bps.go.id/',
    },
    baris: raw.length,
    total: sum('total'),
    umum: sum('umum'),
    disabilitas: sum('disabilitas'),
    papua: sum('papua'),
  };
}

// ---------- 3. Jumlah pelamar BPS (kutipan infografis BKN) ----------

const PELAMAR_SOURCES = [
  {
    nama: 'Patriot Muda — kutipan infografis BKN',
    url: 'https://patriotmuda.id/blog/jumlah-pelamar-cpns-2026/',
    parse: parsePatriotMuda,
  },
  {
    nama: 'Tribunnews — kutipan data BKN',
    url: 'https://www.tribunnews.com/nasional/7924829/update-cpns-2026-per-14-desember-pelamar-tembus-14-juta-orang-cek-instansi-tersepi',
    parse: parseTribunnews,
  },
];

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePatriotMuda(html) {
  const rowRe =
    /<tr[^>]*>\s*<td[^>]*>\s*([^<]{3,200}?)\s*<\/td>\s*<td[^>]*>\s*([\d.]+)\s*<\/td>\s*<td[^>]*>\s*([\d.]+)\s*<\/td>\s*<\/tr>/gi;
  const agencies = [];
  const seen = new Set();
  for (const m of html.matchAll(rowRe)) {
    const nama = m[1].trim();
    if (/^(total|no|instansi|jumlah)/i.test(nama)) continue;
    if (seen.has(nama)) continue;
    seen.add(nama);
    agencies.push({ nama, pelamar: toNum(m[2]), submit: toNum(m[3]) });
  }
  const bps = agencies.find((a) => /badan pusat statistik/i.test(a.nama));
  if (!bps) throw new Error('Baris Badan Pusat Statistik tidak ditemukan');

  const tgl = html.match(/data hingga ([0-9]{1,2} [A-Za-z]+ [0-9]{4}[^<"]{0,25}WIB)/i);
  const total = html.match(/Total Pelamar CPNS 2026-2027 sebanyak ([\d.]+)[^0-9]+Total Submit ([\d.]+)/i);
  return {
    bps,
    agencies,
    waktuData: tgl ? tgl[1].trim() : null,
    totalPelamar: total ? toNum(total[1]) : agencies.reduce((a, r) => a + r.pelamar, 0),
    totalSubmit: total ? toNum(total[2]) : agencies.reduce((a, r) => a + r.submit, 0),
  };
}

function parseTribunnews(html) {
  const text = stripHtml(html);
  const bpsMatch = text.match(/Badan Pusat Statistik\s+Pelamar:\s*([\d.]+)\s*orang\s+Submit:\s*([\d.]+)\s*orang/i);
  if (!bpsMatch) throw new Error('Angka BPS tidak ditemukan di halaman');
  const agencies = [];
  const seen = new Set();
  const re = /([A-Z][A-Za-z .\/-]{2,70}?)\s+Pelamar:\s*([\d.]+)\s*orang\s+Submit:\s*([\d.]+)\s*orang/g;
  for (const m of text.matchAll(re)) {
    let nama = m[1].trim().replace(/^\d+\.\s*/, '');
    nama = nama.replace(/^.*?(?=(Kementerian|Badan|Mahkamah|Kejaksaan|Kepolisian)\b)/, '').trim();
    if (!nama || seen.has(nama)) continue;
    seen.add(nama);
    agencies.push({ nama, pelamar: toNum(m[2]), submit: toNum(m[3]) });
  }
  const tgl = text.match(/BKN per\s*(\d{1,2} [A-Za-z]+ \d{4}(?:[^.]{0,25}WIB)?)/i);
  return {
    bps: { nama: 'Badan Pusat Statistik', pelamar: toNum(bpsMatch[1]), submit: toNum(bpsMatch[2]) },
    agencies,
    waktuData: tgl ? tgl[1].trim() : null,
    totalPelamar: agencies.reduce((a, r) => a + r.pelamar, 0),
    totalSubmit: agencies.reduce((a, r) => a + r.submit, 0),
  };
}

export async function scrapePelamar() {
  const errors = [];
  for (const src of PELAMAR_SOURCES) {
    try {
      const html = await fetchText(src.url, WEB_HEADERS, 45000);
      const parsed = src.parse(html);
      const { bps } = parsed;
      if (!bps.pelamar) throw new Error('Jumlah pelamar BPS = 0');
      const nasional = [...parsed.agencies].sort((a, b) => b.pelamar - a.pelamar);
      const idx = nasional.findIndex((a) => /badan pusat statistik/i.test(a.nama));
      return {
        tersedia: true,
        sumber: { nama: src.nama, url: src.url },
        waktuData: parsed.waktuData,
        bps: {
          pelamar: bps.pelamar,
          submit: bps.submit,
          belumSubmit: Math.max(0, bps.pelamar - bps.submit),
          persenSubmit: bps.pelamar ? Number(((bps.submit / bps.pelamar) * 100).toFixed(1)) : 0,
        },
        nasional: {
          totalPelamar: parsed.totalPelamar,
          totalSubmit: parsed.totalSubmit,
          jumlahInstansi: nasional.length,
          peringkatBps: idx >= 0 ? idx + 1 : null,
          instansi: nasional,
        },
        catatan:
          'Angka pelamar & submit berasal dari infografis resmi BKN (@bkngoidofficial) yang dikutip media. BKN tidak menyediakan angka pelamar lewat API publik. Angka dapat berubah selama masa pendaftaran.',
      };
    } catch (err) {
      errors.push({ sumber: src.url, pesan: err.message });
    }
  }
  return {
    tersedia: false,
    errors,
    catatan:
      'Gagal mengambil angka pelamar dari semua sumber kutipan BKN. Data formasi tetap tersedia. Coba scrape ulang beberapa saat lagi.',
  };
}

// ---------- Gabungkan semua ----------

export async function scrapeAll() {
  const generatedAt = new Date().toISOString();
  const errors = [];
  const [bknRes, bpsRes, pelamarRes] = await Promise.allSettled([
    scrapeBknFormasi(),
    scrapeBpsFormasi(),
    scrapePelamar(),
  ]);

  const take = (res, label, silent = false) => {
    if (res.status === 'fulfilled') return res.value;
    if (!silent) errors.push(`${label}: ${res.reason?.message || res.reason}`);
    return null;
  };

  const formasi = take(bknRes, 'Formasi BKN');
  // Verifikasi silang bersifat opsional: situs CASN BPS bisa memblokir permintaan dari lingkungan tertentu (mis. datacenter Vercel) dengan HTTP 403. Kegagalan ini tidak memengaruhi data utama.
  const verifikasi = take(bpsRes, 'Verifikasi casn.bps.go.id', true);
  const pelamar = take(pelamarRes, 'Pelamar BPS');

  if (pelamar && pelamar.tersedia === false) {
    for (const e of pelamar.errors || []) errors.push(`Pelamar (${e.sumber}): ${e.pesan}`);
  }

  if (verifikasi && formasi) {
    verifikasi.cocok = verifikasi.total === formasi.total;
  }
  if (formasi && pelamar && pelamar.tersedia) {
    pelamar.bps.rasioPelamarPerFormasi = formasi.total
      ? Number((pelamar.bps.pelamar / formasi.total).toFixed(1))
      : null;
    pelamar.bps.rasioSubmitPerFormasi = formasi.total
      ? Number((pelamar.bps.submit / formasi.total).toFixed(1))
      : null;
  }

  return { generatedAt, formasi, verifikasi, pelamar, errors };
}
