/**
 * Petualangan Pintar - Backend Google Apps Script
 * Teddy Mulyana / Silverhawk Network
 *
 * CARA DEPLOY:
 * 1. Buka https://script.google.com → New project
 * 2. Paste seluruh kode ini
 * 3. Project Settings → Script properties → tambahkan:
 *    - ADMIN_PASSWORD = (password admin kamu)
 *    - PAYMENT_INFO   = (teks rekening / e-wallet Teddy Mulyana)
 * 4. Deploy → New deployment → Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy URL Web App, masukkan ke js/config.js di frontend
 *
 * Script ini otomatis membuat Spreadsheet + sheet yang dibutuhkan
 * saat pertama kali dijalankan.
 */

const PROP = PropertiesService.getScriptProperties();
const SS_KEY = 'SPREADSHEET_ID';

/* ========== UTILITAS ========== */
function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSS() {
  let id = PROP.getProperty(SS_KEY);
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) {}
  }
  // Buat spreadsheet baru
  const ss = SpreadsheetApp.create('Petualangan Pintar - Database');
  PROP.setProperty(SS_KEY, ss.getId());
  initSheets_(ss);
  return ss;
}

function initSheets_(ss) {
  // Users
  let sh = ss.getSheetByName('Users') || ss.insertSheet('Users');
  sh.clear();
  sh.getRange(1, 1, 1, 6).setValues([['id', 'name', 'password', 'created_at', 'last_login', 'unlocked_paid']]);
  sh.getRange(1, 1, 1, 6).setFontWeight('bold');

  // Scores
  sh = ss.getSheetByName('Scores') || ss.insertSheet('Scores');
  sh.clear();
  sh.getRange(1, 1, 1, 8).setValues([['id', 'user_id', 'name', 'subject', 'score', 'correct', 'total', 'created_at']]);
  sh.getRange(1, 1, 1, 8).setFontWeight('bold');

  // HallOfFame (top records per subject)
  sh = ss.getSheetByName('HallOfFame') || ss.insertSheet('HallOfFame');
  sh.clear();
  sh.getRange(1, 1, 1, 6).setValues([['subject', 'name', 'score', 'user_id', 'achieved_at', 'note']]);
  sh.getRange(1, 1, 1, 6).setFontWeight('bold');

  // Config / Paid subjects
  sh = ss.getSheetByName('Config') || ss.insertSheet('Config');
  sh.clear();
  sh.getRange(1, 1, 1, 3).setValues([['key', 'value', 'updated_at']]);
  sh.getRange(1, 1, 1, 3).setFontWeight('bold');
  // default: subject 2 & 3 free dulu, admin bisa ubah
  sh.appendRow(['paid_subjects', '[]', new Date().toISOString()]);
  sh.appendRow(['payment_info', PROP.getProperty('PAYMENT_INFO') || 'Transfer ke Teddy Mulyana (hubungi admin)', new Date().toISOString()]);

  // Hapus Sheet1 default jika ada
  const def = ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
}

function ensureSheets() {
  const ss = getSS();
  ['Users', 'Scores', 'HallOfFame', 'Config'].forEach(name => {
    if (!ss.getSheetByName(name)) {
      initSheets_(ss);
    }
  });
  return ss;
}

function hashPass(pw) {
  // Simple hash (bukan bcrypt, tapi cukup untuk konteks sekolah)
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pw + 'petualangan-pintar-salt');
  return raw.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}

function nowISO() {
  return new Date().toISOString();
}

/* ========== API ROUTER ========== */
function doGet(e) {
  return handle_(e, 'GET');
}

function doPost(e) {
  return handle_(e, 'POST');
}

function handle_(e, method) {
  try {
    ensureSheets();
    const action = (e.parameter && e.parameter.action) || (e.postData && JSON.parse(e.postData.contents || '{}').action) || '';
    const body = method === 'POST' && e.postData ? JSON.parse(e.postData.contents || '{}') : (e.parameter || {});

    switch (action) {
      case 'ping':           return jsonOut({ ok: true, msg: 'Petualangan Pintar API siap', time: nowISO() });
      case 'register':       return register_(body);
      case 'login':          return login_(body);
      case 'submitScore':    return submitScore_(body);
      case 'hallOfFame':     return hallOfFame_(body);
      case 'myScores':       return myScores_(body);
      case 'getConfig':      return getConfig_();
      case 'adminLogin':     return adminLogin_(body);
      case 'adminSetPaid':   return adminSetPaid_(body);
      case 'adminListUsers': return adminListUsers_(body);
      case 'adminUnlock':    return adminUnlock_(body);
      case 'listScores':      return listScores_(body);
      default:
        return jsonOut({ ok: false, error: 'Action tidak dikenal. Gunakan ?action=ping untuk cek.' });
    }
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

/* ========== USER ========== */
function register_(body) {
  const name = String(body.name || '').trim();
  const password = String(body.password || '').trim();
  if (name.length < 2) return jsonOut({ ok: false, error: 'Nama minimal 2 karakter' });
  if (password.length < 4) return jsonOut({ ok: false, error: 'Password minimal 4 karakter' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]).toLowerCase() === name.toLowerCase()) {
      return jsonOut({ ok: false, error: 'Nama sudah terdaftar. Silakan login.' });
    }
  }

  const id = Utilities.getUuid();
  sh.appendRow([id, name, hashPass(password), nowISO(), '', '[]']);
  return jsonOut({ ok: true, user: { id, name }, msg: 'Pendaftaran berhasil!' });
}

function login_(body) {
  const name = String(body.name || '').trim();
  const password = String(body.password || '').trim();
  if (!name || !password) return jsonOut({ ok: false, error: 'Nama dan password wajib' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  const h = hashPass(password);

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]).toLowerCase() === name.toLowerCase() && data[i][2] === h) {
      sh.getRange(i + 1, 5).setValue(nowISO());
      let unlocked = [];
      try { unlocked = JSON.parse(data[i][5] || '[]'); } catch (e) {}
      return jsonOut({
        ok: true,
        user: { id: data[i][0], name: data[i][1], unlocked_paid: unlocked }
      });
    }
  }
  return jsonOut({ ok: false, error: 'Nama atau password salah' });
}

/* ========== SCORE ========== */
function submitScore_(body) {
  const userId = body.userId;
  const name = String(body.name || '').trim();
  const subject = String(body.subject || '').trim();
  const score = Number(body.score) || 0;
  const correct = Number(body.correct) || 0;
  const total = Number(body.total) || 0;

  if (!userId || !name || !subject) return jsonOut({ ok: false, error: 'Data tidak lengkap' });
  if (score < 0 || score > 100) return jsonOut({ ok: false, error: 'Skor tidak valid' });

  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  const id = Utilities.getUuid();
  const ts = nowISO();
  sh.appendRow([id, userId, name, subject, score, correct, total, ts]);

  // Update Hall of Fame jika skor tinggi
  updateHallOfFame_(ss, subject, name, score, userId, ts);

  return jsonOut({ ok: true, msg: 'Skor tersimpan', id, score });
}

function updateHallOfFame_(ss, subject, name, score, userId, ts) {
  const sh = ss.getSheetByName('HallOfFame');
  const data = sh.getDataRange().getValues();
  // Cari semua baris user+subject ini (jaga-jaga ada duplikat)
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === subject && String(data[i][3]) === String(userId)) {
      rows.push({ row: i + 1, score: Number(data[i][2]) || 0 });
    }
  }
  if (rows.length) {
    // Ambil skor terbaik yang sudah ada
    rows.sort((a, b) => b.score - a.score);
    const best = rows[0].score;
    const keepRow = rows[0].row;
    // Hapus duplikat lain
    for (let i = 1; i < rows.length; i++) {
      sh.deleteRow(rows[i].row);
    }
    // Update hanya jika skor baru lebih tinggi
    if (score > best) {
      // re-read karena delete bisa geser baris — cari lagi
      const data2 = sh.getDataRange().getValues();
      for (let i = 1; i < data2.length; i++) {
        if (data2[i][0] === subject && String(data2[i][3]) === String(userId)) {
          sh.getRange(i + 1, 2, i + 1, 5).setValues([[name, score, userId, ts]]);
          break;
        }
      }
    }
  } else {
    sh.appendRow([subject, name, score, userId, ts, '']);
  }
}

function hallOfFame_(body) {
  const subject = body.subject || '';
  const ss = getSS();
  const sh = ss.getSheetByName('HallOfFame');
  const data = sh.getDataRange().getValues();
  let rows = data.slice(1).map(r => ({
    subject: r[0],
    name: r[1],
    score: r[2],
    userId: r[3],
    achieved_at: r[4],
    note: r[5]
  }));
  if (subject) rows = rows.filter(r => r.subject === subject);
  rows.sort((a, b) => b.score - a.score || new Date(b.achieved_at) - new Date(a.achieved_at));
  return jsonOut({ ok: true, hall: rows.slice(0, 50) });
}

function myScores_(body) {
  const userId = body.userId;
  if (!userId) return jsonOut({ ok: false, error: 'userId wajib' });
  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  const data = sh.getDataRange().getValues();
  const rows = data.slice(1)
    .filter(r => r[1] === userId)
    .map(r => ({
      id: r[0], subject: r[3], score: r[4], correct: r[5], total: r[6], created_at: r[7]
    }))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return jsonOut({ ok: true, scores: rows.slice(0, 100) });
}

/* ========== CONFIG & PAID ========== */
function getConfig_() {
  const ss = getSS();
  const sh = ss.getSheetByName('Config');
  const data = sh.getDataRange().getValues();
  const cfg = {};
  data.slice(1).forEach(r => { cfg[r[0]] = r[1]; });
  let paid = [];
  try { paid = JSON.parse(cfg.paid_subjects || '[]'); } catch (e) {}
  return jsonOut({
    ok: true,
    paid_subjects: paid,
    payment_info: cfg.payment_info || PROP.getProperty('PAYMENT_INFO') || 'Hubungi admin untuk pembayaran'
  });
}

/* ========== ADMIN ========== */
function adminLogin_(body) {
  const pw = String(body.password || '');
  const adminPw = PROP.getProperty('ADMIN_PASSWORD');
  if (!adminPw) return jsonOut({ ok: false, error: 'Admin belum dikonfigurasi' });
  if (pw === adminPw) {
    return jsonOut({ ok: true, token: Utilities.base64Encode(adminPw + '|' + Date.now()) });
  }
  return jsonOut({ ok: false, error: 'Password admin salah' });
}

function checkAdmin_(token) {
  const adminPw = PROP.getProperty('ADMIN_PASSWORD');
  if (!adminPw || !token) return false;
  try {
    const decoded = Utilities.newBlob(Utilities.base64Decode(token)).getDataAsString();
    return decoded.startsWith(adminPw + '|');
  } catch (e) { return false; }
}

function adminSetPaid_(body) {
  if (!checkAdmin_(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  const paid = Array.isArray(body.paid_subjects) ? body.paid_subjects : [];
  const ss = getSS();
  const sh = ss.getSheetByName('Config');
  const data = sh.getDataRange().getValues();
  let row = -1;
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === 'paid_subjects') { row = i + 1; break; }
  }
  if (row > 0) {
    sh.getRange(row, 2, row, 3).setValues([[JSON.stringify(paid), nowISO()]]);
  } else {
    sh.appendRow(['paid_subjects', JSON.stringify(paid), nowISO()]);
  }
  return jsonOut({ ok: true, paid_subjects: paid });
}

function adminListUsers_(body) {
  if (!checkAdmin_(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  const users = data.slice(1).map(r => ({
    id: r[0], name: r[1], created_at: r[3], last_login: r[4], unlocked_paid: r[5]
  }));
  return jsonOut({ ok: true, users });
}

function adminUnlock_(body) {
  if (!checkAdmin_(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  const userId = body.userId;
  const subject = body.subject;
  if (!userId || !subject) return jsonOut({ ok: false, error: 'userId & subject wajib' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === userId) {
      let unlocked = [];
      try { unlocked = JSON.parse(data[i][5] || '[]'); } catch (e) {}
      if (!unlocked.includes(subject)) unlocked.push(subject);
      sh.getRange(i + 1, 6).setValue(JSON.stringify(unlocked));
      return jsonOut({ ok: true, unlocked });
    }
  }
  return jsonOut({ ok: false, error: 'User tidak ditemukan' });
}

function listScores_(body) {
  if (!checkAdmin_(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  const data = sh.getDataRange().getValues();
  const rows = data.slice(1).map(r => ({
    id: r[0], userId: r[1], name: r[2], subject: r[3],
    score: r[4], correct: r[5], total: r[6], created_at: r[7]
  })).sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
  return jsonOut({ ok: true, scores: rows.slice(0, 200) });
}

