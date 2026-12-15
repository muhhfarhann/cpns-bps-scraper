// Self-made machine learning model (k-Nearest Neighbors style, tanpa library eksternal).
// Fitter: instance CPNS BPS (data pelamar.nasional.instansi).
// Fitur tiap instance (dua dimensi, di-normalisasi ke 0..1):
//   1) sharePelamar = pelamar / totalPelamar (ukuran relatif)
//   2) submitRate     = submit / pelamar (persentase submit dari pelamar)
// Query: profil agregat web (total pelamar, total submit).
// Jarak: Euclidean. matchPercent = 1 - (jarak / jarakMaksimum), clamped 0..100.

export function euclid(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) * (a[i] - b[i]);
  return Math.sqrt(s);
}

// Ambil daftar instance dengan fitur dan statistik.
export function buildInstances(data) {
  const total = data.pelamar?.nasional?.totalPelamar || 0;
  const list = data.pelamar?.nasional?.instansi || [];
  return list.map((a, i) => {
    const submitRate = a.pelamar > 0 ? a.submit / a.pelamar : 0;
    return {
      index: i,
      nama: a.nama,
      pelamar: a.pelamar,
      submit: a.submit,
      sharePelamar: total > 0 ? a.pelamar / total : 0,
      submitRate,
      feature: [total > 0 ? a.pelamar / total : 0, submitRate],
    };
  });
}

// Query profil agregat: share pelamar = 1, submitRate = totalSubmit / totalPelamar.
export function overallQuery(data) {
  const p = data.pelamar?.nasional || {};
  const total = p.totalPelamar || 0;
  const totalSubmit = p.totalSubmit || 0;
  return { feature: [1, total > 0 ? totalSubmit / total : 0] };
}

// Untuk query fitur [x1, x2], hitung matchPercent tiap instance (terurut terbaik).
// x1 bisa berupa share baris (untuk query per jabatan/lokasi).
export function matchInstances(data, queryFeature) {
  const query = queryFeature || overallQuery(data).feature;
  const instances = buildInstances(data);
  const dists = instances.map((i) => euclid(i.feature, query));
  let maxD = 0;
  for (const d of dists) if (d > maxD) maxD = d;
  if (maxD < 1e-12) maxD = 1e-12;
  return instances
    .map((i, idx) => ({
      ...i,
      distance: dists[idx],
      matchPercent: Math.max(0, Math.min(100, (1 - dists[idx] / maxD) * 100)),
    }))
    .sort((a, b) => b.matchPercent - a.matchPercent || a.distance - b.distance);
}

// Query untuk satu jabatan: share baris dengan jabatan itu dari total baris.
export function matchJabatan(data, jabatan) {
  const rows = data.formasi?.rows || [];
  const total = rows.length || 1;
  const share = rows.filter((r) => r.jabatan === jabatan).length / total;
  return matchInstances(data, [share, overallQuery(data).feature[1]]);
}
