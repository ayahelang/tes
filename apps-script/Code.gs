/**
 * Petualangan Pintar - Backend Google Apps Script
 * Teddy Mulyana / Silverhawk Network
 * Versi: 2.3 (admin CRUD + action alias)
 *
 * CARA DEPLOY:
 * 1. Buka https://script.google.com → project yang sama (atau New project)
 * 2. Ganti seluruh kode dengan file ini
 * 3. Project Settings → Script properties:
 *    - ADMIN_PASSWORD = password admin
 *    - PAYMENT_INFO   = teks rekening / e-wallet
 * 4. Deploy → New deployment → Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 *    ATAU: Manage deployments → Edit → Version: New → Deploy
 * 5. Pastikan URL Web App sama dengan yang di js/config.js (GAS_URL)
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
    try { return SpreadsheetApp.openById(id); } catch (e) {
      throw new Error('Gagal membuka Spreadsheet ID: ' + id + ' — ' + e);
    }
  }
  const ss = SpreadsheetApp.create('Petualangan Pintar - Database');
  PROP.setProperty(SS_KEY, ss.getId());
  bootstrapNewSpreadsheet_(ss);
  return ss;
}

/** Hanya untuk spreadsheet BARU (kosong). Jangan dipanggil pada DB yang sudah ada. */
function bootstrapNewSpreadsheet_(ss) {
  ensureSheetHeaders_(ss, 'Users', ['id', 'name', 'password', 'created_at', 'last_login', 'unlocked_paid']);
  ensureSheetHeaders_(ss, 'Scores', ['id', 'user_id', 'name', 'subject', 'score', 'correct', 'total', 'created_at', 'mode', 'time_sec']);
  ensureSheetHeaders_(ss, 'HallOfFame', ['subject', 'name', 'score', 'user_id', 'achieved_at', 'note', 'correct', 'total']);
  ensureSheetHeaders_(ss, 'Config', ['key', 'value', 'updated_at']);
  ensureSheetHeaders_(ss, 'Questions', ['id', 'subject', 'topic', 'q', 'options_json', 'answer', 'explain', 'active', 'updated_at']);
  ensureSheetHeaders_(ss, 'Progress', ['user_id', 'subject_id', 'subject_name', 'label', 'pos', 'answered_count', 'payload_json', 'saved_at']);
  ensureSheetHeaders_(ss, 'QuestionRequests', ['id', 'user_id', 'name', 'kelas', 'semester', 'mapel', 'note', 'wa', 'status', 'created_at']);
  ensureSheetHeaders_(ss, 'Visits', ['date', 'count', 'updated_at']);
  const cfg = ss.getSheetByName('Config');
  if (cfg.getLastRow() < 2) {
    cfg.appendRow(['paid_subjects', '[]', new Date().toISOString()]);
    cfg.appendRow(['payment_info', PROP.getProperty('PAYMENT_INFO') || 'Transfer ke Teddy Mulyana (hubungi admin)', new Date().toISOString()]);
    cfg.appendRow(['question_mode', 'client_json', new Date().toISOString()]);
  }
  const def = ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
}

/** Buat sheet jika belum ada; jika sudah ada, JANGAN clear. Tambah header kolom yang kurang. */
function ensureSheetHeaders_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    return sh;
  }
  const lastCol = Math.max(sh.getLastColumn(), 1);
  const existing = sh.getRange(1, 1, 1, Math.max(lastCol, headers.length)).getValues()[0];
  for (let c = 0; c < headers.length; c++) {
    const cur = existing[c];
    if (cur === '' || cur == null) {
      sh.getRange(1, c + 1).setValue(headers[c]).setFontWeight('bold');
    }
  }
  return sh;
}

function ensureSheets() {
  const ss = getSS();
  ensureSheetHeaders_(ss, 'Users', ['id', 'name', 'password', 'created_at', 'last_login', 'unlocked_paid']);
  ensureSheetHeaders_(ss, 'Scores', ['id', 'user_id', 'name', 'subject', 'score', 'correct', 'total', 'created_at', 'mode', 'time_sec']);
  ensureSheetHeaders_(ss, 'HallOfFame', ['subject', 'name', 'score', 'user_id', 'achieved_at', 'note', 'correct', 'total']);
  ensureSheetHeaders_(ss, 'Config', ['key', 'value', 'updated_at']);
  ensureSheetHeaders_(ss, 'Questions', ['id', 'subject', 'topic', 'q', 'options_json', 'answer', 'explain', 'active', 'updated_at']);
  ensureSheetHeaders_(ss, 'Progress', ['user_id', 'subject_id', 'subject_name', 'label', 'pos', 'answered_count', 'payload_json', 'saved_at']);
  ensureSheetHeaders_(ss, 'QuestionRequests', ['id', 'user_id', 'name', 'kelas', 'semester', 'mapel', 'note', 'wa', 'status', 'created_at']);
  ensureSheetHeaders_(ss, 'Visits', ['date', 'count', 'updated_at']);
  return ss;
}

/** Kompatibilitas: jangan clear apapun */
function initSheets_(ss) {
  bootstrapNewSpreadsheet_(ss);
}


function hashPass(pw) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pw + 'petualangan-pintar-salt');
  return raw.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}

function nowISO() {
  return new Date().toISOString();
}

function safeParseJson(v, fallback) {
  if (v == null || v === '') return fallback;
  if (typeof v === 'object') return v;
  try { return JSON.parse(String(v)); } catch (e) { return fallback; }
}

/** Normalisasi nama action agar case-insensitive & alias diterima */
function normalizeAction_(raw) {
  const a = String(raw || '').trim();
  if (!a) return '';
  const map = {
    ping: 'ping',
    register: 'register',
    login: 'login',
    updateprofile: 'updateProfile',
    submitscore: 'submitScore',
    recordvisit: 'recordVisit',
    getvisitstats: 'getVisitStats',
    getsubjectstats: 'getSubjectStats',
    submitquestionrequest: 'submitQuestionRequest',
    listquestionrequests: 'listQuestionRequests',
    markquestionrequestdone: 'markQuestionRequestDone',
    halloffame: 'hallOfFame',
    myscores: 'myScores',
    getconfig: 'getConfig',
    adminlogin: 'adminLogin',
    adminsetpaid: 'adminSetPaid',
    adminlistusers: 'adminListUsers',
    adminbulkaddusers: 'adminBulkAddUsers',
    adminunlock: 'adminUnlock',
    adminlock: 'adminLock',
    admindeleteuser: 'adminDeleteUser',
    admindeleteusers: 'adminDeleteUsers',
    adminupdateuser: 'adminUpdateUser',
    adminresetpassword: 'adminResetPassword',
    listscores: 'listScores',
    adminlistscores: 'listScores',
    admindeletescore: 'adminDeleteScore',
    admindeletescores: 'adminDeleteScores',
    adminupdatescore: 'adminUpdateScore',
    admindeletehall: 'adminDeleteHall',
    getquestions: 'getQuestions',
    scoreanswers: 'scoreAnswers',
    adminuploadquestions: 'adminUploadQuestions',
    adminsetquestionmode: 'adminSetQuestionMode',
    admincountquestions: 'adminCountQuestions',
    saveprogress: 'saveProgress',
    getprogress: 'getProgress',
    clearprogress: 'clearProgress'
  };
  const key = a.toLowerCase().replace(/[^a-z0-9]/g, '');
  return map[key] || a;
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
    let body = {};
    if (method === 'POST' && e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { body = {}; }
    } else {
      body = e.parameter || {};
    }
    // action bisa dari query param ATAU body
    const rawAction = (e.parameter && e.parameter.action) || body.action || '';
    const action = normalizeAction_(rawAction);

    switch (action) {
      case 'ping':               return jsonOut({ ok: true, msg: 'Petualangan Pintar API siap', time: nowISO(), version: '2.3' });
      case 'register':           return register_(body);
      case 'login':              return login_(body);
      case 'updateProfile':      return updateProfile_(body);
      case 'submitScore':        return submitScore_(body);
      case 'recordVisit':         return recordVisit_(body);
      case 'getVisitStats':       return getVisitStats_(body);
      case 'getSubjectStats':     return getSubjectStats_(body);
      case 'submitQuestionRequest': return submitQuestionRequest_(body);
      case 'listQuestionRequests': return listQuestionRequests_(body);
      case 'markQuestionRequestDone': return markQuestionRequestDone_(body);
      case 'hallOfFame':         return hallOfFame_(body);
      case 'myScores':           return myScores_(body);
      case 'saveProgress':       return saveProgress_(body);
      case 'getProgress':        return getProgress_(body);
      case 'clearProgress':      return clearProgressCloud_(body);
      case 'getConfig':          return getConfig_();
      case 'adminLogin':         return adminLogin_(body);
      case 'adminSetPaid':       return adminSetPaid_(body);
      case 'adminListUsers':     return adminListUsers_(body);
      case 'adminBulkAddUsers':  return adminBulkAddUsers_(body);
      case 'adminUnlock':        return adminUnlock_(body);
      case 'adminLock':          return adminLock_(body);
      case 'adminDeleteUser':    return adminDeleteUser_(body);
      case 'adminDeleteUsers':   return adminDeleteUsers_(body);
      case 'adminUpdateUser':    return adminUpdateUser_(body);
      case 'adminResetPassword': return adminResetPassword_(body);
      case 'listScores':         return listScores_(body);
      case 'adminDeleteScore':   return adminDeleteScore_(body);
      case 'adminDeleteScores':  return adminDeleteScores_(body);
      case 'adminUpdateScore':   return adminUpdateScore_(body);
      case 'adminDeleteHall':    return adminDeleteHall_(body);
      case 'getQuestions':         return getQuestions_(body);
      case 'scoreAnswers':         return scoreAnswers_(body);
      case 'adminUploadQuestions': return adminUploadQuestions_(body);
      case 'adminSetQuestionMode': return adminSetQuestionMode_(body);
      case 'adminCountQuestions':  return adminCountQuestions_(body);
      default:
        return jsonOut({
          ok: false,
          error: 'Action tidak dikenal: ' + rawAction,
          hint: 'Coba action=ping. Deploy ulang Code.gs versi 2.3 dari repo.'
        });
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
  return jsonOut({ ok: true, user: { id, name, unlocked_paid: [] }, msg: 'Pendaftaran berhasil!' });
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
      const unlocked = safeParseJson(data[i][5], []);
      return jsonOut({
        ok: true,
        user: { id: data[i][0], name: data[i][1], unlocked_paid: unlocked }
      });
    }
  }
  return jsonOut({ ok: false, error: 'Nama atau password salah' });
}


/** User mengubah nama dan/atau password sendiri (wajib password saat ini) */
function updateProfile_(body) {
  const userId = String(body.userId || '').trim();
  const currentPassword = String(body.currentPassword || body.password || '').trim();
  const newName = String(body.name || body.newName || '').trim();
  const newPassword = String(body.newPassword || '').trim();

  if (!userId) return jsonOut({ ok: false, error: 'userId wajib' });
  if (!currentPassword) return jsonOut({ ok: false, error: 'Password saat ini wajib diisi' });
  if (!newName && !newPassword) return jsonOut({ ok: false, error: 'Isi nama baru atau password baru' });
  if (newName && newName.length < 2) return jsonOut({ ok: false, error: 'Nama minimal 2 karakter' });
  if (newPassword && newPassword.length < 4) return jsonOut({ ok: false, error: 'Password baru minimal 4 karakter' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  let row = -1;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === userId) { row = i; break; }
  }
  if (row < 0) return jsonOut({ ok: false, error: 'Akun tidak ditemukan' });

  const h = hashPass(currentPassword);
  if (String(data[row][2]) !== h) {
    return jsonOut({ ok: false, error: 'Password saat ini salah' });
  }

  if (newName) {
    for (let i = 1; i < data.length; i++) {
      if (i !== row && String(data[i][1]).toLowerCase() === newName.toLowerCase()) {
        return jsonOut({ ok: false, error: 'Nama sudah dipakai user lain' });
      }
    }
    sh.getRange(row + 1, 2).setValue(newName);
  }
  if (newPassword) {
    sh.getRange(row + 1, 3).setValue(hashPass(newPassword));
  }

  const finalName = newName || String(data[row][1]);
  const unlocked = safeParseJson(data[row][5], []);
  return jsonOut({
    ok: true,
    msg: 'Profil diperbarui',
    user: { id: userId, name: finalName, unlocked_paid: unlocked }
  });
}

/* ========== SCORE ========== */
function submitScore_(body) {
  const userId = body.userId;
  const name = String(body.name || '').trim();
  const subject = String(body.subject || '').trim();
  const score = Number(body.score) || 0;
  const correct = Number(body.correct) || 0;
  const total = Number(body.total) || 0;
  const mode = String(body.mode || '').trim();
  const timeSec = Number(body.time_sec) || 0;

  if (!userId || !name || !subject) return jsonOut({ ok: false, error: 'Data tidak lengkap' });
  if (score < 0 || score > 100) return jsonOut({ ok: false, error: 'Skor tidak valid' });

  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  ensureSheetHeaders_(ss, 'Scores', ['id', 'user_id', 'name', 'subject', 'score', 'correct', 'total', 'created_at', 'mode', 'time_sec']);
  const id = Utilities.getUuid();
  const ts = nowISO();
  sh.appendRow([id, userId, name, subject, score, correct, total, ts, mode, timeSec]);
  updateHallOfFame_(ss, subject, name, score, userId, ts, correct, total);
  return jsonOut({ ok: true, msg: 'Skor tersimpan', id, score, mode: mode, time_sec: timeSec });
}

function updateHallOfFame_(ss, subject, name, score, userId, ts, correct, total) {
  const sh = ss.getSheetByName('HallOfFame');
  const data = sh.getDataRange().getValues();
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === subject && String(data[i][3]) === String(userId)) {
      rows.push({ row: i + 1, score: Number(data[i][2]) || 0 });
    }
  }
  correct = Number(correct) || 0;
  total = Number(total) || 0;
  if (rows.length) {
    rows.sort((a, b) => b.score - a.score);
    const best = rows[0].score;
    for (let i = 1; i < rows.length; i++) {
      sh.deleteRow(rows[i].row);
    }
    if (score > best) {
      const data2 = sh.getDataRange().getValues();
      for (let i = 1; i < data2.length; i++) {
        if (data2[i][0] === subject && String(data2[i][3]) === String(userId)) {
          // name, score, user_id, achieved_at, note, correct, total  (cols 2-8)
          sh.getRange(i + 1, 2, i + 1, 8).setValues([[name, score, userId, ts, '', correct, total]]);
          break;
        }
      }
    }
  } else {
    sh.appendRow([subject, name, score, userId, ts, '', correct, total]);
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
    note: r[5],
    correct: r.length > 6 ? (Number(r[6]) || 0) : 0,
    total: r.length > 7 ? (Number(r[7]) || 0) : 0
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
  const paid = safeParseJson(cfg.paid_subjects, []);
  return jsonOut({
    ok: true,
    paid_subjects: paid,
    question_mode: getQuestionMode_(),
    payment_info: cfg.payment_info || PROP.getProperty('PAYMENT_INFO') || 'Hubungi admin untuk pembayaran'
  });
}

/* ========== ADMIN AUTH ========== */
function adminLogin_(body) {
  const pw = String(body.password || '');
  const adminPw = PROP.getProperty('ADMIN_PASSWORD');
  if (!adminPw) return jsonOut({ ok: false, error: 'Admin belum dikonfigurasi (set ADMIN_PASSWORD di Script properties)' });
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

function requireAdmin_(body) {
  if (!checkAdmin_(body.token)) return jsonOut({ ok: false, error: 'Unauthorized — login admin dulu' });
  return null;
}

function adminSetPaid_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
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

/* ========== ADMIN USERS CRUD ========== */
function adminListUsers_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  const users = data.slice(1).map(r => ({
    id: r[0],
    name: r[1],
    created_at: r[3],
    last_login: r[4],
    unlocked_paid: safeParseJson(r[5], [])
  }));
  return jsonOut({ ok: true, users: users });
}

function adminUnlock_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const userId = body.userId;
  const subject = body.subject;
  if (!userId || !subject) return jsonOut({ ok: false, error: 'userId & subject wajib' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(userId)) {
      let unlocked = safeParseJson(data[i][5], []);
      if (!unlocked.includes(subject)) unlocked.push(subject);
      sh.getRange(i + 1, 6).setValue(JSON.stringify(unlocked));
      return jsonOut({ ok: true, unlocked: unlocked });
    }
  }
  return jsonOut({ ok: false, error: 'User tidak ditemukan' });
}

function adminLock_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const userId = body.userId;
  const subject = body.subject;
  if (!userId) return jsonOut({ ok: false, error: 'userId wajib' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(userId)) {
      let unlocked = safeParseJson(data[i][5], []);
      if (subject) {
        unlocked = unlocked.filter(s => s !== subject);
      } else {
        unlocked = [];
      }
      sh.getRange(i + 1, 6).setValue(JSON.stringify(unlocked));
      return jsonOut({ ok: true, unlocked: unlocked });
    }
  }
  return jsonOut({ ok: false, error: 'User tidak ditemukan' });
}

function adminDeleteUser_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const userId = body.userId;
  if (!userId) return jsonOut({ ok: false, error: 'userId wajib' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][0]) === String(userId)) {
      sh.deleteRow(i + 1);
      return jsonOut({ ok: true, msg: 'User dihapus' });
    }
  }
  return jsonOut({ ok: false, error: 'User tidak ditemukan' });
}

function adminDeleteUsers_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const ids = Array.isArray(body.userIds) ? body.userIds.map(String) : [];
  if (!ids.length) return jsonOut({ ok: false, error: 'userIds wajib (array)' });
  const set = {};
  ids.forEach(id => { set[id] = true; });
  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  let deleted = 0;
  for (let i = data.length - 1; i >= 1; i--) {
    if (set[String(data[i][0])]) {
      sh.deleteRow(i + 1);
      deleted++;
    }
  }
  return jsonOut({ ok: true, deleted: deleted });
}

function adminUpdateUser_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const userId = body.userId;
  const newName = String(body.name || '').trim();
  if (!userId || newName.length < 2) return jsonOut({ ok: false, error: 'userId & nama (min 2) wajib' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  // cek nama duplikat
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) !== String(userId) && String(data[i][1]).toLowerCase() === newName.toLowerCase()) {
      return jsonOut({ ok: false, error: 'Nama sudah dipakai user lain' });
    }
  }
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(userId)) {
      sh.getRange(i + 1, 2).setValue(newName);
      return jsonOut({ ok: true, msg: 'Nama diperbarui', name: newName });
    }
  }
  return jsonOut({ ok: false, error: 'User tidak ditemukan' });
}

function adminResetPassword_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const userId = body.userId;
  const password = String(body.password || '').trim();
  if (!userId || password.length < 4) return jsonOut({ ok: false, error: 'userId & password (min 4) wajib' });

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(userId)) {
      sh.getRange(i + 1, 3).setValue(hashPass(password));
      return jsonOut({ ok: true, msg: 'Password direset' });
    }
  }
  return jsonOut({ ok: false, error: 'User tidak ditemukan' });
}

/* ========== ADMIN SCORES CRUD ========== */
function listScores_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  const data = sh.getDataRange().getValues();
  const rows = data.slice(1).map(r => ({
    id: r[0],
    userId: r[1],
    name: r[2],
    subject: r[3],
    score: r[4],
    correct: r[5],
    total: r[6],
    created_at: r[7],
    mode: r.length > 8 ? String(r[8] || '') : '',
    time_sec: r.length > 9 ? (Number(r[9]) || 0) : 0
  })).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return jsonOut({ ok: true, scores: rows.slice(0, 300) });
}

function adminDeleteScore_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const id = body.id || body.scoreId;
  if (!id) return jsonOut({ ok: false, error: 'id skor wajib' });

  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][0]) === String(id)) {
      sh.deleteRow(i + 1);
      return jsonOut({ ok: true, msg: 'Skor dihapus' });
    }
  }
  return jsonOut({ ok: false, error: 'Skor tidak ditemukan' });
}

function adminDeleteScores_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
  if (!ids.length) return jsonOut({ ok: false, error: 'ids wajib (array)' });
  const set = {};
  ids.forEach(id => { set[id] = true; });
  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  const data = sh.getDataRange().getValues();
  let deleted = 0;
  for (let i = data.length - 1; i >= 1; i--) {
    if (set[String(data[i][0])]) {
      sh.deleteRow(i + 1);
      deleted++;
    }
  }
  return jsonOut({ ok: true, deleted: deleted });
}

function adminUpdateScore_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const id = body.id || body.scoreId;
  if (!id) return jsonOut({ ok: false, error: 'id skor wajib' });
  const score = body.score != null ? Number(body.score) : null;
  const correct = body.correct != null ? Number(body.correct) : null;
  const total = body.total != null ? Number(body.total) : null;

  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) {
      if (score != null && !isNaN(score)) sh.getRange(i + 1, 5).setValue(score);
      if (correct != null && !isNaN(correct)) sh.getRange(i + 1, 6).setValue(correct);
      if (total != null && !isNaN(total)) sh.getRange(i + 1, 7).setValue(total);
      return jsonOut({ ok: true, msg: 'Skor diperbarui' });
    }
  }
  return jsonOut({ ok: false, error: 'Skor tidak ditemukan' });
}

function adminDeleteHall_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const subject = body.subject;
  const userId = body.userId;
  const ss = getSS();
  const sh = ss.getSheetByName('HallOfFame');
  const data = sh.getDataRange().getValues();
  let deleted = 0;
  for (let i = data.length - 1; i >= 1; i--) {
    const matchSub = !subject || data[i][0] === subject;
    const matchUser = !userId || String(data[i][3]) === String(userId);
    if (matchSub && matchUser) {
      sh.deleteRow(i + 1);
      deleted++;
    }
  }
  return jsonOut({ ok: true, deleted: deleted });
}


/* ========== QUESTION BANK & MODE ========== */
/*
  Modes (Config key: question_mode):
  - client_json   : soal dari file JSON di GitHub Pages (cepat, kunci di client)
  - sheet_full    : soal dari Sheet, kunci ikut dikirim, nilai di client
  - sheet_secure  : soal dari Sheet TANPA kunci, nilai di server (GAS)
  - hybrid        : Latihan = sheet_full/json; Ujian = sheet_secure
*/

function ensureQuestionsSheet_(ss) {
  return ensureSheetHeaders_(ss, 'Questions', ['id', 'subject', 'topic', 'q', 'options_json', 'answer', 'explain', 'active', 'updated_at']);
}

function getQuestionMode_() {
  var ss = getSS();
  var sh = ss.getSheetByName('Config');
  if (!sh) return 'client_json';
  var data = sh.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === 'question_mode') {
      var m = String(data[i][1] || 'client_json').trim();
      if (['client_json', 'sheet_full', 'sheet_secure', 'hybrid'].indexOf(m) >= 0) return m;
      return 'client_json';
    }
  }
  return 'client_json';
}

function setConfigValue_(key, value) {
  var ss = getSS();
  var sh = ss.getSheetByName('Config');
  var data = sh.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === key) {
      sh.getRange(i + 1, 2, i + 1, 3).setValues([[String(value), nowISO()]]);
      return;
    }
  }
  sh.appendRow([key, String(value), nowISO()]);
}

function adminSetQuestionMode_(body) {
  if (typeof checkAdmin_ === 'function') {
    if (!checkAdmin_(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  } else if (typeof requireAdmin_ === 'function') {
    var deny = requireAdmin_(body);
    if (deny) return deny;
  } else {
    return jsonOut({ ok: false, error: 'Admin auth tidak tersedia' });
  }
  var mode = String(body.mode || '').trim();
  if (['client_json', 'sheet_full', 'sheet_secure', 'hybrid'].indexOf(mode) < 0) {
    return jsonOut({ ok: false, error: 'Mode tidak valid' });
  }
  setConfigValue_('question_mode', mode);
  return jsonOut({ ok: true, question_mode: mode });
}

function getQuestions_(body) {
  var subject = String(body.subject || '').trim();
  if (!subject) return jsonOut({ ok: false, error: 'subject wajib' });
  var mode = getQuestionMode_();
  var wantSecure = !!body.secure || body.exam === true || body.exam === 'true';
  // hybrid: secure only when exam flag
  var stripAnswers = (mode === 'sheet_secure') || (mode === 'hybrid' && wantSecure);
  // client_json should not use this endpoint for normal flow, but if called:
  if (mode === 'client_json' && !body.forceSheet) {
    return jsonOut({
      ok: true,
      source: 'client_json',
      question_mode: mode,
      message: 'Gunakan file JSON lokal',
      questions: []
    });
  }

  var ss = getSS();
  ensureQuestionsSheet_(ss);
  var sh = ss.getSheetByName('Questions');
  var data = sh.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]) !== subject) continue;
    if (data[i][7] === false || data[i][7] === 'FALSE' || data[i][7] === 0) continue;
    var opts = safeParseJson(data[i][4], []);
    if (!Array.isArray(opts)) opts = [];
    var item = {
      id: data[i][0],
      topic: String(data[i][2] || ''),
      q: String(data[i][3] || ''),
      options: opts
    };
    if (!stripAnswers) {
      item.answer = Number(data[i][5]);
      if (isNaN(item.answer)) item.answer = 0;
      item.explain = String(data[i][6] || '');
    }
    list.push(item);
  }
  return jsonOut({
    ok: true,
    source: 'sheet',
    question_mode: mode,
    secure: stripAnswers,
    count: list.length,
    questions: list
  });
}

function scoreAnswers_(body) {
  // Server-side scoring for sheet_secure / hybrid exam
  var subject = String(body.subject || '').trim();
  var answers = body.answers; // [{ id, choice }] choice = index
  if (!subject || !Array.isArray(answers)) {
    return jsonOut({ ok: false, error: 'subject & answers wajib' });
  }
  var ss = getSS();
  ensureQuestionsSheet_(ss);
  var sh = ss.getSheetByName('Questions');
  var data = sh.getDataRange().getValues();
  var keyMap = {};
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]) !== subject) continue;
    keyMap[String(data[i][0])] = {
      answer: Number(data[i][5]) || 0,
      explain: String(data[i][6] || ''),
      q: String(data[i][3] || ''),
      options: safeParseJson(data[i][4], []),
      topic: String(data[i][2] || '')
    };
  }
  var details = [];
  var correct = 0;
  for (var j = 0; j < answers.length; j++) {
    var a = answers[j];
    var meta = keyMap[String(a.id)];
    if (!meta) {
      details.push({ id: a.id, ok: false, missing: true });
      continue;
    }
    var ok = Number(a.choice) === meta.answer;
    if (ok) correct++;
    details.push({
      id: a.id,
      ok: ok,
      choice: Number(a.choice),
      answer: meta.answer,
      explain: meta.explain,
      q: meta.q,
      options: meta.options,
      topic: meta.topic
    });
  }
  var total = answers.length;
  var score = total ? Math.round(correct / total * 100) : 0;
  return jsonOut({
    ok: true,
    score: score,
    correct: correct,
    total: total,
    details: details
  });
}

function adminUploadQuestions_(body) {
  if (typeof checkAdmin_ === 'function') {
    if (!checkAdmin_(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  } else if (typeof requireAdmin_ === 'function') {
    var deny = requireAdmin_(body);
    if (deny) return deny;
  } else {
    return jsonOut({ ok: false, error: 'Admin auth tidak tersedia' });
  }
  var subject = String(body.subject || '').trim();
  var questions = body.questions;
  var replace = body.replace !== false; // default replace subject
  if (!subject) return jsonOut({ ok: false, error: 'subject wajib' });
  if (!Array.isArray(questions) || !questions.length) {
    return jsonOut({ ok: false, error: 'questions harus array tidak kosong' });
  }
  var ss = getSS();
  var sh = ensureQuestionsSheet_(ss);
  if (replace) {
    var data = sh.getDataRange().getValues();
    // delete from bottom
    for (var i = data.length - 1; i >= 1; i--) {
      if (String(data[i][1]) === subject) sh.deleteRow(i + 1);
    }
  }
  var added = 0;
  var ts = nowISO();
  for (var k = 0; k < questions.length; k++) {
    var q = questions[k];
    var opts = q.options;
    if (!Array.isArray(opts)) continue;
    var id = q.id != null ? String(q.id) : Utilities.getUuid();
    var topic = String(q.topic || '');
    var text = String(q.q || q.question || '');
    var answer = Number(q.answer);
    if (isNaN(answer)) answer = 0;
    var explain = String(q.explain || '');
    sh.appendRow([id, subject, topic, text, JSON.stringify(opts), answer, explain, true, ts]);
    added++;
  }
  return jsonOut({ ok: true, added: added, subject: subject, replace: replace });
}

function adminCountQuestions_(body) {
  if (typeof checkAdmin_ === 'function') {
    if (!checkAdmin_(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  } else if (typeof requireAdmin_ === 'function') {
    var deny = requireAdmin_(body);
    if (deny) return deny;
  }
  var ss = getSS();
  ensureQuestionsSheet_(ss);
  var sh = ss.getSheetByName('Questions');
  var data = sh.getDataRange().getValues();
  var counts = {};
  for (var i = 1; i < data.length; i++) {
    var sub = String(data[i][1] || '');
    if (!sub) continue;
    counts[sub] = (counts[sub] || 0) + 1;
  }
  return jsonOut({ ok: true, counts: counts, question_mode: getQuestionMode_() });
}

/* ========== ADMIN BULK ADD USERS ========== */
function adminBulkAddUsers_(body) {
  if (!requireAdmin_(body)) return jsonOut({ ok: false, error: 'Unauthorized' });
  const users = body.users;
  if (!Array.isArray(users) || !users.length) {
    return jsonOut({ ok: false, error: 'Kirim array users (minimal 1)' });
  }
  if (users.length > 500) {
    return jsonOut({ ok: false, error: 'Maksimal 500 user per batch' });
  }

  const ss = getSS();
  const sh = ss.getSheetByName('Users');
  const data = sh.getDataRange().getValues();
  const existing = {};
  for (let i = 1; i < data.length; i++) {
    existing[String(data[i][1]).toLowerCase()] = true;
  }

  const added = [];
  const skipped = [];
  const errors = [];

  users.forEach(function (u, idx) {
    try {
      const name = String((u && u.name) || '').trim();
      const password = String((u && (u.password || u.pass)) || '').trim();
      const className = String((u && (u.class_name || u.className || u.kelas)) || '').trim();
      if (name.length < 2) {
        errors.push({ index: idx, name: name, error: 'Nama minimal 2 karakter' });
        return;
      }
      if (password.length < 4) {
        errors.push({ index: idx, name: name, error: 'Password minimal 4 karakter' });
        return;
      }
      if (existing[name.toLowerCase()]) {
        skipped.push({ name: name, reason: 'Sudah terdaftar' });
        return;
      }
      const id = Utilities.getUuid();
      sh.appendRow([id, name, hashPass(password), nowISO(), '', '[]', className]);
      existing[name.toLowerCase()] = true;
      added.push({ id: id, name: name, class_name: className });
    } catch (e) {
      errors.push({ index: idx, error: String(e) });
    }
  });

  return jsonOut({
    ok: true,
    added: added.length,
    skipped: skipped.length,
    errors: errors.length,
    details: { added: added, skipped: skipped, errors: errors }
  });
}


/* ========== PROGRESS (ISTIRAHAT) CLOUD ========== */
function saveProgress_(body) {
  const userId = String(body.userId || '');
  const subjectId = String(body.subjectId || '');
  if (!userId || !subjectId) return jsonOut({ ok: false, error: 'userId & subjectId wajib' });
  if (String(userId).indexOf('local-') === 0) return jsonOut({ ok: true, skipped: true });

  const ss = getSS();
  const sh = ss.getSheetByName('Progress');
  const data = sh.getDataRange().getValues();
  let payload = body.payload;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch (e) { payload = body.payload; }
  }
  if (!payload || typeof payload !== 'object') return jsonOut({ ok: false, error: 'payload wajib' });

  // Compact: strip long explain if huge
  try {
    let raw = JSON.stringify(payload);
    if (raw.length > 45000 && payload.set) {
      payload = JSON.parse(raw);
      payload.set = (payload.set || []).map(function(q) {
        return {
          id: q.id, q: q.q, options: q.options, answer: q.answer,
          topic: q.topic, explain: (q.explain || '').slice(0, 120)
        };
      });
      raw = JSON.stringify(payload);
    }
    if (raw.length > 49000) {
      return jsonOut({ ok: false, error: 'Progres terlalu besar untuk disimpan di cloud' });
    }
  } catch (e) {}

  const subjectName = body.subjectName || (payload.subjectName || '');
  const label = body.label || (payload.label || '');
  const pos = body.pos != null ? body.pos : (payload.pos != null ? payload.pos : 0);
  const answered = body.answeredCount != null ? body.answeredCount : (payload.answeredCount != null ? payload.answeredCount : 0);
  const savedAt = nowISO();
  const payloadStr = JSON.stringify(payload);

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === userId && String(data[i][1]) === subjectId) {
      sh.getRange(i + 1, 1, i + 1, 8).setValues([[
        userId, subjectId, subjectName, label, pos, answered, payloadStr, savedAt
      ]]);
      return jsonOut({ ok: true, updated: true, savedAt: savedAt });
    }
  }
  sh.appendRow([userId, subjectId, subjectName, label, pos, answered, payloadStr, savedAt]);
  return jsonOut({ ok: true, created: true, savedAt: savedAt });
}

function getProgress_(body) {
  const userId = String(body.userId || '');
  if (!userId) return jsonOut({ ok: false, error: 'userId wajib' });
  const subjectId = body.subjectId ? String(body.subjectId) : '';
  const ss = getSS();
  const sh = ss.getSheetByName('Progress');
  if (!sh) return jsonOut({ ok: true, items: [] });
  const data = sh.getDataRange().getValues();
  const items = [];
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) !== userId) continue;
    if (subjectId && String(data[i][1]) !== subjectId) continue;
    let payload = null;
    try { payload = JSON.parse(String(data[i][6] || '{}')); } catch (e) { payload = null; }
    items.push({
      userId: String(data[i][0]),
      subjectId: String(data[i][1]),
      subjectName: String(data[i][2] || ''),
      label: String(data[i][3] || ''),
      pos: Number(data[i][4]) || 0,
      answeredCount: Number(data[i][5]) || 0,
      payload: payload,
      savedAt: data[i][7] ? String(data[i][7]) : ''
    });
  }
  return jsonOut({ ok: true, items: items });
}

function clearProgressCloud_(body) {
  const userId = String(body.userId || '');
  const subjectId = String(body.subjectId || '');
  if (!userId || !subjectId) return jsonOut({ ok: false, error: 'userId & subjectId wajib' });
  const ss = getSS();
  const sh = ss.getSheetByName('Progress');
  if (!sh) return jsonOut({ ok: true });
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][0]) === userId && String(data[i][1]) === subjectId) {
      sh.deleteRow(i + 1);
      return jsonOut({ ok: true, deleted: true });
    }
  }
  return jsonOut({ ok: true, deleted: false });
}


/* ========== Question Requests ========== */
function submitQuestionRequest_(body) {
  const ss = getSS();
  ensureSheetHeaders_(ss, 'QuestionRequests', ['id', 'user_id', 'name', 'kelas', 'semester', 'mapel', 'note', 'wa', 'status', 'created_at']);
  ensureSheetHeaders_(ss, 'Visits', ['date', 'count', 'updated_at']);
  const sh = ss.getSheetByName('QuestionRequests');
  const id = Utilities.getUuid();
  const ts = nowISO();
  const name = String(body.name || '').trim();
  const kelas = String(body.kelas || '').trim();
  const semester = String(body.semester || '').trim();
  const mapel = String(body.mapel || '').trim();
  const note = String(body.note || '').trim();
  const wa = String(body.wa || '').trim();
  const userId = body.userId || '';
  if (!name || !kelas || !mapel) return jsonOut({ ok: false, error: 'Data permintaan tidak lengkap' });
  sh.appendRow([id, userId, name, kelas, semester, mapel, note, wa, 'open', ts]);
  return jsonOut({ ok: true, id: id });
}

function listQuestionRequests_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const ss = getSS();
  ensureSheetHeaders_(ss, 'QuestionRequests', ['id', 'user_id', 'name', 'kelas', 'semester', 'mapel', 'note', 'wa', 'status', 'created_at']);
  ensureSheetHeaders_(ss, 'Visits', ['date', 'count', 'updated_at']);
  const sh = ss.getSheetByName('QuestionRequests');
  const data = sh.getDataRange().getValues();
  const rows = data.slice(1).map(r => ({
    id: r[0],
    userId: r[1],
    name: r[2],
    kelas: r[3],
    semester: r[4],
    mapel: r[5],
    note: r[6],
    wa: r[7],
    status: r[8],
    created_at: r[9]
  })).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return jsonOut({ ok: true, requests: rows.slice(0, 200) });
}

function markQuestionRequestDone_(body) {
  const deny = requireAdmin_(body);
  if (deny) return deny;
  const id = body.id;
  if (!id) return jsonOut({ ok: false, error: 'id wajib' });
  const ss = getSS();
  const sh = ss.getSheetByName('QuestionRequests');
  if (!sh) return jsonOut({ ok: false, error: 'Sheet tidak ada' });
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) {
      sh.getRange(i + 1, 9).setValue('done');
      if (body.wa) sh.getRange(i + 1, 8).setValue(String(body.wa));
      return jsonOut({ ok: true });
    }
  }
  return jsonOut({ ok: false, error: 'Permintaan tidak ditemukan' });
}


/* ========== Visit counter (near real-time) ========== */
function visitTodayKey_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd');
}
function visitYesterdayKey_() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd');
}
function summarizeVisits_(sh) {
  const data = sh.getDataRange().getValues();
  const today = visitTodayKey_();
  const yday = visitYesterdayKey_();
  let todayCount = 0, yesterday = 0, total = 0;
  for (let i = 1; i < data.length; i++) {
    const d = String(data[i][0] || '').trim();
    // normalize possible Date objects from Sheets
    let key = d;
    if (data[i][0] instanceof Date) {
      key = Utilities.formatDate(data[i][0], Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd');
    }
    const c = Number(data[i][1]) || 0;
    total += c;
    if (key === today) todayCount = c;
    if (key === yday) yesterday = c;
  }
  return { today: todayCount, yesterday: yesterday, total: total, date: today };
}
function recordVisit_(body) {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(5000); } catch (e) {}
  try {
    const ss = getSS();
    ensureSheetHeaders_(ss, 'Visits', ['date', 'count', 'updated_at']);
    const sh = ss.getSheetByName('Visits');
    const today = visitTodayKey_();
    const data = sh.getDataRange().getValues();
    let foundRow = -1;
    for (let i = 1; i < data.length; i++) {
      let key = String(data[i][0] || '').trim();
      if (data[i][0] instanceof Date) {
        key = Utilities.formatDate(data[i][0], Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd');
      }
      if (key === today) { foundRow = i + 1; break; }
    }
    if (foundRow > 0) {
      const prev = Number(sh.getRange(foundRow, 2).getValue()) || 0;
      sh.getRange(foundRow, 2).setValue(prev + 1);
      sh.getRange(foundRow, 3).setValue(nowISO());
    } else {
      sh.appendRow([today, 1, nowISO()]);
    }
    const summary = summarizeVisits_(sh);
    try {
      CacheService.getScriptCache().put('visit_stats', JSON.stringify(summary), 60);
    } catch (e) {}
    return jsonOut({ ok: true, today: summary.today, yesterday: summary.yesterday, total: summary.total, date: summary.date });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
function getVisitStats_(body) {
  try {
    const cached = CacheService.getScriptCache().get('visit_stats');
    if (cached) {
      const o = JSON.parse(cached);
      if (o && o.date === visitTodayKey_()) {
        return jsonOut({ ok: true, today: o.today || 0, yesterday: o.yesterday || 0, total: o.total || 0, cached: true });
      }
    }
  } catch (e) {}
  const ss = getSS();
  ensureSheetHeaders_(ss, 'Visits', ['date', 'count', 'updated_at']);
  const sh = ss.getSheetByName('Visits');
  const summary = summarizeVisits_(sh);
  try {
    CacheService.getScriptCache().put('visit_stats', JSON.stringify(summary), 60);
  } catch (e) {}
  return jsonOut({ ok: true, today: summary.today, yesterday: summary.yesterday, total: summary.total, cached: false });
}


function getSubjectStats_(body) {
  const ss = getSS();
  const sh = ss.getSheetByName('Scores');
  if (!sh) return jsonOut({ ok: true, plays: {} });
  const data = sh.getDataRange().getValues();
  const plays = {};
  for (let i = 1; i < data.length; i++) {
    const sub = String(data[i][3] || '');
    if (!sub) continue;
    plays[sub] = (plays[sub] || 0) + 1;
  }
  return jsonOut({ ok: true, plays: plays });
}
