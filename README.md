# Petualangan Pintar Rizky
Game latihan ASAS Al-Qur'an Hadis dan PAI untuk kelas 2 SDIT.

## Isi
- `index.html`: halaman aplikasi
- `css/style.css`: tampilan dan animasi
- `js/app.js`: logika kuis, penilaian, suara, dan selebrasi
- `data/questions.json`: bank 50 soal yang dapat diedit

## Deploy ke GitHub Pages
1. Buat repository GitHub baru, misalnya `petualangan-pintar-rizky`.
2. Ekstrak ZIP dan unggah ISI folder ini ke root repository (pastikan `index.html` berada di root).
3. Buka Settings → Pages.
4. Pilih Deploy from a branch, branch `main`, folder `/ (root)`, lalu Save.
5. Tunggu GitHub Pages menerbitkan alamat situs.

## Menjalankan lokal
Karena soal dimuat dari file JSON menggunakan fetch, jalankan dengan server lokal (misalnya ekstensi Live Server di VS Code), bukan dengan membuka file HTML langsung.

## Mengedit soal
Edit `data/questions.json`. `answer` memakai indeks mulai dari 0: 0=pilihan A, 1=B, 2=C, 3=D.

## Fitur
50 soal; kuis semua materi; tantangan 10 soal acak; latihan per topik; umpan balik benar/salah; pembahasan; ulangi soal salah; nilai 0–100; bintang; rekor terbaik; efek suara sintetis browser; confetti; responsif ponsel/komputer.

## Catatan
- Kisi-kisi tidak menyebutkan daftar Asmaul Husna tertentu. Contoh nama dan arti yang ada merupakan latihan umum; cocokkan dengan catatan guru.
- Jawaban Jumat untuk materi memotong kuku mengikuti jawaban yang sering diajarkan di sekolah. Menjaga kuku bersih tetap perlu dilakukan kapan saja.
- Nilai dan bintang disimpan lokal di browser perangkat, tidak dikirim ke server.
- Google Fonts memerlukan internet; tanpa internet aplikasi memakai font sistem. Efek suara dibuat oleh browser.
