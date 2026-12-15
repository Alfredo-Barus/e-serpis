# Panduan Backend & AI Agent (Google Form → Sheet → AI Agent → Web Final)

Dokumen ini menjelaskan pemasangan arsitektur full-stack **Rp 0** untuk **Portal Data Terpadu Stunting Kelurahan Tegalpanggung**.

## 1. Arsitektur Alur Data

1. **Google Form** menerima angka agregat dari RW/Kader (tanpa nama, NIK, atau alamat anak).
2. **Google Sheets** menyimpan baris jawaban dan memicu `Code.gs` (`onFormSubmit`).
3. **AI Agent (`Code.gs`)**:
   - Mengambil histori RW yang sama (maksimal 3 bulan sebelumnya) dari Sheet.
   - Menyensor otomatis potensi data pribadi (*Privacy Guardrail*).
   - Menjalankan pemeriksaan logika angka (ditimbang > terdaftar, Baduta > Balita, lonjakan ekstrem).
   - Memanggil **Gemini API (Free Tier)** untuk menghasilkan `aiStatus`, `aiKategori`, `aiRingkasan`, dan `aiRekomendasi` dalam format JSON *(otomatis fallback ke aturan lokal jika API key belum dipasang/offline)*.
4. **Firestore Staging (`/kiriman`)**:
   - Aturan [`firestore.rules`](../firestore.rules) mengunci agar data berstatus `belum` atau `ditolak` **hanya bisa dibaca oleh Admin**.
   - Akun `pembaca` (Lurah/Kasi) **hanya bisa melihat data yang sudah berstatus `terverifikasi`**.
5. **Meja Verifikasi Admin & Publikasi Final**:
   - Admin meninjau peringatan AI lalu memilih **ACC & Terbitkan**, **Koreksi & ACC** *(nilai asli GForm tersimpan di `nilaiAsli` untuk audit)*, atau **Tolak**.
   - Ketika di-ACC, ringkasan agregat dan grafik di **Beranda** langsung ter-update *real-time*.

## 2. Pengaturan Script Properties di Google Apps Script

Buka Sheet jawaban → **Extensions → Apps Script**, tempel isi `apps-script/Code.gs`, lalu buka **Project Settings → Script properties** dan isi:

| Property | Nilai | Wajib |
|---|---|---|
| `FB_API_KEY` | Nilai `apiKey` di `public/firebase-config.js` | Ya |
| `FB_PROJECT_ID` | `alfredo-94917` | Ya |
| `FB_EMAIL` | `robot.posyandu@alfredo-94917.firebaseapp.com` | Ya |
| `FB_PASSWORD` | Kata sandi akun robot Firebase Auth | Ya |
| `GEMINI_API_KEY` | API Key gratis dari Google AI Studio (`aistudio.google.com`) | Disarankan |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` (opsional, default sudah ini) | Opsional |

Setelah disimpan:
1. Jalankan fungsi `cekKoneksi` dari menu editor (setujui izin Google).
2. Jalankan `ujiAgent` untuk melihat contoh output JSON AI Agent di **Execution Log**.
3. Pasang Trigger: **Triggers → Add Trigger → `onFormSubmit` | From spreadsheet | On form submit**.

## 3. Deploy Keamanan & Hosting Firebase

Jalankan dari folder proyek `portal-tegalpanggung`:

```bash
firebase deploy --only firestore:rules,hosting --project alfredo-94917
```

Pastikan tidak ada error saat kompilasi `firestore.rules`.
