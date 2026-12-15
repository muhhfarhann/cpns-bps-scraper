const $ = (id) => document.getElementById(id);
const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? '–' : Number(n).toLocaleString('id-ID'));
const fmtRupiah = (n) =>
  n == null ? '–' : 'Rp' + Number(n).toLocaleString('id-ID');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const timeFmt = (iso) => {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
};

let state = null;
let apiAvailable = null; // null = belum diketahui, false = mode statis (tanpa backend)

function card(label, value, hint, primary = false) {
  return `<article class="card ${primary ? 'primary' : ''}">
    <p class="label">${esc(label)}</p>
    <p class="value">${esc(value)}</p>
    ${hint ? `<p class="hint">${esc(hint)}</p>` : ''}
  </article>`;
}

function simpleTable(headers, rows, opts = {}) {
  const th = headers.map((h, i) => `<th class="${i > 0 && opts.numFrom != null && i >= opts.numFrom ? 'num' : ''}">${esc(h)}</th>`).join('');
  const tr = rows
    .map((r) => `<tr class="${r.cls || ''}">${r.cells.map((c, i) => `<td class="${i > 0 && opts.numFrom != null && i >= opts.numFrom ? 'num' : ''}">${c}</td>`).join('')}</tr>`)
    .join('');
  return `<table><thead><tr>${th}</tr></thead><tbody>${tr || `<tr><td colspan="${headers.length}">Data tidak tersedia</td></tr>`}</tbody></table>`;
}

function renderCards(d) {
  const f = d.formasi;
  const p = d.pelamar && d.pelamar.tersedia ? d.pelamar : null;
  const cards = [];
  if (p) {
    cards.push(card('Pelamar BPS', fmt(p.bps.pelamar), 'memilih formasi BPS', true));
    cards.push(card('Sudah submit', fmt(p.bps.submit), `${fmt(p.bps.persenSubmit)}% dari pelamar`));
    cards.push(card('Belum submit', fmt(p.bps.belumSubmit), 'masih dalam proses'));
  } else {
    cards.push(card('Pelamar BPS', '–', 'angka pelamar belum tersedia', true));
  }
  if (f) {
    cards.push(card('Formasi BPS', fmt(f.total), `${fmt(f.jumlahLokasi)} lokasi · ${fmt(f.byJabatan.length)} jabatan`));
    if (p) cards.push(card('Pelamar per formasi', fmt(p.bps.rasioPelamarPerFormasi) + ' : 1', 'tingkat persaingan'));
    if (p && p.nasional.peringkatBps) {
      cards.push(card('Peringkat nasional', '#' + p.nasional.peringkatBps, `dari ${fmt(p.nasional.jumlahInstansi)} instansi`));
    }
  }
  $('cards').innerHTML = cards.join('');
}

function renderPelamar(d) {
  const p = d.pelamar;
  const box = $('pelamar-box');
  const waktu = $('pelamar-waktu');
  const catatan = $('pelamar-catatan');
  if (!p || !p.tersedia) {
    waktu.textContent = 'Tidak tersedia';
    catatan.textContent = (p && p.catatan) || 'Angka pelamar tidak tersedia saat ini.';
    box.innerHTML = '';
    return;
  }
  waktu.textContent = p.waktuData ? `Data BKN: ${p.waktuData}` : 'Data BKN terbaru';
  catatan.textContent = p.catatan || '';
  const total = p.nasional.totalPelamar;
  const row = (label, val, extra = '') =>
    `<tr><td>${esc(label)}</td><td class="num">${fmt(val)}</td><td>${esc(extra)}</td></tr>`;
  box.innerHTML = `<table><thead><tr><th>Ukuran</th><th class="num">Jumlah</th><th>Keterangan</th></tr></thead><tbody>
    ${row('Pelamar BPS (memilih formasi)', p.bps.pelamar, `setara ${fmt(total ? ((p.bps.pelamar / total) * 100).toFixed(1) : null)}% dari total nasional`)}
    ${row('Submit BPS (pendaftaran selesai)', p.bps.submit, `${fmt(p.bps.persenSubmit)}% dari pelamar BPS`)}
    ${row('Belum submit', p.bps.belumSubmit, 'pelamar yang belum menuntaskan pendaftaran')}
  </tbody></table>`;
}

function renderNasional(d) {
  const p = d.pelamar;
  const box = $('nasional');
  const note = $('nasional-note');
  if (!p || !p.tersedia || !p.nasional.instansi.length) {
    note.textContent = 'Data perbandingan instansi tidak tersedia.';
    box.innerHTML = '';
    return;
  }
  note.textContent = `Total ${fmt(p.nasional.totalPelamar)} pelamar dan ${fmt(p.nasional.totalSubmit)} submit di ${fmt(p.nasional.jumlahInstansi)} instansi. Kolom "Rekomendasi %" = submit dari pelamar di instansi itu. Kolom "Formasi" = total formasi CPNS instansi itu.`;
  const totalPelamar = p.nasional.totalPelamar || 0;
  const formasiMap = new Map((d.formasi && d.formasi.nasional && d.formasi.nasional.byInstansi ? d.formasi.nasional.byInstansi : []).map((x) => [x.nama, x.total]));
  const rows = p.nasional.instansi.map((a, i) => ({
    cls: /badan pusat statistik/i.test(a.nama) ? 'highlight' : '',
    cells: [
      String(i + 1),
      esc(a.nama),
      fmt(formasiMap.get(a.nama)),
      fmt(a.pelamar),
      totalPelamar > 0 ? ((a.pelamar / totalPelamar) * 100).toFixed(1) + '%' : '–',
      fmt(a.submit),
      a.pelamar > 0 ? ((a.submit / a.pelamar) * 100).toFixed(1) + '%' : '–',
    ],
  }));
  box.innerHTML = simpleTable(['#', 'Instansi', 'Formasi', 'Pelamar', '% Pelamar', 'Submit', 'Rekomendasi %'], rows, { numFrom: 2 });
}

function renderFormasi(d) {
  const f = d.formasi;
  if (!f) {
    $('jabatan').innerHTML = '<p class="note">Data formasi tidak tersedia.</p>';
    $('jenis').innerHTML = '';
    $('lokasi').innerHTML = '';
    $('rincian').innerHTML = '';
    return;
  }
  $('jabatan').innerHTML = simpleTable(
    ['Jabatan', 'Formasi', 'Baris'],
    f.byJabatan.map((x) => ({ cells: [esc(x.nama), fmt(x.jumlah), fmt(x.baris)] })),
    { numFrom: 1 }
  );
  $('jenis').innerHTML = simpleTable(
    ['Jenis formasi', 'Formasi', 'Porsi'],
    f.byJenis.map((x) => ({
      cells: [esc(x.nama), fmt(x.jumlah), `${((x.jumlah / f.total) * 100).toFixed(1)}%`],
    })),
    { numFrom: 1 }
  );
  $('lokasi').innerHTML = simpleTable(
    ['Lokasi penempatan', 'Formasi', 'Baris'],
    f.byLokasi.map((x) => ({ cells: [esc(x.nama), fmt(x.jumlah), fmt(x.baris)] })),
    { numFrom: 1 }
  );
  $('rincian-note').textContent = `${fmt(f.rows.length)} baris formasi CPNS BPS, total ${fmt(f.total)} formasi. Sumber: ${f.sumber.nama}.`;
  renderRincian();
}

function renderRincian() {
  const f = state && state.formasi;
  if (!f) return;
  const q = ($('filter').value || '').toLowerCase().trim();
  const rows = f.rows.filter((r) => {
    if (!q) return true;
    return [r.jabatan, r.lokasi, r.jenis, r.pendidikan].some((v) => String(v || '').toLowerCase().includes(q));
  });
  const table = simpleTable(
    ['Lokasi', 'Jabatan', 'Jenis', 'Pendidikan', 'Formasi', 'Gaji (min–max)', 'Usia'],
    rows.map((r) => ({
      cells: [
        esc(r.lokasi),
        esc(r.jabatan),
        esc(r.jenis),
        esc(r.pendidikan),
        fmt(r.jumlah),
        r.gajiMin && r.gajiMax ? `${fmtRupiah(r.gajiMin)} – ${fmtRupiah(r.gajiMax)}` : '–',
        r.usiaMin && r.usiaMax ? `${r.usiaMin}–${r.usiaMax} th` : '–',
      ],
    })),
    { numFrom: 4 }
  );
  $('rincian').innerHTML = table;
}

function renderJabatanFilter() {
  const box = $('jabatanFilter');
  if (!box) return;
  const opts = ['<option value="">Semua</option>'];
  const f = state && state.formasi;
  if (f) for (const x of f.byJabatan) opts.push(`<option value="${esc(x.nama)}">${esc(x.nama)}</option>`);
  box.innerHTML = opts.join('');
}

$('jabatanFilter').addEventListener('change', () => {
  $('filter').value = $('jabatanFilter').value || '';
  renderRincian();
});

function renderSumber(d) {
  const items = [];
  items.push({
    judul: 'Waktu scrape',
    isi: `${timeFmt(d.generatedAt)} (${esc(d.generatedAt)})`,
  });
  if (d.formasi) {
    items.push({
      judul: d.formasi.sumber.nama,
      isi: `Event: ${esc(d.formasi.event.nama)} · ${fmt(d.formasi.jumlahBaris)} baris BPS dari ${fmt(d.formasi.totalFormasiNasional)} baris nasional. Total formasi BPS: <strong>${fmt(d.formasi.total)}</strong>.`,
      url: d.formasi.sumber.url,
      url2: d.formasi.sumber.halaman,
    });
  }
  if (d.verifikasi) {
    items.push({
      judul: d.verifikasi.sumber.nama + ' (verifikasi silang)',
      isi: `Total ${fmt(d.verifikasi.total)} formasi (${fmt(d.verifikasi.umum)} umum, ${fmt(d.verifikasi.disabilitas)} disabilitas, ${fmt(d.verifikasi.papua)} putra/putri Papua) dari ${fmt(d.verifikasi.baris)} baris. Status: ${
        d.verifikasi.cocok ? '<span class="ok">cocok dengan data BKN</span>' : '<span class="bad">berbeda dari data BKN</span>'
      }.`,
      url: d.verifikasi.sumber.url,
      url2: d.verifikasi.sumber.halaman,
    });
  }
  if (d.pelamar && d.pelamar.tersedia) {
    items.push({
      judul: 'Angka pelamar: ' + esc(d.pelamar.sumber.nama),
      isi: `Sumber angka: infografis resmi BKN yang dikutip media. Data per ${esc(d.pelamar.waktuData || 'terbaru')}.`,
      url: d.pelamar.sumber.url,
    });
  }
  $('sumber').innerHTML = `<ul class="src-list">${items
    .map(
      (it) => `<li>
        <strong>${esc(it.judul)}</strong><br>
        <span>${it.isi}</span>
        ${it.url ? `<br><a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">${esc(it.url)}</a>` : ''}
        ${it.url2 ? `<br><a href="${esc(it.url2)}" target="_blank" rel="noopener noreferrer">${esc(it.url2)}</a>` : ''}
      </li>`
    )
    .join('')}</ul>`;
}

function render(d) {
  state = d;
  const alert = $('alert');
  if (d.errors && d.errors.length) {
    alert.hidden = false;
    alert.textContent = 'Catatan: sebagian sumber gagal diambil — ' + d.errors.join(' · ');
  } else {
    alert.hidden = true;
  }
  $('meta').textContent = `Terakhir di-scrape: ${timeFmt(d.generatedAt)} WIB`;
  renderCards(d);
  renderPelamar(d);
  renderNasional(d);
  renderFormasi(d);
  renderJabatanFilter();
  renderSumber(d);
}

async function load(force = false) {
  const btn = $('refresh');
  btn.disabled = true;
  btn.textContent = force ? 'Menyela data…' : 'Memuat…';
  try {
    let data = null;
    // Jika backend tersedia (mode server lokal), gunakan API.
    if (apiAvailable !== false) {
      try {
        const res = await fetch(force ? '/api/scrape' : '/api/data', { method: force ? 'POST' : 'GET' });
        if (res.ok) {
          data = await res.json();
          apiAvailable = true;
        } else if (res.status === 404) {
          // Deployment statis (mis. Vercel): tidak ada backend.
          apiAvailable = false;
        }
      } catch {
        // abaikan, lalu coba fallback data statis
      }
    }
    // Fallback data statis (selalu dicoba bila API tidak menghasilkan data).
    if (!data) {
      const r2 = await fetch('/data.json');
      if (r2.ok) data = await r2.json();
    }
    if (!data) throw new Error('Data tidak tersedia');
    render(data);
    // Pada mode statis, tombol tidak memicu scrape sungguhan.
    if (apiAvailable === false) {
      btn.title = 'Scrape ulang hanya tersedia saat menjalankan server lokal; data statis dimuat ulang.';
    }
  } catch (err) {
    $('alert').hidden = false;
    $('alert').textContent = 'Gagal memuat data: ' + err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = apiAvailable === false ? 'Muat ulang data' : 'Scrape ulang';
  }
}

$('refresh').addEventListener('click', () => load(true));
$('filter').addEventListener('input', renderRincian);
load(false);

// Data real-time: muat data ulang otomatis tiap 60 detik.
setInterval(() => { load(false); }, 60000);
