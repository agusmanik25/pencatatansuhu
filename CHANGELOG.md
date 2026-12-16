# v2.0.0 — Kandidat uji

- Satu doGet dengan allowlist rute, tidak ada duplikasi global.
- Mengisi kekosongan Landing, IndexSuhu dan endpoint getSuhuData.
- Memisahkan ENCPT, Asuhan, Suhu, Dashboard, Config; semua file memiliki ekstensi yang sesuai.
- Menyelaraskan penyimpanan/pembacaan remaja dan memilih riwayat RM terbaru lintas tab.
- Menghapus fungsi asuhan yang menulis semua pasien ke tab balita dan menandai Normal tetap.
- Mempertahankan kamus eNCPT lengkap dari arsip; saran PES historis kembali tersedia lewat konfigurasi yang eksplisit.
- Menambah mode PER_ROOM dan CENTRAL tanpa migrasi otomatis.
- Memindahkan ID database ke Script Properties; login akun Google dengan izin terpisah pada server.
- Memvalidasi input, melindungi penyimpanan dengan lock, menangani kesalahan, mencegah teks tersimpan sebagai formula, menjaga nomor RM sebagai teks.
- Memperbarui UI Healthcare Modern responsif, tabel aman, grafik lokal, penyimpanan dengan indikator status dan tombol anti-kirim ganda.
- Menyediakan data skema, panduan deployment uji, diagnostik, dan test otomatis.
- Tidak ada pembaruan terhadap spreadsheet aktif, repository GitHub, atau deployment asli. Belum melakukan integrasi SI-PAPI GIZI.
