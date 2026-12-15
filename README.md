# Portal Data Terpadu Stunting — Kelurahan Tegalpanggung

Proyek kerja sama **STMM Yogyakarta × Kelurahan Tegalpanggung** (Kemantren Danurejan, Kota Yogyakarta).

## Arsitektur Full-Stack (Rp 0)

1. **Frontend (`public/`)**:
   - Single-Page App responsif (Desktop & Mobile Bottom-Nav) dengan **grafik vektor SVG interaktif** (`public/charts.js`) dan dukungan **PWA** (`sw.js`, `manifest.json`).
   - Tersambung *real-time* (`onSnapshot`) ke Cloud Firestore.
2. **Database & Keamanan (`firestore.rules`)**:
   - **Staging & Approval Gate:** Kiriman GForm di koleksi `kiriman` berstatus `belum` atau `ditolak` **terkunci hanya untuk Admin**. Pembaca/Lurah hanya bisa melihat data yang sudah berstatus `terverifikasi` (Final) dan rekap bulanan di `periode`.
3. **Middleware Backend & AI Agent (`apps-script/Code.gs`)**:
   - Trigger otomatis `onFormSubmit` Google Sheets saat Google Form dikirim.
   - Menjalankan **Privacy Guardrail** (sensor NIK, telepon, email, indikasi nama/alamat), pemeriksaan logika angka + histori RW, dan **Gemini API (Free Tier)** untuk menghasilkan peringatan kejanggalan + rekomendasi keputusan Admin.

## Deploy & Pemasangan

1. Isi `apps-script/Code.gs` pada Google Sheet respons form dan lengkapi **Script properties** (lihat [`apps-script/PANDUAN.md`](apps-script/PANDUAN.md)).
2. Deploy rules & hosting ke Firebase:
   ```bash
   firebase deploy --only firestore:rules,hosting --project alfredo-94917
   ```
3. Pastikan akun `admin` dan `pembaca` sudah terdaftar di koleksi Firestore `users` (ID dokumen = email huruf kecil, `aktif: true`, `peran: 'admin' | 'pembaca'`).
