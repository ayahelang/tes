# Petualangan Pintar (Multi-User)

Aplikasi latihan soal multi mata pelajaran untuk siswa.

**Domain:** https://tes.silverhawk.web.id  
**Powered by:** [Silverhawk Network](https://silverhawk.web.id)

## Paket Soal (Kurikulum Merdeka)

**SD kelas 1–6** (tiap semester ganjil/genap):
- Matematika, Bahasa Indonesia, Pendidikan Pancasila, PJOK, Seni Budaya, Agama & Budi Pekerti
- IPAS & English mulai kelas 3

**SMP kelas 7–9** (tiap semester):
- Matematika, Bahasa Indonesia, IPA, IPS, English, Pendidikan Pancasila, PJOK, Informatika, Agama & Budi Pekerti

Setiap paket **25 soal pilihan ganda** dengan `time_sec` menyesuaikan panjang bacaan.
Filter di beranda: jenjang / kelas / semester.


## Mata Pelajaran

Paket per **kelas 1–6** dan **semester ganjil/genap**: Matematika, Bahasa Indonesia, IPAS, Pendidikan Pancasila, serta English (kelas 3–6). Masing-masing 25 soal pilihan ganda (penekanan analitik).


Multi mapel (PAI, Fiqih, Bahasa Indonesia, Matematika, PJOK, dll.) sesuai `js/config.js` + file di `data/`.

**PJOK Kelas 4–5** (paket terpisah ganjil/genap): masing-masing **20+ soal**, sebagian bergambar (soal & opsi), mengacu kisi-kisi Kurikulum Merdeka.

## Fitur Utama

- Multi-user: daftar dengan nama + password
- **Ubah profil** — klik nama di header untuk ganti nama / password (perlu password saat ini)
- Skor & riwayat di **Google Sheet** via **Apps Script**
- **Hall of Fame** — nama, skor, benar/total soal, tanggal & jam
- Badge skor & label istirahat di card mapel
- **Admin panel** (Users/Scores: shift-klik multi-select + sort header) — kelola user, skor, config
- **Tambah user massal (bulk)** — CSV / JSON / text / Google Sheet + template unduhan
- Filter mapel (jenjang/kelas/semester) + UI mobile ringkas
- Share link ke WhatsApp
- Materi berbayar (opsional) + unlock admin
- Proteksi source (Silverhawk Lock ultimate)
- Secrets hanya di Script Properties (tidak di GitHub)

## Struktur Folder

```
├── index.html
├── CNAME                    → tes.silverhawk.web.id
├── robots.txt
├── sitemap.xml
├── CATATAN-UNTUK-ORANG-TUA.txt
├── css/style.css
├── js/
│   ├── config.js            ← GANTI GAS_URL di sini
│   └── app.js
├── data/
│   ├── questions-*.json     ← bank soal per mapel
│   └── questions-pjok-k45.json  ← PJOK kelas 4–5 (bergambar)
├── assets/
│   └── pjok/                ← ilustrasi SVG soal PJOK
└── apps-script/
    └── Code.gs              ← Deploy ke Google Apps Script
```

## Deploy Frontend (GitHub Pages)

1. Upload file ke root repo `ayahelang/tes`
2. Pastikan `CNAME` = `tes.silverhawk.web.id`
3. Settings → Pages → branch `main` / root

## Deploy Backend (Google Apps Script)

1. [script.google.com](https://script.google.com) → New project
2. Paste isi `apps-script/Code.gs`
3. Script properties:
   - `ADMIN_PASSWORD` = password admin
   - `PAYMENT_INFO` = instruksi transfer / rekening
4. Deploy → Web app → Execute as **Me** → Anyone
5. Copy URL → tempel di `js/config.js` (`GAS_URL`)
6. Commit & push

Sheet otomatis: `Users`, `Scores`, `HallOfFame`, `Config`, `Questions`.

## Profil siswa

Setelah login, klik **nama di header** → ubah nama dan/atau password (wajib isi password saat ini).

API: `updateProfile` di `apps-script/Code.gs` (perlu redeploy GAS jika backend belum punya action ini).

## Admin (ringkas)

Setelah login admin di web:
- Users: cari, rename, reset password, hapus, **bulk add**
- Scores
- Config: mapel berbayar, metode soal, upload JSON→Sheet, unlock user

## SEO

- `robots.txt` + `sitemap.xml` ikut di root
- Meta description, Open Graph, Twitter Card di `index.html`
- Last update konten SEO: **2026-12-10**

## Catatan Keamanan

- Password di-hash SHA-256 + salt
- Tidak ada secret di repository
- Silverhawk Lock (ultimate) memblokir klik kanan / DevTools
- Mode soal bisa diganti admin (JSON cepat ↔ Sheet aman)

---

Powered by [Silverhawk Network](https://silverhawk.web.id)
