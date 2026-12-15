# CPNS BPS Scraper

Website JavaScript (Node.js + HTML/CSS/JS, tanpa dependensi runtime; Playwright hanya untuk uji UI) untuk mengambil dan menampilkan data publik CPNS Badan Pusat Statistik 2026.

## Cara jalan

```bash
cd cpns-bps-scraper
node server.js
# buka http://localhost:3210
```

Butuh Node.js 20 atau lebih baru. Port bisa diganti lewat env `PORT`.

## Sumber data (semua publik)

| Data | Sumber | Catatan |
| --- | --- | --- |
| Formasi CPNS BPS (jabatan, lokasi, jenis, kuota, gaji) | `https://api-rekrutmen.bkn.go.id/portal/api/event` lalu `/portal/api/spf/:eventId` | API publik yang dipakai halaman resmi `sscasn.bkn.go.id/daftar-formasi/`. Disaring `instansi = Badan Pusat Statistik` dan `jenis_pengadaan = CPNS`. |
| Verifikasi silang formasi | `https://casn.bps.go.id/index.php/formasi/data` | Endpoint data halaman resmi CASN BPS. |
| Jumlah pelamar & submit BPS | Halaman berita publik yang mengutip infografis resmi BKN (`@bkngoidofficial`) | BKN tidak membuka jumlah pelamar lewat API publik. Scraper memakai daftar sumber di `PELAMAR_SOURCES` dengan parser tabel dan parser teks. |

## Endpoint server

- `GET /api/data` — data gabungan (cache 10 menit, disimpan di `data/cache.json`)
- `GET /api/data?refresh=1` — paksa scrape ulang
- `POST /api/scrape` — paksa scrape ulang
- `GET /api/formasi` — 135 baris formasi BPS

## Uji UI dengan Playwright

Pastikan server sudah berjalan, lalu jalankan:

```bash
npm run test:ui
```

Skrip `test-ui.mjs` membuka dashboard di Chrome headless (channel `chrome`), mengecek angka, tabel, filter, tombol scrape ulang, dan tampilan ponsel. Tangkapan layar disimpan di `screenshots/`.

## Analisis instansi & model matching

`npm run analyze` (atau `node analyze-instances.mjs`) mengambil data real-time, lalu mencetak perbandingan semua instansi (pelamar, % pelamar, submit, rekomendasi % = submit/pelamar) dan hasil model machine learning (k-Nearest Neighbors, ditulis sendiri di `ml-model.js`) untuk matching profil. Output JSON tersimpan di `data/analysis.json`.

## Data real-time

Dashboard mengambil data dari `/api/data` dan mengulangnya otomatis tiap 60 detik. Server juga meng-refresh cache di background setiap 10 menit (TTL).

## Batas etika

- Hanya endpoint publik. Tidak ada login, tidak ada bypass keamanan, tidak ada pemalsuan token.
- Tidak mengambil data pribadi pelamar (nama, NIK, dokumen). Hanya angka agregat resmi.
- Hasil scrape bisa berubah selama masa pendaftaran (27 November – 21 Desember 2026).
