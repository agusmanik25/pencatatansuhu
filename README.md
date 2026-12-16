# Sistem Informasi Instalasi Gizi RSMS — v3.0.0

Paket konversi dari v2.0.0 Google Apps Script ke GitHub + Cloudflare Workers. Antarmuka dan API disajikan melalui satu Worker (bukan GitHub Pages/Cloudflare Pages statis). Google Spreadsheet yang sudah ada tetap menjadi penyimpanan; tidak ada migrasi ke D1 atau database baru.

**Status:** kandidat deployment; pengujian otomatis menggunakan data sintetis. Belum di-deploy, belum dihubungkan ke Spreadsheet nyata, belum mendapat validasi klinis atau keamanan organisasi. Pertahankan aplikasi lama sampai uji penerimaan berhasil.

## Arsitektur

```text
GitHub (kode, tanpa data atau kredensial)
  └── Cloudflare Workers Builds → Cloudflare Worker (HTML + API pada satu domain)
                                    ↑ Cloudflare Access (login), verifikasi JWT + role
                                    ├── Google Sheets API (service account)
                                    └── Durable Object WRITE_LOCK (antrean penulisan)
                                          └── Spreadsheet yang sudah ada
```

### Fungsi yang dipertahankan
- Dashboard sesuai hak akses: Asuhan, Suhu, Administrator.
- Asuhan anak/balita/remaja, data master, pencarian No RM, umur, IMT, status antropometri/Z-score + grafik referensi WHO pada balita, estimasi kebutuhan gizi dan riwayat.
- Asuhan dewasa: pencarian No RM, IMT, BBI, metode BMR, faktor aktivitas/stres, perhitungan kebutuhan, diagnosis, diet dan riwayat.
- Diagnosis eNCPT (kamus yang ada), penyusunan PES dan opsi saran PES berbasis riwayat.
- Pencatatan suhu, master petugas/ruangan, nilai negatif dan nol, keterangan opsional, dashboard, grafik per ruangan, filter tanggal dan paginasi.
- Dua mode penyimpanan suhu (PER_ROOM dan CENTRAL), diagnostik administrator, zona waktu dan validasi input.

Chart lokal berbasis Canvas menggantikan CDN eksternal; tampilan dan detail interaksi grafik tidak persis sama. Data dan rumus dibawa dari versi v2.0.0; bukan revisi medis atau sertifikasi klinis. Tidak ada login otomatis ke portal SI-PAPI GIZI atau SSO yang diasumsikan.

## 1. Siapkan salinan pengujian dahulu

1. Simpan cadangan repository dan kedua spreadsheet asli dalam lokasi internal yang terlindungi. Jangan menaruh file database atau ekspor berisi data pasien di GitHub, walaupun repository private.
2. Buat **spreadsheet uji berisi data sintetis** dengan struktur tab, header, format dan tabel standar yang sama. Gunakan [DATA_SCHEMA.md](DATA_SCHEMA.md) untuk memeriksa nama/urutan kolom, bukan sebagai perintah untuk mengubah database asli.
3. Pastikan zona waktu spreadsheet uji sama dengan `APP_TIMEZONE` (default `Asia/Makassar`). Pilih `TEMP_STORAGE_MODE` yang sesuai dengan struktur sebenarnya.
4. Tentukan daftar email resmi petugas, nutrisionis, dan administrator. Minta persetujuan pengelola IT/keamanan RS sebelum memproses data medis pada layanan cloud.

## 2. Unggah kode ke GitHub

Repository tujuan yang diminta: https://github.com/agusmanik25/pencatatansuhu

Direkomendasikan membuat branch `cloudflare-v3` atau repository private terpisah agar deployment lama tetap dapat dipertahankan. Jangan mengunggah ZIP sebagai satu file saja: ekstrak **isi** ZIP ke akar branch/repository. Pastikan `wrangler.toml`, `package.json`, `src/`, `web/`, `tests/`, dan file tersembunyi `.gitignore`, `.github/` ikut terunggah. Hapus kode versi lama dari branch deployment hanya jika sudah dicadangkan dan memang tidak diperlukan; jangan menimpa main secara otomatis.

Untuk mengecek secara lokal, Node.js 22 direkomendasikan:

```sh
npm test
# Opsional, untuk mendapatkan Wrangler CLI (membutuhkan akses registry npm):
npm install
```

Test bawaan menggunakan modul Node.js tanpa dependensi. Workflow GitHub Actions menjalankan `npm test` pada push/PR; tidak membutuhkan secret. Wrangler v4 merupakan dependensi deployment, dan belum dibuat lockfile karena registry tidak dapat diakses saat konversi. Setelah instalasi tervalidasi, commit `package-lock.json` agar versi dependensi konsisten.

## 3. Siapkan akses Google Sheets API

1. Pada Google Cloud Console pilih/buat project sesuai kebijakan RS.
2. Aktifkan **Google Sheets API**.
3. Buat service account khusus aplikasi. Tidak perlu akses Google Drive seluruh organisasi atau domain-wide delegation.
4. Jika kebijakan organisasi mengizinkan, buat key JSON service account. Simpan secara aman; file JSON asli **jangan** diunggah ke GitHub, frontend, chat, atau dokumen umum.
5. Pada masing-masing **spreadsheet uji** klik Share, masukkan email service account (`client_email`) dan berikan akses Editor untuk simpan data. Jangan melakukan publish-to-web atau anyone-with-link. Pengguna menggunakan identitas Cloudflare Access, bukan kredensial service account.
6. ID spreadsheet ialah bagian di antara `/d/` dan `/edit` pada URL Sheets. Simpan sebagai secret Worker.

Rujukan: [Google Sheets API](https://developers.google.com/workspace/sheets/api/reference/rest), [Google service account OAuth](https://developers.google.com/identity/protocols/oauth2/service-account).

## 4. Hubungkan GitHub ke Cloudflare Workers

Di dashboard Cloudflare:
1. Buka **Workers & Pages → Create application → Worker → Import a repository** (nama menu dapat berubah).
2. Hubungkan GitHub dan pilih branch/repository yang berisi isi ZIP. Gunakan root directory yang memuat `wrangler.toml`.
3. Gunakan **build command** `npm test` dan **deploy command** `npx wrangler deploy`. Instalasi dependency berjalan pada proses build; bila diminta gunakan Node.js 22 dan `npm install` sebelum build.
4. Nama Worker default: `instalasi-gizi-rsms`. Jika nama sudah digunakan, ganti `name` dalam `wrangler.toml` sebelum deploy.
5. Worker akan gagal tertutup sampai secret dan Access tersedia. Jangan hubungkan database asli dahulu. `preview_urls=false` dinonaktifkan untuk menghindari jalur preview tambahan.
6. Pada Worker **Settings → Domains & Routes**, gunakan alamat `workers.dev` atau custom domain yang Anda kuasai. Aplikasi hanya menerima satu origin HTTPS resmi; jangan tambahkan domain lain tanpa meninjau konfigurasi.

Rujukan resmi: [Workers Builds / Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/), [Durable Objects migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/).

## 5. Atur autentikasi Cloudflare Access

1. Aktifkan Cloudflare Zero Trust / Access untuk organisasi. Atur penyedia identitas yang disetujui RS; kebijakan hanya email pegawai yang berhak (misalnya IdP organisasi atau One-time PIN dengan allowlist yang sempit).
2. Pada domain Worker, aktifkan **Cloudflare Access** (Worker-level Access untuk workers.dev), atau buat aplikasi self-hosted Access yang mencakup seluruh domain Worker dan semua path. Bukan aplikasi yang hanya melindungi halaman utama.
3. Pastikan policy menolak semua pengguna yang tidak terdaftar. Tidak boleh ada Bypass atau Everyone.
4. Salin Application Audience (AUD) dan team domain akun (`nama.cloudflareaccess.com`).
5. Pastikan domain yang digunakan sama dengan `APP_ORIGIN`. Worker memeriksa `Cf-Access-Jwt-Assertion` dengan public key Cloudflare (RS256, issuer, audience, expiry) dan hanya mengizinkan email yang juga ada di allowlist aplikasi.
6. Uji logout, expiry, token yang salah, akses URL API langsung, dan tiga kategori akses. Jangan gunakan akun bersama.

Rujukan resmi: [Workers dan Cloudflare Access](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/), [Validasi JWT Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).

## 6. Isi secret Worker

Settings → Variables and Secrets pada **Worker production**, bukan secret GitHub/Build. Tambahkan nama berikut sebagai secret; tidak ada nilai asli di dalam ZIP:

| Secret | Nilai |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Seluruh isi JSON service account |
| `ASUHAN_SPREADSHEET_ID` | ID spreadsheet Asuhan uji |
| `TEMP_SPREADSHEET_ID` | ID spreadsheet Suhu uji |
| `ADMIN_EMAILS` | Email administrator, dipisahkan koma |
| `ASUHAN_EMAILS` | Email nutrisionis/asuhan, dipisahkan koma |
| `SUHU_EMAILS` | Email petugas suhu, dipisahkan koma |
| `APP_ORIGIN` | Origin HTTPS penuh, misalnya `https://instalasi-gizi-rsms.SUBDOMAIN.workers.dev` tanpa path |
| `ACCESS_TEAM_DOMAIN` | Team domain Access, misalnya `nama-team.cloudflareaccess.com` |
| `ACCESS_AUDIENCE` | Application AUD dari Access |

Admin memiliki kedua modul dan diagnostik. Pengguna bisa dimasukkan ke kedua daftar jika berhak. Email tanpa role ditolak sekalipun login Access berhasil.

Opsi default dalam `wrangler.toml` (bukan secret):
- `APP_TIMEZONE = "Asia/Makassar"`
- `TEMP_STORAGE_MODE = "PER_ROOM"` (ubah ke CENTRAL jika data menggunakan satu tab Pencatatan_Suhu)
- `TEMP_MASTER_HAS_HEADER = "false"` (true apabila List_Ruangan dan Pencatat_Suhu memiliki header)
- `PES_FROM_HISTORY = "false"` (true hanya atas persetujuan organisasi; baca riwayat untuk saran diagnosis)

Ubah opsi non-secret di sumber GitHub supaya tidak tertimpa pada build berikutnya. Binding Durable Object dan migrasinya sudah ada di `wrangler.toml`. Cloudflare menyimpan secret untuk runtime; `wrangler.toml` tidak perlu berisi nilai rahasia. Jika key service account terpapar, segera cabut/rotasi key dari Google Cloud, ganti secret Worker dan audit akses.

## 7. Uji penerimaan dan aktivasi

Gunakan [TEST_REPORT.md](TEST_REPORT.md) dan spreadsheet uji.
- Login tiap role; pastikan navigasi dan API ditolak pada modul yang tidak berhak.
- Dari Dashboard admin jalankan pemeriksaan konfigurasi. Jangan menganggap sukses diagnostik sebagai verifikasi klinis/schema penuh.
- Buat asesmen balita, remaja, dewasa dengan nomor RM sintetis; bandingkan kalkulasi, riwayat, serta tampilan grafik dengan v2.0.0.
- Buat catatan suhu positif, negatif, nol, keterangan dan jam lintas hari. Cocokkan baris Google Sheets dan filter/grafik. Pastikan tipe tanggal, RM, formula laporan, dan header tepat.
- Uji pada desktop dan ponsel, termasuk pergantian tab, validasi form, autocompletion eNCPT, respons error/lokasi jaringan tidak stabil, sesi login berakhir.
- Uji penulisan bersamaan dari dua pengguna; pastikan tidak ada nomor urut bertabrakan. Simulasikan kegagalan koneksi dan cek riwayat sebelum mengulang simpan.
- Pastikan tidak ada data medis di log, cache, analytics, repository, atau preview publik. Tinjau retensi log, akses administrator, pengelolaan key dan kepatuhan RS.
- Setelah persetujuan IT dan nutrisionis: hentikan sementara penulisan Apps Script/penulis lain, cadangkan database produksi, ubah kedua ID dan izin service account ke spreadsheet produksi pada jadwal terkontrol, lalu uji dengan prosedur yang disetujui. Jangan membuka aplikasi kepada publik.

### Rollback
Jika gagal, cabut akses deployment baru / nonaktifkan Worker, aktifkan kembali jalur lama sesuai prosedur RS. Hanya satu sistem boleh menulis database pada masa transisi. Catat dan rekonsiliasi baris yang telah masuk saat uji produksi; jangan menghapusnya secara otomatis.

## Batasan teknis dan keamanan

- Aplikasi menggunakan Google Sheets sebagai sumber data. Tidak mengubah/menghapus header atau record lama; tab Input_Dewasa dapat dibuat jika belum ada seperti versi lama. Data lama yang sudah salah struktur tidak diperbaiki otomatis.
- Google API memerlukan izin dan kuota. Pembacaan memuat snapshot tab relevan; ada batas maksimum 24 MiB per respons dan 750.000 sel per snapshot, serta batas lama grafik/riwayat suhu 3.000 record. Dataset besar mungkin membutuhkan optimasi/paginasi server. Jangan gunakan aplikasi produksi bila batas menghalangi fungsi yang dibutuhkan.
- Durable Object mensyaratkan runtime Cloudflare. Ia menserialisasi penulisan dari Worker ini, bukan edit manual, script lama, atau Worker lain. Update satu spreadsheet menggunakan batchUpdate atomik. Jika koneksi gagal pasca-submit, tidak ada retry otomatis; periksa riwayat sebelum menyimpan ulang untuk mencegah duplikasi.
- Dokumen ini bukan jaminan keamanan/kepatuhan atau audit klinis. Tabel referensi WHO dan aturan klinis bawaan harus dibandingkan dengan standar dan protokol RS. Tidak ada basis data pasien atau kredensial asli disertakan.
- Paket tidak mengaktifkan GitHub Pages. GitHub adalah pusat source code; Cloudflare Workers menyediakan runtime, HTTPS, dan jalur API yang aman. GitHub Pages saja tidak dapat menjalankan service account secara aman.
- Deployment awal memerlukan tindakan pemilik GitHub, Cloudflare dan Google Cloud; paket ini tidak menyertakan akun/koneksi aktual.
