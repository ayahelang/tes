// ========== KONFIGURASI ==========
// Ganti GAS_URL dengan URL Web App hasil deploy Apps Script kamu
// Contoh: https://script.google.com/macros/s/AKfycb.../exec

const CONFIG = {
  GAS_URL: "https://script.google.com/macros/s/AKfycbxss7RVk8p-0_8aqbacnloIQ5tcdAIeyuS3_d_Di9-yR-eT64ebLsHei4qF6FACqY1A/exec",  // <-- GANTI INI

  // Subject yang tersedia
  SUBJECTS: [
    {
      id: "senirupa",
      name: "Seni Rupa",
      emoji: "🎨",
      file: "data/questions-senirupa.json",
      desc: "Garis, warna, bangun datar, bentuk, unsur 2D",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "sunda",
      name: "Bahasa Sunda",
      emoji: "🏞️",
      file: "data/questions-sunda.json",
      desc: "Tata krama, kabersihan, tata tertib, sato, pernyataan bener/salah",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "matematika",
      name: "Matematika",
      emoji: "🔢",
      file: "data/questions-matematika.json",
      desc: "Bilangan, hitung, bangun, posisi, pola",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "pancasila",
      name: "Pendidikan Pancasila",
      emoji: "🇮🇩",
      file: "data/questions-pancasila.json",
      desc: "Aturan, nilai Pancasila, pahlawan, hormat orang tua",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },

    {
      id: "pai",
      name: "PAI / ASAS",
      emoji: "📖",
      file: "data/questions-pai.json",
      desc: "Al-Qur'an Hadis & PAI Kelas 2",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "fiqih",
      name: "Fiqih",
      emoji: "🕌",
      file: "data/questions-fiqih.json",
      desc: "Azan, Ikamah, Salat Fardu",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "bindo",
      name: "Bahasa Indonesia",
      emoji: "🇮🇩",
      file: "data/questions-bindo.json",
      desc: "Perasaan, Kapital, Kata Kerja, Rambu",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "informatika",
      name: "Informatika",
      emoji: "💻",
      file: "data/questions-informatika.json",
      desc: "Alat elektronik rumah & perangkat komputer",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "quranhadis",
      name: "Al-Qur'an Hadis",
      emoji: "📖",
      file: "data/questions-quranhadis.json",
      desc: "Al-Asr, At-Takasur, amal saleh, sikap terpuji",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "english",
      name: "Bahasa Inggris",
      emoji: "🇬🇧",
      file: "data/questions-english.json",
      desc: "There is/are, classroom objects, numbers 1–20",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "pjok",
      name: "PJOK",
      emoji: "⚽",
      file: "data/questions-pjok.json",
      desc: "Non lokomotor, manipulatif, gerak dominan",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "pjok-k4-g",
      name: "PJOK Kelas 4 (Ganjil)",
      emoji: "🏃",
      file: "data/questions-pjok-k45.json",
      desc: "Lokomotor, nonlokomotor, manipulatif + gambar",
      jenjang: "SD",
      kelas: 4,
      semester: 1,
      semesterLabel: "Ganjil",
      topicFilter: "K4 Ganjil"
    },
    {
      id: "pjok-k4-e",
      name: "PJOK Kelas 4 (Genap)",
      emoji: "🤸",
      file: "data/questions-pjok-k45.json",
      desc: "Kebugaran & kelenturan + gambar",
      jenjang: "SD",
      kelas: 4,
      semester: 2,
      semesterLabel: "Genap",
      topicFilter: "K4 Genap"
    },
    {
      id: "pjok-k5-g",
      name: "PJOK Kelas 5 (Ganjil)",
      emoji: "🏅",
      file: "data/questions-pjok-k45.json",
      desc: "Lompat jauh & bola kecil + gambar",
      jenjang: "SD",
      kelas: 5,
      semester: 1,
      semesterLabel: "Ganjil",
      topicFilter: "K5 Ganjil"
    },
    {
      id: "pjok-k5-e",
      name: "PJOK Kelas 5 (Genap)",
      emoji: "🥗",
      file: "data/questions-pjok-k45.json",
      desc: "Pola hidup sehat + gambar",
      jenjang: "SD",
      kelas: 5,
      semester: 2,
      semesterLabel: "Genap",
      topicFilter: "K5 Genap"
    },
    {
      id: "barab",
      name: "Bahasa Arab",
      emoji: "🌙",
      file: "data/questions-barab.json",
      desc: "Kosakata buah-buahan & warna (semester ganjil)",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    },
    {
      id: "aqidah",
      name: "Aqidah Akhlak",
      emoji: "🌸",
      file: "data/questions-aqidah.json",
      desc: "Taawuz, Asmaul Husna, adab bersin/menguap, jujur & rendah hati",
      jenjang: "SD",
      kelas: 2,
      semester: 1,
      semesterLabel: "Ganjil"
    }
  ],

  // Info pembayaran (fallback jika GAS belum siap)
  PAYMENT_INFO_FALLBACK: "Transfer ke Teddy Mulyana (Silverhawk Network). Hubungi admin setelah transfer untuk dibuka aksesnya.",

  // Versi
  VERSION: "2.2.0",

  // WhatsApp admin (format internasional tanpa +)
  ADMIN_WA: "6285158822803"
,

  // Metode penyimpanan/penyajian soal (bisa diubah admin lewat panel → tersimpan di Sheet Config)
  // client_json  = file JSON di GitHub Pages (paling cepat, kunci di client)
  // sheet_full   = Google Sheet, kunci ikut ke browser, nilai di client
  // sheet_secure = Google Sheet, tanpa kunci di browser, nilai di server
  // hybrid       = Latihan cepat (json/sheet+kunci); tombol Ujian pakai sheet_secure
  QUESTION_MODE_DEFAULT: "client_json",
};
