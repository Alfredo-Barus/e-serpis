/**
 * Portal Data Terpadu Stunting — Kelurahan Tegalpanggung, Kemantren Danurejan
 * Middleware Backend & AI Agent: Google Form -> Google Sheets -> AI Agent -> Firestore Staging
 *
 * Semua kredensial bisa disimpan di Project Settings > Script properties,
 * ATAU langsung diisi pada bagian `var KREDENSIAL` tepat di bawah ini.
 */
var KREDENSIAL = {
  FB_API_KEY: '',
  FB_PROJECT_ID: '',
  FB_EMAIL: '',
  FB_PASSWORD: '',
  GEMINI_API_KEY: '',
  GEMINI_MODEL: 'gemini-3.5-flash-lite'
};
var KONFIG = {
  TAHUN: 2026,
  KOLOM: {
    periode: 'Periode data',
    rw: 'RW',
    tanggal: 'Tanggal pelaksanaan posyandu',
    peran: 'Peran pengisi',
    bT: 'Jumlah Balita terdaftar',
    bU: 'Jumlah Balita ditimbang',
    dT: 'Jumlah Baduta terdaftar',
    dU: 'Jumlah Baduta ditimbang',
    kendala: 'Kendala'
  },
  KOLOM_STATUS: 'Status portal',
  KOLOM_AI_STATUS: 'Status AI',
  KOLOM_AI_RINGKAS: 'Ringkasan & Rekomendasi AI',
  KOLOM_CATATAN: 'Catatan pemeriksaan',
  PERAN: ['Kader posyandu', 'Ketua RW', 'Ketua RT', 'Petugas kelurahan'],
  BULAN: ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'],
  RW_MAKS: 16,
  BALITA_WAJAR: 60,
  BADUTA_WAJAR: 30,
  HADIR_MIN: 50,
  LONJAK_HADIR_POIN: 25,
  UBAH_SASARAN_PERSEN: 25
};

function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
function p2(n) { return (n < 10 ? '0' : '') + n; }

function petaKolom(headers) {
  var peta = {}, hilang = [];
  Object.keys(KONFIG.KOLOM).forEach(function (k) {
    var label = norm(KONFIG.KOLOM[k]), cocok = [];
    headers.forEach(function (h, i) {
      var n = norm(h);
      if (k === 'rw' ? n === 'rw' : n.indexOf(label) === 0) cocok.push(i);
    });
    if (cocok.length === 0) hilang.push(KONFIG.KOLOM[k]);
    else if (cocok.length > 1) throw new Error('Judul kolom ganda untuk "' + KONFIG.KOLOM[k] + '".');
    else peta[k] = cocok[0];
  });
  if (hilang.length) throw new Error('Judul kolom tidak ditemukan: ' + hilang.join('; ') + '.');
  var n0 = norm(headers[0]);
  peta.waktu = (n0 === 'timestamp' || n0 === 'capwaktu') ? 0 : -1;
  return peta;
}

function parseAngka(v, nama) {
  if (typeof v === 'number' && isFinite(v) && v >= 0 && v % 1 === 0 && v <= 9999) return v;
  if (typeof v === 'string' && /^\s*\d{1,4}\s*$/.test(v)) return parseInt(v, 10);
  throw new Error(nama + ' harus bilangan bulat 0 sampai 9999.');
}

function parsePeriode(v) {
  var n = norm(v), bulan = -1;
  KONFIG.BULAN.forEach(function (b, i) { if (bulan < 0 && n.indexOf(b) >= 0) bulan = i + 1; });
  var th = String(v).match(/(20\d\d)/);
  if (bulan < 0 || !th) throw new Error('Periode data tidak dikenali.');
  var tahun = parseInt(th[1], 10);
  if (tahun < 2026 || tahun > 2030) throw new Error('Periode harus antara tahun 2026 sampai 2030.');
  return { tahun: tahun, bulan: bulan };
}

function parseRw(v) {
  var m = String(v).match(/(\d{1,2})/), rw = m ? parseInt(m[1], 10) : 0;
  if (rw < 1 || rw > KONFIG.RW_MAKS) throw new Error('RW harus 1 sampai ' + KONFIG.RW_MAKS + '.');
  return rw;
}

function fmtTgl(d) {
  var j = new Date(d.getTime() + 7 * 3600 * 1000);
  return j.getUTCFullYear() + '-' + p2(j.getUTCMonth() + 1) + '-' + p2(j.getUTCDate());
}

function parseTanggal(v) {
  var y, m, d, mt;
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) return fmtTgl(v);
  var t = String(v).trim();
  if ((mt = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
  else if ((mt = t.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/))) {
    var a = +mt[1], b = +mt[2]; y = +mt[3];
    if (a > 12 && b > 12) throw new Error('Tanggal pelaksanaan tidak valid.');
    else if (a > 12) { d = a; m = b; }
    else if (b > 12) { m = a; d = b; }
    else if (a === b) { d = a; m = b; }
    else throw new Error('Tanggal pelaksanaan ambigu (hari dan bulan bisa tertukar). Gunakan format YYYY-MM-DD.');
  }
  else throw new Error('Tanggal pelaksanaan tidak dikenali.');
  var cek = new Date(Date.UTC(y, m - 1, d));
  if (cek.getUTCFullYear() !== y || cek.getUTCMonth() !== m - 1 || cek.getUTCDate() !== d) throw new Error('Tanggal pelaksanaan tidak valid.');
  return y + '-' + p2(m) + '-' + p2(d);
}

/** Privacy Guardrail: menyensor teks mirip NIK, nomor telepon, email, atau kata kunci nama/alamat. */
function bersihkanTeks(v) {
  var t = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  var b = t
    .replace(/[\w.+\-]+@[\w\-]+\.[\w.]+/g, '[email disensor]')
    .replace(/(?:\+62|0)\s*8[\d\s\-]{7,13}/g, '[telepon disensor]')
    .replace(/\b\d{6,}\b/g, '[angka panjang disensor]')
    .replace(/\b(atas nama|a\.n\.|an\.|nik|jl\.|jalan|alamat)\s*[:=]?\s*[a-z0-9.,\s]{2,28}/gi, function (m, k) {
      return k + ' [data pribadi disensor]';
    });
  return { teks: b.slice(0, 250), diubah: b !== t };
}

function bacaBaris(v, peta, sekarang) {
  var d = {}, pr = parsePeriode(v[peta.periode]);
  d.tahun = pr.tahun;
  d.bulan = pr.bulan;
  d.rw = parseRw(v[peta.rw]);
  d.tanggal = parseTanggal(v[peta.tanggal]);
  var peran = String(v[peta.peran] == null ? '' : v[peta.peran]).trim();
  if (KONFIG.PERAN.indexOf(peran) < 0) throw new Error('Peran pengisi tidak dikenal.');
  d.peran = peran;
  d.bT = parseAngka(v[peta.bT], 'Jumlah Balita terdaftar');
  d.bU = parseAngka(v[peta.bU], 'Jumlah Balita ditimbang');
  d.dT = parseAngka(v[peta.dT], 'Jumlah Baduta terdaftar');
  d.dU = parseAngka(v[peta.dU], 'Jumlah Baduta ditimbang');
  var k = bersihkanTeks(v[peta.kendala]);
  d.kendala = k.teks;
  d.kendalaDiubah = k.diubah;
  var w = peta.waktu >= 0 ? v[peta.waktu] : null;
  d.waktu = (Object.prototype.toString.call(w) === '[object Date]' && !isNaN(w.getTime()))
    ? w.toISOString()
    : (w ? String(w).slice(0, 40) : sekarang.toISOString());
  return d;
}

/** Mengambil riwayat RW yang sama dari baris sebelumnya yang terkirim (untuk perbandingan tren). */
function bacaHistoriRw(allRows, currentRowIdx, peta, targetRw, targetTahun, targetBulan, colStatusIdx) {
  var hist = [];
  for (var r = 1; r < allRows.length; r++) {
    if (r === currentRowIdx) continue;
    try {
      var row = allRows[r];
      if (colStatusIdx >= 0) {
        var st = String(row[colStatusIdx] || '');
        if (/^(Ditolak:|Gagal:)/.test(st)) continue;
      }
      var rw = parseRw(row[peta.rw]);
      if (rw !== targetRw) continue;
      var pr = parsePeriode(row[peta.periode]);
      var idxTarget = targetTahun * 12 + targetBulan;
      var idxRow = pr.tahun * 12 + pr.bulan;
      if (idxRow >= idxTarget) continue;
      var bT = parseAngka(row[peta.bT], 'bT'), bU = parseAngka(row[peta.bU], 'bU');
      var dT = parseAngka(row[peta.dT], 'dT'), dU = parseAngka(row[peta.dU], 'dU');
      hist.push({
        tahun: pr.tahun, bulan: pr.bulan, bT: bT, bU: bU, dT: dT, dU: dU,
        hadirB: bT > 0 ? Math.round(bU / bT * 1000) / 10 : 0,
        hadirD: dT > 0 ? Math.round(dU / dT * 1000) / 10 : 0
      });
    } catch (e) {}
  }
  hist.sort(function (a, b) { return (b.tahun * 12 + b.bulan) - (a.tahun * 12 + a.bulan); });
  return hist.slice(0, 3);
}

/** Pemeriksaan deterministik (matematis & logika agregat). */
function periksa(d, sekarang, histori) {
  var n = [], fatal = false;
  if (d.bU > d.bT) { n.push('Balita ditimbang melebihi terdaftar'); fatal = true; }
  if (d.dU > d.dT) { n.push('Baduta ditimbang melebihi terdaftar'); fatal = true; }
  if (d.dT > d.bT) { n.push('Baduta terdaftar melebihi Balita terdaftar (Baduta adalah bagian dari Balita)'); fatal = true; }
  if (d.dU > d.bU) { n.push('Baduta ditimbang melebihi Balita ditimbang'); fatal = true; }
  if (d.bT === 0 && d.dT === 0) n.push('Semua jumlah terdaftar 0');
  if (d.bT > KONFIG.BALITA_WAJAR) n.push('Balita terdaftar (' + d.bT + ') di atas kebiasaan RW');
  if (d.dT > KONFIG.BADUTA_WAJAR) n.push('Baduta terdaftar (' + d.dT + ') di atas kebiasaan RW');
  if (d.bT > 0 && d.bU === 0) n.push('Tidak ada Balita yang ditimbang');
  if (d.dT > 0 && d.dU === 0) n.push('Tidak ada Baduta yang ditimbang');

  var hB = d.bT > 0 ? d.bU / d.bT * 100 : 0;
  var hD = d.dT > 0 ? d.dU / d.dT * 100 : 0;
  if (d.bT > 0 && hB < KONFIG.HADIR_MIN) n.push('Kehadiran Balita rendah (' + hB.toFixed(1) + '%, di bawah ' + KONFIG.HADIR_MIN + '%)');
  if (d.dT > 0 && hD < KONFIG.HADIR_MIN) n.push('Kehadiran Baduta rendah (' + hD.toFixed(1) + '%, di bawah ' + KONFIG.HADIR_MIN + '%)');
  if (d.bT > 0 && d.bU === d.bT) n.push('Kehadiran Balita tepat 100% (jarang terjadi, perlu konfirmasi)');

  var th = parseInt(d.tanggal.slice(0, 4), 10), bl = parseInt(d.tanggal.slice(5, 7), 10);
  if (th !== d.tahun || bl !== d.bulan) n.push('Tanggal pelaksanaan di luar bulan periode');
  if (new Date(d.tanggal + 'T00:00:00+07:00').getTime() > sekarang.getTime() + 24 * 3600 * 1000) n.push('Tanggal pelaksanaan di masa depan');
  if (d.kendalaDiubah) n.push('Teks kendala terdeteksi memuat potensi data pribadi dan telah disensor');

  if (histori && histori.length) {
    var prev = histori[0];
    if (prev.bT === d.bT && prev.bU === d.bU && prev.dT === d.dT && prev.dU === d.dU) {
      n.push('Keempat angka sama persis dengan periode sebelumnya (indikasi salin-tempel)');
    }
    if (prev.bT > 0 && Math.abs(d.bT - prev.bT) / prev.bT * 100 >= KONFIG.UBAH_SASARAN_PERSEN) {
      n.push('Balita terdaftar berubah tajam dari ' + prev.bT + ' menjadi ' + d.bT);
    }
    if (d.bT > 0 && prev.bT > 0 && Math.abs(hB - prev.hadirB) >= KONFIG.LONJAK_HADIR_POIN) {
      n.push('Kehadiran Balita berubah ' + Math.abs(hB - prev.hadirB).toFixed(1) + ' poin dibanding bulan sebelumnya (' + prev.hadirB.toFixed(1) + '% -> ' + hB.toFixed(1) + '%)');
    }
  }
  return { catatan: n, fatal: fatal };
}

/** Analisis fallback lokal apabila Gemini API tidak terpasang atau sedang tidak dapat dihubungi. */
function analisisLokal(d, periksaRes, histori) {
  var cat = periksaRes.catatan, fatal = periksaRes.fatal;
  var aiStatus = fatal ? 'janggal' : (cat.length ? 'perhatian' : 'wajar');
  var kat = d.kendala ? 'Kendala lapangan' : 'Tidak ada kendala';
  var ringkas = cat.length
    ? 'Terdeteksi ' + cat.length + ' catatan pada kiriman RW ' + p2(d.rw) + ': ' + cat.slice(0, 2).join('; ') + '.'
    : 'Angka agregat RW ' + p2(d.rw) + ' konsisten' + (histori && histori.length ? ' dengan tren bulan sebelumnya.' : ' dan memenuhi aturan kewajaran.');
  var rek = fatal
    ? 'Tunda ACC atau tolak kiriman ini. Minta kader RW ' + p2(d.rw) + ' memeriksa ulang jumlah terdaftar dan ditimbang karena terdapat angka tidak logis.'
    : (cat.length
      ? 'Konfirmasi singkat ke kader RW ' + p2(d.rw) + ' terkait catatan di atas; jika sudah sesuai lapangan, lanjutkan Koreksi & ACC atau ACC.'
      : 'Data siap di-ACC Admin untuk diterbitkan ke grafik dan laporan final kelurahan.');
  return {
    aiStatus: aiStatus,
    aiKategori: kat.slice(0, 100),
    aiRingkasan: ringkas.slice(0, 500),
    aiRekomendasi: rek.slice(0, 500),
    aiPrivasiTersensor: !!d.kendalaDiubah,
    aiSumber: 'aturan-lokal'
  };
}

/** Memanggil Gemini AI Agent (Free Tier) untuk analisis kontekstual & rekomendasi keputusan JSON. */
function analisisAgent(d, periksaRes, histori) {
  var fallback = analisisLokal(d, periksaRes, histori);
  var apiKey = prop('GEMINI_API_KEY');
  if (!apiKey) return fallback;

  var model = prop('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
  var hB = d.bT > 0 ? (d.bU / d.bT * 100).toFixed(1) : '0.0';
  var hD = d.dT > 0 ? (d.dU / d.dT * 100).toFixed(1) : '0.0';
  var histTeks = (histori && histori.length)
    ? histori.map(function (h) {
        return KONFIG.BULAN[h.bulan - 1] + ' ' + h.tahun + ': Balita ' + h.bU + '/' + h.bT + ' (' + h.hadirB + '%), Baduta ' + h.dU + '/' + h.dT + ' (' + h.hadirD + '%)';
      }).join(' | ')
    : 'Belum ada histori RW ini di Sheet.';

  var prompt = [
    'Anda adalah Asisten Pemeriksa Data Posyandu (AI Agent) untuk Admin Kelurahan Tegalpanggung, Kota Yogyakarta.',
    'Analisis data agregat berikut secara objektif, ringkas, dan berbahasa Indonesia baku pemerintahan (jangan berlebihan/hiperbola).',
    'DATA KIRIMAN BARU:',
    '- Periode: ' + KONFIG.BULAN[d.bulan - 1] + ' ' + d.tahun + ' | RW ' + p2(d.rw) + ' | Pengisi: ' + d.peran + ' | Tanggal: ' + d.tanggal,
    '- Balita (0-59 bln): terdaftar ' + d.bT + ', ditimbang ' + d.bU + ' (kehadiran ' + hB + '%)',
    '- Baduta (0-23 bln): terdaftar ' + d.dT + ', ditimbang ' + d.dU + ' (kehadiran ' + hD + '%)',
    '- Kendala tertulis: ' + (d.kendala || '(tidak ada)'),
    '- Histori RW ini sebelumnya: ' + histTeks,
    '- Hasil cek logika sistem: ' + (periksaRes.catatan.length ? periksaRes.catatan.join('; ') : 'Lolos semua cek logika'),
    '',
    'ATURAN WAJIB:',
    '1. Gunakan HANYA data di atas. Jangan mengarang angka atau diagnosis medis individu.',
    '2. Jika cek logika menyatakan ada kesalahan matematis fatal (ditimbang > terdaftar atau Baduta > Balita), aiStatus WAJIB "janggal".',
    '3. Jika kendala masih mengandung indikasi nama orang/alamat/kontak pribadi, tandai privasiBocoran=true.',
    '4. Berikan JSON persis dengan skema: {"aiStatus":"wajar|perhatian|janggal","aiKategori":"1-3 kata kategori kendala atau Tidak ada kendala","aiRingkasan":"1-2 kalimat temuan utama max 300 karakter","aiRekomendasi":"1-2 kalimat rekomendasi keputusan konkret untuk admin max 350 karakter","privasiBocoran":false}'
  ].join('\n');

  try {
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    });
    if (res.getResponseCode() !== 200) {
      Logger.log('Gemini API kode ' + res.getResponseCode() + ': ' + String(res.getContentText() || '').slice(0, 220));
      return fallback;
    }
    var body = JSON.parse(res.getContentText());
    var txt = body && body.candidates && body.candidates[0] && body.candidates[0].content && body.candidates[0].content.parts && body.candidates[0].content.parts[0] && body.candidates[0].content.parts[0].text;
    if (!txt) return fallback;
    var parsed = JSON.parse(txt.replace(/^```json\s*|\s*```$/g, '').trim());
    var st = String(parsed.aiStatus || '').toLowerCase();
    if (['wajar', 'perhatian', 'janggal'].indexOf(st) < 0) st = fallback.aiStatus;
    if (periksaRes.fatal) st = 'janggal';
    else if (periksaRes.catatan.length && st === 'wajar') st = 'perhatian';

    return {
      aiStatus: st,
      aiKategori: String(parsed.aiKategori || fallback.aiKategori).trim().slice(0, 100) || fallback.aiKategori,
      aiRingkasan: String(parsed.aiRingkasan || fallback.aiRingkasan).trim().slice(0, 500) || fallback.aiRingkasan,
      aiRekomendasi: String(parsed.aiRekomendasi || fallback.aiRekomendasi).trim().slice(0, 500) || fallback.aiRekomendasi,
      aiPrivasiTersensor: !!(d.kendalaDiubah || parsed.privasiBocoran),
      aiSumber: 'gemini'
    };
  } catch (e) {
    Logger.log('Gemini API error: ' + (e && e.message ? e.message : e));
    return fallback;
  }
}

function idDokumen(d) { return d.tahun + '-' + p2(d.bulan) + '_RW' + p2(d.rw); }

function bangunDokumen(d, status, catatan, ai) {
  function i(x) { return { integerValue: String(x) }; }
  function t(x) { return { stringValue: String(x) }; }
  function b(x) { return { booleanValue: !!x }; }
  return {
    fields: {
      tahun: i(d.tahun),
      bulan: i(d.bulan),
      rw: i(d.rw),
      tanggalPelaksanaan: t(d.tanggal),
      peran: t(d.peran),
      balitaTerdaftar: i(d.bT),
      balitaDiukur: i(d.bU),
      badutaTerdaftar: i(d.dT),
      badutaDiukur: i(d.dU),
      kendala: t(d.kendala),
      status: t(status),
      catatanPeriksa: t(String(catatan || '').slice(0, 400)),
      waktuForm: t(d.waktu),
      verifikasi: t('belum'),
      aiStatus: t(ai.aiStatus),
      aiKategori: t(ai.aiKategori),
      aiRingkasan: t(ai.aiRingkasan),
      aiRekomendasi: t(ai.aiRekomendasi),
      aiPrivasiTersensor: b(ai.aiPrivasiTersensor),
      aiSumber: t(ai.aiSumber)
    }
  };
}

function prop(k) {
  var sp = PropertiesService.getScriptProperties().getProperty(k);
  var v = (sp != null && String(sp).trim() !== '') ? String(sp).trim() : (KREDENSIAL[k] || '');
  v = String(v).trim();
  if (!v || /^ISI_/i.test(v)) return '';
  return v;
}

function ambilToken(paksa) {
  var cache = CacheService.getScriptCache();
  if (!paksa) { var c = cache.get('idToken'); if (c) return c; }
  var kurang = ['FB_API_KEY', 'FB_PROJECT_ID', 'FB_EMAIL', 'FB_PASSWORD'].filter(function (k) { return !prop(k); });
  if (kurang.length) {
    throw new Error('Pengaturan belum diisi: ' + kurang.join(', ') + '. Isi di var KREDENSIAL (atas Kode.gs) atau di Setelan Proyek > Properti skrip.');
  }
  var key = prop('FB_API_KEY'), em = prop('FB_EMAIL'), pw = prop('FB_PASSWORD');
  var r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ email: em, password: pw, returnSecureToken: true })
  });
  var kode = r.getResponseCode();
  if (kode !== 200) {
    var m = ''; try { m = JSON.parse(r.getContentText()).error.message; } catch (e) {}
    throw new Error('Login akun robot gagal (kode ' + kode + (m ? ', ' + m : '') + ').');
  }
  var tok = JSON.parse(r.getContentText()).idToken;
  cache.put('idToken', tok, 3000);
  return tok;
}

function kirimDokumen(d, status, catatan, ai) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(prop('FB_PROJECT_ID')) + '/databases/(default)/documents/kiriman/' + encodeURIComponent(idDokumen(d));
  var body = JSON.stringify(bangunDokumen(d, status, catatan, ai));
  for (var coba = 0; coba < 2; coba++) {
    var r = UrlFetchApp.fetch(url, {
      method: 'patch', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ambilToken(coba === 1) },
      payload: body
    });
    var k = r.getResponseCode();
    if (k === 401 && coba === 0) continue;
    return { code: k, text: r.getContentText() };
  }
  return { code: 401, text: '' };
}

function pastikanKolom(sh, headers, nama) {
  var i = headers.indexOf(nama);
  if (i >= 0) return i + 1;
  var col = headers.length + 1;
  sh.getRange(1, col).setValue(nama);
  headers.push(nama);
  return col;
}

function tulisHasilSheet(sh, row, cols, status, aiStatus, aiTeks, catatan) {
  sh.getRange(row, cols.status).setValue(status);
  sh.getRange(row, cols.aiStatus).setValue(aiStatus);
  sh.getRange(row, cols.aiRingkas).setValue(String(aiTeks || '').slice(0, 400));
  sh.getRange(row, cols.catatan).setValue(String(catatan || '').slice(0, 400));
}

function prosesBaris(sh, row, sekarang) {
  sekarang = sekarang || new Date();
  var allValues = sh.getDataRange().getValues();
  if (!allValues.length || row < 2 || row > allValues.length) return null;
  var headers = allValues[0].slice();
  var peta = petaKolom(headers);
  var cols = {
    status: pastikanKolom(sh, headers, KONFIG.KOLOM_STATUS),
    aiStatus: pastikanKolom(sh, headers, KONFIG.KOLOM_AI_STATUS),
    aiRingkas: pastikanKolom(sh, headers, KONFIG.KOLOM_AI_RINGKAS),
    catatan: pastikanKolom(sh, headers, KONFIG.KOLOM_CATATAN)
  };
  var v = sh.getRange(row, 1, 1, headers.length).getValues()[0];
  var lama = String(v[cols.status - 1] || '');
  if (/^(Terkirim|Ditolak: )/.test(lama)) return null;

  var d;
  try { d = bacaBaris(v, peta, sekarang); }
  catch (e) {
    tulisHasilSheet(sh, row, cols, 'Ditolak: isian tidak valid', '-', '-', e.message);
    return 'Ditolak: isian tidak valid';
  }

  var histori = bacaHistoriRw(allValues, row - 1, peta, d.rw, d.tahun, d.bulan, cols.status - 1);
  var periksaRes = periksa(d, sekarang, histori);
  var ai = analisisAgent(d, periksaRes, histori);
  var statusPeriksa = (periksaRes.catatan.length || ai.aiStatus !== 'wajar') ? 'dicek' : 'lolos';
  var catTeks = periksaRes.catatan.join('; ');

  var resp;
  try { resp = kirimDokumen(d, statusPeriksa, catTeks, ai); }
  catch (e) {
    tulisHasilSheet(sh, row, cols, 'Gagal: koneksi atau pengaturan', ai.aiStatus, ai.aiRingkasan, String(e.message || e));
    return 'Gagal: koneksi atau pengaturan';
  }

  var s, c;
  if (resp.code === 200) {
    s = statusPeriksa === 'dicek' ? 'Terkirim ke Antrean Admin (perlu dicek)' : 'Terkirim ke Antrean Admin';
    c = catTeks || 'Lolos pemeriksaan';
  } else if (resp.code === 403) {
    s = 'Gagal: ditolak aturan portal';
    c = 'RW dan periode ini mungkin sudah ada dan belum ditolak admin, atau rules belum di-deploy.';
  } else if (resp.code === 400) {
    s = 'Gagal: data tidak sesuai aturan';
    c = 'Periksa format baris atau pastikan firestore.rules terbaru sudah dipasang.';
  } else {
    s = 'Gagal: kode ' + resp.code;
    c = 'Coba kirim ulang lewat menu Portal Stunting.';
  }
  tulisHasilSheet(sh, row, cols, s, ai.aiStatus.toUpperCase() + ' (' + ai.aiSumber + ')', ai.aiRingkasan + ' -> Saran: ' + ai.aiRekomendasi, c);
  return s;
}

function onFormSubmit(e) {
  if (!e || !e.range) return kirimUlang();
  var kunci = LockService.getScriptLock();
  kunci.waitLock(30000);
  try { prosesBaris(e.range.getSheet(), e.range.getRow(), new Date()); }
  finally { kunci.releaseLock(); }
}

function kirimUlang() {
  var sh = SpreadsheetApp.getActiveSheet(), akhir = sh.getLastRow(), ok = 0, gagal = 0, kunci = LockService.getScriptLock();
  kunci.waitLock(30000);
  try {
    for (var r = 2; r <= akhir; r++) {
      var s = prosesBaris(sh, r, new Date());
      if (s === null) continue;
      if (/^Terkirim/.test(s)) ok++; else gagal++;
    }
  } finally { kunci.releaseLock(); }
  Logger.log('Terkirim: ' + ok + ', belum berhasil: ' + gagal);
  return { ok: ok, gagal: gagal };
}

function cekKoneksi() {
  ambilToken(true);
  var hasGemini = !!prop('GEMINI_API_KEY');
  Logger.log('Login akun robot berhasil. Gemini API: ' + (hasGemini ? 'TERPASANG' : 'BELUM (akan pakai aturan lokal)'));
  return 'Login akun robot berhasil. Gemini API: ' + (hasGemini ? 'TERPASANG' : 'BELUM');
}

/** Uji cepat AI Agent tanpa mengirim ke Firestore. */
function ujiAgent() {
  var sampel = {
    tahun: 2026, bulan: 11, rw: 7, tanggal: '2026-11-12', peran: 'Kader posyandu',
    bT: 45, bU: 52, dT: 18, dU: 15,
    kendala: 'Banyak anak datang dari RW sebelah, hubungi Ibu Ani 081234567890',
    kendalaDiubah: false
  };
  var k = bersihkanTeks(sampel.kendala);
  sampel.kendala = k.teks; sampel.kendalaDiubah = k.diubah;
  var p = periksa(sampel, new Date('2026-11-15T00:00:00+07:00'), [{ tahun: 2026, bulan: 10, bT: 46, bU: 38, dT: 18, dU: 14, hadirB: 82.6, hadirD: 77.8 }]);
  var hasil = analisisAgent(sampel, p, [{ tahun: 2026, bulan: 10, bT: 46, bU: 38, dT: 18, dU: 14, hadirB: 82.6, hadirD: 77.8 }]);
  Logger.log(JSON.stringify(hasil, null, 2));
  return hasil;
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Portal Stunting')
    .addItem('Kirim baris yang belum terkirim', 'kirimUlang')
    .addItem('Cek koneksi & status AI Agent', 'cekKoneksi')
    .addItem('Uji AI Agent (simulasi log)', 'ujiAgent')
    .addToUi();
}
