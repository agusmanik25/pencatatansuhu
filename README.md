# Sistem Informasi Instalasi Gizi RSMS — v2.0.0
## Paket perbaikan menyeluruh Google Apps Script

Sumber: arsip repository pencatatansuhu-main (kode awal). Paket ini adalah versi kandidat uji, bukan perubahan pada project Google Apps Script atau database Anda yang aktif.

### Modul

- Dashboard ringkasan jumlah asesmen anak/dewasa dan pencatatan suhu, plus 10 hasil suhu terbaru.
- Asuhan gizi anak (balita dan anak/remaja): pencarian No. RM, antropometri, Z-score, grafik referensi, perhitungan AKG lama, diagnosis PES/eNCPT, penyimpanan dan riwayat dengan filter bulan.
- Asuhan gizi dewasa: pencarian No. RM, IMT, kebutuhan berbasis metode BMR lama, faktor aktivitas/stres, diagnosis PES/eNCPT, penyimpanan dan riwayat.
- Pencatatan suhu: master ruangan/alat dan petugas, tanggal, jam, suhu numerik, keterangan jika didukung, 15 data terakhir.
- Grafik suhu: seri terpisah per ruangan, filter tanggal & ruangan, tabel riwayat dengan halaman.
- Dashboard administrator: pemeriksaan struktur minimum database, baca-saja.
- Kamus eNCPT dari seluruh daftar yang disediakan pengguna, bukan dataset baru atau verifikasi resmi.

**Jangan langsung mengubah deployment produksi.** Mulai dari salinan Google Spreadsheet berisi data fiktif, project Apps Script baru, serta akun uji yang disetujui administrator. Paket tidak menyertakan ID database asli, data pasien, password, atau token.

## 1. Persiapan dan cadangan

1. Cadangkan project Google Apps Script lama serta masing-masing Spreadsheet. Jangan menerbitkan data pasien ke GitHub.
2. Buat project Apps Script uji yang baru. Jangan menambahkan file baru ke project lama sembari membiarkan file lama dengan fungsi yang sama.
3. Buat file Script dan HTML dengan nama persis seperti isi folder `src/` (nama tanpa ekstensi di editor Google Apps Script, kecuali manifest). Salin isi masing-masing file. **Hanya folder src yang diimpor ke Apps Script**; folder tests adalah pengujian Node.js lokal.
4. Buka Project Settings dan tampilkan manifest `appsscript.json`; salin manifest baru.
5. Pastikan timezone project dan kedua Spreadsheet sama. Default paket menggunakan Asia/Makassar (WITA) sebagai pilihan desain untuk RSMS; konfirmasikan kebutuhan instalasi. Ubah manifest dan timezone spreadsheet secara konsisten jika berbeda.
6. Jangan gunakan file lama Home.gz, code.gs, suhu.gs, asuhangizi.gs, encpt.gs, indexencpt.html, atau HTML lama bersamaan dengan versi ini. Nama yang disajikan di atas merujuk file lama yang digantikan; file baru `Code.gs`, `Suhu.gs`, `ENCPT.gs` sudah memiliki fungsi berbeda.

## 2. Script Properties (konfigurasi wajib)

Project Settings > Script properties > Add script property. Isikan ID spreadsheet **salinan uji** terlebih dahulu. Jangan menaruh ID di repository. Pada URL Google Spreadsheet, ID berada antara /d/ dan /edit.

| Property | Contoh / keterangan |
|---|---|
| ASUHAN_SPREADSHEET_ID | ID database asuhan. Pada arsip lama, lihat variabel SPREADSHEET_ID di code.gs atau asuhangizi.gs. |
| TEMP_SPREADSHEET_ID | ID database suhu sesuai format yang dipilih. Format per ruangan pada arsip lama memakai SHEET_ID di encpt.gs. Format terpusat dirujuk oleh code.gs. |
| TEMP_STORAGE_MODE | PER_ROOM (default) atau CENTRAL. Jangan mencampur dua format dalam satu konfigurasi. |
| TEMP_MASTER_HAS_HEADER | false (default mengikuti sumber save suhu), atau true jika baris pertama List_Ruangan dan Pencatat_Suhu keduanya header. |
| ADMIN_EMAILS | Email Google administrator, dipisahkan koma. Administrator mengakses kedua modul. |
| ASUHAN_EMAILS | Daftar email Google nutrisionis yang boleh mengakses asuhan, dipisahkan koma. |
| SUHU_EMAILS | Daftar email Google petugas suhu, dipisahkan koma. |
| PES_FROM_HISTORY | false (default untuk privasi). true mengaktifkan saran etiologi dan gejala dari kolom diagnosis anak, setelah tinjauan privasi oleh administrator. Saran tetap tersedia dari daftar warisan pada mode false. |

Contoh: `ADMIN_EMAILS=admin@example.invalid`, `ASUHAN_EMAILS=gizi@example.invalid`, `SUHU_EMAILS=suhu@example.invalid`. Ganti semua alamat contoh. Jangan membagikan Script Properties atau kredensial.

**Autentikasi wajib:** apabila identitas akun Google tidak tersedia atau email tidak tercantum, akses ditolak. Setiap API pembacaan maupun penulisan memeriksa izin sesuai modul. Pengaturan akun berdasarkan email, belum Single Sign-On SI-PAPI GIZI.

## 3. Struktur data

Baca `DATA_SCHEMA.md` sebelum mencoba menyimpan. Tidak ada migrasi, penghapusan atau penulisan ulang data lama otomatis. Kode memakai indeks kolom yang diturunkan dari sumber lama; cocokkan dengan header dan data nyata pada salinan uji. Struktur database aktual tidak tersedia dalam arsip.

Bila suhu menggunakan tab per ruangan, pilih PER_ROOM. Bila menggunakan Pencatatan_Suhu, pilih CENTRAL dan periksa header. Pada format lama terpusat yang belum memiliki kolom petugas, pembacaan boleh berjalan, tetapi penyimpanan dihentikan sampai kolom petugas tersedia; tambahkan kolom tersebut **secara manual pada salinan uji setelah persetujuan pemilik database**. Tidak ada penggabungan otomatis antara spreadsheet/formats.

## 4. Deployment uji

1. Deploy > New deployment > Web app. Pilih **Execute as: User accessing the web app** agar email pengguna dapat diperiksa. Batasi akses pada organisasi Google Workspace bila tersedia; jangan aktifkan akses anonim/publik.
2. Beri akun yang berwenang izin Google Spreadsheet yang benar. Saat dijalankan sebagai pengguna, izin terhadap Spreadsheet bergantung pada akun tersebut. Jangan memberi petugas akses ke database pasien bila tidak diperlukan; idealnya spreadsheet asuhan dan suhu dipisahkan.
3. Buka URL /exec yang dihasilkan, izinkan scope yang diperlukan, dan masuk dengan email yang tercantum dalam Script Properties.
4. Administrator membuka Dashboard > Periksa konfigurasi. Pastikan semua struktur yang wajib tersedia, lalu cocokkan urutan kolom secara manual. Diagnostik ini hanya memeriksa struktur minimum, bukan mengesahkan isi klinis.
5. Uji menggunakan data fiktif: daftar ruangan, login masing-masing role, penolakan akun tidak terdaftar, simpan data suhu, grafik/filter, pencarian RM dengan angka nol di depan, asesmen anak/remaja/dewasa, riwayat, dan penolakan input invalid. Uji satu akun asuhan dan satu akun suhu yang tidak punya izin modul lainnya.
6. Cocokkan data yang baru ditulis dan seluruh hasil perhitungan dengan contoh yang disetujui penanggung jawab klinis. Pastikan timezone, kolom dan tanggal tidak bergeser.
7. Setelah uji klinis, keamanan dan operasional diterima, buat versi deployment baru. Simpan versi lama sebagai rollback. Jangan menghapus project lama sebelum verifikasi. Jika produksi memerlukan URL lama, gunakan project lama hanya setelah cadangan dan penggantian seluruh source file tervalidasi, bukan menggabungkannya.
8. Untuk SI-PAPI GIZI nanti, lakukan integrasi terpisah. Aplikasi ini tidak membuka iframe bebas atau bypass login. Jangan mengaktifkan ALLOWALL atau akses anonim hanya untuk embedding.

Dokumentasi Google:
- https://developers.google.com/apps-script/guides/web
- https://developers.google.com/apps-script/reference/base/session
- https://developers.google.com/apps-script/reference/properties/properties-service
- https://developers.google.com/apps-script/reference/lock/

## 5. Keamanan dan data klinis

- Semua data dibaca/ditulis di server; konfigurasi ID dipindahkan ke Script Properties.
- Peran diperiksa juga di backend, bukan hanya menyembunyikan menu.
- Input wajib, jenis data, tanggal kalender, urutan tanggal, daftar master, kategori, metode yang dikenal dan nomor RM divalidasi. Suhu nol dan minus dipertahankan; suhu kosong/tidak numerik tidak dianggap nol. Nilai suhu tidak diberi label aman/tidak aman tanpa batas SOP yang disahkan.
- Teks pengguna dirender melalui textContent / Option, dan input yang berpotensi menjadi formula spreadsheet di-escape. Gunakan akun dan data fiktif untuk menguji perilaku format sel pada spreadsheet aktual.
- Script lock mengurangi benturan nomor urut ketika penyimpanan bersamaan; tombol simpan dinonaktifkan saat request. Ini belum menjamin exactly-once dalam kegagalan jaringan. Periksa riwayat sebelum mengulang pengiriman yang statusnya tidak jelas.
- Logging Apps Script mencatat jenis tindakan simpan, email akun Google dan waktu (tanpa isi asesmen). Nama petugas/nutrisionis dari referensi tetap disimpan pada kolom lama. Log ini bukan rekam audit permanen atau bukti tak dapat diubah; atur retensi dan akses log sesuai kebijakan RS.
- Hak akses file Google Drive/Sheets tetap harus dikelola. Pengguna yang dapat mengedit spreadsheet secara langsung dapat melewati pembatasan aplikasi; jangan membagikan data klinis kepada pengguna suhu saja.
- Frontend tidak memuat JavaScript/CSS dari CDN pihak ketiga. Grafik digambar lokal, bukan library eksternal. Tidak ada aset logo resmi baru karena aset yang valid tidak disediakan.
- Rumus dan label klinis dari modul asuhan lama dipertahankan sejauh mungkin, bukan diperbarui menurut standar baru. Hasil tidak boleh dijadikan dasar keputusan klinis sampai tabel referensi, metode, batas usia, interpretasi status dan SOP diverifikasi oleh tim gizi. Jika referensi Z-score tidak tersedia/invalid, hasil diberi tanda tidak ditemukan, bukan Normal.
- Pilihan usia lama memiliki batas tumpang tindih: 60 bulan dapat masuk balita atau anak/remaja; usia 18 tahun juga dapat dipilih di dua kategori. Validasi teknis mengikuti label lama (balita s.d. 60 bulan; remaja 60 hingga sebelum 19 tahun; dewasa mulai 18 tahun). Putuskan batas final sesuai protokol lokal sebelum produksi.
- Belum ada pembaruan rumus klinis independen, pengujian compliance, audit penetrasi atau persetujuan produksi.
- Grafik suhu menggunakan sumbu X urutan pengukuran, bukan jarak waktu proporsional. Batas pengambilan grafik: 3.000 data terbaru pada rentang filter; persempit rentang untuk data lebih lama. Riwayat asuhan memakai format lama dan filter bulan.
- Kolom hasil tambahan dewasa (BMR/TDEE/makronutrien, faktor aktivitas) ditampilkan dalam hasil perhitungan, tetapi tidak ditambahkan ke skema penyimpanan 20 kolom lama. Perlu kesepakatan migrasi jika ingin menyimpan semua hasil tersebut secara permanen.

## 6. Test lokal

Gunakan Node.js 18+:
```sh
node tests/backend.test.js
node tests/static.test.js
```

Tes browser opsional (instal Playwright dan Chromium pada mesin uji yang diizinkan):
```sh
npm install --no-save playwright
npx playwright install chromium
node tests/preview.test.js
```
Jika memakai Chromium yang sudah tersedia, set environment variable CHROMIUM ke executable. Tes browser menggunakan data tiruan saja; tidak menghubungi database atau Google Apps Script. Hasil uji dalam paket: `TEST_REPORT.md`.

## 7. Versi berikutnya

Setelah uji ini, pengembangan dapat dilanjutkan pada repository private untuk integrasi autentikasi SI-PAPI GIZI, penambahan audit log permanen, konfigurasi SOP suhu per peralatan, ekspor laporan, optimasi pembacaan untuk histori sangat besar, dan validasi klinis sesuai kebijakan pengguna.
