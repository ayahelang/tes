# Petualangan Pintar (Multi-User)

Aplikasi latihan soal multi mata pelajaran untuk siswa.

**Domain:** https://tes.silverhawk.web.id

## Mata Pelajaran

1. **PAI / ASAS** (soal pertama yang sudah ada) — 50 soal  
2. **Fiqih** (soal kedua) — 30 soal (Azan, Ikamah, Salat Fardu, dll.)  
3. **Bahasa Indonesia** (soal ketiga) — 30 soal (Perasaan, Huruf Kapital, Kata Kerja, Rambu, Kegiatan di Rumah)

## Fitur Utama

- Multi-user: siapa saja bisa daftar dengan nama + password
- Skor & riwayat disimpan di **Google Sheet** via **Apps Script**
- **Hall of Fame** (skor tertinggi per mapel + nama + tanggal)
- Share link ke WhatsApp
- Materi berbayar (opsional) → transfer ke Teddy Mulyana, admin unlock
- Proteksi source code (Silverhawk Lock ultimate)
- Secrets (password admin, dsb.) hanya di **Script Properties**, tidak di GitHub

## Struktur Folder

```
├── index.html
├── CNAME                    → tes.silverhawk.web.id
├── css/style.css
├── js/
│   ├── config.js            ← GANTI GAS_URL di sini
│   └── app.js
├── data/
│   ├── questions-pai.json
│   ├── questions-fiqih.json
│   └── questions-bindo.json
└── apps-script/
    └── Code.gs              ← Deploy ke Google Apps Script
```

## Cara Deploy Frontend (GitHub Pages)

1. Upload semua file (kecuali `apps-script/` boleh ikut) ke root repo `ayahelang/tes`
2. Pastikan `CNAME` berisi `tes.silverhawk.web.id`
3. Settings → Pages → Deploy from branch `main` / root
4. Custom domain sudah diarahkan

## Cara Deploy Backend (Google Apps Script)

1. Buka [script.google.com](https://script.google.com) → **New project**
2. Hapus kode default, paste seluruh isi `apps-script/Code.gs`
3. **Project Settings** (ikon roda gigi) → **Script properties** → Add:
   - `ADMIN_PASSWORD` = password admin kamu (rahasia)
   - `PAYMENT_INFO` = teks rekening / e-wallet / instruksi transfer ke Teddy Mulyana
4. **Deploy** → **New deployment** → Type: **Web app**
   - Description: Petualangan Pintar API
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Copy **Web app URL**
6. Paste URL tersebut ke `js/config.js` pada baris `GAS_URL`
7. Commit & push. Selesai.

Script **otomatis membuat** Spreadsheet baru + sheet:
- `Users`
- `Scores`
- `HallOfFame`
- `Config`

saat pertama kali dipanggil.

## Admin

Setelah login admin (via API `adminLogin`), bisa:
- Menandai mapel sebagai berbayar (`adminSetPaid`)
- Melihat daftar user (`adminListUsers`)
- Unlock akses berbayar untuk user tertentu (`adminUnlock`)

Contoh (bisa pakai Postman / fetch):

```js
// Login admin
fetch(GAS_URL, {
  method: "POST",
  body: JSON.stringify({ action: "adminLogin", password: "PASSWORD_ADMIN" })
})

// Set Fiqih & Bindo berbayar
fetch(GAS_URL, {
  method: "POST",
  body: JSON.stringify({
    action: "adminSetPaid",
    token: "TOKEN_DARI_LOGIN",
    paid_subjects: ["fiqih", "bindo"]
  })
})
```

## Catatan Keamanan

- Password user di-hash SHA-256 + salt (bukan plain text)
- Tidak ada secret di repository GitHub
- Silverhawk Lock (mode ultimate) memblokir klik kanan, DevTools, dll.
- Soal saat ini masih di JSON (cepat). Kunci jawaban ada di client untuk UX.  
  Jika ingin lebih ketat, soal bisa dipindah penuh ke Sheet dan dinilai server-side.

## Pengembangan Lanjutan

- Pindahkan kunci jawaban ke Apps Script (scoring server-side)
- Panel admin web sederhana
- Notifikasi WA otomatis setelah transfer
- Statistik guru (rata-rata kelas, dsb.)

---

Dibuat untuk Silverhawk Network • Teddy Mulyana
