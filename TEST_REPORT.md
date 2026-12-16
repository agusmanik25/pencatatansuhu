# Laporan pengujian v3.0.0

Tanggal penyusunan: 17 Desember 2026. Lokasi eksekusi: Node.js v24.24.0, tanpa akses kredensial/Spreadsheet produksi.

## Hasil otomatis: 20/20 lulus

Perintah: `npm test` (build lima template lalu eksekusi dua suite test berbasis Node.js).

| Ruang lingkup | Jumlah | Hasil |
|---|---:|---|
| Aturan bisnis, role, penyimpanan suhu/Asuhan, lookup, history, dashboard, tanggal, integritas | 14 | Lulus |
| Keamanan HTTP, JWT RSA, role halaman, template, OAuth Google RSA, pembentukan permintaan Sheets | 6 | Lulus |

Test sengaja mengirim input salah dan simulasi error penyimpanan. Pesan error kategori dari test negatif adalah hasil yang diharapkan, tidak memuat data pasien. Data fixture fiktif, tidak menggambarkan data produksi atau standar klinis nyata.

## Yang belum divalidasi

- Deploy/compile Wrangler di runtime Cloudflare asli, Durable Object nyata, integrasi GitHub dan Access aktual.
- Pencatatan dua petugas serentak pada database nyata, kuota dan performa production.
- Keselarasan spreadsheet asli (termasuk tipe tanggal, formula, master dan referensi).
- Uji interaksi browser nyata, tampilan grafik, responsive dan seluruh alur UI.
- Validitas klinis hasil, asesmen risiko keamanan, kepatuhan kebijakan RS.

## Checklist uji penerimaan (pada salinan sintetis)

- [ ] Build GitHub Actions lulus.
- [ ] Cloudflare Worker ter-deploy dan secret lengkap; Durable Object tersedia.
- [ ] Token invalid dan akun tak diizinkan ditolak; admin/asuhan/suhu sesuai kewenangan.
- [ ] Urutan dan nama tab/kolom sesuai DATA_SCHEMA.md dan v2.0.0.
- [ ] Dashboard, pencarian dan penyimpanan balita, remaja dan dewasa, tes nol awal RM, pembacaan kembali.
- [ ] Kamus eNCPT, susunan diagnosis PES, dropdown master, perhitungan dan grafik WHO sesuai sumber/protokol.
- [ ] Suhu per mode yang benar, suhu negatif/nol, keterangan, filter tanggal, paginasi.
- [ ] Form divalidasi, pesan error akurat; cek tidak ada duplikasi setelah timeout.
- [ ] Dua penyimpanan paralel, nomor urut, efek laporan/formula eksternal.
- [ ] Uji desktop/ponsel dengan browser nyata.
- [ ] Penilaian IT/keamanan dan verifikasi klinis oleh nutrisionis berwenang.
- [ ] Backup dan rencana rollback tersedia sebelum mengganti ID produksi.
