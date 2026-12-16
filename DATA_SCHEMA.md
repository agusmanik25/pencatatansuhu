# Peta database warisan dan pengaturan

Peta ini disusun dari urutan appendRow dan pembacaan pada kode asal, bukan dari spreadsheet sebenarnya. Jangan mengubah judul/kolom data produksi hanya berdasarkan dokumen ini. Cocokkan dengan pemilik database, pada salinan uji, sebelum menyimpan.

## ASUHAN_SPREADSHEET_ID

### Master
- Ruangan: kolom A, baris 1 header, data mulai baris 2.
- Nama_Nutrisionis: kolom A, baris 1 header, data mulai baris 2.
- Nilai kosong akan menghasilkan daftar kosong dan form tidak dapat menyimpan; tidak lagi membuat nama contoh sebagai fallback.

### Input_0_s_d_60_Bln (26 kolom, A–Z)

| Kolom | Isi |
|---|---|
| A | No urut |
| B | Ruangan |
| C | No RM |
| D | Nama anak |
| E | Nama orang tua |
| F | Alamat |
| G | Jenis kelamin |
| H | Tanggal lahir |
| I | Tanggal pengukuran |
| J | Umur bulan |
| K | BB |
| L | TB/PB |
| M | IMT |
| N | Status BB/U |
| O | Z BB/U |
| P | Status TB/U |
| Q | Z TB/U |
| R | Status BB/TB |
| S | Z BB/TB |
| T | Status IMT/U |
| U | Z IMT/U |
| V | Biokimia |
| W | Fisik klinis |
| X | Diagnosis gizi |
| Y | Diet |
| Z | Nutrisionis |

### Input_5_s_d_18_Thn (20 kolom, A–T)

| Kolom | Isi |
|---|---|
| A | No urut |
| B | Ruangan |
| C | No RM |
| D | Nama anak |
| E | Nama orang tua |
| F | Alamat |
| G | Jenis kelamin L/P |
| H | Tanggal lahir |
| I | Tanggal pengukuran |
| J | Umur tahun dan bulan |
| K | BB |
| L | TB |
| M | IMT |
| N | Status IMT/U |
| O | Z IMT/U |
| P | Biokimia |
| Q | Fisik klinis |
| R | Diagnosis gizi |
| S | Diet |
| T | Nutrisionis |

**Bug yang dikoreksi:** sumber lama menyimpan lima kolom terakhir anak/remaja pada P–T tetapi membaca U–Y. Pembacaan kini konsisten dengan P–T. Jika spreadsheet aktif ternyata memakai struktur yang berbeda dari fungsi appendRow lama, hentikan uji penulisan dan sesuaikan kode terhadap struktur nyata dahulu. Data historis yang sudah salah simpan tidak direparasi otomatis.

### Input_Dewasa (20 kolom, A–T)

A No; B Ruangan; C Nama; D No RM; E Tanggal lahir; F Jenis kelamin; G Tanggal masuk RS; H Tanggal asesmen; I BB; J TB; K IMT; L BBI; M Status gizi; N Metode BMR; O Faktor stres; P Biokimia; Q Fisik klinis; R Diagnosis gizi; S Diet; T Nutrisionis.

Fungsi lama membuat tab Input_Dewasa bila belum ada. Perilaku ini tetap ada, dengan lock. Pada tab yang sudah ada, jumlah kolom minimum diperiksa dan tidak ada penggantian header.

### Referensi antropometri
Nama sheet yang dirujuk oleh kode lama: BB_Umur, TB_Umur, BB_PB_0_s_d_23_Bln, BB_PB_24_s_d_60_Bln, IMT_Umur_0_s_d_60_Bln, IMT_Umur_5_s_d_18_thn.
Tabel mulai baris 2: A kunci (kombinasi umur atau TB/PB dan jenis kelamin sesuai kode lama), B -3 SD, C -2 SD, D -1 SD, E median, F +1 SD, G +2 SD, H +3 SD. Nilai harus numerik, terbaca, dan SD harus berurutan. Paket tidak menyediakan atau memverifikasi dataset WHO.

## TEMP_SPREADSHEET_ID

### Master kedua mode
- List_Ruangan: kolom A, nama ruangan/alat.
- Pencatat_Suhu: kolom A, nama petugas.
- Default sumber lama membaca mulai baris 1; TEMP_MASTER_HAS_HEADER=true melewati baris 1 pada kedua master.
- Nama ruangan harus unik setelah spasi dan kapitalisasi dinormalisasi. Untuk format per ruangan, nama harus sesuai dengan nama tab. Tidak boleh menggunakan nama master sebagai ruangan.

### PER_ROOM (default)
Setiap nama di List_Ruangan merujuk tab berbeda. Format lama:
A No; B Tanggal; C Jam; D Suhu (°C); E Petugas; F Keterangan (opsional, header F harus berisi Keterangan, Catatan, atau Tindak Lanjut).

Baris 1 adalah header, data mulai baris 2. Gunakan tanggal YYYY-MM-DD atau sel date dan jam HH:mm atau sel time. Suhu adalah angka, termasuk negatif atau nol. Keterangan yang diisi tidak dibuang diam-diam: jika kolom F tidak tersedia, aplikasi menolak penyimpanan, dan petugas dapat mengosongkan keterangan atau meminta admin menyiapkan kolom pada salinan uji.

### CENTRAL
Satu sheet Pencatatan_Suhu. Minimal kolom waktu/tanggal, ruangan, suhu; untuk menyimpan membutuhkan petugas dan jam (jika timestamp bukan satu kolom). Kolom dikenali berdasarkan header, bukan posisi.
Contoh yang direkomendasikan (boleh disesuaikan urutannya): Timestamp | Ruangan | Suhu (°C) | Petugas | Keterangan.
Alternatif: No | Tanggal | Jam | Ruangan | Suhu | Petugas | Keterangan.

Alias yang dikenali antara lain Waktu/Timestamp/TanggalJam, Tanggal/Tgl, Jam, Ruangan/Alat/Nama Ruangan, Suhu/Suhu (°C)/Temperatur, Petugas/Pencatat, Keterangan/Catatan/Tindak Lanjut, No/Nomor. Jika format lama memiliki hanya Timestamp | Ruangan | Suhu | Keterangan, riwayat bisa dibaca, namun penulisan baru perlu menambah header Petugas atas persetujuan pemilik. Kode tidak mengubah header dengan sendirinya.

## Catatan integritas
- Kedua mode tidak digabungkan; setiap deployment membaca format terpilih. Bila arsip lama tersebar di dua spreadsheet, rencanakan migrasi terpisah tanpa menghapus data.
- Simpan No RM sebagai teks agar nol di depan dipertahankan. Data lama dengan nol yang sudah hilang tidak dapat direkonstruksi otomatis.
- Zona waktu kedua Spreadsheet dan APP_TIMEZONE di konfigurasi Worker harus sama (default Asia/Makassar). Aplikasi menolak konfigurasi yang tidak cocok.
- Formula, kolom tambahan, atau format berbeda perlu uji sampel. Diagnostik tidak mengonfirmasi kesesuaian urutan setiap header karena kode asli tidak menyertakan sheet nyata.
- ID spreadsheet dan kredensial diatur sebagai secret Worker, bukan Script Properties, file frontend, atau GitHub.
- Sel tanggal/jam Google Sheets lama dibaca dari nilai serial dan jenis formatnya. Penulisan tanggal/jam baru adalah string ISO (YYYY-MM-DD, HH:mm, atau gabungannya), sedangkan angka ditulis sebagai angka dan No RM sebagai string. Semua teks menggunakan tipe string eksplisit, bukan formula. Uji formula, grafik dan laporan eksternal yang bergantung pada tipe tanggal di salinan database.
- Semua penulisan Worker memakai AppendCells, tanpa mengedit/hapus baris lama. Pembuatan tab dewasa yang belum tersedia dipertahankan sebagai bagian dari transaksi. Lock di Cloudflare hanya mengoordinasikan penulisan dari Worker ini, bukan perubahan langsung di Spreadsheet atau Apps Script lain.
