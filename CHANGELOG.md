# v3.0.0 — Migrasi GitHub + Cloudflare
- Port 16 endpoint bisnis v2.0.0 dari Apps Script ke JavaScript Worker.
- Halaman frontend lokal, satu origin API, tidak ada CDN eksternal; chart dan komponen tab lokal.
- Google Sheets API tetap memakai schema yang ada; service account, typed cell, atomic append.
- Autentikasi Access dan otorisasi server per modul; secret runtime dan .gitignore.
- Penguncian penulisan dengan Durable Object, validasi permintaan, CSP, no-store.
- Uji bisnis, HTTP, JWT, Google request, template + CI GitHub.
- Belum ada deployment nyata; data/rumus klinis hanya diuji dengan fixture sintetis.
