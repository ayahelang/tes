/* Petualangan Pintar v2.2 - Mode Hati-hati + Selebrasi + Score fix */
let bank = [], set = [], pos = 0, last = [], soundOn = true;
let currentUser = null;
let currentSubject = null;
let paidSubjects = [];
let paymentInfo = CONFIG.PAYMENT_INFO_FALLBACK;
let adminToken = null;
let adminUsersCache = [];
const cselectInstances = {};
const ADMIN_WA = (typeof CONFIG !== "undefined" && CONFIG.ADMIN_WA) ? CONFIG.ADMIN_WA : "6285158822803";

let audio;

/* Mode Hati-hati & Selebrasi & Timer / Non-stop (persist di localStorage) */
let carefulMode = localStorage.getItem("pp_careful") === "1";
let celebrateMode = localStorage.getItem("pp_celebrate") !== "0"; // default ON
/** quizSpeedMode: "" | "timer" | "nonstop" — saling eksklusif */
let quizSpeedMode = (function () {
  const v = localStorage.getItem("pp_speed_mode");
  if (v === "timer" || v === "nonstop") return v;
  // migrasi dari flag lama
  if (localStorage.getItem("pp_timer") === "1") return "timer";
  return "";
})();
function isTimerLike() { return quizSpeedMode === "timer" || quizSpeedMode === "nonstop"; }
function isNonstop() { return quizSpeedMode === "nonstop"; }
let pendingAnswer = null;      // index jawaban yang sedang di-countdown
let countdownTimer = null;
let countdownLeft = 0;
let lastTappedIndex = null;    // untuk deteksi double-tap jawaban yang sama
let qAnswered = false;         // sudah jawab / lewat di soal aktif (timer/keyboard)
let qTimerInterval = null;
let qTimerLeft = 0;
let qTimerTotal = 0;
let qStartedAt = 0;            // performance.now() saat soal ditampilkan
let sessionTimeParts = [];     // detik per soal dalam sesi aktif
let sessionModeUsed = "";      // mode kecepatan yang dipakai di sesi ini

const $ = id => document.getElementById(id);

function sortValueForKey(row, key) {
  if (key === "score" || key === "time_sec") return Number(row[key]) || 0;
  if (key === "ratio") return (Number(row.total) || 0) ? (Number(row.correct) || 0) / (Number(row.total) || 1) : 0;
  if (key === "created_at" || key === "last_login") return row[key] ? new Date(row[key]).getTime() : 0;
  if (key === "unlocked") return (row.unlocked_paid && row.unlocked_paid.length) || 0;
  return String(row[key] || row.class_name || "").toLowerCase();
}

function sortRowsGeneric(rows, keyOrKeys, dir) {
  let keys;
  if (Array.isArray(keyOrKeys)) keys = keyOrKeys.filter(k => k && k.key);
  else if (keyOrKeys) keys = [{ key: keyOrKeys, dir: dir || "asc" }];
  else keys = [];
  if (!keys.length) return (rows || []).slice();
  return (rows || []).slice().sort((a, b) => {
    for (const { key, dir: d0 } of keys) {
      const d = d0 === "asc" ? 1 : -1;
      const va = sortValueForKey(a, key);
      const vb = sortValueForKey(b, key);
      if (va < vb) return -1 * d;
      if (va > vb) return 1 * d;
    }
    return 0;
  });
}

function defaultSortDir(key) {
  return (key === "name" || key === "subject" || key === "class_name" || key === "mode") ? "asc" : "desc";
}

function applySortHeaderUI(table, st) {
  table.querySelectorAll("th.sortable").forEach(h => {
    h.classList.remove("asc", "desc", "sort-primary", "sort-secondary");
    const ind = h.querySelector(".sort-ind");
    if (ind) ind.textContent = "";
  });
  if (st.key) {
    const th1 = table.querySelector('th.sortable[data-sort="' + st.key + '"]');
    if (th1) {
      th1.classList.add(st.dir, "sort-primary");
      const ind = th1.querySelector(".sort-ind");
      if (ind) ind.textContent = st.dir === "asc" ? " ▲" : " ▼";
    }
  }
  if (st.key2 && st.key2 !== st.key) {
    const th2 = table.querySelector('th.sortable[data-sort="' + st.key2 + '"]');
    if (th2) {
      th2.classList.add(st.dir2 || "asc", "sort-secondary");
      const ind = th2.querySelector(".sort-ind");
      if (ind) ind.textContent = (st.dir2 === "asc" ? " ▲" : " ▼") + "₂";
    }
  }
}

function bindSimpleTableSort(tableId, cacheKey, rerender) {
  const table = $(tableId);
  if (!table || table._sortBound) return;
  table._sortBound = true;
  table.querySelectorAll("th.sortable").forEach(th => {
    th.title = (th.title || th.textContent.trim()) + " — klik: sort utama · Ctrl+klik: sort kedua";
    th.addEventListener("click", (e) => {
      const key = th.dataset.sort;
      if (!key) return;
      const st = table._st || { key: "", dir: "asc", key2: "", dir2: "asc" };
      const multi = !!(e.ctrlKey || e.metaKey);
      if (multi && st.key && key !== st.key) {
        if (st.key2 === key) st.dir2 = st.dir2 === "asc" ? "desc" : "asc";
        else { st.key2 = key; st.dir2 = defaultSortDir(key); }
      } else if (multi && key === st.key) {
        st.dir = st.dir === "asc" ? "desc" : "asc";
      } else {
        if (st.key === key) st.dir = st.dir === "asc" ? "desc" : "asc";
        else { st.key = key; st.dir = defaultSortDir(key); }
        st.key2 = "";
        st.dir2 = "asc";
      }
      table._st = st;
      applySortHeaderUI(table, st);
      const keys = [];
      if (st.key) keys.push({ key: st.key, dir: st.dir });
      if (st.key2 && st.key2 !== st.key) keys.push({ key: st.key2, dir: st.dir2 || "asc" });
      window[cacheKey] = sortRowsGeneric(window[cacheKey] || [], keys);
      rerender(window[cacheKey]);
    });
  });
}


function bindShiftCheckboxes(tableId) {
  const tbody = document.querySelector("#" + tableId + " tbody");
  if (!tbody) return;
  if (tbody._shiftBound) return;
  tbody._shiftBound = true;
  tbody._lastCheckIdx = null;
  // mousedown: remember anchor before browser toggles checkbox on click
  tbody.addEventListener("mousedown", (e) => {
    const cb = e.target.closest("input.row-check");
    if (!cb) return;
    tbody._shiftKeyDown = !!e.shiftKey;
  });
  tbody.addEventListener("click", (e) => {
    const cb = e.target.closest("input.row-check");
    if (!cb) return;
    const boxes = [...tbody.querySelectorAll("input.row-check")];
    const idx = boxes.indexOf(cb);
    if (idx < 0) return;
    const shift = e.shiftKey || tbody._shiftKeyDown;
    if (shift && tbody._lastCheckIdx != null && tbody._lastCheckIdx !== idx) {
      const [a, b] = idx > tbody._lastCheckIdx ? [tbody._lastCheckIdx, idx] : [idx, tbody._lastCheckIdx];
      const state = cb.checked;
      for (let i = a; i <= b; i++) boxes[i].checked = state;
      boxes[a].dispatchEvent(new Event("change", { bubbles: true }));
    }
    tbody._lastCheckIdx = idx;
    tbody._shiftKeyDown = false;
  });
}
function fmtDateTimeFull(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", { day:"2-digit", month:"numeric", year:"numeric", hour:"2-digit", minute:"2-digit", second:"2-digit" });
}


/* ========== Statistik kunjungan ========== */
let visitStats = { today: 0, yesterday: 0, total: 0 };
async function recordVisitOnce() {
  try {
    if (sessionStorage.getItem("pp_visit_recorded") === "1") {
      await refreshVisitStats();
      return;
    }
    const res = await api("recordVisit", { page: "home", app: "sd" });
    if (res && res.ok) {
      sessionStorage.setItem("pp_visit_recorded", "1");
      visitStats.today = Number(res.today) || 0;
      visitStats.yesterday = Number(res.yesterday) || 0;
      visitStats.total = Number(res.total) || 0;
      updateVisitsLabel();
    } else {
      await refreshVisitStats();
    }
  } catch (e) {
    try { await refreshVisitStats(); } catch (e2) {}
  }
}
async function refreshVisitStats() {
  try {
    const res = await api("getVisitStats", {});
    if (res && res.ok) {
      visitStats.today = Number(res.today) || 0;
      visitStats.yesterday = Number(res.yesterday) || 0;
      visitStats.total = Number(res.total) || 0;
      updateVisitsLabel();
    }
  } catch (e) {}
}
function updateVisitsLabel() {
  const lab = $("visitsLabel");
  if (!lab) return;
  const tot = Number(visitStats.total) || 0;
  const d = Number(visitStats.today) || 0;
  const y = Number(visitStats.yesterday) || 0;
  lab.textContent = "Total " + tot + " · Hari ini " + d + " · Kemarin " + y;
  lab.title = "Klik untuk refresh statistik kunjungan";
}


async function api(action, body = {}) {
  if (!CONFIG.GAS_URL || CONFIG.GAS_URL.includes("YOUR_DEPLOYMENT")) {
    return { ok: false, offline: true, error: "Layanan sementara belum siap. Coba lagi nanti." };
  }
  try {
    const res = await fetch(CONFIG.GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, ...body })
    });
    return await res.json();
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

function page(id) {
  document.querySelectorAll(".screen").forEach(x => x.classList.remove("active"));
  $(id).classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
  // Tombol beranda di header (dekat speaker) — sembunyikan di auth/home
  const hh = $("btnHeaderHome");
  if (hh) {
    const hide = (id === "auth" || id === "home" || !currentUser);
    hh.hidden = hide;
  }
}


function showLoading(msg) {
  const el = $("loadingOverlay");
  if (!el) return;
  $("loadingText").textContent = msg || "Mohon tunggu sebentar...";
  el.hidden = false;
  el.classList.add("show");
}
function hideLoading() {
  const el = $("loadingOverlay");
  if (!el) return;
  el.classList.remove("show");
  el.hidden = true;
}

function mix(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}


/* ========== Custom searchable select ========== */
function initCSelect(elOrId, { options = [], value = '', placeholder = 'Pilih...', onChange = null, allowCustom = false } = {}) {
  const root = typeof elOrId === 'string' ? $(elOrId) : elOrId;
  if (!root) return null;
  const id = root.id || ('cs_' + Math.random().toString(36).slice(2, 8));
  root.id = id;
  root.classList.add('cselect');
  const ph = placeholder || root.dataset.placeholder || 'Pilih...';
  root.innerHTML = `
    <button type="button" class="cselect-trigger" aria-haspopup="listbox">
      <span class="cs-label placeholder">${ph}</span>
      <span class="cs-arrow">▾</span>
    </button>
    <div class="cselect-panel">
      <input type="search" class="cselect-search" placeholder="${allowCustom ? 'Cari atau ketik baru...' : 'Cari...'}" autocomplete="off">
      <div class="cselect-options"></div>
    </div>`;
  const trigger = root.querySelector('.cselect-trigger');
  const labelEl = root.querySelector('.cs-label');
  const search = root.querySelector('.cselect-search');
  const optsBox = root.querySelector('.cselect-options');
  const state = { options: options.slice(), value: value || '', onChange, allowCustom: !!allowCustom };

  function renderOptions(filter = '') {
    const q = filter.trim().toLowerCase();
    const list = state.options.filter(o => !q || String(o.label).toLowerCase().includes(q) || String(o.value).toLowerCase().includes(q));
    let html = '';
    if (state.allowCustom && filter.trim()) {
      const exact = state.options.some(o => String(o.value).toLowerCase() === filter.trim().toLowerCase() || String(o.label).toLowerCase() === filter.trim().toLowerCase());
      if (!exact) {
        html += `<button type="button" class="cselect-option cselect-custom" data-custom="1" data-v="${filter.trim().replace(/"/g,'&quot;')}">➕ Pakai “${filter.trim().replace(/</g,'&lt;')}”</button>`;
      }
    }
    if (!list.length && !html) {
      optsBox.innerHTML = state.allowCustom
        ? `<div class="cselect-empty">Ketik nama baru lalu pilih “Pakai …”</div>`
        : `<div class="cselect-empty">Tidak ada hasil</div>`;
      return;
    }
    html += list.map(o => {
      const sel = String(o.value) === String(state.value) ? 'selected' : '';
      return `<button type="button" class="cselect-option ${sel}" data-v="${String(o.value).replace(/"/g,'&quot;')}">${o.label}</button>`;
    }).join('');
    optsBox.innerHTML = html;
    optsBox.querySelectorAll('.cselect-option').forEach(btn => {
      btn.onclick = () => { setValue(btn.dataset.v); close(); };
    });
  }
  function setValue(v, silent = false) {
    state.value = v == null ? '' : String(v);
    const found = state.options.find(o => String(o.value) === String(state.value));
    if (found) {
      labelEl.textContent = found.label;
      labelEl.classList.remove('placeholder');
    } else if (state.value && state.allowCustom) {
      labelEl.textContent = state.value;
      labelEl.classList.remove('placeholder');
    } else {
      labelEl.textContent = ph;
      labelEl.classList.add('placeholder');
    }
    if (!silent && state.onChange) state.onChange(state.value, found || null);
  }
  function setOptions(opts, keepValue = true) {
    state.options = opts.slice();
    if (!keepValue || (!state.allowCustom && !state.options.some(o => String(o.value) === String(state.value)))) state.value = '';
    setValue(state.value, true);
    renderOptions(search.value);
  }
  function open() {
    document.querySelectorAll('.cselect.open').forEach(el => { if (el !== root) el.classList.remove('open'); });
    root.classList.add('open');
    // Naikkan z-index parent collapse agar dropdown tidak terpotong
    const sec = root.closest('.collapsible-section');
    if (sec) sec.classList.add('cselect-host-open');
    search.value = '';
    renderOptions();
    setTimeout(() => search.focus(), 30);
  }
  function close() {
    root.classList.remove('open');
    const sec = root.closest('.collapsible-section');
    if (sec && !sec.querySelector('.cselect.open')) sec.classList.remove('cselect-host-open');
  }
  trigger.onclick = (e) => { e.preventDefault(); e.stopPropagation(); root.classList.contains('open') ? close() : open(); };
  search.oninput = () => renderOptions(search.value);
  search.onclick = (e) => e.stopPropagation();
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && state.allowCustom && search.value.trim()) {
      e.preventDefault();
      setValue(search.value.trim());
      close();
    }
  };
  if (!window.__cselectDocBound) {
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.cselect')) {
        document.querySelectorAll('.cselect.open').forEach(el => el.classList.remove('open'));
        document.querySelectorAll('.cselect-host-open').forEach(el => el.classList.remove('cselect-host-open'));
      }
    });
    window.__cselectDocBound = true;
  }
  setValue(state.value, true);
  renderOptions();
  const api = {
    getValue: () => state.value,
    setValue,
    setOptions,
    getOptions: () => state.options.slice(),
    setAllowCustom: (v) => {
      state.allowCustom = !!v;
      if (search) search.placeholder = state.allowCustom ? 'Cari atau ketik baru...' : 'Cari...';
    },
    el: root
  };
  cselectInstances[id] = api;
  return api;
}
function getCSelect(id) { return cselectInstances[id] || null; }

function refreshUnlockSelects() {
  const userOpts = (adminUsersCache || []).map(u => ({ value: u.id, label: u.name }));
  const subOpts = (CONFIG.SUBJECTS || []).map(s => ({ value: s.id, label: s.name }));
  let us = getCSelect('unlockUserSelect');
  if (us) us.setOptions(userOpts); else us = initCSelect('unlockUserSelect', { options: userOpts, placeholder: 'Pilih user...' });
  let ss = getCSelect('unlockSubjectSelect');
  if (ss) ss.setOptions(subOpts); else initCSelect('unlockSubjectSelect', { options: subOpts, placeholder: 'Pilih mapel...' });
}

function setupRequestSelects() {
  const classOpts = [
    { value: 'SD Kelas 1', label: 'SD · Kelas 1' },
    { value: 'SD Kelas 2', label: 'SD · Kelas 2' },
    { value: 'SD Kelas 3', label: 'SD · Kelas 3' },
    { value: 'SD Kelas 4', label: 'SD · Kelas 4' },
    { value: 'SD Kelas 5', label: 'SD · Kelas 5' },
    { value: 'SD Kelas 6', label: 'SD · Kelas 6' },
    { value: 'SMP Kelas 1', label: 'SMP · Kelas 1 (VII)' },
    { value: 'SMP Kelas 2', label: 'SMP · Kelas 2 (VIII)' },
    { value: 'SMP Kelas 3', label: 'SMP · Kelas 3 (IX)' },
    { value: 'Lainnya', label: 'Lainnya / campur' }
  ];
  const semOpts = [
    { value: 'Semester 1 (Ganjil)', label: 'Semester 1 (Ganjil)' },
    { value: 'Semester 2 (Genap)', label: 'Semester 2 (Genap)' }
  ];
  const subOpts = (CONFIG.SUBJECTS || []).map(s => ({ value: s.name, label: (s.emoji ? s.emoji + ' ' : '') + s.name }));
  let rc = getCSelect('reqClassSelect');
  if (rc) rc.setOptions(classOpts); else initCSelect('reqClassSelect', { options: classOpts, placeholder: 'Pilih atau ketik kelas...', allowCustom: true });
  let rsem = getCSelect('reqSemesterSelect');
  if (rsem) rsem.setOptions(semOpts); else initCSelect('reqSemesterSelect', { options: semOpts, placeholder: 'Pilih semester...' });
  let rs = getCSelect('reqSubjectSelect');
  if (rs) rs.setOptions(subOpts); else initCSelect('reqSubjectSelect', { options: subOpts, placeholder: 'Pilih atau ketik mapel baru...', allowCustom: true });
  // re-apply allowCustom if already inited
  [rc || getCSelect('reqClassSelect'), rs || getCSelect('reqSubjectSelect')].forEach(cs => {
    if (cs && cs.setAllowCustom) cs.setAllowCustom(true);
  });
}

function openRequestSoal() {
  setupRequestSelects();
  page('requestSoal');
}

function sendRequestWA() {
  const cls = getCSelect('reqClassSelect');
  const sub = getCSelect('reqSubjectSelect');
  const sem = getCSelect('reqSemesterSelect');
  const kelas = cls ? cls.getValue() : '';
  const mapel = sub ? sub.getValue() : '';
  const semester = sem ? sem.getValue() : '';
  const note = ($('reqNote') && $('reqNote').value || '').trim();
  const waUser = ($('reqWa') && $('reqWa').value || '').trim();
  if (!kelas) { alert('Pilih atau ketik kelas dulu ya.'); return; }
  if (!semester) { alert('Pilih semester dulu ya.'); return; }
  if (!mapel) { alert('Pilih atau ketik mata pelajaran dulu ya.'); return; }
  const nama = (currentUser && currentUser.name) || 'Pengguna';
  const userId = (currentUser && currentUser.id) || '';
  // Simpan ke Google Sheet (seamless; gagal pun WA tetap dibuka)
  api("submitQuestionRequest", {
    userId, name: nama, kelas, semester, mapel, note, wa: waUser
  }).then(r => {
    if (r && r.ok) {
      try { localStorage.setItem("pp_last_req_wa", waUser || ""); } catch (e) {}
    }
  }).catch(() => {});

  let text = `Assalamu'alaikum Admin Petualangan Pintar (Teddy Mulyana),%0A%0A` +
    `Saya ingin mengajukan *pembuatan soal baru*.%0A%0A` +
    `*Nama:* ${encodeURIComponent(nama)}%0A` +
    `*Kelas:* ${encodeURIComponent(kelas)}%0A` +
    `*Semester:* ${encodeURIComponent(semester)}%0A` +
    `*Mapel:* ${encodeURIComponent(mapel)}%0A`;
  if (waUser) text += `*WA saya:* ${encodeURIComponent(waUser)}%0A`;
  if (note) text += `*Catatan / kisi-kisi:* ${encodeURIComponent(note)}%0A`;
  text += `%0ASaya akan lampirkan *kisi-kisi soal* dan *screenshot donasi pengembangan (min. Rp 5.000)*.%0A` +
    `Mohon dibuatkan ya. Terima kasih.`;
  const url = `https://wa.me/${ADMIN_WA}?text=${text}`;
  window.open(url, '_blank');
}


function showAuth(mode = "login") {
  $("authTitle").textContent = mode === "login" ? "Masuk" : "Daftar Baru";
  $("authBtn").textContent = mode === "login" ? "Masuk" : "Daftar";
  $("authSwitch").innerHTML = mode === "login"
    ? `Belum punya akun? <a href="#" id="toRegister">Daftar di sini</a>`
    : `Sudah punya akun? <a href="#" id="toLogin">Masuk di sini</a>`;
  $("authError").textContent = "";
  $("authName").value = localStorage.getItem("pp_last_name") || "";
  // Pastikan password kosong (hindari kesan "sudah terisi" dari placeholder/autofill)
  const passEl = $("authPass");
  if (passEl) {
    passEl.value = "";
    passEl.setAttribute("autocomplete", "new-password");
    // Trik anti-autofill browser: readonly sebentar lalu lepas
    passEl.setAttribute("readonly", "readonly");
    setTimeout(() => { passEl.removeAttribute("readonly"); passEl.value = ""; }, 50);
  }
  page("auth");
  $("toRegister") && ($("toRegister").onclick = e => { e.preventDefault(); showAuth("register"); });
  $("toLogin") && ($("toLogin").onclick = e => { e.preventDefault(); showAuth("login"); });
  $("authBtn").onclick = () => doAuth(mode);

  // Chip akun terakhir di HP ini (teman bergantian)
  let box = document.getElementById("recentAccounts");
  if (!box) {
    box = document.createElement("div");
    box.id = "recentAccounts";
    box.className = "recent-accounts";
    const card = document.querySelector(".auth-card");
    if (card) card.insertBefore(box, $("authSwitch"));
  }
  try {
    const rec = JSON.parse(localStorage.getItem("pp_recent_accounts") || "[]");
    if (rec.length && mode === "login") {
      box.innerHTML = `<small>Akun di perangkat ini:</small><div class="chips">` +
        rec.map(r => `<button type="button" class="chip" data-n="${r.name.replace(/"/g,"")}">${r.name}</button>`).join("") +
        `</div>`;
      box.querySelectorAll(".chip").forEach(c => {
        c.onclick = () => { $("authName").value = c.dataset.n; $("authPass").focus(); };
      });
      box.style.display = "block";
    } else {
      box.innerHTML = "";
      box.style.display = "none";
    }
  } catch (e) { box.innerHTML = ""; }
}

async function doAuth(mode) {
  const name = $("authName").value.trim();
  const password = $("authPass").value.trim();
  $("authError").textContent = "";
  if (name.length < 2) { $("authError").textContent = "Nama minimal 2 karakter"; return; }
  if (password.length < 4) { $("authError").textContent = "Password minimal 4 karakter"; return; }

  $("authBtn").disabled = true;
  $("authBtn").textContent = "Memproses...";

  const action = mode === "login" ? "login" : "register";
  const res = await api(action, { name, password });

  $("authBtn").disabled = false;
  $("authBtn").textContent = mode === "login" ? "Masuk" : "Daftar";

  if (res.offline) {
    currentUser = {
      id: "local-" + name.toLowerCase().replace(/\s+/g, "-"),
      name,
      unlocked_paid: JSON.parse(localStorage.getItem("pp_unlocked_" + name) || "[]")
    };
    localStorage.setItem("pp_last_name", name);
    localStorage.setItem("pp_user", JSON.stringify(currentUser));
    try {
      let rec = JSON.parse(localStorage.getItem("pp_recent_accounts") || "[]");
      rec = rec.filter(x => x.name.toLowerCase() !== name.toLowerCase());
      rec.unshift({ name });
      localStorage.setItem("pp_recent_accounts", JSON.stringify(rec.slice(0, 8)));
    } catch (e) {}
    enterApp();
    return;
  }

  if (!res.ok) {
    $("authError").textContent = res.error || "Gagal";
    return;
  }

  currentUser = res.user;
  localStorage.setItem("pp_last_name", name);
  localStorage.setItem("pp_user", JSON.stringify(currentUser));
  // Simpan daftar akun terakhir di HP ini (untuk teman bergantian)
  try {
    let rec = JSON.parse(localStorage.getItem("pp_recent_accounts") || "[]");
    rec = rec.filter(x => x.name.toLowerCase() !== name.toLowerCase());
    rec.unshift({ name });
    localStorage.setItem("pp_recent_accounts", JSON.stringify(rec.slice(0, 8)));
  } catch (e) {}
  enterApp();
}


function openProfileModal() {
  if (!currentUser) return;
  const modal = $("profileModal");
  if (!modal) return;
  if ($("profileName")) $("profileName").value = currentUser.name || "";
  if ($("profileCurrentPass")) $("profileCurrentPass").value = "";
  if ($("profileNewPass")) $("profileNewPass").value = "";
  if ($("profileMsg")) {
    $("profileMsg").textContent = "";
    $("profileMsg").style.color = "";
  }
  modal.classList.add("show");
}

function closeProfileModal() {
  const modal = $("profileModal");
  if (modal) modal.classList.remove("show");
}

async function saveProfile() {
  if (!currentUser) return;
  const name = (($("profileName") && $("profileName").value) || "").trim();
  const currentPassword = (($("profileCurrentPass") && $("profileCurrentPass").value) || "").trim();
  const newPassword = (($("profileNewPass") && $("profileNewPass").value) || "").trim();
  const msg = $("profileMsg");
  if (msg) { msg.textContent = ""; msg.style.color = ""; }

  if (!currentPassword) {
    if (msg) msg.textContent = "Password saat ini wajib diisi";
    return;
  }
  if (name.length < 2) {
    if (msg) msg.textContent = "Nama minimal 2 karakter";
    return;
  }
  if (newPassword && newPassword.length < 4) {
    if (msg) msg.textContent = "Password baru minimal 4 karakter";
    return;
  }
  const nameChanged = name !== (currentUser.name || "");
  if (!nameChanged && !newPassword) {
    if (msg) msg.textContent = "Tidak ada perubahan";
    return;
  }

  // Offline / local user: update local saja
  if (String(currentUser.id || "").startsWith("local-")) {
    currentUser.name = name;
    try {
      localStorage.setItem("pp_user", JSON.stringify(currentUser));
      localStorage.setItem("pp_last_name", name);
      if (newPassword) localStorage.setItem("pp_local_pass_" + currentUser.id, newPassword);
    } catch (e) {}
    if ($("userName")) $("userName").textContent = name;
    if ($("brandName")) $("brandName").textContent = name;
    if (msg) { msg.style.color = "#176b55"; msg.textContent = "✅ Profil disimpan (mode lokal)"; }
    setTimeout(closeProfileModal, 700);
    return;
  }

  if (msg) msg.textContent = "Menyimpan...";
  const res = await api("updateProfile", {
    userId: currentUser.id,
    name: nameChanged ? name : "",
    currentPassword,
    newPassword: newPassword || ""
  });
  if (!res || !res.ok) {
    if (msg) msg.textContent = (res && res.error) || "Gagal menyimpan profil";
    return;
  }
  if (res.user) {
    currentUser.name = res.user.name || name;
    if (Array.isArray(res.user.unlocked_paid)) currentUser.unlocked_paid = res.user.unlocked_paid;
  } else {
    currentUser.name = name;
  }
  try {
    localStorage.setItem("pp_user", JSON.stringify(currentUser));
    localStorage.setItem("pp_last_name", currentUser.name);
  } catch (e) {}
  if ($("userName")) $("userName").textContent = currentUser.name;
  if ($("brandName")) $("brandName").textContent = currentUser.name;
  if (msg) { msg.style.color = "#176b55"; msg.textContent = "✅ " + (res.msg || "Profil diperbarui"); }
  setTimeout(closeProfileModal, 700);
}

function logout() {
  currentUser = null;
  localStorage.removeItem("pp_user");
  showAuth("login");
}

function enterApp() {
  $("userName").textContent = currentUser.name;
  $("brandName").textContent = currentUser.name;
  // Cepat ke beranda dulu — list mapel dirender bertahap
  page("home");
  wireSubjectFilters();
  subjectsShownCount = SUBJECTS_PAGE_SIZE;
  renderSubjects();
  // Non-blocking secondary work
  setTimeout(() => { try { loadConfig(); } catch (e) {} }, 50);
  setTimeout(() => { try { loadHall(); } catch (e) {} }, 300);
  setTimeout(() => { try { syncAttemptsFromServer(); } catch (e) {} }, 500);
  setTimeout(() => { try { syncProgressFromCloud(); } catch (e) {} }, 700);
  setTimeout(offerResumeIfAny, 900);
}


/* ========== Question source modes ========== */
let questionMode = (typeof CONFIG !== 'undefined' && CONFIG.QUESTION_MODE_DEFAULT) ? CONFIG.QUESTION_MODE_DEFAULT : 'client_json';
let examModeActive = false; // hybrid: true when user chose Mode Ujian
let secureBankMeta = []; // for server scoring: [{id, choice}]

async function refreshQuestionModeFromServer() {
  const res = await api('getConfig');
  if (res.ok && res.question_mode) questionMode = res.question_mode;
  else if (CONFIG.QUESTION_MODE_DEFAULT) questionMode = CONFIG.QUESTION_MODE_DEFAULT;
  updateExamButtonVisibility();
  return questionMode;
}

function updateExamButtonVisibility() {
  const btn = $('btnExam');
  if (!btn) return;
  btn.style.display = (questionMode === 'hybrid') ? '' : 'none';
}

function usesSheetSource(forExam) {
  if (questionMode === 'sheet_full' || questionMode === 'sheet_secure') return true;
  if (questionMode === 'hybrid') return !!forExam; // exam -> sheet secure; practice can try sheet first then json
  return false;
}

function isSecureScoring(forExam) {
  if (questionMode === 'sheet_secure') return true;
  if (questionMode === 'hybrid' && forExam) return true;
  return false;
}

async function loadQuestionBank(subjectId, forExam) {
  examModeActive = !!forExam;
  secureBankMeta = [];
  // Prefer sheet when mode requires it
  if (usesSheetSource(forExam) || questionMode === 'hybrid' || questionMode === 'sheet_full') {
    const res = await api('getQuestions', {
      subject: subjectId,
      exam: !!forExam,
      secure: isSecureScoring(forExam),
      forceSheet: questionMode !== 'client_json'
    });
    if (res.ok && Array.isArray(res.questions) && res.questions.length) {
      // Normalize field names
      const list = res.questions.map(q => ({
        id: q.id,
        topic: q.topic || '',
        q: q.q || q.question || '',
        options: q.options || [],
        answer: q.answer,
        explain: q.explain || ''
      }));
      return { list, secure: !!res.secure, source: res.source || 'sheet' };
    }
    // hybrid practice fallback to JSON if sheet empty
    if (questionMode === 'hybrid' && !forExam) {
      /* fall through to JSON */
    } else if (questionMode === 'sheet_full' || questionMode === 'sheet_secure') {
      throw new Error(res.error || 'Soal di Sheet kosong. Upload dulu lewat panel admin.');
    }
  }
  // client_json or hybrid fallback
  const sub = CONFIG.SUBJECTS.find(s => s.id === subjectId);
  if (!sub) throw new Error('Mapel tidak ditemukan');
  const r = await fetch(sub.file);
  if (!r.ok) throw new Error('Gagal memuat JSON soal');
  const list = await r.json();
  return { list, secure: false, source: 'client_json' };
}

async function finishSecureIfNeeded() {
  if (!isSecureScoring(examModeActive)) return null;
  // last[] entries may not have answer; send choices to server
  const answers = last.map((item, idx) => ({
    id: item.q.id != null ? item.q.id : idx,
    choice: item.choice
  }));
  const res = await api('scoreAnswers', {
    subject: currentSubject.id,
    answers
  });
  return res;
}

async function saveQuestionMode() {
  const el = document.querySelector('input[name="qmode"]:checked');
  if (!el) { $('qmodeMsg').textContent = 'Pilih metode dulu'; return; }
  const res = await api('adminSetQuestionMode', { token: adminToken, mode: el.value });
  $('qmodeMsg').textContent = res.ok ? 'Metode disimpan: ' + el.value : (res.error || 'Gagal');
  if (res.ok) {
    questionMode = el.value;
    updateExamButtonVisibility();
  }
}

function loadQModeRadios() {
  document.querySelectorAll('input[name="qmode"]').forEach(r => {
    r.checked = (r.value === questionMode);
  });
}

function setupUploadSubjectSelect() {
  const opts = (CONFIG.SUBJECTS || []).map(s => ({ value: s.id, label: (s.emoji ? s.emoji + ' ' : '') + s.name }));
  let cs = typeof getCSelect === 'function' ? getCSelect('uploadSubjectSelect') : null;
  if (cs) cs.setOptions(opts);
  else if (typeof initCSelect === 'function') initCSelect('uploadSubjectSelect', { options: opts, placeholder: 'Pilih mapel...' });
}

async function uploadQuestionsToSheet() {
  const cs = typeof getCSelect === 'function' ? getCSelect('uploadSubjectSelect') : null;
  const subject = cs ? cs.getValue() : '';
  const fileInput = $('uploadJsonFile');
  if (!subject) { $('uploadMsg').textContent = 'Pilih mapel tujuan'; return; }
  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    $('uploadMsg').textContent = 'Pilih file JSON';
    return;
  }
  $('uploadMsg').textContent = 'Membaca file...';
  try {
    const text = await fileInput.files[0].text();
    const questions = JSON.parse(text);
    if (!Array.isArray(questions)) throw new Error('JSON harus berupa array soal');
    const replace = $('uploadReplace') ? $('uploadReplace').checked : true;
    $('uploadMsg').textContent = 'Mengunggah ' + questions.length + ' soal...';
    const res = await api('adminUploadQuestions', {
      token: adminToken,
      subject,
      questions,
      replace
    });
    if (res.ok) {
      $('uploadMsg').textContent = 'Berhasil upload ' + res.added + ' soal ke mapel ' + subject;
      refreshSheetCounts();
    } else {
      $('uploadMsg').textContent = res.error || 'Gagal upload';
    }
  } catch (e) {
    $('uploadMsg').textContent = 'Error: ' + e.message;
  }
}

async function refreshSheetCounts() {
  const res = await api('adminCountQuestions', { token: adminToken });
  const el = $('sheetCounts');
  if (!el) return;
  if (!res.ok) { el.textContent = ''; return; }
  const counts = res.counts || {};
  const parts = Object.keys(counts).map(k => k + ': ' + counts[k]);
  el.textContent = parts.length ? ('Isi Sheet → ' + parts.join(' · ')) : 'Sheet Questions masih kosong';
  if (res.question_mode) {
    questionMode = res.question_mode;
    loadQModeRadios();
  }
}

async function loadConfig() {
  const res = await api("getConfig");
  if (res.ok) {
    paidSubjects = res.paid_subjects || [];
    paymentInfo = res.payment_info || CONFIG.PAYMENT_INFO_FALLBACK;
    if (res.question_mode) questionMode = res.question_mode;
    updateExamButtonVisibility();
    renderSubjects();
  }
}

function isPaid(subjectId) { return paidSubjects.includes(subjectId); }
function isUnlocked(subjectId) {
  if (!isPaid(subjectId)) return true;
  return (currentUser.unlocked_paid || []).includes(subjectId);
}

function subjectMeta(s) {
  const jenjang = s.jenjang || "SD";
  const kelas = s.kelas != null ? s.kelas : 2;
  const sem = s.semesterLabel || (s.semester === 2 ? "Genap" : "Ganjil");
  return { jenjang, kelas, sem, label: jenjang + " · Kelas " + kelas + " · Semester " + sem };
}

/** Meta progres istirahat untuk satu mapel (null jika tidak ada) */
function getRestInfo(subjectId) {
  const prog = loadProgress(subjectId);
  if (!prog || !prog.set || !prog.set.length) return null;
  const done = (prog.answeredCount != null) ? prog.answeredCount : ((prog.last || []).length);
  if (done <= 0) return null;
  return {
    done,
    total: prog.set.length,
    next: Math.min(done + 1, prog.set.length),
    label: prog.label || prog.subjectName || ""
  };
}

/** Riwayat percobaan selesai per mapel (lokal, per user) */
function attemptKey(subjectId) {
  const uid = (currentUser && currentUser.id) ? currentUser.id : "guest";
  return "pp_attempts_" + uid + "_" + subjectId;
}

function loadAttempts(subjectId) {
  if (!subjectId) return [];
  try {
    const raw = localStorage.getItem(attemptKey(subjectId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveAttempt(subjectId, entry) {
  if (!subjectId || !entry) return;
  const list = loadAttempts(subjectId);
  const row = {
    score: Number(entry.score) || 0,
    correct: Number(entry.correct) || 0,
    total: Number(entry.total) || 0,
    at: entry.at || new Date().toISOString(),
    mode: entry.mode || "",
    time_sec: Number(entry.time_sec) || 0
  };
  if (entry.wrongIds && entry.wrongIds.length) row.wrongIds = entry.wrongIds.slice(0, 80);
  if (entry.wrongQs && entry.wrongQs.length) {
    row.wrongQs = entry.wrongQs.slice(0, 50).map(q => ({
      id: q.id, q: q.q, options: q.options, answer: q.answer,
      topic: q.topic, explain: q.explain
    }));
  }
  if (entry.answers && entry.answers.length) {
    // Untuk pembahasan + rantai "perlu latihan"
    row.answers = entry.answers.slice(0, 60).map(a => ({
      ok: !!a.ok,
      choice: a.choice,
      q: a.q ? {
        id: a.q.id, q: a.q.q, options: a.q.options, answer: a.q.answer,
        topic: a.q.topic, explain: a.q.explain
      } : null
    })).filter(a => a.q);
  }
  list.push(row);
  while (list.length > 30) list.shift();
  try {
    localStorage.setItem(attemptKey(subjectId), JSON.stringify(list));
  } catch (e) {}
  if (currentUser && currentUser.id) {
    const keyBest = "pp_best_" + currentUser.id + "_" + subjectId;
    const prev = +(localStorage.getItem(keyBest) || 0);
    if ((Number(entry.score) || 0) > prev) {
      try { localStorage.setItem(keyBest, String(entry.score)); } catch (e) {}
    }
  }
}

function formatAttemptTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

/**
 * Info badge skor mapel.
 * - latest: percobaan terakhir
 * - best: skor tertinggi (jika beda & lebih tinggi dari latest)
 */
function getAttemptInfo(subjectId) {
  if (!subjectId || !currentUser) return null;
  const list = loadAttempts(subjectId);
  if (!list.length) {
    const bestPct = +(localStorage.getItem("pp_best_" + currentUser.id + "_" + subjectId) || 0);
    if (bestPct > 0) {
      return { latest: null, best: { score: bestPct }, hasBestOnly: true, count: 0 };
    }
    return null;
  }
  const latest = list[list.length - 1];
  // Skor "terbaik": (1) jawaban benar terbanyak, (2) jumlah soal terbanyak,
  // (3) jika masih sama → tanggal TERLAMA (paling tua).
  function attemptRank(a) {
    const correct = Number(a.correct) || 0;
    const total = Number(a.total) || 0;
    const ts = a.at ? new Date(a.at).getTime() : 0;
    const time = isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts; // tanpa tanggal = dianggap baru
    return { correct, total, time };
  }
  function isBetter(a, b) {
    const A = attemptRank(a), B = attemptRank(b);
    if (A.correct !== B.correct) return A.correct > B.correct;
    if (A.total !== B.total) return A.total > B.total;
    return A.time < B.time; // lebih tua menang
  }
  let best = list[0];
  for (let i = 1; i < list.length; i++) {
    if (isBetter(list[i], best)) best = list[i];
  }
  const showBest = list.length > 1 && (
    (Number(best.correct) || 0) !== (Number(latest.correct) || 0) ||
    (Number(best.total) || 0) !== (Number(latest.total) || 0) ||
    (Number(best.score) || 0) !== (Number(latest.score) || 0)
  );
  return { latest, best, showBest, count: list.length, hasBestOnly: false };
}

function buildScoreBadgeHtml(att) {
  if (!att) return "";
  // Selalu tampilkan SKOR TERTINGGI sebagai nilai utama di card mapel
  const B = att.best || att.latest;
  if (!B) return "";
  const tBest = formatAttemptTime(B.at);
  const frac = (B.total > 0) ? (B.correct + "/" + B.total) : ((B.score != null ? B.score : 0) + "%");
  const main = "🏆 " + (B.score != null ? B.score : 0) + "% · " + frac;
  let extra = "";
  const L = att.latest;
  if (L && att.showBest && (Number(L.score) || 0) < (Number(B.score) || 0)) {
    extra = `<span class="score-best">terakhir ${L.score}%</span>`;
  }
  const title = "Skor tertinggi" + (tBest ? " · " + tBest : "") + (att.count > 1 ? " · " + att.count + "x dikerjakan" : "");
  return `<span class="score-badge" title="${title}">${main}${extra}</span>`;
}

/** Gabungkan skor dari server (myScores) ke riwayat lokal — tanpa menghapus data lokal */
async function syncAttemptsFromServer() {
  if (!currentUser || !currentUser.id || String(currentUser.id).startsWith("local-")) return;
  try {
    const res = await api("myScores", { userId: currentUser.id });
    if (!res || !res.ok || !Array.isArray(res.scores)) return;
    const bySub = {};
    res.scores.forEach(r => {
      if (!r || !r.subject) return;
      if (!bySub[r.subject]) bySub[r.subject] = [];
      bySub[r.subject].push({
        score: Number(r.score) || 0,
        correct: Number(r.correct) || 0,
        total: Number(r.total) || 0,
        at: r.created_at || ""
      });
    });
    Object.keys(bySub).forEach(sid => {
      const serverList = bySub[sid].slice().sort((a, b) => {
        const ta = new Date(a.at).getTime() || 0;
        const tb = new Date(b.at).getTime() || 0;
        return ta - tb;
      });
      const local = loadAttempts(sid);
      const sig = (x) => [x.score, x.correct, x.total, String(x.at || "").slice(0, 16)].join("|");
      const have = new Set(local.map(sig));
      let changed = false;
      serverList.forEach(s => {
        if (!have.has(sig(s))) {
          local.push(s);
          have.add(sig(s));
          changed = true;
        }
      });
      if (changed) {
        local.sort((a, b) => (new Date(a.at).getTime() || 0) - (new Date(b.at).getTime() || 0));
        while (local.length > 30) local.shift();
        try {
          localStorage.setItem(attemptKey(sid), JSON.stringify(local));
        } catch (e) {}
        let best = 0;
        local.forEach(a => { if (a.score > best) best = a.score; });
        if (best > 0) {
          try {
            localStorage.setItem("pp_best_" + currentUser.id + "_" + sid, String(best));
          } catch (e) {}
        }
      }
    });
    try { loadSubjectPlays().finally(() => renderSubjects()); } catch (e) { try { renderSubjects(); } catch (e2) {} }
  } catch (e) {}
}

function getSubjectFilters() {
  const csJ = typeof getCSelect === "function" ? getCSelect("filterJenjangSelect") : null;
  const csK = typeof getCSelect === "function" ? getCSelect("filterKelasSelect") : null;
  const csS = typeof getCSelect === "function" ? getCSelect("filterSemesterSelect") : null;
  return {
    q: (($("subjectSearch") && $("subjectSearch").value) || "").trim().toLowerCase(),
    jenjang: (csJ && csJ.getValue()) || "",
    kelas: (csK && csK.getValue()) || "",
    semester: (csS && csS.getValue()) || "",
    restOnly: !!( $("filterRestOnly") && $("filterRestOnly").checked )
  };
}

const SUBJECTS_PAGE_SIZE = 8;
let subjectsShownCount = SUBJECTS_PAGE_SIZE;
let subjectsFilteredCache = [];

async function loadSubjectPlays() {
  try {
    const res = await api("getSubjectStats", {});
    if (res && res.ok && res.plays) window.__subjectPlays = res.plays;
  } catch (e) {}
}

function renderSubjects(resetPage) {
  const box = $("subjects");
  if (!box) return;
  if (resetPage) subjectsShownCount = SUBJECTS_PAGE_SIZE;
  const f = getSubjectFilters();
  const list = CONFIG.SUBJECTS.filter(s => {
    const m = subjectMeta(s);
    const rest = getRestInfo(s.id);
    if (f.jenjang && m.jenjang !== f.jenjang) return false;
    if (f.kelas && String(m.kelas) !== String(f.kelas)) return false;
    if (f.semester) {
      const want = f.semester === "1" ? "Ganjil" : f.semester === "2" ? "Genap" : f.semester;
      if (m.sem !== want && String(s.semester) !== String(f.semester)) return false;
    }
    if (f.restOnly && !rest) return false;
    if (f.q) {
      const restWords = rest ? ("istirahat pause lanjut tersimpan " + rest.done + "/" + rest.total) : "";
      const hay = (s.name + " " + (s.desc || "") + " " + m.label + " " + restWords).toLowerCase();
      if (!hay.includes(f.q)) return false;
    }
    return true;
  });
  subjectsFilteredCache = list;

  if (!list.length) {
    box.innerHTML = "<p class='muted' style='padding:12px'>Tidak ada mapel yang cocok dengan filter.</p>";
    return;
  }

  const visible = list.slice(0, subjectsShownCount);
  const remain = Math.max(0, list.length - visible.length);

  box.innerHTML = visible.map(s => {
    const locked = isPaid(s.id) && !isUnlocked(s.id);
    const m = subjectMeta(s);
    const rest = getRestInfo(s.id);
    const att = getAttemptInfo(s.id);
    const restBadge = rest
      ? `<span class="rest-badge" title="Progres tersimpan">⏸️ Istirahat · soal ${rest.next}/${rest.total}</span>`
      : "";
    const scoreBadge = buildScoreBadgeHtml(att);
    const classes = [
      "subject-card",
      locked ? "locked" : "",
      rest ? "has-rest" : "",
      att ? "has-score" : ""
    ].filter(Boolean).join(" ");
    return `<button type="button" class="${classes}" data-id="${s.id}">
      <span class="card-top">
        <span class="emoji">${s.emoji || "📘"}</span>
        <span class="card-top-right">
          ${scoreBadge}
          ${restBadge}
          ${locked ? '<span class="lock-badge">🔒 Berbayar</span>' : ''}
        </span>
      </span>
      <strong>${s.name}</strong>
      <small>${s.desc || ""}</small>
      <span class="level-badge">${m.label}</span>
      <span class="subj-plays">🔥 ${((window.__subjectPlays||{})[s.id]||0)}x dimainkan</span>
    </button>`;
  }).join("") + (remain > 0
    ? `<div class="subjects-more-wrap">
         <button type="button" class="light" id="btnShowMoreSubjects">Tampilkan lebih banyak (${remain} lagi)</button>
       </div>`
    : "");

  box.querySelectorAll(".subject-card").forEach(btn => {
    btn.onclick = (e) => {
      const badge = e.target.closest(".score-badge");
      if (badge) {
        e.preventDefault();
        e.stopPropagation();
        openScoreResultFromCard(btn.dataset.id);
        return;
      }
      selectSubject(btn.dataset.id);
    };
  });
  const more = $("btnShowMoreSubjects");
  if (more) {
    more.onclick = () => {
      subjectsShownCount += SUBJECTS_PAGE_SIZE;
      renderSubjects(false);
    };
  }
}


/** Isi blok identitas di kartu hasil (nama, mapel, jenjang/kelas/semester, ringkas materi) */
function fillResultIdentity(sub, opts) {
  opts = opts || {};
  const nama = (currentUser && currentUser.name) || opts.name || "Siswa";
  const userEl = $("resultUserName");
  const subEl = $("resultSubjectName");
  const metaEl = $("resultMetaLine");
  const descEl = $("resultSubjectDesc");
  if (userEl) userEl.textContent = nama;
  if (!sub) {
    if (subEl) subEl.textContent = opts.subjectLabel || "Latihan";
    if (metaEl) metaEl.textContent = "";
    if (descEl) { descEl.hidden = true; descEl.textContent = ""; }
    return;
  }
  const emoji = sub.emoji ? sub.emoji + " " : "";
  if (subEl) subEl.textContent = emoji + (sub.name || "Mapel");
  const m = subjectMeta(sub);
  const parts = [];
  if (m.jenjang) parts.push(m.jenjang);
  if (m.kelas != null) parts.push("Kelas " + m.kelas);
  if (m.sem) parts.push("Semester " + m.sem);
  if (metaEl) metaEl.textContent = parts.length ? parts.join(" · ") : (m.label || "");
  // Ringkas materi: gabung desc mapel + topik soal yang dikerjakan
  const tops = [];
  if (opts.topics && opts.topics.length) {
    opts.topics.forEach(x => { if (x && !tops.includes(x)) tops.push(x); });
  } else if (last && last.length) {
    last.forEach(a => {
      const tp = a.q && a.q.topic;
      if (tp && !tops.includes(tp)) tops.push(tp);
    });
  } else if (typeof set !== "undefined" && set && set.length) {
    set.forEach(q => {
      if (q && q.topic && !tops.includes(q.topic)) tops.push(q.topic);
    });
  }
  const baseDesc = (sub.desc || "").trim();
  let desc = baseDesc;
  if (tops.length) {
    const topLine = tops.slice(0, 5).join(", ") + (tops.length > 5 ? "…" : "");
    desc = baseDesc ? (baseDesc + " · " + topLine) : ("Materi: " + topLine);
  }
  if (descEl) {
    if (desc) {
      descEl.hidden = false;
      descEl.textContent = desc;
    } else {
      descEl.hidden = true;
      descEl.textContent = "";
    }
  }
  // Pastikan meta jenjang/kelas selalu terisi
  if (metaEl && !metaEl.textContent) {
    metaEl.textContent = m.label || "";
  }
}

/** Klik badge nilai di card → layar hasil penuh (ucapan + confetti + waktu) */
function openScoreResultFromCard(subjectId) {
  const sub = (CONFIG.SUBJECTS || []).find(s => s.id === subjectId);
  if (!sub) return;
  const att = getAttemptInfo(subjectId);
  if (!att) return;
  const entry = att.best || att.latest;
  if (!entry) return;
  currentSubject = sub;
  const score = Number(entry.score) || 0;
  const good = Number(entry.correct) || 0;
  const total = Number(entry.total) || 0;
  const bad = Math.max(0, total - good);
  const star = score === 100 ? 5 : score >= 80 ? 4 : score >= 60 ? 3 : score >= 40 ? 2 : 1;
  const nama = (currentUser && currentUser.name) || "Siswa";
  const mapelLabel = (sub.emoji ? sub.emoji + " " : "") + sub.name;

  $("score").textContent = score;
  $("right").textContent = total ? good : "-";
  $("wrong").textContent = total ? bad : "-";
  $("earned").textContent = "⭐".repeat(star);

  $("resultTitle").textContent = score === 100 ? `MasyaAllah, ${nama}!`
    : score >= 80 ? `Hebat sekali, ${nama}!`
    : score >= 60 ? `Bagus, ${nama}!`
    : `Kamu hebat karena sudah mencoba, ${nama}!`;

  let msg = score === 100 ? "Semua jawaban benar! Terus pertahankan semangat belajarmu!"
    : score >= 80 ? "Hasil yang membanggakan! Sedikit lagi menuju nilai sempurna."
    : score >= 60 ? "Kamu sudah belajar banyak. Yuk, perbaiki beberapa soal."
    : "Tidak apa-apa. Kita belajar pelan-pelan bersama. Kamu pasti bisa!";
  if (total) msg += ` (${good}/${total})`;
  if (att.showBest && att.best && (att.best.score || 0) > score) {
    msg += ` · Terbaik ${att.best.score}%`;
  }
  $("message").textContent = msg;

  const atEl = $("resultAchievedAt");
  if (atEl) {
    const when = entry.at ? new Date(entry.at) : null;
    if (when && !isNaN(when.getTime())) {
      const tanggal = when.toLocaleDateString("id-ID", {
        weekday: "long", day: "numeric", month: "long", year: "numeric"
      });
      const jam = when.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
      atEl.hidden = false;
      atEl.textContent = "📅 Dicapai: " + tanggal + " · ⏰ " + jam;
    } else {
      atEl.hidden = false;
      atEl.textContent = "📅 Skor tersimpan di riwayat latihanmu";
    }
  }

  // Badge mode + durasi dari riwayat lokal
  const badge = $("resultModeBadge");
  const timeEl = $("resultTimeSpent");
  const modeUsed = entry.mode || "";
  const timeSec = Number(entry.time_sec) || 0;
  if (badge) {
    if (modeUsed === "timer" || modeUsed === "nonstop") {
      badge.hidden = false;
      badge.className = "result-mode-badge mode-" + modeUsed;
      badge.innerHTML = `<span class="mode-badge-ico">${modeIcon(modeUsed)}</span><span>${modeLabel(modeUsed)}</span>`;
    } else {
      badge.hidden = true;
      badge.innerHTML = "";
      badge.className = "result-mode-badge";
    }
  }
  if (timeEl) {
    if ((modeUsed === "timer" || modeUsed === "nonstop") && timeSec > 0) {
      timeEl.hidden = false;
      timeEl.textContent = "⏳ Total waktu: " + formatDuration(timeSec);
    } else {
      timeEl.hidden = true;
      timeEl.textContent = "";
    }
  }
  if (window.__scoreMergePendingClear) {
    window.__scoreMerge = null;
    window.__scoreMergePendingClear = false;
  }

  // Mode "lihat hasil tersimpan"
  window.__resultFromHistory = true;
  window.__resultSubjectId = subjectId;

  // Pakai jawaban tersimpan agar pembahasan & perlu-latihan hidup
  if (entry.answers && entry.answers.length) {
    last = entry.answers.map(a => ({ ok: !!a.ok, choice: a.choice, q: a.q })).filter(a => a.q);
  } else {
    last = [];
  }
  set = [];
  bank = [];

  window.__lastWrongIds = (entry && entry.wrongIds) || [];
  window.__lastWrongQs = (entry && entry.wrongQs) || last.filter(x => !x.ok).map(x => x.q);
  window.__lastOkCount = good;
  window.__lastTotal = total;
  window.__lastAnswers = last.slice();
  fillResultIdentity(sub);

  // Tampilkan skor terbaik di lingkaran jika ada yang lebih tinggi
  const bestScore = (att.best && att.best.score != null) ? Number(att.best.score) : score;
  $("score").textContent = bestScore;
  if (att.best && att.best.total > 0 && (Number(att.best.score) || 0) >= score) {
    $("right").textContent = att.best.correct;
    $("wrong").textContent = Math.max(0, (att.best.total || 0) - (att.best.correct || 0));
  }

  if ($("review")) {
    const canReview = last.length > 0;
    $("review").disabled = !canReview;
    $("review").title = canReview ? "Lihat pembahasan tiap soal" : "Pembahasan belum tersimpan untuk latihan ini (selesaikan sekali lagi setelah update)";
  }
  const hasWrong = (window.__lastWrongQs && window.__lastWrongQs.length) ||
    (window.__lastWrongIds && window.__lastWrongIds.length) || (bad > 0);
  const ws = $("wrongSummary");
  if (ws) {
    ws.disabled = !hasWrong;
    ws.title = hasWrong ? "Ketuk untuk mengerjakan ulang soal yang masih salah" : "Tidak ada soal yang perlu dilatih";
  }
  if ($("retry")) $("retry").disabled = !hasWrong;
  if ($("again")) $("again").disabled = false;

  // Pesan di bawah judul + pecahan bold
  const tip = score === 100 ? "Semua jawaban benar! Terus pertahankan semangat belajarmu!"
    : score >= 80 ? "Hasil yang membanggakan! Sedikit lagi menuju nilai sempurna."
    : score >= 60 ? "Kamu sudah belajar banyak. Yuk, perbaiki beberapa soal."
    : "Tidak apa-apa. Kita belajar pelan-pelan bersama. Kamu pasti bisa!";
  let extraBest = "";
  if (att.showBest && att.best && (Number(att.best.score) || 0) > score) {
    extraBest = ` · Terbaik <b>${att.best.score}%</b>`;
  }
  if ($("message")) {
    $("message").innerHTML = tip +
      ` <span class="result-frac"><b>${good}</b>/<b>${total}</b> benar</span>` + extraBest;
  }

  page("result");
  confetti();
  if (bestScore >= 80) tone("win");
  else tone("finish");
}

function setResultAchievedNow() {
  const atEl = $("resultAchievedAt");
  if (!atEl) return;
  const when = new Date();
  const tanggal = when.toLocaleDateString("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
  const jam = when.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  atEl.hidden = false;
  atEl.textContent = "📅 Dicapai: " + tanggal + " · ⏰ " + jam;
}


function updateFilterActiveDot() {
  const dot = document.querySelector("#btnFilterToggle .filter-dot");
  if (!dot) return;
  const f = getSubjectFilters();
  const active = !!(f.jenjang || f.kelas || f.semester || f.restOnly);
  if (active) dot.removeAttribute("hidden");
  else dot.setAttribute("hidden", "");
}

function initSubjectFilterSelects() {
  if (typeof initCSelect !== "function") return;
  const onFilterChange = () => {
    renderSubjects(true);
    updateFilterActiveDot();
  };
  if (!getCSelect("filterJenjangSelect") && $("filterJenjangSelect")) {
    initCSelect("filterJenjangSelect", {
      placeholder: "Semua jenjang",
      value: "",
      options: [
        { value: "", label: "Semua jenjang" },
        { value: "SD", label: "SD" },
        { value: "SMP", label: "SMP" }
      ],
      onChange: onFilterChange
    });
  }
  if (!getCSelect("filterKelasSelect") && $("filterKelasSelect")) {
    initCSelect("filterKelasSelect", {
      placeholder: "Semua kelas",
      value: "",
      options: [
        { value: "", label: "Semua kelas" },
        ...[1,2,3,4,5,6,7,8,9].map(n => ({ value: String(n), label: "Kelas " + n }))
      ],
      onChange: onFilterChange
    });
  }
  if (!getCSelect("filterSemesterSelect") && $("filterSemesterSelect")) {
    initCSelect("filterSemesterSelect", {
      placeholder: "Semua semester",
      value: "",
      options: [
        { value: "", label: "Semua semester" },
        { value: "1", label: "Semester 1 (Ganjil)" },
        { value: "2", label: "Semester 2 (Genap)" }
      ],
      onChange: onFilterChange
    });
  }
}

function wireSubjectFilters() {
  initSubjectFilterSelects();
  const search = $("subjectSearch");
  if (search && !search._wiredFilter) {
    search._wiredFilter = true;
    search.addEventListener("input", () => {
      renderSubjects();
      updateFilterActiveDot();
    });
  }
  const rest = $("filterRestOnly");
  if (rest && !rest._wiredFilter) {
    rest._wiredFilter = true;
    rest.addEventListener("change", () => {
      renderSubjects();
      updateFilterActiveDot();
    });
  }
  const clear = $("btnClearFilter");
  if (clear && !clear._wiredFilter) {
    clear._wiredFilter = true;
    clear.onclick = () => {
      if ($("subjectSearch")) $("subjectSearch").value = "";
      const csJ = getCSelect("filterJenjangSelect");
      const csK = getCSelect("filterKelasSelect");
      const csS = getCSelect("filterSemesterSelect");
      if (csJ) csJ.setValue("");
      if (csK) csK.setValue("");
      if (csS) csS.setValue("");
      if ($("filterRestOnly")) $("filterRestOnly").checked = false;
      renderSubjects();
      updateFilterActiveDot();
    };
  }
  const toggle = $("btnFilterToggle");
  if (toggle && !toggle._wiredFilter) {
    toggle._wiredFilter = true;
    toggle.onclick = () => {
      const panel = $("filterPanel");
      if (!panel) return;
      const open = !panel.classList.contains("open");
      panel.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    };
  }
  updateFilterActiveDot();
}

async function selectSubject(id) {
  const sub = CONFIG.SUBJECTS.find(s => s.id === id);
  if (!sub) return;
  if (isPaid(id) && !isUnlocked(id)) { showPaidModal(sub); return; }
  currentSubject = sub;
  examModeActive = false;
  try {
    showLoading('Memuat soal...');
    await refreshQuestionModeFromServer();
    const pack = await loadQuestionBank(id, false);
    hideLoading();
    let list = pack.list || [];
    // Filter opsional per mapel (mis. PJOK K4/K5 berbagi file JSON)
    if (sub.topicFilter) {
      list = list.filter(q => String(q.topic || "").includes(sub.topicFilter));
    } else if (sub.kelas != null || sub.semester != null) {
      // Jika soal punya meta kelas/semester, cocokkan bila ada
      list = list.filter(q => {
        if (q.kelas != null && sub.kelas != null && Number(q.kelas) !== Number(sub.kelas)) return false;
        if (q.semester != null && sub.semester != null && Number(q.semester) !== Number(sub.semester)) return false;
        return true;
      });
      // Jika filter mengosongkan semua (soal lama tanpa meta), pakai list asli
      if (!list.length && (pack.list || []).length) list = pack.list;
    }
    bank = list;
    bank._secure = pack.secure;
    bank._source = pack.source;
    $("subjectTitle").textContent = (sub.emoji ? sub.emoji + " " : "") + sub.name;
    $("bankCount").textContent = bank.length + " soal";
    const topics = [...new Set(bank.map(q => q.topic).filter(Boolean))];
    $("topics").innerHTML = topics.map(t => {
      const count = bank.filter(q => q.topic === t).length;
      return `<button class="topic" data-t="${t}"><strong>${t}</strong><small>${count} soal</small></button>`;
    }).join("") || "<p class='muted'>Tidak ada topik — mulai semua soal saja.</p>";
    document.querySelectorAll(".topic").forEach(b => {
      b.onclick = () => start(bank.filter(q => q.topic === b.dataset.t), b.dataset.t);
    });
    updateExamButtonVisibility();
    page("subjectHome");
    // Tawarkan lanjut jika mapel ini punya progres istirahat
    setTimeout(() => offerResumeIfAny(id), 350);
  } catch (e) {
    hideLoading();
    alert(e.message || "Gagal memuat soal.");
  }
}

function showPaidModal(sub) {
  $("paidTitle").textContent = sub.name + " adalah materi berbayar";
  $("paidInfo").textContent = paymentInfo;
  $("paidModal").classList.add("show");
  $("paidClose").onclick = () => $("paidModal").classList.remove("show");
}

function shuffleOptions(q) {
  // Acak posisi pilihan jawaban setiap kali soal dimuat
  const pairs = q.options.map((opt, i) => ({ text: optionText(opt), correct: i === q.answer }));
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  return {
    ...q,
    options: pairs.map(p => p.text),
    answer: pairs.findIndex(p => p.correct)
  };
}



function progressUid() {
  return (currentUser && currentUser.id) || "guest";
}

/** Satu kunci progres per user + per mapel (tidak saling menimpa) */
function progressKey(subjectId) {
  const sid = subjectId || (currentSubject && currentSubject.id) || "unknown";
  return "pp_progress_" + progressUid() + "_" + sid;
}

/** Migrasi format lama (satu progres global) → per mapel */
function migrateOldProgress() {
  try {
    const oldKey = "pp_progress_" + progressUid();
    const raw = localStorage.getItem(oldKey);
    if (!raw) return;
    const prog = JSON.parse(raw);
    if (prog && prog.subjectId) {
      localStorage.setItem(progressKey(prog.subjectId), raw);
    }
    localStorage.removeItem(oldKey);
  } catch (e) {}
}

let _progressCloudTimer = null;
let _progressCloudBusy = false;

function buildProgressPayload() {
  if (!currentUser || !currentSubject || !set.length) return null;
  const nextPos = last.length;
  return {
    subjectId: currentSubject.id,
    subjectName: currentSubject.name,
    label: ($("topic") && $("topic").textContent) || currentSubject.name,
    pos: nextPos,
    answeredCount: last.length,
    last: last.map(a => ({
      qid: a.q && a.q.id,
      choice: a.choice,
      ok: a.ok,
      q: a.q
    })),
    set: set,
    savedAt: new Date().toISOString()
  };
}

function writeProgressLocal(payload) {
  if (!payload || !payload.subjectId) return;
  const key = progressKey(payload.subjectId);
  try {
    localStorage.setItem(key, JSON.stringify(payload));
  } catch (e) {
    try {
      const light = {
        ...payload,
        set: (payload.set || []).map(q => ({
          id: q.id, q: q.q, options: q.options, answer: q.answer,
          explain: (q.explain || "").slice(0, 160), topic: q.topic
        }))
      };
      localStorage.setItem(key, JSON.stringify(light));
    } catch (e2) {
      console.warn("local progress full", e2);
    }
  }
}

/** Simpan ke Google Sheet (non-blocking). immediate=true saat Istirahat. */
function pushProgressToCloud(payload, immediate) {
  if (!payload || !currentUser || !currentUser.id) return;
  if (String(currentUser.id).startsWith("local-")) return;
  if (!CONFIG.GAS_URL || String(CONFIG.GAS_URL).includes("YOUR_DEPLOYMENT")) return;

  const run = async () => {
    if (_progressCloudBusy && !immediate) return;
    _progressCloudBusy = true;
    try {
      // Compact set untuk cloud
      const cloudPayload = {
        subjectId: payload.subjectId,
        subjectName: payload.subjectName,
        label: payload.label,
        pos: payload.pos,
        answeredCount: payload.answeredCount,
        savedAt: payload.savedAt,
        last: (payload.last || []).map(a => ({
          qid: a.qid || (a.q && a.q.id),
          choice: a.choice,
          ok: a.ok,
          q: a.q ? {
            id: a.q.id, q: a.q.q, options: a.q.options, answer: a.q.answer,
            topic: a.q.topic, explain: (a.q.explain || "").slice(0, 160)
          } : null
        })),
        set: (payload.set || []).map(q => ({
          id: q.id, q: q.q, options: q.options, answer: q.answer,
          topic: q.topic, explain: (q.explain || "").slice(0, 160)
        }))
      };
      await api("saveProgress", {
        userId: currentUser.id,
        subjectId: payload.subjectId,
        subjectName: payload.subjectName,
        label: payload.label,
        pos: payload.pos,
        answeredCount: payload.answeredCount,
        payload: cloudPayload
      });
    } catch (e) {
      console.warn("cloud progress fail", e);
    } finally {
      _progressCloudBusy = false;
    }
  };

  if (_progressCloudTimer) {
    clearTimeout(_progressCloudTimer);
    _progressCloudTimer = null;
  }
  if (immediate) run();
  else _progressCloudTimer = setTimeout(run, 1600);
}

function saveProgress(opts) {
  const payload = buildProgressPayload();
  if (!payload) return;
  writeProgressLocal(payload);
  pushProgressToCloud(payload, !!(opts && opts.immediate));
}

function loadProgress(subjectId) {
  migrateOldProgress();
  const sid = subjectId || (currentSubject && currentSubject.id);
  if (!sid) return null;
  try {
    const raw = localStorage.getItem(progressKey(sid));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}

/** Semua progres lokal user ini */
function loadAllProgress() {
  migrateOldProgress();
  const prefix = "pp_progress_" + progressUid() + "_";
  const list = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      try {
        const p = JSON.parse(localStorage.getItem(k));
        if (p && p.set && p.set.length) list.push(p);
      } catch (e) {}
    }
  } catch (e) {}
  list.sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));
  return list;
}

function clearProgress(subjectId) {
  const sid = subjectId || (currentSubject && currentSubject.id);
  if (!sid) return;
  try { localStorage.removeItem(progressKey(sid)); } catch (e) {}
  // Hapus juga di cloud (background)
  if (currentUser && currentUser.id && !String(currentUser.id).startsWith("local-")) {
    api("clearProgress", { userId: currentUser.id, subjectId: sid }).catch(() => {});
  }
}

/** Tarik progres cloud → merge ke localStorage (laptop lain bisa lanjut) */
async function syncProgressFromCloud() {
  if (!currentUser || !currentUser.id || String(currentUser.id).startsWith("local-")) return;
  try {
    const res = await api("getProgress", { userId: currentUser.id });
    if (!res || !res.ok || !Array.isArray(res.items)) return;
    let changed = false;
    res.items.forEach(item => {
      if (!item || !item.subjectId) return;
      const cloud = item.payload || null;
      if (!cloud || !cloud.set || !cloud.set.length) return;
      // Lengkapi field dari kolom sheet
      cloud.subjectId = cloud.subjectId || item.subjectId;
      cloud.subjectName = cloud.subjectName || item.subjectName;
      cloud.label = cloud.label || item.label;
      cloud.pos = cloud.pos != null ? cloud.pos : item.pos;
      cloud.answeredCount = cloud.answeredCount != null ? cloud.answeredCount : item.answeredCount;
      cloud.savedAt = cloud.savedAt || item.savedAt;
      const local = loadProgress(item.subjectId);
      const cTime = new Date(cloud.savedAt || 0).getTime() || 0;
      const lTime = local ? (new Date(local.savedAt || 0).getTime() || 0) : 0;
      // Pakai yang lebih baru; jika lokal kosong, ambil cloud
      if (!local || cTime >= lTime) {
        writeProgressLocal(cloud);
        changed = true;
      }
    });
    if (changed) {
      try { renderSubjects(); } catch (e) {}
      try { offerResumeIfAny(); } catch (e) {}
    }
  } catch (e) {
    console.warn("syncProgressFromCloud", e);
  }
}

function pauseQuiz() {
  if (!set.length) return;
  clearCountdown();
  clearQTimer();
  saveProgress({ immediate: true });
  alert("Progres " + (currentSubject ? currentSubject.name : "") + " disimpan di perangkat ini dan disinkronkan ke cloud. Buka mapel yang sama di HP/laptop lain untuk melanjutkan.");
  page("home");
  try { renderSubjects(); } catch (e) {}
}

async function resumeProgress(prog) {
  if (!prog || !prog.subjectId) return false;
  const sub = (CONFIG.SUBJECTS || []).find(s => s.id === prog.subjectId);
  if (!sub) { clearProgress(prog.subjectId); return false; }
  currentSubject = sub;
  set = prog.set || [];
  last = (prog.last || []).map(a => ({ q: a.q, choice: a.choice, ok: a.ok }));
  let next = typeof prog.answeredCount === "number" ? prog.answeredCount : (prog.last || []).length;
  if (typeof prog.pos === "number" && prog.pos > next) next = prog.pos;
  pos = Math.min(Math.max(0, next), set.length);
  if (!set.length) { clearProgress(prog.subjectId); return false; }
  if (pos >= set.length) {
    page("quiz");
    finish();
    return true;
  }
  $("topic").textContent = prog.label || sub.name;
  $("subjectTitle").textContent = (sub.emoji ? sub.emoji + " " : "") + sub.name;
  if (!bank.length) {
    try {
      const r = await fetch(sub.file);
      if (r.ok) bank = await r.json();
    } catch (e) {}
  }
  page("quiz");
  draw();
  return true;
}

/** Tampilkan modal resume. subjectId opsional = hanya mapel itu; tanpa = progres terbaru */
function offerResumeIfAny(subjectId) {
  let prog = null;
  if (subjectId) {
    prog = loadProgress(subjectId);
  } else {
    const all = loadAllProgress();
    prog = all[0] || null;
  }
  if (!prog || !prog.set || !prog.set.length) return false;
  if (!(prog.answeredCount > 0 || (prog.last && prog.last.length))) return false;

  window.__resumeTarget = prog;
  const el = $("resumeModal");
  if (!el) return false;
  const when = prog.savedAt ? new Date(prog.savedAt).toLocaleString("id-ID") : "";
  const done = (prog.answeredCount != null) ? prog.answeredCount : ((prog.last || []).length);
  const info = $("resumeInfo");
  const all = loadAllProgress();
  let extra = "";
  if (!subjectId && all.length > 1) {
    extra = " (ada " + all.length + " mapel tersimpan; ini yang terbaru)";
  }
  if (info) {
    info.textContent = "Mapel: " + (prog.subjectName || prog.subjectId) +
      " · Sudah jawab " + done + " dari " + prog.set.length +
      " · Lanjut ke soal ke-" + (done + 1) +
      (when ? " · Disimpan: " + when : "") + extra;
  }
  el.classList.add("show");
  return true;
}


/** Mulai set baru, atau tawarkan lanjut jika ada progres mapel ini */
function start(list, label, opts) {
  if (!list.length) return;
  const forceNew = opts && opts.forceNew;
  const sid = currentSubject && currentSubject.id;
  const prog = sid ? loadProgress(sid) : null;
  const hasProgress = prog && prog.set && prog.set.length &&
    (prog.answeredCount > 0 || (prog.last && prog.last.length));
  if (!forceNew && hasProgress) {
    offerResumeIfAny(sid);
    window.__pendingStart = { list, label, subjectId: sid };
    return;
  }
  if (sid) clearProgress(sid);
  set = mix(list).map(shuffleOptions);
  pos = 0; last = [];
  sessionTimeParts = [];
  sessionModeUsed = quizSpeedMode || "";
  qStartedAt = 0;
  $("topic").textContent = label || (currentSubject && currentSubject.name) || "";
  page("quiz"); draw();
  saveProgress();
}

function clearCountdown() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
  pendingAnswer = null;
  countdownLeft = 0;
  lastTappedIndex = null;
  const bar = $("countdownBar");
  if (bar) {
    bar.hidden = true;
    bar.classList.remove("show");
  }
}


function optionText(opt) {
  if (opt == null) return "";
  if (typeof opt === "object") return String(opt.text || opt.label || "");
  return String(opt);
}
function optionImg(opt) {
  if (opt && typeof opt === "object") return String(opt.img || opt.image || "");
  return "";
}

function draw() {
  clearCountdown();
  clearQTimer();
  qAnswered = false;
  const q = set[pos];
  $("counter").textContent = `${pos + 1} / ${set.length}`;
  $("number").textContent = `PERTANYAAN ${pos + 1}`;
  const qEl = $("question");
  const qImg = q.q_img || q.image || "";
  if (qImg) {
    qEl.innerHTML = `<img class="q-img" src="${esc(qImg)}" alt="" loading="lazy"><span class="q-text">${esc(q.q)}</span>`;
  } else {
    qEl.textContent = q.q;
  }
  $("fill").style.width = (pos / set.length * 100) + "%";
  $("choices").innerHTML = (q.options || []).map((v, i) => {
    const text = optionText(v);
    const img = optionImg(v);
    const body = img
      ? `<span class="choice-body"><img class="opt-img" src="${esc(img)}" alt="" loading="lazy"><span class="choice-text">${esc(text)}</span></span>`
      : `<span class="choice-text">${esc(text)}</span>`;
    return `<button class="choice ${img ? "has-img" : ""}" data-i="${i}"><span class="letter">${"ABCD"[i]}</span>${body}</button>`;
  }).join("");
  $("feedback").className = "feedback";
  $("feedback").textContent = "";
  $("next").disabled = true;
  $("next").textContent = isTimerLike() ? (isNonstop() ? "Jawab (A–D) — auto lanjut" : "Jawab (A–D) atau Spasi untuk skip") : "Pilih jawaban dulu ya 😊";
  document.querySelectorAll(".choice").forEach(b => b.onclick = () => onChoiceTap(+b.dataset.i));
  qStartedAt = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  if (isTimerLike()) startQTimer(q);
}

/** Saat user menekan pilihan jawaban */
function onChoiceTap(i) {
  // Jika mode hati-hati OFF → langsung jawab
  if (!carefulMode) {
    revealAnswer(i);
    return;
  }

  // Double-tap jawaban yang sama → skip countdown, langsung reveal
  if (pendingAnswer === i && lastTappedIndex === i) {
    clearCountdown();
    revealAnswer(i);
    return;
  }

  // Jika sedang countdown untuk jawaban lain, batalkan & ganti
  if (pendingAnswer !== null && pendingAnswer !== i) {
    clearCountdown();
  }

  // Mulai / restart countdown 5 detik
  pendingAnswer = i;
  lastTappedIndex = i;
  countdownLeft = 5;

  // Highlight pilihan yang dipilih (sementara, tanpa benar/salah)
  document.querySelectorAll(".choice").forEach(b => {
    b.classList.remove("selected", "correct", "wrong");
    if (+b.dataset.i === i) b.classList.add("selected");
  });

  const bar = $("countdownBar");
  const num = $("countdownNum");
  if (bar && num) {
    num.textContent = countdownLeft;
    bar.hidden = false;
    bar.classList.add("show");
  }
  $("feedback").className = "feedback";
  $("feedback").textContent = "";
  $("next").disabled = true;
  $("next").textContent = "Menunggu konfirmasi…";

  clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    countdownLeft--;
    if (num) num.textContent = countdownLeft;
    if (countdownLeft <= 0) {
      clearCountdown();
      revealAnswer(i);
    }
  }, 1000);
}

/** Tampilkan kunci + feedback + selebrasi/penyemangat */
function revealAnswer(i) {
  if (qAnswered) return;
  clearCountdown();
  clearQTimer();
  recordQuestionTime();
  qAnswered = true;
  const q = set[pos];
  const ok = (typeof q.answer === "number") ? (i === q.answer) : false;
  last.push({ q, choice: i, ok });
  saveProgress();

  document.querySelectorAll(".choice").forEach(b => {
    b.disabled = true;
    b.classList.remove("selected");
    const idx = +b.dataset.i;
    if (idx === q.answer) b.classList.add("correct");
    else if (idx === i) b.classList.add("wrong");
  });

  $("feedback").className = "feedback " + (ok ? "ok" : "no");
  $("feedback").textContent = ok ? "✅ Benar! " + q.explain : "💪 Belum tepat. " + q.explain;
  $("next").disabled = false;
  $("next").textContent = pos + 1 < set.length ? "Lanjut →" : "Lihat Hasil 🏆";

  // Suara dasar (selalu, kalau soundOn)
  tone(ok ? "yes" : "no");

  // Selebrasi / penyemangat meriah (jika toggle ON)
  if (celebrateMode) {
    if (ok) playCelebration();
    else playEncouragement();
  }

  // Non-stop: langsung lanjut setelah jawaban (tanpa tunggu Next/Spasi)
  if (isNonstop()) {
    $("next").disabled = true;
    $("next").textContent = "Lanjut otomatis…";
    setTimeout(() => goNextQuestion(true), 420);
  }
}

function playCelebration() {
  // Confetti mini + overlay emoji meriah
  miniConfetti(true);
  showReactOverlay("🎉", "Hebat sekali!", "correct");
  // Nada ekstra meriah
  setTimeout(() => tone("win"), 180);
}

function playEncouragement() {
  // Tanpa konfeti saat salah — hanya penyemangat
  showReactOverlay("💪", "Semangat! Coba lagi nanti ya", "encourage");
}

function showReactOverlay(emoji, text, kind) {
  let el = $("reactOverlay");
  if (!el) return;
  el.innerHTML = `<div class="react-bubble ${kind}"><span class="react-emoji">${emoji}</span><span class="react-text">${text}</span></div>`;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 1800);
}

/** Konfeti: ukuran random, jatuh beda kecepatan; dibersihkan setelah semua selesai fade */
function spawnConfettiPieces(box, icons, count) {
  if (!box) return;
  box.innerHTML = "";
  if (box._clearTimer) {
    clearTimeout(box._clearTimer);
    box._clearTimer = null;
  }
  let longest = 0;
  for (let i = 0; i < count; i++) {
    const s = document.createElement("span");
    s.className = "piece";
    s.textContent = icons[Math.random() * icons.length | 0];
    s.style.left = Math.random() * 100 + "%";

    // Ukuran 12–36px
    const size = 12 + Math.random() * 24;
    s.style.fontSize = size + "px";

    // Besar → cenderung lebih lambat; kecil → lebih cepat + noise
    const base = 1.4 + (size - 12) / 24 * 3.2; // ~1.4s … ~4.6s
    const duration = Math.max(1.1, base * (0.65 + Math.random() * 0.75));
    const delay = Math.random() * 1.15; // start tidak bareng
    s.style.animationDuration = duration + "s";
    s.style.animationDelay = delay + "s";

    // Drift & putaran acak
    const drift = (Math.random() * 140 - 70) | 0;
    const spin = (Math.random() > 0.5 ? 1 : -1) * (240 + Math.random() * 480) | 0;
    s.style.setProperty("--drift", drift + "px");
    s.style.setProperty("--spin", spin + "deg");

    longest = Math.max(longest, (duration + delay) * 1000);
    box.appendChild(s);
  }
  // Hapus DOM hanya setelah butir paling lambat selesai fade
  box._clearTimer = setTimeout(() => {
    box.innerHTML = "";
    box._clearTimer = null;
  }, longest + 120);
}

function miniConfetti(isWin) {
  const box = $("confetti");
  const icons = isWin
    ? ["🎉", "⭐", "✨", "🌟", "💚", "🏆", "🎈"]
    : ["💪", "🌱", "✨", "💚", "🌟", "🙌"];
  spawnConfettiPieces(box, icons, isWin ? 36 : 22);
}

/** Detik per soal dari JSON (time_sec), fallback hitung kasar dari panjang teks */
function getQuestionSeconds(q) {
  if (!q) return 15;
  let sec = Number(q.time_sec);
  if (Number.isFinite(sec) && sec > 0) return Math.max(5, Math.min(120, Math.round(sec)));
  const texts = [String(q.q || "")];
  (q.options || []).forEach(o => texts.push(optionText(o)));
  const words = texts.join(" ").trim().split(/\s+/).filter(Boolean).length;
  sec = Math.round(words / 1.6) + 6;
  return Math.max(8, Math.min(90, sec));
}

function recordQuestionTime() {
  if (!qStartedAt) return;
  const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  let sec = Math.max(0, Math.round((now - qStartedAt) / 1000));
  // batasi masuk akal: max time_sec * 2 atau 180
  const cap = Math.max(30, (qTimerTotal || 20) * 2);
  sec = Math.min(sec, cap);
  sessionTimeParts.push(sec);
  qStartedAt = 0;
}

function totalSessionSeconds() {
  return (sessionTimeParts || []).reduce((a, b) => a + (Number(b) || 0), 0);
}

function formatDuration(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m <= 0) return s + " detik";
  return m + " menit " + s + " detik";
}

function modeLabel(mode) {
  if (mode === "nonstop") return "Non-stop Timer";
  if (mode === "timer") return "Mode Timer";
  return "";
}

function modeIcon(mode) {
  if (mode === "nonstop") return "⚡🏆";
  if (mode === "timer") return "⏱️🏅";
  return "";
}

function clearQTimer() {
  if (qTimerInterval) {
    clearInterval(qTimerInterval);
    qTimerInterval = null;
  }
  qTimerLeft = 0;
  qTimerTotal = 0;
  const bar = $("qTimerBar");
  const fill = $("qTimerFill");
  if (bar) bar.hidden = true;
  if (fill) {
    fill.style.width = "100%";
    fill.classList.remove("urgent");
  }
}

/** Beep naik nada (non-stop 5 detik terakhir). long=true → bip panjang */
function timerBeep(remaining, longBeep) {
  if (!soundOn) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const o = audio.createOscillator(), g = audio.createGain();
    const t = audio.currentTime;
    // 5→880, 4→990, 3→1100, 2→1240, 1→1400+ panjang
    const base = 820 + (5 - Math.max(1, Math.min(5, remaining))) * 140;
    o.frequency.value = longBeep ? base + 200 : base;
    o.type = "square";
    const peak = longBeep ? 0.22 : 0.14;
    const dur = longBeep ? 0.38 : 0.09;
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(audio.destination);
    o.start(t); o.stop(t + dur + 0.02);
  } catch (e) {}
}

function startQTimer(q) {
  clearQTimer();
  if (!isTimerLike() || !q) return;
  const total = getQuestionSeconds(q);
  qTimerTotal = total;
  qTimerLeft = total;
  const bar = $("qTimerBar");
  const fill = $("qTimerFill");
  const num = $("qTimerNum");
  if (bar) bar.hidden = false;
  if (num) num.textContent = String(qTimerLeft);
  if (fill) {
    fill.style.width = "100%";
    fill.classList.remove("urgent");
  }
  qTimerInterval = setInterval(() => {
    qTimerLeft--;
    if (num) num.textContent = String(Math.max(0, qTimerLeft));
    if (fill && qTimerTotal > 0) {
      const pct = Math.max(0, (qTimerLeft / qTimerTotal) * 100);
      fill.style.width = pct + "%";
      if (qTimerLeft <= Math.max(3, Math.floor(qTimerTotal * 0.2))) fill.classList.add("urgent");
    }
    // Non-stop: bip naik di 5 detik terakhir
    if (isNonstop() && qTimerLeft > 0 && qTimerLeft <= 5) {
      timerBeep(qTimerLeft, qTimerLeft === 1);
    }
    if (qTimerLeft <= 0) {
      clearQTimer();
      if (!qAnswered) {
        recordQuestionTime();
        qAnswered = true;
        const cur = set[pos];
        if (cur) {
          last.push({ q: cur, choice: -1, ok: false });
          saveProgress();
          document.querySelectorAll(".choice").forEach(b => { b.disabled = true; });
          $("feedback").className = "feedback no";
          $("feedback").textContent = "⏱️ Waktu habis! " + (cur.explain || "Lanjut ke soal berikutnya.");
          tone("no");
          if (celebrateMode) {
            try { showReactOverlay("⏱️", "Waktu habis — semangat terus!", "encourage"); } catch (e) {}
          }
        }
      }
      const delay = isNonstop() ? 280 : 650;
      setTimeout(() => goNextQuestion(true), delay);
    }
  }, 1000);
}

/** Lanjut ke soal berikutnya atau selesai. auto=true dari timer/spasi/nonstop */
function goNextQuestion(auto) {
  clearQTimer();
  clearCountdown();
  if (pos + 1 < set.length) {
    pos++;
    draw();
    saveProgress();
  } else {
    finish();
  }
}

function next() {
  if (!qAnswered && isTimerLike()) {
    // paksa catat waktu jika user tekan Next tanpa jawab di mode normal-ish
  }
  clearQTimer();
  clearCountdown();
  goNextQuestion(false);
}



/** Mulai ujian khusus soal yang masih salah; skor nanti digabung dengan yang sudah benar */
async function beginRetryWrong() {
  // Sesi aktif
  let wrongQs = (last || []).filter(x => !x.ok).map(x => x.q).filter(Boolean);
  let okCount = (last || []).filter(x => x.ok).length;
  let totalCount = (last || []).length;
  const sid = window.__resultSubjectId || (currentSubject && currentSubject.id);

  // Dari riwayat / setelah reload: pakai snapshot yang disimpan
  if (!wrongQs.length && window.__lastWrongQs && window.__lastWrongQs.length) {
    wrongQs = window.__lastWrongQs.slice();
    okCount = Number(window.__lastOkCount) || 0;
    totalCount = Number(window.__lastTotal) || (okCount + wrongQs.length);
  }

  // Riwayat lama: wrongIds → muat bank mapel
  if (!wrongQs.length && window.__lastWrongIds && window.__lastWrongIds.length && sid) {
    try {
      showLoading("Menyiapkan soal latihan...");
      const sub = (CONFIG.SUBJECTS || []).find(s => s.id === sid);
      if (sub) currentSubject = sub;
      const pack = await loadQuestionBank(sid, false);
      const bankList = (pack && pack.list) || [];
      const idset = new Set(window.__lastWrongIds.map(String));
      wrongQs = bankList.filter(q => idset.has(String(q.id)));
      hideLoading();
    } catch (e) {
      hideLoading();
      console.warn(e);
    }
  }

  if (!wrongQs.length) {
    alert("Tidak ada data soal yang perlu dilatih. Silakan main lagi dari awal.");
    return;
  }

  if (!currentSubject && sid) {
    currentSubject = (CONFIG.SUBJECTS || []).find(s => s.id === sid) || currentSubject;
  }

  window.__resultFromHistory = false;
  const baseOkItems = (last || []).filter(x => x.ok).map(a => ({ q: a.q, choice: a.choice, ok: true }));
  // Pastikan total selalu jumlah soal putaran awal (bukan sisa yang salah saja)
  const baseTotal = Math.max(totalCount || 0, okCount + wrongQs.length);
  // Ambil total waktu putaran sebelumnya (dari sesi aktif atau riwayat attempt)
  let baseTime = totalSessionSeconds();
  if (!baseTime && sid) {
    try {
      const att = getAttemptInfo(sid);
      const entry = (att && (att.latest || att.best)) || null;
      if (entry && entry.time_sec) baseTime = Number(entry.time_sec) || 0;
    } catch (e) {}
  }
  // Juga dari flag yang disimpan saat finish sebelumnya
  if (!baseTime && window.__lastTimeSec) baseTime = Number(window.__lastTimeSec) || 0;

  window.__scoreMerge = {
    baseCorrect: okCount,
    baseTotal: baseTotal,
    baseLastOk: baseOkItems,
    subjectId: sid,
    baseTimeSec: baseTime || 0,
    baseMode: sessionModeUsed || window.__lastModeUsed || ""
  };
  start(wrongQs, "Latihan soal yang masih salah", { forceNew: true });
}

async function finish() {
  clearProgress(currentSubject && currentSubject.id);

  let sessionLast = last.slice();
  let good = sessionLast.filter(x => x.ok).length;
  let total = sessionLast.length || 1;
  let mergedNote = "";

  // Gabung dengan soal yang sudah benar sebelumnya (mode "perlu latihan")
  if (window.__scoreMerge && window.__scoreMerge.baseTotal > 0) {
    const m = window.__scoreMerge;
    const baseOk = (m.baseLastOk && m.baseLastOk.length)
      ? m.baseLastOk.slice()
      : [];
    // Gabung jawaban benar sebelumnya + hasil putaran latihan ini
    last = [...baseOk, ...sessionLast];
    // Hitung ulang dari last agar konsisten
    good = last.filter(x => x.ok).length;
    total = Number(m.baseTotal) || last.length;
    // Jika masih kurang dari total (baseOk kosong / data hilang), pakai aritmetika
    if (baseOk.length === 0 && Number(m.baseCorrect) > 0) {
      good = (Number(m.baseCorrect) || 0) + sessionLast.filter(x => x.ok).length;
      total = Number(m.baseTotal) || total;
    }
    mergedNote = ""; // info skor digabung cukup lewat angka benar/total
    // Jangan null dulu — masih dipakai untuk akumulasi waktu di bawah
    window.__scoreMergePendingClear = true;
  }

  const bad = Math.max(0, total - good);
  const score = Math.round(good / total * 100);
  const star = score === 100 ? 5 : score >= 80 ? 4 : score >= 60 ? 3 : score >= 40 ? 2 : 1;

  fillResultIdentity(currentSubject);
  $("score").textContent = score;
  $("right").textContent = good;
  $("wrong").textContent = bad;
  $("earned").textContent = "⭐".repeat(star);
  $("resultTitle").textContent = score === 100 ? `MasyaAllah, ${currentUser.name}!`
    : score >= 80 ? `Hebat sekali, ${currentUser.name}!`
    : score >= 60 ? `Bagus, ${currentUser.name}!`
    : `Kamu hebat karena sudah mencoba, ${currentUser.name}!`;
  const fracHtml = `<span class="result-frac"><b>${good}</b>/<b>${total}</b> benar</span>`;
  const tip = score === 100 ? "Semua jawaban benar! Terus pertahankan semangat belajarmu!"
    : score >= 80 ? "Hasil yang membanggakan! Sedikit lagi menuju nilai sempurna."
    : score >= 60 ? "Kamu sudah belajar banyak. Yuk, perbaiki beberapa soal."
    : "Tidak apa-apa. Kita belajar pelan-pelan bersama. Kamu pasti bisa!";
  // Pesan tepat di bawah judul ucapan
  $("message").innerHTML = tip + " " + fracHtml + (mergedNote || "");

  if ($("retry")) {
    $("retry").disabled = !bad;
    $("retry").title = bad ? ("Coba " + bad + " soal yang masih salah") : "Semua benar";
    const rl = $("retryLabel");
    if (rl) rl.textContent = bad ? ("Latihan " + bad) : "OK";
    else $("retry").textContent = bad ? ("💪 Coba " + bad + " soal yang salah") : "🌟 Semua benar! Main lagi";
  }

  // Badge mode + total waktu (Timer / Non-stop) — termasuk waktu putaran sebelumnya bila merge
  let modeUsed = sessionModeUsed || "";
  let timeSec = totalSessionSeconds();
  if (window.__scoreMerge && (window.__scoreMerge.baseTimeSec > 0 || window.__scoreMerge.baseMode)) {
    timeSec = (Number(window.__scoreMerge.baseTimeSec) || 0) + timeSec;
    if (!modeUsed) modeUsed = window.__scoreMerge.baseMode || "";
  }
  window.__lastTimeSec = timeSec;
  window.__lastModeUsed = modeUsed;
  const badge = $("resultModeBadge");
  const timeEl = $("resultTimeSpent");
  if (badge) {
    if (modeUsed === "timer" || modeUsed === "nonstop") {
      badge.hidden = false;
      badge.className = "result-mode-badge mode-" + modeUsed;
      badge.innerHTML = `<span class="mode-badge-ico">${modeIcon(modeUsed)}</span><span>${modeLabel(modeUsed)}</span>`;
    } else {
      badge.hidden = true;
      badge.innerHTML = "";
      badge.className = "result-mode-badge";
    }
  }
  if (timeEl) {
    if ((modeUsed === "timer" || modeUsed === "nonstop") && timeSec > 0) {
      timeEl.hidden = false;
      timeEl.textContent = "⏳ Total waktu: " + formatDuration(timeSec);
    } else {
      timeEl.hidden = true;
      timeEl.textContent = "";
    }
  }
  if (window.__scoreMergePendingClear) {
    window.__scoreMerge = null;
    window.__scoreMergePendingClear = false;
  }
  const ws = $("wrongSummary");
  if (ws) {
    ws.disabled = !bad;
    ws.title = bad ? "Ketuk untuk mengerjakan ulang " + bad + " soal yang masih salah" : "Tidak ada soal yang perlu dilatih";
  }

  // Riwayat lokal + badge card = skor tertinggi yang menang
  if (currentSubject && currentSubject.id) {
    // last sudah digabung di atas jika mode perlu-latihan
    const wrongNow = (last || []).filter(x => !x.ok);
    const wrongQs = wrongNow.map(x => x.q).filter(Boolean);
    const wrongIds = wrongQs.map(q => q.id).filter(id => id != null);
    window.__lastWrongQs = wrongQs;
    window.__lastWrongIds = wrongIds;
    window.__lastOkCount = good;
    window.__lastTotal = total;
    window.__lastAnswers = (last || []).slice();
    saveAttempt(currentSubject.id, {
      score,
      correct: good,
      total: total,
      at: new Date().toISOString(),
      wrongIds,
      wrongQs,
      answers: last,
      mode: modeUsed || "",
      time_sec: timeSec || 0
    });
  }

  showLoading("Sedang menghitung & menyimpan hasilmu...");
  await new Promise(r => setTimeout(r, 350));
  try {
    await submitScoreSeamless({
      userId: currentUser.id, name: currentUser.name, subject: currentSubject.id,
      score, correct: good, total: total,
      mode: modeUsed || "",
      time_sec: timeSec || 0
    });
  } catch (e) {}
  hideLoading();

  window.__resultFromHistory = false;
  window.__resultSubjectId = currentSubject && currentSubject.id;
  if ($("review")) {
    $("review").disabled = !last.length;
    $("review").title = last.length ? "Lihat pembahasan tiap soal" : "";
  }
  if ($("again")) { $("again").disabled = false; $("again").textContent = "🔁 Main lagi"; }
  setResultAchievedNow();
  page("result");
  confetti();
  if (score >= 80) tone("win"); else tone("finish");
  try { renderSubjects(); } catch (e) {}
  loadHall();
}


function review() {
  $("reviews").innerHTML = last.map((a, i) => `
    <article class="review ${a.ok ? "ok" : ""}">
      <span class="tag">${a.ok ? "✅ JAWABAN BENAR" : "💪 PERLU DIULANG"} • ${a.q.topic}</span>
      <h3>${i + 1}. ${a.q.q}</h3>
      <p><b>Jawaban ${currentUser.name}:</b> ${optionText(a.q.options[a.choice])}</p>
      ${a.ok ? "" : `<p><b>Jawaban benar:</b> <b style="color:#176b55">${optionText(a.q.options[a.q.answer])}</b></p>`}
      <p>${a.q.explain}</p>
    </article>`).join("");
  page("reviewPage");
}

async function loadHall() {
  const res = await api("hallOfFame", {});
  const box = $("hallList");
  if (!res.ok || !res.hall || !res.hall.length) {
    box.innerHTML = "<p class='muted'>Belum ada rekor. Jadilah yang pertama!</p>";
    return;
  }
  const bySub = {};
  res.hall.forEach(h => {
    if (!bySub[h.subject]) bySub[h.subject] = [];
    bySub[h.subject].push(h);
  });
  let html = "";
  CONFIG.SUBJECTS.forEach(s => {
    const list = (bySub[s.id] || []).slice(0, 5);
    if (!list.length) return;
    html += `<div class="hall-group"><h4>${s.emoji} ${s.name}</h4><ol>`;
    list.forEach(h => {
      let t = "";
      if (h.achieved_at) {
        const d = new Date(h.achieved_at);
        if (!isNaN(d)) {
          t = d.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
        }
      }
      const correct = (h.correct != null && h.correct !== "") ? Number(h.correct) : null;
      const total = (h.total != null && h.total !== "") ? Number(h.total) : null;
      let detail = "";
      if (total != null && total > 0 && correct != null) {
        detail = ` · ${correct}/${total} benar`;
      }
      html += `<li><b>${esc(h.name)}</b> — skor <b>${h.score}</b>${detail}` +
        (t ? ` <small class="hall-time">${t}</small>` : "") + `</li>`;
    });
    html += `</ol></div>`;
  });
  box.innerHTML = html || "<p class='muted'>Belum ada rekor.</p>";
}


async function downloadScoresCsv() {
  const btn = $("btnDownloadScores");
  if (btn) { btn.disabled = true; btn.textContent = "Menyiapkan…"; }
  try {
    let rows = [];
    const res = await api("listScores", { token: adminToken });
    if (res && res.ok && Array.isArray(res.scores)) {
      rows = res.scores;
    } else {
      // fallback: baca dari tabel yang sudah tampil
      document.querySelectorAll("#scoresTable tbody tr").forEach(tr => {
        const tds = tr.querySelectorAll("td");
        if (tds.length >= 6) {
          rows.push({
            name: tds[1].innerText.trim(),
            subject: tds[2].innerText.trim(),
            score: tds[3].innerText.trim(),
            correct: (tds[4].innerText || "").split("/")[0],
            total: (tds[4].innerText || "").split("/")[1],
            created_at: tds[5].innerText.trim()
          });
        }
      });
    }
    if (!rows.length) {
      alert("Belum ada data skor untuk diunduh.");
      return;
    }
    const escCsv = (v) => {
      const s = String(v == null ? "" : v);
      if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    };
    const header = ["nama", "mapel", "skor", "benar", "total", "waktu", "user_id", "id"];
    const lines = [header.join(",")];
    rows.forEach(r => {
      const ct = r.created_at ? (typeof r.created_at === "string" ? r.created_at : new Date(r.created_at).toISOString()) : "";
      lines.push([
        escCsv(r.name), escCsv(r.subject), escCsv(r.score),
        escCsv(r.correct), escCsv(r.total), escCsv(ct),
        escCsv(r.user_id || ""), escCsv(r.id || "")
      ].join(","));
    });
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = "rekap-nilai-petualangan-pintar-" + stamp + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) {
    alert("Gagal mengunduh: " + (e.message || e));
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "⬇️ Unduh rekap CSV"; }
  }
}

function shareWA() {
  const text = encodeURIComponent(
    "Halo! Aku baru saja latihan di *Petualangan Pintar*\n" +
    "Nama: " + (currentUser ? currentUser.name : "") + "\n" +
    "Yuk ikut belajar juga!\n" +
    "https://tes.silverhawk.web.id"
  );
  window.open("https://wa.me/?text=" + text, "_blank");
}

/** Buat gambar kartu skor (Canvas) untuk dibagikan */
function buildResultCardBlob() {
  return new Promise((resolve) => {
    const nama = (currentUser && currentUser.name) || "Siswa";
    const mapel = (currentSubject && currentSubject.name) || "Latihan";
    const emoji = (currentSubject && currentSubject.emoji) || "📘";
    const score = ($("score") && $("score").textContent) || "0";
    const right = ($("right") && $("right").textContent) || "0";
    const wrong = ($("wrong") && $("wrong").textContent) || "0";
    const stars = ($("earned") && $("earned").textContent) || "";
    const title = ($("resultTitle") && $("resultTitle").textContent) || "Hasil latihan";

    const W = 720, H = 960;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");

    // Background
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0f766e");
    g.addColorStop(0.45, "#134e4a");
    g.addColorStop(1, "#0b1220");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Card panel
    roundRect(ctx, 48, 60, W - 96, H - 140, 28);
    ctx.fillStyle = "rgba(255,255,255,0.96)";
    ctx.fill();

    ctx.textAlign = "center";
    ctx.fillStyle = "#0f766e";
    ctx.font = "bold 28px system-ui,Segoe UI,sans-serif";
    ctx.fillText("Petualangan Pintar", W / 2, 120);

    ctx.font = "48px system-ui,Segoe UI,sans-serif";
    ctx.fillText(emoji, W / 2, 185);

    ctx.fillStyle = "#0b1220";
    ctx.font = "bold 32px system-ui,Segoe UI,sans-serif";
    wrapText(ctx, title, W / 2, 235, W - 160, 38);

    // Nama & mapel eye-catching
    ctx.fillStyle = "#0f766e";
    ctx.font = "bold 34px system-ui,Segoe UI,sans-serif";
    ctx.fillText(nama, W / 2, 310);
    ctx.fillStyle = "#134e4a";
    ctx.font = "bold 28px system-ui,Segoe UI,sans-serif";
    ctx.fillText(emoji + " " + mapel, W / 2, 348);

    let metaLine = "";
    let descLine = "";
    if (currentSubject) {
      const m = subjectMeta(currentSubject);
      const parts = [];
      if (m.jenjang) parts.push(m.jenjang);
      if (m.kelas != null) parts.push("Kelas " + m.kelas);
      if (m.sem) parts.push("Semester " + m.sem);
      metaLine = parts.join(" · ");
      descLine = (currentSubject.desc || "").trim();
    }
    ctx.fillStyle = "#5a7a70";
    ctx.font = "600 18px system-ui,Segoe UI,sans-serif";
    if (metaLine) ctx.fillText(metaLine, W / 2, 380);
    if (descLine) {
      ctx.font = "600 16px system-ui,Segoe UI,sans-serif";
      wrapText(ctx, descLine, W / 2, 408, W - 180, 22);
    }

    // Score circle
    ctx.beginPath();
    ctx.arc(W / 2, 520, 110, 0, Math.PI * 2);
    ctx.fillStyle = "#16a34a";
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 84px system-ui,Segoe UI,sans-serif";
    ctx.fillText(String(score), W / 2, 550);
    ctx.font = "600 22px system-ui,Segoe UI,sans-serif";
    ctx.fillText("NILAI", W / 2, 585);

    ctx.fillStyle = "#0b1220";
    ctx.font = "600 26px system-ui,Segoe UI,sans-serif";
    ctx.fillText("✅ Benar: " + right + "    💪 Latihan: " + wrong, W / 2, 680);
    if (stars) {
      ctx.font = "40px system-ui,Segoe UI,sans-serif";
      ctx.fillText(stars, W / 2, 740);
    }

    ctx.fillStyle = "#5a7a70";
    ctx.font = "600 18px system-ui,Segoe UI,sans-serif";
    ctx.fillText("tes.silverhawk.web.id", W / 2, 820);
    ctx.fillText("Silverhawk Network", W / 2, 848);

    c.toBlob((blob) => resolve(blob), "image/png");
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text || "").split(/\s+/);
  let line = "";
  let yy = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = words[i];
      yy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

async function shareResultWA() {
  const nama = (currentUser && currentUser.name) || "Siswa";
  const mapel = (currentSubject && currentSubject.name) || "latihan";
  const score = ($("score") && $("score").textContent) || "-";
  const right = ($("right") && $("right").textContent) || "-";
  const wrong = ($("wrong") && $("wrong").textContent) || "-";
  const text =
    "Hasil Petualangan Pintar\n\n" +
    "Nama: " + nama + "\n" +
    "Mapel: " + mapel + "\n" +
    "Nilai: " + score + "\n" +
    "Benar: " + right + " / Perlu latihan: " + wrong + "\n\n" +
    "Aku sudah coba, seru! Yuk ikut latihan juga\n" +
    "Daftar gratis di:\nhttps://tes.silverhawk.web.id";

  const btn = $("btnShareResult");
  const oldLabel = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "Menyiapkan gambar…"; }

  try {
    const blob = await buildResultCardBlob();
    if (!blob) throw new Error("blob gagal");
    const file = new File([blob], "hasil-petualangan-pintar.png", { type: "image/png" });

    // 1) Web Share API (HP modern) — gambar + teks sekaligus
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: "Hasil Petualangan Pintar",
        text: text
      });
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ files: [file], title: "Hasil Petualangan Pintar", text: text });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }

    // 2) Fallback: unduh gambar + buka WA dengan teks
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hasil-petualangan-pintar.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);

    alert("Gambar hasil skor sudah diunduh.\nLampirkan gambar itu di WhatsApp, teksnya sudah disiapkan.");
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
  } catch (e) {
    console.warn(e);
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = oldLabel || "📲 Bagikan hasil ke WhatsApp"; }
  }
}

function tone(kind) {
  if (!soundOn) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    // Volume lebih besar + pola selebrasi lebih jelas
    let seq, peak, gap, dur;
    if (kind === "yes") {
      seq = [523, 659, 784]; peak = 0.28; gap = 0.11; dur = 0.22;
    } else if (kind === "win") {
      seq = [523, 659, 784, 1046, 784, 1046]; peak = 0.32; gap = 0.13; dur = 0.25;
    } else if (kind === "no") {
      seq = [392, 330]; peak = 0.22; gap = 0.14; dur = 0.2;
    } else {
      seq = [440, 554]; peak = 0.2; gap = 0.12; dur = 0.18;
    }
    seq.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      const t = audio.currentTime + i * gap;
      o.frequency.value = f;
      o.type = kind === "no" ? "triangle" : "sine";
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(audio.destination);
      o.start(t); o.stop(t + dur + 0.02);
    });
  } catch (e) {}
}

function confetti() {
  const box = $("confetti");
  const icons = ["🎉", "⭐", "✨", "🌟", "💚", "🏆", "🎈", "🎊"];
  spawnConfettiPieces(box, icons, 55);
}


/* ========== Admin: permintaan soal & notifikasi WA ========== */
async function loadAdminRequests() {
  const msg = $("reqAdminMsg");
  const sel = $("reqPickSelect");
  // isi dropdown mapel app
  const ns = $("notifySubjectId");
  if (ns && !ns._filled) {
    ns._filled = true;
    (CONFIG.SUBJECTS || []).forEach(s => {
      const o = document.createElement("option");
      o.value = s.id;
      o.textContent = (s.emoji ? s.emoji + " " : "") + s.name;
      ns.appendChild(o);
    });
  }
  if (msg) msg.textContent = "Memuat permintaan…";
  const res = await api("listQuestionRequests", { token: adminToken });
  if (!res.ok) {
    if (msg) msg.textContent = res.error || "Gagal memuat permintaan";
    window.__adminRequests = [];
    if (sel) sel.innerHTML = "<option value=\"\">— tidak ada data —</option>";
    return;
  }
  const rows = res.requests || [];
  window.__adminRequests = rows;
  if (msg) msg.textContent = rows.length + " permintaan";
  if (!sel) return;
  if (!rows.length) {
    sel.innerHTML = "<option value=\"\">— belum ada permintaan —</option>";
    return;
  }
  sel.innerHTML = rows.map((r, i) => {
    const label = `${r.name || "?"} · ${r.mapel || "?"} · ${r.kelas || "?"} · ${r.semester || ""} · ${(r.created_at || "").slice(0, 16)}`;
    return `<option value="${i}">${esc(label)}</option>`;
  }).join("");
  fillNotifyFormFromRequest(0);
}

function fillNotifyFormFromRequest(idx) {
  const rows = window.__adminRequests || [];
  const r = rows[idx];
  if (!r) return;
  if ($("notifyName")) $("notifyName").value = r.name || "";
  if ($("notifyKelas")) $("notifyKelas").value = r.kelas || "";
  if ($("notifySemester")) $("notifySemester").value = r.semester || "";
  if ($("notifyMapel")) $("notifyMapel").value = r.mapel || "";
  if ($("notifyWa")) $("notifyWa").value = r.wa || "";
  if ($("notifySubjectId")) {
    // coba cocokkan mapel ke subject id
    const sub = (CONFIG.SUBJECTS || []).find(s =>
      s.id === r.mapel || s.name.toLowerCase() === String(r.mapel || "").toLowerCase()
    );
    $("notifySubjectId").value = sub ? sub.id : "";
  }
  buildNotifyMessage();
  renderNotifyPreviewCard();
}

function buildNotifyMessage() {
  const nama = ($("notifyName") && $("notifyName").value) || "Siswa";
  const mapel = ($("notifyMapel") && $("notifyMapel").value) || "mapel";
  const kelas = ($("notifyKelas") && $("notifyKelas").value) || "";
  const sem = ($("notifySemester") && $("notifySemester").value) || "";
  const tpl = ($("notifyTemplate") && $("notifyTemplate").value) || "added";
  let body = "";
  if (tpl === "added") {
    body =
      `Assalamu'alaikum ${nama},%0A%0A` +
      `Alhamdulillah, permintaan penambahan soal Anda sudah *berhasil ditambahkan* di Petualangan Pintar.%0A%0A` +
      `*Mapel:* ${mapel}%0A` +
      (kelas ? `*Kelas / jenjang:* ${kelas}%0A` : "") +
      (sem ? `*Semester:* ${sem}%0A` : "") +
      `%0ASilakan buka aplikasi dan coba latihan soalnya ya. Semangat belajar! 🌟%0A` +
      `tes.silverhawk.web.id`;
  } else {
    body =
      `Assalamu'alaikum ${nama},%0A%0A` +
      `Terima kasih atas permintaannya. Tim kami sedang memproses penambahan soal *${mapel}*.%0A` +
      `Kami kabari lagi setelah siap.`;
  }
  // tampilkan versi readable di textarea (tanpa %0A)
  if ($("notifyMsg")) $("notifyMsg").value = body.replace(/%0A/g, "\n");
  return body;
}

function resolveNotifySubject() {
  const sid = ($("notifySubjectId") && $("notifySubjectId").value) || "";
  if (sid) return (CONFIG.SUBJECTS || []).find(s => s.id === sid) || null;
  const mapel = ($("notifyMapel") && $("notifyMapel").value) || "";
  return (CONFIG.SUBJECTS || []).find(s =>
    s.name.toLowerCase() === mapel.toLowerCase() || s.id === mapel
  ) || null;
}

function renderNotifyPreviewCard() {
  const box = $("notifyCardPreview");
  if (!box) return;
  const sub = resolveNotifySubject();
  const mapel = (sub && sub.name) || ($("notifyMapel") && $("notifyMapel").value) || "Mapel";
  const emoji = (sub && sub.emoji) || "📚";
  const kelas = ($("notifyKelas") && $("notifyKelas").value) || "";
  const sem = ($("notifySemester") && $("notifySemester").value) || "";
  const meta = [kelas, sem].filter(Boolean).join(" · ");
  box.innerHTML = `
    <div class="notify-card-mock">
      <div class="ncm-emoji">${emoji}</div>
      <div class="ncm-body">
        <div class="ncm-title">${esc(mapel)}</div>
        <div class="ncm-meta">${esc(meta || "Siap dilatih")}</div>
        <div class="ncm-badge">✅ Soal baru tersedia</div>
      </div>
    </div>`;
}

async function generateSubjectHeaderBlob() {
  const sub = resolveNotifySubject();
  const mapel = (sub && sub.name) || ($("notifyMapel") && $("notifyMapel").value) || "Mapel";
  const emoji = (sub && sub.emoji) || "📚";
  const kelas = ($("notifyKelas") && $("notifyKelas").value) || "";
  const sem = ($("notifySemester") && $("notifySemester").value) || "";
  const W = 900, H = 500;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  // background
  const grd = ctx.createLinearGradient(0, 0, W, H);
  grd.addColorStop(0, "#ecfdf5");
  grd.addColorStop(1, "#d1fae5");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, W, H);
  // card
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, 48, 48, W - 96, H - 96, 28);
  ctx.fill();
  ctx.strokeStyle = "#99f6e4";
  ctx.lineWidth = 4;
  roundRect(ctx, 48, 48, W - 96, H - 96, 28);
  ctx.stroke();
  // emoji
  ctx.font = "90px system-ui,Segoe UI,sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(emoji, W / 2, 180);
  // title
  ctx.fillStyle = "#065f46";
  ctx.font = "800 42px system-ui,Segoe UI,sans-serif";
  ctx.fillText(mapel, W / 2, 250);
  // meta
  ctx.fillStyle = "#0f766e";
  ctx.font = "700 24px system-ui,Segoe UI,sans-serif";
  const meta = [kelas, sem].filter(Boolean).join(" · ") || "Paket soal siap";
  ctx.fillText(meta, W / 2, 295);
  // badge
  ctx.fillStyle = "#176b55";
  roundRect(ctx, W / 2 - 160, 330, 320, 52, 26);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "800 22px system-ui,Segoe UI,sans-serif";
  ctx.fillText("✅ Soal baru tersedia", W / 2, 364);
  // footer
  ctx.fillStyle = "#64748b";
  ctx.font = "600 18px system-ui,Segoe UI,sans-serif";
  ctx.fillText("Petualangan Pintar · tes.silverhawk.web.id", W / 2, 440);
  return new Promise(resolve => c.toBlob(b => resolve(b), "image/png"));
}

async function sendNotifyWA() {
  let wa = ($("notifyWa") && $("notifyWa").value || "").replace(/\D/g, "");
  if (!wa) { alert("Isi nomor WA penerima dulu (contoh 62812…)."); return; }
  if (wa.startsWith("0")) wa = "62" + wa.slice(1);
  buildNotifyMessage();
  const text = ($("notifyMsg") && $("notifyMsg").value || "").trim();
  const encoded = encodeURIComponent(text);

  // Generate kartu header soal → unduh + buka WA
  try {
    showLoading("Menyiapkan kartu soal…");
    const blob = await generateSubjectHeaderBlob();
    hideLoading();
    if (blob) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "soal-siap-" + Date.now() + ".png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    }
  } catch (e) {
    hideLoading();
  }

  // Tandai selesai di sheet (opsional)
  const idx = $("reqPickSelect") ? $("reqPickSelect").value : "";
  const rows = window.__adminRequests || [];
  const req = rows[idx];
  if (req && req.id) {
    api("markQuestionRequestDone", { token: adminToken, id: req.id, wa }).catch(() => {});
  }

  const url = `https://wa.me/${wa}?text=${encoded}`;
  window.open(url, "_blank");
  alert("Kartu gambar sudah diunduh. Lampirkan manual di chat WhatsApp ya (browser membatasi kirim gambar otomatis).");
}


/* ADMIN */
function showAdmin() {
  adminToken = sessionStorage.getItem("pp_admin_token") || null;
  $("adminLoginBox").style.display = adminToken ? "none" : "block";
  $("adminDash").style.display = adminToken ? "block" : "none";
  page("admin");
  if (adminToken) { loadAdminUsers().then(refreshUnlockSelects); loadAdminConfig(); refreshQuestionModeFromServer().then(loadQModeRadios); setupUploadSubjectSelect(); refreshSheetCounts(); }
}

async function doAdminLogin() {
  const pw = $("adminPass").value;
  $("adminError").textContent = "";
  const res = await api("adminLogin", { password: pw });
  if (!res.ok) { $("adminError").textContent = res.error || "Gagal login"; return; }
  adminToken = res.token;
  sessionStorage.setItem("pp_admin_token", adminToken);
  $("adminLoginBox").style.display = "none";
  $("adminDash").style.display = "block";
  loadAdminUsers().then(refreshUnlockSelects); loadAdminConfig(); refreshQuestionModeFromServer().then(loadQModeRadios); setupUploadSubjectSelect(); refreshSheetCounts();
}

function adminLogout() {
  adminToken = null;
  sessionStorage.removeItem("pp_admin_token");
  showAuth("login");
}

function esc(s) {
  const d = document.createElement("div");
  d.textContent = s || "";
  return d.innerHTML;
}

function unlockedText(u) {
  let arr = u.unlocked_paid;
  if (typeof arr === "string") {
    try { arr = JSON.parse(arr || "[]"); } catch (e) { arr = []; }
  }
  if (!Array.isArray(arr)) arr = [];
  return arr.length ? arr.join(", ") : "-";
}

function syncBulkBtn(tableId, btnId, checkAllId) {
  const boxes = document.querySelectorAll(`#${tableId} tbody .row-check`);
  const n = [...boxes].filter(c => c.checked).length;
  const btn = $(btnId);
  if (btn) {
    btn.disabled = n === 0;
    btn.textContent = n ? `🗑️ Hapus terpilih (${n})` : "🗑️ Hapus terpilih";
  }
  const all = $(checkAllId);
  if (all && boxes.length) {
    all.checked = n === boxes.length;
    all.indeterminate = n > 0 && n < boxes.length;
  } else if (all) {
    all.checked = false;
    all.indeterminate = false;
  }
}

function wireRowChecks(tableId, btnId, checkAllId) {
  const tbody = $(tableId).querySelector("tbody");
  tbody.querySelectorAll(".row-check").forEach(c => {
    c.onchange = () => syncBulkBtn(tableId, btnId, checkAllId);
  });
  const all = $(checkAllId);
  if (all) {
    all.checked = false;
    all.indeterminate = false;
    all.onchange = () => {
      tbody.querySelectorAll(".row-check").forEach(c => { c.checked = all.checked; });
      syncBulkBtn(tableId, btnId, checkAllId);
    };
  }
  syncBulkBtn(tableId, btnId, checkAllId);
}

async function loadAdminUsers() {
  const tbody = $("usersTable").querySelector("tbody");
  const msg = $("usersMsg");
  if (msg) msg.textContent = "Memuat…";
  const res = await api("adminListUsers", { token: adminToken });
  if (!res.ok) {
    if (msg) msg.textContent = "";
    tbody.innerHTML = `<tr><td colspan="6"><b style="color:#c0392b">${esc(res.error || "Gagal memuat")}</b><br><small>Deploy ulang apps-script/Code.gs, pastikan ADMIN_PASSWORD, lalu login admin lagi.</small></td></tr>`;
    syncBulkBtn("usersTable", "btnDeleteUsers", "checkAllUsers");
    return;
  }
  if (msg) msg.textContent = (res.users || []).length + " user";
  adminUsersCache = res.users || [];
  window.__adminUsersCache = adminUsersCache.slice();
  refreshUnlockSelects && refreshUnlockSelects();
  renderAdminUsersTable(window.__adminUsersCache);
  bindSimpleTableSort("usersTable", "__adminUsersCache", (rows) => {
    adminUsersCache = rows || [];
    renderAdminUsersTable(rows);
  });
}

function renderAdminUsersTable(rows) {
  const tbody = $("usersTable").querySelector("tbody");
  if (!tbody) return;
  const q = (($("userSearch") && $("userSearch").value) || "").toLowerCase();
  const users = (rows || []).filter(u => !q || (u.name || "").toLowerCase().includes(q));
  tbody.innerHTML = users.map(u => {
    const created = u.created_at ? new Date(u.created_at).toLocaleDateString("id-ID") : "-";
    const last = u.last_login ? fmtDateTimeFull(u.last_login) : "-";
    return `<tr data-uid="${esc(u.id)}">
      <td class="td-check"><input type="checkbox" class="row-check" value="${esc(u.id)}"></td>
      <td><b>${esc(u.name)}</b><br><small class="mono">${esc((u.id || "").slice(0, 8))}…</small></td>
      <td>${created}</td>
      <td>${last}</td>
      <td>${esc(unlockedText(u))}</td>
      <td class="aksi-cell">
        <button class="mini" data-unlock="${esc(u.id)}" title="Unlock mapel">🔓</button>
        <button class="mini" data-rename="${esc(u.id)}" data-name="${esc(u.name)}" title="Ubah nama">✏️</button>
        <button class="mini" data-resetpw="${esc(u.id)}" data-name="${esc(u.name)}" title="Reset password">🔑</button>
        <button class="mini danger" data-deluser="${esc(u.id)}" data-name="${esc(u.name)}" title="Hapus user">🗑️</button>
      </td>
    </tr>`;
  }).join("") || `<tr><td colspan="6">Belum ada user</td></tr>`;
  wireRowChecks("usersTable", "btnDeleteUsers", "checkAllUsers");
  bindShiftCheckboxes("usersTable");
  tbody.querySelectorAll("[data-unlock]").forEach(b => {
    b.onclick = async () => {
      const sub = prompt("Mapel ID untuk di-unlock (contoh: pai):");
      if (!sub) return;
      const r = await api("adminUnlockSubject", { token: adminToken, userId: b.dataset.unlock, subjectId: sub.trim() });
      alert(r.ok ? "✅ Unlocked" : (r.error || "Gagal"));
      if (r.ok) loadAdminUsers();
    };
  });
  tbody.querySelectorAll("[data-rename]").forEach(b => {
    b.onclick = async () => {
      const name = prompt("Nama baru:", b.dataset.name);
      if (!name || !name.trim()) return;
      const r = await api("adminRenameUser", { token: adminToken, userId: b.dataset.rename, name: name.trim() });
      alert(r.ok ? "✅ Nama diubah" : (r.error || "Gagal"));
      if (r.ok) loadAdminUsers();
    };
  });
  tbody.querySelectorAll("[data-resetpw]").forEach(b => {
    b.onclick = async () => {
      const pw = prompt("Password baru untuk " + b.dataset.name + " (min 4 karakter):");
      if (!pw || pw.length < 4) return;
      const r = await api("adminResetPassword", { token: adminToken, userId: b.dataset.resetpw, password: pw });
      alert(r.ok ? "✅ Password direset" : (r.error || "Gagal"));
    };
  });
  tbody.querySelectorAll("[data-deluser]").forEach(b => {
    b.onclick = async () => {
      if (!confirm("Hapus user \"" + b.dataset.name + "\"? Tidak bisa dibatalkan.")) return;
      const r = await api("adminDeleteUser", { token: adminToken, userId: b.dataset.deluser });
      alert(r.ok ? "✅ User dihapus" : (r.error || "Gagal"));
      if (r.ok) loadAdminUsers();
    };
  });
}

async function bulkDeleteUsers() {
  const ids = [...document.querySelectorAll("#usersTable tbody .row-check:checked")].map(c => c.value);
  if (!ids.length) return;
  if (!confirm(`Hapus ${ids.length} user terpilih? Tidak bisa dibatalkan.`)) return;
  const btn = $("btnDeleteUsers");
  if (btn) { btn.disabled = true; btn.textContent = "Menghapus…"; }
  const res = await api("adminDeleteUsers", { token: adminToken, userIds: ids });
  if (res.ok) {
    alert(`✅ ${res.deleted || ids.length} user dihapus`);
    loadAdminUsers();
  } else {
    // fallback: hapus satu per satu
    let ok = 0;
    for (const id of ids) {
      const r = await api("adminDeleteUser", { token: adminToken, userId: id });
      if (r.ok) ok++;
    }
    alert(ok ? `✅ ${ok}/${ids.length} user dihapus` : (res.error || "Gagal"));
    loadAdminUsers();
  }
}


function modeCellHtml(mode) {
  if (mode === "nonstop") return `<td class="mode-cell mode-nonstop" title="Non-stop Timer">⚡ Non-stop</td>`;
  if (mode === "timer") return `<td class="mode-cell mode-timer" title="Mode Timer">⏱️ Timer</td>`;
  return `<td class="mode-cell">—</td>`;
}

function renderAdminScoresTable(rows) {
  const tbody = document.querySelector("#scoresTable tbody");
  if (!tbody) return;
  const sorted = sortAdminScores(rows || []);
  tbody.innerHTML = sorted.map(r => {
    const t = r.created_at ? new Date(r.created_at).toLocaleString("id-ID") : "-";
    const dur = (r.time_sec != null && Number(r.time_sec) > 0) ? formatDuration(r.time_sec) : "—";
    return `<tr data-sid="${esc(r.id)}">
      <td class="td-check"><input type="checkbox" class="row-check" value="${esc(r.id)}"></td>
      <td>${esc(r.name)}</td>
      <td>${esc(r.subject)}</td>
      <td><b>${r.score}</b></td>
      <td>${r.correct}/${r.total}</td>
      ${modeCellHtml(r.mode)}
      <td>${esc(dur)}</td>
      <td>${t}</td>
      <td class="aksi-cell">
        <button class="mini" data-editscore="${esc(r.id)}" data-score="${r.score}" data-correct="${r.correct}" data-total="${r.total}" title="Ubah skor">✏️</button>
        <button class="mini danger" data-delscore="${esc(r.id)}" data-name="${esc(r.name)}" title="Hapus skor">🗑️</button>
      </td>
    </tr>`;
  }).join("") || `<tr><td colspan="9">Belum ada data</td></tr>`;

  wireRowChecks("scoresTable", "btnDeleteScores", "checkAllScores");
  bindShiftCheckboxes("scoresTable");

  tbody.querySelectorAll("[data-editscore]").forEach(b => {
    b.onclick = async () => {
      const score = prompt("Skor baru (0–100):", b.dataset.score);
      if (score == null || score === "") return;
      const n = Number(score);
      if (isNaN(n) || n < 0 || n > 100) { alert("Skor tidak valid"); return; }
      const r = await api("adminUpdateScore", {
        token: adminToken, id: b.dataset.editscore, score: n
      });
      alert(r.ok ? "✅ Skor diperbarui" : (r.error || "Gagal"));
      if (r.ok) loadAdminScores();
    };
  });
  tbody.querySelectorAll("[data-delscore]").forEach(b => {
    b.onclick = async () => {
      if (!confirm("Hapus skor " + b.dataset.name + "?")) return;
      const r = await api("adminDeleteScore", { token: adminToken, id: b.dataset.delscore });
      alert(r.ok ? "✅ Skor dihapus" : (r.error || "Gagal"));
      if (r.ok) loadAdminScores();
    };
  });
  updateScoreSortIndicators();
}

let adminScoreSort = { key: "created_at", dir: "desc", key2: "", dir2: "asc" };

function sortAdminScores(rows) {
  const keys = [];
  if (adminScoreSort.key) keys.push({ key: adminScoreSort.key, dir: adminScoreSort.dir || "asc" });
  if (adminScoreSort.key2 && adminScoreSort.key2 !== adminScoreSort.key) {
    keys.push({ key: adminScoreSort.key2, dir: adminScoreSort.dir2 || "asc" });
  }
  if (!keys.length) keys.push({ key: "created_at", dir: "desc" });
  return sortRowsGeneric(rows, keys);
}

function updateScoreSortIndicators() {
  const table = $("scoresTable");
  if (!table) return;
  applySortHeaderUI(table, adminScoreSort);
}

function bindAdminScoreSorting() {
  if (window.__scoreSortBound) return;
  window.__scoreSortBound = true;
  const table = $("scoresTable");
  if (!table) return;
  table.querySelectorAll("th.sortable").forEach(th => {
    th.title = (th.title || th.textContent.trim()) + " — klik: sort utama · Ctrl+klik: sort kedua";
    th.addEventListener("click", (e) => {
      const key = th.dataset.sort;
      if (!key) return;
      const multi = !!(e.ctrlKey || e.metaKey);
      if (multi && adminScoreSort.key && key !== adminScoreSort.key) {
        if (adminScoreSort.key2 === key) adminScoreSort.dir2 = adminScoreSort.dir2 === "asc" ? "desc" : "asc";
        else { adminScoreSort.key2 = key; adminScoreSort.dir2 = defaultSortDir(key); }
      } else if (multi && key === adminScoreSort.key) {
        adminScoreSort.dir = adminScoreSort.dir === "asc" ? "desc" : "asc";
      } else {
        if (adminScoreSort.key === key) adminScoreSort.dir = adminScoreSort.dir === "asc" ? "desc" : "asc";
        else { adminScoreSort.key = key; adminScoreSort.dir = defaultSortDir(key); }
        adminScoreSort.key2 = "";
        adminScoreSort.dir2 = "asc";
      }
      renderAdminScoresTable(window.__adminScoresCache || []);
      updateScoreSortIndicators();
    });
  });
}

async function loadAdminScores() {
  const tbody = $("scoresTable").querySelector("tbody");
  const msg = $("scoresMsg");
  if (msg) msg.textContent = "Memuat…";
  const res = await api("listScores", { token: adminToken });
  if (!res.ok) {
    if (msg) msg.textContent = "";
    const h = await api("hallOfFame", {});
    if (!h.ok) {
      tbody.innerHTML = `<tr><td colspan="9"><b style="color:#c0392b">${esc(res.error || "Gagal")}</b><br><small>Deploy ulang Code.gs & login admin lagi.</small></td></tr>`;
      syncBulkBtn("scoresTable", "btnDeleteScores", "checkAllScores");
      return;
    }
    if (msg) msg.textContent = "Fallback Hall of Fame (listScores gagal: " + (res.error || "") + ")";
    const rows = (h.hall || []).slice(0, 50);
    tbody.innerHTML = rows.map(r => {
      const t = r.achieved_at ? new Date(r.achieved_at).toLocaleString("id-ID") : "-";
      return `<tr><td></td><td>${esc(r.name)}</td><td>${esc(r.subject)}</td><td><b>${r.score}</b></td><td>-</td><td>${t}</td><td>-</td></tr>`;
    }).join("") || `<tr><td colspan="9">Belum ada data</td></tr>`;
    syncBulkBtn("scoresTable", "btnDeleteScores", "checkAllScores");
    return;
  }
  const rows = (res.scores || []).slice(0, 300);
  if (msg) msg.textContent = rows.length + " skor";
  window.__adminScoresCache = rows.slice();
  renderAdminScoresTable(rows);
  bindAdminScoreSorting();
}

async function bulkDeleteScores() {
  const ids = [...document.querySelectorAll("#scoresTable tbody .row-check:checked")].map(c => c.value);
  if (!ids.length) return;
  if (!confirm(`Hapus ${ids.length} skor terpilih? Tidak bisa dibatalkan.`)) return;
  const btn = $("btnDeleteScores");
  if (btn) { btn.disabled = true; btn.textContent = "Menghapus…"; }
  const res = await api("adminDeleteScores", { token: adminToken, ids: ids });
  if (res.ok) {
    alert(`✅ ${res.deleted || ids.length} skor dihapus`);
    loadAdminScores();
  } else {
    let ok = 0;
    for (const id of ids) {
      const r = await api("adminDeleteScore", { token: adminToken, id });
      if (r.ok) ok++;
    }
    alert(ok ? `✅ ${ok}/${ids.length} skor dihapus` : (res.error || "Gagal"));
    loadAdminScores();
  }
}

function renderPaidSubjectsList(checkedIds) {
  const box = $("paidSubjectsList");
  if (!box) return;
  const paid = Array.isArray(checkedIds) ? checkedIds : [];
  const subjects = CONFIG.SUBJECTS || [];
  if (!subjects.length) {
    box.innerHTML = "<p class='fine'>Tidak ada mapel di config.</p>";
    return;
  }
  box.innerHTML = subjects.map(s => {
    const on = paid.includes(s.id) ? "checked" : "";
    return `<label class="check"><input type="checkbox" class="paid-sub" value="${s.id}" ${on}> ${s.emoji ? s.emoji + " " : ""}${s.name}</label>`;
  }).join("");
}

async function loadAdminConfig() {
  const res = await api("getConfig");
  const paid = (res.ok && res.paid_subjects) ? res.paid_subjects : (paidSubjects || []);
  renderPaidSubjectsList(paid);
  // Muat juga mode soal dll. sudah ditangani caller terpisah
}

async function savePaid() {
  const paid = [...document.querySelectorAll("#paidSubjectsList .paid-sub:checked")].map(c => c.value);
  const res = await api("adminSetPaid", { token: adminToken, paid_subjects: paid });
  $("configMsg").textContent = res.ok ? "✅ Tersimpan (" + paid.length + " mapel berbayar)" : (res.error || "Gagal");
  if (res.ok) paidSubjects = paid;
}

async function doUnlock() {
  const us = getCSelect('unlockUserSelect');
  const ss = getCSelect('unlockSubjectSelect');
  const userId = us ? us.getValue() : '';
  const subject = ss ? ss.getValue() : '';
  if (!userId) { $("unlockMsg").textContent = "Pilih user terlebih dahulu"; return; }
  if (!subject) { $("unlockMsg").textContent = "Pilih mapel terlebih dahulu"; return; }
  const res = await api("adminUnlock", { token: adminToken, userId, subject });
  $("unlockMsg").textContent = res.ok ? "✅ Unlocked: " + (res.unlocked || []).join(", ") : (res.error || "Gagal");
  if (res.ok) loadAdminUsers();
}

function clampFloatEl(el) {
  if (!el) return;
  const w = el.offsetWidth || 120;
  const h = el.offsetHeight || 48;
  const maxL = Math.max(4, window.innerWidth - w - 4);
  const maxT = Math.max(4, window.innerHeight - h - 4);
  let left = parseFloat(el.style.left);
  let top = parseFloat(el.style.top);
  // Jika masih pakai bottom/right default tanpa left/top numerik
  if (isNaN(left) || isNaN(top)) {
    const r = el.getBoundingClientRect();
    left = r.left;
    top = r.top;
  }
  left = Math.max(4, Math.min(maxL, left));
  top = Math.max(4, Math.min(maxT, top));
  el.style.left = left + "px";
  el.style.top = top + "px";
  el.style.right = "auto";
  el.style.bottom = "auto";
  try {
    localStorage.setItem("pp_float_v2_" + el.id, JSON.stringify({ left: el.style.left, top: el.style.top }));
  } catch (err) {}
}

function makeDraggable(el) {
  if (!el || el._dragBound) return;
  el._dragBound = true;
  let dragging = false, moved = false, startX = 0, startY = 0, origX = 0, origY = 0;
  const onStart = (e) => {
    const t = e.touches ? e.touches[0] : e;
    dragging = true; moved = false;
    startX = t.clientX; startY = t.clientY;
    const r = el.getBoundingClientRect();
    origX = r.left; origY = r.top;
    el.style.transition = "none";
  };
  const onMove = (e) => {
    if (!dragging) return;
    const t = e.touches ? e.touches[0] : e;
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) el.dataset.wasDragged = "1";
    if (e.cancelable) e.preventDefault();
    let nx = origX + dx;
    let ny = origY + dy;
    nx = Math.max(4, Math.min(window.innerWidth - el.offsetWidth - 4, nx));
    ny = Math.max(4, Math.min(window.innerHeight - el.offsetHeight - 4, ny));
    el.style.left = nx + "px";
    el.style.top = ny + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
    moved = true;
  };
  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    el.style.transition = "";
    if (moved) {
      clampFloatEl(el);
      setTimeout(() => { delete el.dataset.wasDragged; }, 50);
    }
  };
  el.addEventListener("mousedown", onStart);
  el.addEventListener("touchstart", onStart, { passive: true });
  window.addEventListener("mousemove", onMove);
  window.addEventListener("touchmove", onMove, { passive: false });
  window.addEventListener("mouseup", onEnd);
  window.addEventListener("touchend", onEnd);

  try {
    const saved = JSON.parse(localStorage.getItem("pp_float_v2_" + el.id) || "null");
    if (saved && saved.left && saved.top) {
      el.style.left = saved.left;
      el.style.top = saved.top;
      el.style.right = "auto";
      el.style.bottom = "auto";
    }
  } catch (err) {}
  // Pastikan selalu di dalam viewport (termasuk setelah restore / ganti lebar layar)
  requestAnimationFrame(() => clampFloatEl(el));
  if (!window.__floatClampResizeBound) {
    window.__floatClampResizeBound = true;
    let rt = null;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        ["floatMode"].forEach(id => clampFloatEl($(id)));
      }, 80);
    });
  }
}

function updateToggleUI() {
  const cBtn = $("toggleCareful");
  const sBtn = $("toggleCelebrate");
  const tBtn = $("toggleTimer");
  const nBtn = $("toggleNonstop");
  if (cBtn) {
    cBtn.classList.toggle("on", carefulMode);
    cBtn.setAttribute("aria-pressed", carefulMode ? "true" : "false");
    const lab = cBtn.querySelector(".tg-label");
    if (lab) lab.textContent = carefulMode ? "Hati-hati ON" : "Hati-hati OFF";
  }
  if (sBtn) {
    sBtn.classList.toggle("on", celebrateMode);
    sBtn.setAttribute("aria-pressed", celebrateMode ? "true" : "false");
    const lab = sBtn.querySelector(".tg-label");
    if (lab) lab.textContent = celebrateMode ? "Selebrasi ON" : "Selebrasi OFF";
  }
  if (tBtn) {
    const on = quizSpeedMode === "timer";
    tBtn.classList.toggle("on", on);
    tBtn.setAttribute("aria-pressed", on ? "true" : "false");
    const lab = tBtn.querySelector(".tg-label");
    if (lab) lab.textContent = on ? "Timer ON" : "Timer OFF";
  }
  if (nBtn) {
    const on = quizSpeedMode === "nonstop";
    nBtn.classList.toggle("on", on);
    nBtn.setAttribute("aria-pressed", on ? "true" : "false");
    const lab = nBtn.querySelector(".tg-label");
    if (lab) lab.textContent = on ? "Non-stop ON" : "Non-stop OFF";
  }
}

function applySpeedModeToActiveQuiz() {
  if (!($("quiz") && $("quiz").classList.contains("active") && set && set.length)) return;
  if (isTimerLike() && !qAnswered) startQTimer(set[pos]);
  else clearQTimer();
}

/** Antrian skor offline → Sheet (seamless) */
function scoreQueueKey() {
  return "pp_score_queue_" + ((currentUser && currentUser.id) || "anon");
}
function loadScoreQueue() {
  try {
    const arr = JSON.parse(localStorage.getItem(scoreQueueKey()) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}
function saveScoreQueue(arr) {
  try { localStorage.setItem(scoreQueueKey(), JSON.stringify(arr.slice(-40))); } catch (e) {}
}
async function submitScoreSeamless(payload) {
  // selalu coba kirim dulu; gagal → antrian lokal
  try {
    const res = await api("submitScore", payload);
    if (res && res.ok) {
      // coba flush antrian lama juga
      flushScoreQueue();
      return res;
    }
  } catch (e) {}
  const q = loadScoreQueue();
  q.push({ ...payload, queued_at: new Date().toISOString() });
  saveScoreQueue(q);
  // coba lagi sebentar lagi
  setTimeout(() => flushScoreQueue(), 2500);
  return { ok: false, queued: true };
}
let __flushScoreBusy = false;
async function flushScoreQueue() {
  if (__flushScoreBusy) return;
  const q = loadScoreQueue();
  if (!q.length) return;
  __flushScoreBusy = true;
  const remain = [];
  for (const item of q) {
    try {
      const res = await api("submitScore", item);
      if (!(res && res.ok)) remain.push(item);
    } catch (e) {
      remain.push(item);
    }
  }
  saveScoreQueue(remain);
  __flushScoreBusy = false;
}
function bindScoreFlushHooks() {
  if (window.__scoreFlushBound) return;
  window.__scoreFlushBound = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushScoreQueue();
    else setTimeout(() => flushScoreQueue(), 400);
  });
  window.addEventListener("pagehide", () => { try { flushScoreQueue(); } catch (e) {} });
  window.addEventListener("beforeunload", () => { try { flushScoreQueue(); } catch (e) {} });
  // idle periodik
  setInterval(() => {
    if (document.visibilityState === "visible") flushScoreQueue();
  }, 20000);
}

function init() {
  try {
    const saved = localStorage.getItem("pp_user");
    if (saved) { currentUser = JSON.parse(saved); enterApp(); }
    else showAuth("login");
  } catch (e) { showAuth("login"); }

  // Floating Mode panel
  updateToggleUI();
  makeDraggable($("floatMode"));
  recordVisitOnce();
  refreshVisitStats();
  $("btnVisits") && ($("btnVisits").onclick = (e) => { e.preventDefault(); refreshVisitStats(); });
  $("btnModeMenu") && ($("btnModeMenu").onclick = (e) => {
    if ($("floatMode") && $("floatMode").dataset.wasDragged) return;
    const panel = $("modePanel");
    const btn = $("btnModeMenu");
    if (!panel) return;
    const open = panel.hidden;
    panel.hidden = !open;
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) refreshVisitStats();
  });
  $("toggleCareful") && ($("toggleCareful").onclick = () => {
    carefulMode = !carefulMode;
    localStorage.setItem("pp_careful", carefulMode ? "1" : "0");
    updateToggleUI();
    if (!carefulMode) clearCountdown();
  });
  $("toggleCelebrate") && ($("toggleCelebrate").onclick = () => {
    celebrateMode = !celebrateMode;
    localStorage.setItem("pp_celebrate", celebrateMode ? "1" : "0");
    updateToggleUI();
  });
  $("toggleTimer") && ($("toggleTimer").onclick = () => {
    quizSpeedMode = (quizSpeedMode === "timer") ? "" : "timer";
    localStorage.setItem("pp_speed_mode", quizSpeedMode);
    localStorage.setItem("pp_timer", quizSpeedMode === "timer" ? "1" : "0");
    updateToggleUI();
    applySpeedModeToActiveQuiz();
  });
  $("toggleNonstop") && ($("toggleNonstop").onclick = () => {
    quizSpeedMode = (quizSpeedMode === "nonstop") ? "" : "nonstop";
    localStorage.setItem("pp_speed_mode", quizSpeedMode);
    localStorage.setItem("pp_timer", quizSpeedMode ? "1" : "0");
    updateToggleUI();
    applySpeedModeToActiveQuiz();
  });
  bindScoreFlushHooks();
  setTimeout(() => flushScoreQueue(), 1200);

  // Keyboard: A–D jawab, Spasi next/skip (aktif di layar kuis)
  if (!window.__quizKeysBound) {
    window.__quizKeysBound = true;
    document.addEventListener("keydown", (e) => {
      const quiz = $("quiz");
      if (!quiz || !quiz.classList.contains("active")) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) return;
      const k = e.key;
      if (k === "a" || k === "A" || k === "b" || k === "B" || k === "c" || k === "C" || k === "d" || k === "D") {
        e.preventDefault();
        if (qAnswered) return;
        const map = { a: 0, b: 1, c: 2, d: 3, A: 0, B: 1, C: 2, D: 3 };
        const idx = map[k];
        const q = set[pos];
        if (!q || !q.options || idx >= q.options.length) return;
        onChoiceTap(idx);
        return;
      }
      if (k === " " || k === "Spacebar" || e.code === "Space") {
        e.preventDefault();
        if (isTimerLike()) {
          // Skip / next
          if (!qAnswered) {
            // tandai belum jawab lalu lanjut
            const q = set[pos];
            if (q) {
              recordQuestionTime();
              qAnswered = true;
              clearQTimer();
              last.push({ q, choice: -1, ok: false });
              saveProgress();
              if (celebrateMode) { try { tone("no"); } catch (err) {} }
            }
          }
          goNextQuestion(true);
        } else if (qAnswered) {
          goNextQuestion(false);
        }
      }
    });
  }

  $("sound").onclick = () => {
    soundOn = !soundOn;
    $("sound").textContent = soundOn ? "🔊" : "🔇";
    if (soundOn) tone("yes");
  };
  $("btnShare").onclick = shareWA;
  $("btnShareResult") && ($("btnShareResult").onclick = shareResultWA);
  $("btnResultOpenSubject") && ($("btnResultOpenSubject").onclick = async () => {
    const sid = window.__resultSubjectId || (currentSubject && currentSubject.id);
    if (sid) await selectSubject(sid);
    else page("home");
  });
  $("btnPause") && ($("btnPause").onclick = pauseQuiz);
  $("btnResumeYes") && ($("btnResumeYes").onclick = async () => {
    $("resumeModal").classList.remove("show");
    window.__pendingStart = null;
    const prog = window.__resumeTarget || loadProgress(currentSubject && currentSubject.id);
    window.__resumeTarget = null;
    if (!(await resumeProgress(prog))) alert("Gagal melanjutkan. Mulai baru saja ya.");
  });
  $("btnResumeNo") && ($("btnResumeNo").onclick = () => {
    const target = window.__resumeTarget;
    const pending = window.__pendingStart;
    const sid = (pending && pending.subjectId) || (target && target.subjectId) || (currentSubject && currentSubject.id);
    if (sid) clearProgress(sid);
    window.__resumeTarget = null;
    window.__pendingStart = null;
    $("resumeModal").classList.remove("show");
    if (pending && pending.list && pending.list.length) {
      start(pending.list, pending.label, { forceNew: true });
    }
  });
  $("btnResumeLater") && ($("btnResumeLater").onclick = () => {
    $("resumeModal").classList.remove("show");
    window.__pendingStart = null;
    window.__resumeTarget = null;
  });
  $("btnLogout").onclick = logout;
  $("brandNameBtn") && ($("brandNameBtn").onclick = openProfileModal);
  $("btnProfileCancel") && ($("btnProfileCancel").onclick = closeProfileModal);
  $("btnProfileSave") && ($("btnProfileSave").onclick = saveProfile);
  $("profileModal") && $("profileModal").addEventListener("click", (e) => {
    if (e.target === $("profileModal")) closeProfileModal();
  });
  $("btnGuide").onclick = () => page("guide");
  $("btnGuideBack").onclick = () => currentUser ? page("home") : showAuth("login");

  $("btnHall").onclick = () => { loadHall(); page("hall"); };
  $("btnHallBack").onclick = () => page("home");
  $("btnDonate").onclick = () => page("donate");
  $("btnDonateBack").onclick = () => page("home");

  $("btnAll").onclick = () => start(bank, "Semua Materi " + currentSubject.name);
  $("btnTen").onclick = () => start(mix(bank).slice(0, 10), "Tantangan 10 Soal");
  $("btnBackSubject").onclick = () => { try { renderSubjects(); } catch (e) {} page("home"); };
  $("btnHomeFromSubject") && ($("btnHomeFromSubject").onclick = () => page("home"));
  $("homeBtn").onclick = () => {
    if (confirm("Simpan progres & kembali ke beranda? Kamu bisa lanjut nanti.")) {
      saveProgress({ immediate: true });
      page("home");
      try { renderSubjects(); } catch (e) {}
    }
  };

  $("next").onclick = next;
  $("review").onclick = () => {
    if (window.__resultFromHistory) {
      alert("Pembahasan detail hanya muncul setelah kamu baru saja menyelesaikan paket soal (bukan dari riwayat skor di beranda).");
      return;
    }
    if (!last.length) {
      alert("Belum ada jawaban untuk dibahas.");
      return;
    }
    review();
  };
  $("retry").onclick = async () => {
    await beginRetryWrong();
  };
  $("wrongSummary") && ($("wrongSummary").onclick = () => {
    beginRetryWrong();
  });
  $("btnHeaderHome") && ($("btnHeaderHome").onclick = () => {
    if (document.getElementById("quiz") && $("quiz").classList.contains("active")) {
      if (!confirm("Simpan progres & kembali ke beranda?")) return;
      try { saveProgress({ immediate: true }); } catch (e) {}
    }
    try { renderSubjects(); } catch (e) {}
    page("home");
  });
  $("again").onclick = async () => {
    // Main lagi = langsung mengerjakan ulang semua soal mapel ini
    if (window.__resultFromHistory) {
      const sid = window.__resultSubjectId || (currentSubject && currentSubject.id);
      if (!sid) { page("home"); return; }
      await selectSubject(sid);
      if (bank && bank.length) start(bank, "Semua Materi " + (currentSubject && currentSubject.name || ""), { forceNew: true });
      return;
    }
    if (bank && bank.length) {
      start(bank, "Semua Materi " + (currentSubject && currentSubject.name || ""), { forceNew: true });
    } else if (currentSubject && currentSubject.id) {
      await selectSubject(currentSubject.id);
      if (bank && bank.length) start(bank, "Semua Materi " + currentSubject.name, { forceNew: true });
    } else {
      page("home");
    }
  };
  $("back").onclick = () => page("result");
  $("return").onclick = () => { try { renderSubjects(); } catch (e) {} page("home"); };

  $("btnAdminEntry").onclick = showAdmin;
  $("btnAdminLogin").onclick = doAdminLogin;
  $("btnAdminCancel").onclick = () => showAuth("login");
  $("btnAdminHome") && ($("btnAdminHome").onclick = () => { page("home"); });
  $("btnAdminLogout").onclick = adminLogout;
  $("btnRefreshUsers").onclick = loadAdminUsers;
  $("btnRefreshScores").onclick = loadAdminScores;
  $("btnRefreshRequests") && ($("btnRefreshRequests").onclick = loadAdminRequests);
  $("reqPickSelect") && ($("reqPickSelect").onchange = () => {
    const i = Number($("reqPickSelect").value) || 0;
    fillNotifyFormFromRequest(i);
  });
  ["notifyName","notifyKelas","notifySemester","notifyMapel","notifyTemplate"].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener("input", () => { buildNotifyMessage(); renderNotifyPreviewCard(); });
    if (el) el.addEventListener("change", () => { buildNotifyMessage(); renderNotifyPreviewCard(); });
  });
  $("notifySubjectId") && ($("notifySubjectId").onchange = () => {
    const sub = resolveNotifySubject();
    if (sub && $("notifyMapel")) $("notifyMapel").value = sub.name;
    buildNotifyMessage();
    renderNotifyPreviewCard();
  });
  $("btnSendNotifyWA") && ($("btnSendNotifyWA").onclick = sendNotifyWA);
  $("btnBuildNotifyMsg") && ($("btnBuildNotifyMsg").onclick = () => { buildNotifyMessage(); renderNotifyPreviewCard(); });
  $("btnDownloadScores") && ($("btnDownloadScores").onclick = downloadScoresCsv);
  $("btnDeleteUsers") && ($("btnDeleteUsers").onclick = bulkDeleteUsers);
  $("btnDeleteScores") && ($("btnDeleteScores").onclick = bulkDeleteScores);
  $("btnSavePaid").onclick = savePaid;
  $("btnUnlock").onclick = doUnlock;
  $("btnSaveQMode") && ($("btnSaveQMode").onclick = saveQuestionMode);
  $("btnUploadQuestions") && ($("btnUploadQuestions").onclick = uploadQuestionsToSheet);
  $("btnExam") && ($("btnExam").onclick = async () => {
    if (!currentSubject) return;
    try {
      showLoading('Memuat soal ujian (aman)...');
      const pack = await loadQuestionBank(currentSubject.id, true);
      hideLoading();
      bank = pack.list;
      bank._secure = pack.secure;
      bank._source = pack.source;
      $("bankCount").textContent = bank.length + " soal · Mode Ujian";
      start(bank, "Ujian " + currentSubject.name);
    } catch (e) {
      hideLoading();
      alert(e.message || 'Gagal memuat mode ujian');
    }
  });
  $("btnRequestSoal") && ($("btnRequestSoal").onclick = openRequestSoal);
  $("btnRequestBack") && ($("btnRequestBack").onclick = () => page("home"));
  $("btnSendRequestWA") && ($("btnSendRequestWA").onclick = sendRequestWA);
  $("userSearch") && ($("userSearch").oninput = () => {
    if (window.__adminUsersCache) renderAdminUsersTable(window.__adminUsersCache);
    else loadAdminUsers();
  });

  
  // Toggle mata password
  document.querySelectorAll(".eye-btn").forEach(btn => {
    btn.onclick = () => {
      const inp = $(btn.dataset.target);
      if (!inp) return;
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.textContent = show ? "🙈" : "👁️";
      btn.setAttribute("aria-label", show ? "Sembunyikan password" : "Tampilkan password");
    };
  });

  wireBulkAddUI();
  initCollapseToggles();
  document.querySelectorAll(".admin-tabs .tab").forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll(".admin-tabs .tab").forEach(t => t.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
      tab.classList.add("active");
      $("tab-" + tab.dataset.tab).classList.add("active");
      if (tab.dataset.tab === "scores") loadAdminScores();
      if (tab.dataset.tab === "requests") loadAdminRequests();
      if (tab.dataset.tab === "users") loadAdminUsers();
      if (tab.dataset.tab === "config") { loadAdminUsers().then(refreshUnlockSelects); loadAdminConfig(); refreshQuestionModeFromServer().then(loadQModeRadios); setupUploadSubjectSelect(); refreshSheetCounts(); refreshQuestionModeFromServer().then(loadQModeRadios); setupUploadSubjectSelect(); refreshSheetCounts(); }
    };
  });
}


/* ===== Progressive disclosure: collapse toggles ===== */
function initCollapseToggles(root) {
  (root || document).querySelectorAll(".collapse-toggle").forEach(btn => {
    if (btn._collapseBound) return;
    btn._collapseBound = true;
    btn.onclick = () => {
      const id = btn.dataset.collapse;
      const body = id ? document.getElementById(id) : btn.nextElementSibling;
      if (!body) return;
      const open = body.hasAttribute("hidden");
      if (open) body.removeAttribute("hidden");
      else body.setAttribute("hidden", "");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    };
  });
}

/* ===== Bulk add users ===== */
function downloadTextFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function bulkTemplateCsv() {
  return "nama,password,kelas\nAhmad Fauzi,pass1234,XII IPA 1\nSiti Aminah,pass1234,XII IPA 1\nBudi Santoso,belajar99,XII IPS 2\n";
}
function bulkTemplateJson() {
  return JSON.stringify([
    { "name": "Ahmad Fauzi", "password": "pass1234", "class_name": "XII IPA 1" },
    { "name": "Siti Aminah", "password": "pass1234", "class_name": "XII IPA 1" },
    { "name": "Budi Santoso", "password": "belajar99", "class_name": "XII IPS 2" }
  ], null, 2);
}
function bulkTemplateText() {
  return "nama,password,kelas\nAhmad Fauzi,pass1234,XII IPA 1\nSiti Aminah,pass1234,XII IPA 1\nBudi Santoso,belajar99,XII IPS 2";
}

function parseCsvLine(line) {
  const out = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQ = false;
      else cur += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') { out.push(cur); cur = ""; }
      else cur += c;
    }
  }
  out.push(cur);
  return out.map(s => s.trim());
}

function parseBulkUsers(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  // JSON array?
  if (text.startsWith("[")) {
    const arr = JSON.parse(text);
    if (!Array.isArray(arr)) throw new Error("JSON harus berupa array");
    return arr.map(u => ({
      name: String(u.name || u.nama || "").trim(),
      password: String(u.password || u.pass || u.kata_sandi || "").trim(),
      class_name: String(u.class_name || u.className || u.kelas || u.class || "").trim()
    })).filter(u => u.name);
  }
  // CSV / TSV / one-per-line
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  let start = 0;
  let headers = null;
  const first = parseCsvLine(lines[0].replace(/\t/g, ","));
  const lower = first.map(h => h.toLowerCase());
  if (lower.includes("nama") || lower.includes("name") || lower.includes("password") || lower.includes("pass")) {
    headers = lower;
    start = 1;
  }
  const users = [];
  for (let i = start; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i].replace(/\t/g, ","));
    let name = "", password = "", class_name = "";
    if (headers) {
      const idx = (keys) => {
        for (const k of keys) {
          const j = headers.indexOf(k);
          if (j >= 0) return j;
        }
        return -1;
      };
      const ni = idx(["nama", "name"]);
      const pi = idx(["password", "pass", "kata_sandi"]);
      const ci = idx(["kelas", "class_name", "classname", "class"]);
      name = ni >= 0 ? cols[ni] || "" : (cols[0] || "");
      password = pi >= 0 ? cols[pi] || "" : (cols[1] || "");
      class_name = ci >= 0 ? cols[ci] || "" : (cols[2] || "");
    } else {
      name = cols[0] || "";
      password = cols[1] || "";
      class_name = cols[2] || "";
    }
    name = String(name).trim();
    password = String(password).trim();
    class_name = String(class_name).trim();
    if (name) users.push({ name, password, class_name });
  }
  return users;
}

function showBulkPreview(users) {
  const box = $("bulkPreview");
  const tbody = $("bulkPreviewTable") && $("bulkPreviewTable").querySelector("tbody");
  if (!box || !tbody) return;
  if (!users.length) {
    box.setAttribute("hidden", "");
    tbody.innerHTML = "";
    return;
  }
  tbody.innerHTML = users.slice(0, 100).map((u, i) =>
    `<tr><td>${i + 1}</td><td>${esc(u.name)}</td><td>${esc(u.password)}</td><td>${esc(u.class_name || "")}</td></tr>`
  ).join("") + (users.length > 100 ? `<tr><td colspan="4">… dan ${users.length - 100} baris lagi</td></tr>` : "");
  box.removeAttribute("hidden");
}

async function readBulkFile(file) {
  const text = await file.text();
  return text;
}

function sheetUrlToCsvExport(url) {
  const u = String(url || "").trim();
  if (!u) return "";
  // already export
  if (/export\?format=csv/i.test(u) || /output=csv/i.test(u)) return u;
  // docs.google.com/spreadsheets/d/ID/...
  const m = u.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (m) {
    const gidM = u.match(/[?#&]gid=([0-9]+)/);
    const gid = gidM ? gidM[1] : "0";
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`;
  }
  return u;
}

async function getBulkUsersFromInputs() {
  const fileEl = $("bulkFile");
  if (fileEl && fileEl.files && fileEl.files[0]) {
    const text = await readBulkFile(fileEl.files[0]);
    return parseBulkUsers(text);
  }
  const text = ($("bulkText") && $("bulkText").value) || "";
  return parseBulkUsers(text);
}

async function doBulkPreview() {
  const msg = $("bulkMsg");
  try {
    if (msg) msg.textContent = "Memparse...";
    const users = await getBulkUsersFromInputs();
    showBulkPreview(users);
    if (msg) msg.textContent = users.length ? `Preview ${users.length} user` : "Tidak ada data";
  } catch (e) {
    if (msg) msg.textContent = e.message || String(e);
  }
}

async function doBulkAdd() {
  const msg = $("bulkMsg");
  if (!adminToken) {
    if (msg) msg.textContent = "Login admin dulu";
    return;
  }
  try {
    const users = await getBulkUsersFromInputs();
    if (!users.length) {
      if (msg) msg.textContent = "Tidak ada data user";
      return;
    }
    const invalid = users.filter(u => !u.password || u.password.length < 4);
    if (invalid.length) {
      if (msg) msg.textContent = `${invalid.length} baris password kosong/<4 karakter. Perbaiki dulu.`;
      showBulkPreview(users);
      return;
    }
    if (!confirm(`Tambah ${users.length} user sekarang?`)) return;
    if (msg) msg.textContent = "Mengirim ke server...";
    showLoading("Menambah user massal...");
    const res = await api("adminBulkAddUsers", { token: adminToken, users });
    hideLoading();
    if (!res.ok) {
      if (msg) msg.textContent = res.error || "Gagal";
      return;
    }
    const d = res.details || {};
    if (msg) {
      msg.innerHTML = `Berhasil: <b>${res.added || 0}</b> ditambah, <b>${res.skipped || 0}</b> dilewati, <b>${res.errors || 0}</b> error.` +
        (d.skipped && d.skipped.length ? `<br><small>Dilewati: ${d.skipped.slice(0, 5).map(s => esc(s.name)).join(", ")}${d.skipped.length > 5 ? "…" : ""}</small>` : "");
    }
    loadAdminUsers();
  } catch (e) {
    hideLoading();
    if (msg) msg.textContent = e.message || String(e);
  }
}

async function fetchBulkFromSheet() {
  const msg = $("bulkMsg");
  const raw = ($("bulkSheetUrl") && $("bulkSheetUrl").value) || "";
  const url = sheetUrlToCsvExport(raw);
  if (!url) {
    if (msg) msg.textContent = "Isi URL Google Sheet dulu";
    return;
  }
  try {
    if (msg) msg.textContent = "Mengambil CSV dari Google Sheet...";
    showLoading("Mengambil data Sheet...");
    const resp = await fetch(url);
    hideLoading();
    if (!resp.ok) throw new Error("Gagal fetch (" + resp.status + "). Pastikan sheet di-share 'Anyone with the link'.");
    const text = await resp.text();
    if ($("bulkText")) $("bulkText").value = text;
    const users = parseBulkUsers(text);
    showBulkPreview(users);
    if (msg) msg.textContent = `Sheet: ${users.length} baris user terdeteksi`;
  } catch (e) {
    hideLoading();
    if (msg) msg.textContent = e.message || String(e);
  }
}

function wireBulkAddUI() {
  initCollapseToggles();
  const dlCsv = $("btnDlTplCsv");
  const dlJson = $("btnDlTplJson");
  const fill = $("btnFillExample");
  if (dlCsv) dlCsv.onclick = () => downloadTextFile("template-user-bulk.csv", bulkTemplateCsv(), "text/csv;charset=utf-8");
  if (dlJson) dlJson.onclick = () => downloadTextFile("template-user-bulk.json", bulkTemplateJson(), "application/json");
  if (fill) fill.onclick = () => {
    if ($("bulkText")) $("bulkText").value = bulkTemplateText();
    doBulkPreview();
  };
  const prev = $("btnBulkPreview");
  const add = $("btnBulkAdd");
  const fetchBtn = $("btnFetchSheet");
  if (prev) prev.onclick = doBulkPreview;
  if (add) add.onclick = doBulkAdd;
  if (fetchBtn) fetchBtn.onclick = fetchBulkFromSheet;
  const file = $("bulkFile");
  if (file) file.onchange = async () => {
    try {
      const text = await readBulkFile(file.files[0]);
      if ($("bulkText")) $("bulkText").value = text;
      doBulkPreview();
    } catch (e) {
      if ($("bulkMsg")) $("bulkMsg").textContent = e.message || String(e);
    }
  };
}

document.addEventListener("DOMContentLoaded", init);
