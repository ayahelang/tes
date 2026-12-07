/* Petualangan Pintar v2 - Multi-user + Google Sheet backend */
let bank = [], set = [], pos = 0, marked = [], last = [], soundOn = true;
let currentUser = null;   // {id, name, unlocked_paid:[]}
let currentSubject = null;
let paidSubjects = [];
let paymentInfo = CONFIG.PAYMENT_INFO_FALLBACK;
let audio;

const $ = id => document.getElementById(id);

/* ========== API HELPER ========== */
async function api(action, body = {}) {
  if (!CONFIG.GAS_URL || CONFIG.GAS_URL.includes("YOUR_DEPLOYMENT")) {
    // Mode offline / belum di-set GAS
    return { ok: false, offline: true, error: "GAS_URL belum dikonfigurasi" };
  }
  try {
    const url = CONFIG.GAS_URL + "?action=" + encodeURIComponent(action);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, ...body })
    });
    return await res.json();
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

/* ========== UI NAV ========== */
function page(id) {
  document.querySelectorAll(".screen").forEach(x => x.classList.remove("active"));
  $(id).classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function mix(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ========== AUTH ========== */
function showAuth(mode = "login") {
  $("authTitle").textContent = mode === "login" ? "Masuk" : "Daftar Baru";
  $("authBtn").textContent = mode === "login" ? "Masuk" : "Daftar";
  $("authSwitch").innerHTML = mode === "login"
    ? `Belum punya akun? <a href="#" id="toRegister">Daftar di sini</a>`
    : `Sudah punya akun? <a href="#" id="toLogin">Masuk di sini</a>`;
  $("authError").textContent = "";
  $("authName").value = localStorage.getItem("pp_last_name") || "";
  $("authPass").value = "";
  page("auth");
  $("toRegister") && ($("toRegister").onclick = e => { e.preventDefault(); showAuth("register"); });
  $("toLogin") && ($("toLogin").onclick = e => { e.preventDefault(); showAuth("login"); });
  $("authBtn").onclick = () => doAuth(mode);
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
    // Fallback offline: simpan lokal saja
    currentUser = {
      id: "local-" + name.toLowerCase().replace(/\s+/g, "-"),
      name,
      unlocked_paid: JSON.parse(localStorage.getItem("pp_unlocked_" + name) || "[]")
    };
    localStorage.setItem("pp_last_name", name);
    localStorage.setItem("pp_user", JSON.stringify(currentUser));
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
  enterApp();
}

function logout() {
  currentUser = null;
  localStorage.removeItem("pp_user");
  showAuth("login");
}

function enterApp() {
  $("userName").textContent = currentUser.name;
  $("brandName").textContent = currentUser.name;
  loadConfig();
  renderSubjects();
  page("home");
  loadHall();
}

/* ========== CONFIG & SUBJECTS ========== */
async function loadConfig() {
  const res = await api("getConfig");
  if (res.ok) {
    paidSubjects = res.paid_subjects || [];
    paymentInfo = res.payment_info || CONFIG.PAYMENT_INFO_FALLBACK;
  }
}

function isPaid(subjectId) {
  return paidSubjects.includes(subjectId);
}

function isUnlocked(subjectId) {
  if (!isPaid(subjectId)) return true;
  return (currentUser.unlocked_paid || []).includes(subjectId);
}

function renderSubjects() {
  const box = $("subjects");
  box.innerHTML = CONFIG.SUBJECTS.map(s => {
    const locked = isPaid(s.id) && !isUnlocked(s.id);
    return `
      <button class="subject-card ${locked ? "locked" : ""}" data-id="${s.id}">
        <span class="emoji">${s.emoji}</span>
        <strong>${s.name}</strong>
        <small>${s.desc}</small>
        ${locked ? '<span class="lock-badge">🔒 Berbayar</span>' : ''}
      </button>`;
  }).join("");

  box.querySelectorAll(".subject-card").forEach(btn => {
    btn.onclick = () => selectSubject(btn.dataset.id);
  });
}

async function selectSubject(id) {
  const sub = CONFIG.SUBJECTS.find(s => s.id === id);
  if (!sub) return;

  if (isPaid(id) && !isUnlocked(id)) {
    showPaidModal(sub);
    return;
  }

  currentSubject = sub;
  try {
    const r = await fetch(sub.file);
    if (!r.ok) throw 0;
    bank = await r.json();
    $("subjectTitle").textContent = sub.emoji + " " + sub.name;
    $("bankCount").textContent = bank.length + " soal";
    // Topics
    const topics = [...new Set(bank.map(q => q.topic))];
    $("topics").innerHTML = topics.map(t => {
      const count = bank.filter(q => q.topic === t).length;
      return `<button class="topic" data-t="${t}"><strong>${t}</strong><small>${count} soal</small></button>`;
    }).join("");
    document.querySelectorAll(".topic").forEach(b => {
      b.onclick = () => start(bank.filter(q => q.topic === b.dataset.t), b.dataset.t);
    });
    page("subjectHome");
  } catch (e) {
    alert("Gagal memuat soal. Pastikan file data tersedia.");
  }
}

function showPaidModal(sub) {
  $("paidTitle").textContent = sub.name + " adalah materi berbayar";
  $("paidInfo").textContent = paymentInfo;
  $("paidModal").classList.add("show");
  $("paidClose").onclick = () => $("paidModal").classList.remove("show");
}

/* ========== QUIZ ========== */
function start(list, label) {
  if (!list.length) return;
  set = mix(list);
  pos = 0;
  marked = [];
  last = [];
  $("topic").textContent = label || currentSubject.name;
  page("quiz");
  draw();
}

function draw() {
  const q = set[pos];
  $("counter").textContent = `${pos + 1} / ${set.length}`;
  $("number").textContent = `PERTANYAAN ${pos + 1}`;
  $("question").textContent = q.q;
  $("fill").style.width = (pos / set.length * 100) + "%";
  $("choices").innerHTML = q.options.map((v, i) =>
    `<button class="choice" data-i="${i}"><span class="letter">${"ABCD"[i]}</span>${v}</button>`
  ).join("");
  $("feedback").className = "feedback";
  $("feedback").textContent = "";
  $("next").disabled = true;
  $("next").textContent = "Pilih jawaban dulu ya 😊";
  document.querySelectorAll(".choice").forEach(b => b.onclick = () => answer(+b.dataset.i));
}

function answer(i) {
  const q = set[pos];
  const ok = i === q.answer;
  last.push({ q, choice: i, ok });
  document.querySelectorAll(".choice").forEach(b => {
    b.disabled = true;
    const idx = +b.dataset.i;
    if (idx === q.answer) b.classList.add("correct");
    else if (idx === i) b.classList.add("wrong");
  });
  $("feedback").className = "feedback " + (ok ? "ok" : "no");
  $("feedback").textContent = ok ? "✅ Benar! " + q.explain : "💪 Belum tepat. " + q.explain;
  $("next").disabled = false;
  $("next").textContent = pos + 1 < set.length ? "Lanjut →" : "Lihat Hasil 🏆";
  tone(ok ? "yes" : "no");
}

function next() {
  if (pos + 1 < set.length) {
    pos++;
    draw();
  } else {
    finish();
  }
}

async function finish() {
  const good = last.filter(x => x.ok).length;
  const bad = last.length - good;
  const score = Math.round(good / last.length * 100);
  const star = score === 100 ? 5 : score >= 80 ? 4 : score >= 60 ? 3 : score >= 40 ? 2 : 1;

  $("score").textContent = score;
  $("right").textContent = good;
  $("wrong").textContent = bad;
  $("earned").textContent = "⭐".repeat(star);
  $("resultTitle").textContent = score === 100
    ? `MasyaAllah, ${currentUser.name}!`
    : score >= 80 ? `Hebat sekali, ${currentUser.name}!`
    : score >= 60 ? `Bagus, ${currentUser.name}!`
    : `Kamu hebat karena sudah mencoba, ${currentUser.name}!`;
  $("message").textContent = score === 100
    ? "Semua jawaban benar! Terus pertahankan semangat belajarmu!"
    : score >= 80 ? "Hasil yang membanggakan! Sedikit lagi menuju nilai sempurna."
    : score >= 60 ? "Kamu sudah belajar banyak. Yuk, perbaiki beberapa soal."
    : "Tidak apa-apa. Kita belajar pelan-pelan bersama. Kamu pasti bisa!";

  $("retry").textContent = bad ? `💪 Coba ${bad} soal yang salah` : "🌟 Semua benar! Main lagi";
  $("retry").disabled = !bad;

  // Simpan lokal
  const keyBest = `pp_best_${currentUser.id}_${currentSubject.id}`;
  const prev = +(localStorage.getItem(keyBest) || 0);
  if (score > prev) localStorage.setItem(keyBest, score);

  // Kirim ke Google Sheet
  await api("submitScore", {
    userId: currentUser.id,
    name: currentUser.name,
    subject: currentSubject.id,
    score,
    correct: good,
    total: last.length
  });

  page("result");
  if (score >= 80) { confetti(); tone("win"); } else tone("finish");
  loadHall();
}

function review() {
  $("reviews").innerHTML = last.map((a, i) => `
    <article class="review ${a.ok ? "ok" : ""}">
      <span class="tag">${a.ok ? "✅ JAWABAN BENAR" : "💪 PERLU DIULANG"} • ${a.q.topic}</span>
      <h3>${i + 1}. ${a.q.q}</h3>
      <p><b>Jawaban ${currentUser.name}:</b> ${a.q.options[a.choice]}</p>
      ${a.ok ? "" : `<p><b>Jawaban benar:</b> <b style="color:#176b55">${a.q.options[a.q.answer]}</b></p>`}
      <p>${a.q.explain}</p>
    </article>`).join("");
  page("reviewPage");
}

/* ========== HALL OF FAME ========== */
async function loadHall() {
  const res = await api("hallOfFame", {});
  const box = $("hallList");
  if (!res.ok || !res.hall || !res.hall.length) {
    box.innerHTML = "<p class='muted'>Belum ada rekor. Jadilah yang pertama!</p>";
    return;
  }
  // Group by subject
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
    list.forEach((h, i) => {
      const t = h.achieved_at ? new Date(h.achieved_at).toLocaleDateString("id-ID") : "";
      html += `<li><b>${h.name}</b> — ${h.score} <small>${t}</small></li>`;
    });
    html += `</ol></div>`;
  });
  box.innerHTML = html || "<p class='muted'>Belum ada rekor.</p>";
}

/* ========== SHARE WA ========== */
function shareWA() {
  const text = encodeURIComponent(
    `Halo! Aku baru saja latihan di *Petualangan Pintar*\n` +
    `Nama: ${currentUser ? currentUser.name : ""}\n` +
    `Yuk ikut belajar juga!\n` +
    `👉 https://tes.silverhawk.web.id`
  );
  window.open(`https://wa.me/?text=${text}`, "_blank");
}

/* ========== SOUND & CONFETTI ========== */
function tone(kind) {
  if (!soundOn) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const seq = kind === "yes" ? [660, 880] : kind === "win" ? [523, 659, 784, 1046] : kind === "no" ? [420, 350] : [500, 650];
    seq.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.12;
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      o.connect(g); g.connect(audio.destination);
      o.start(t); o.stop(t + 0.16);
    });
  } catch (e) {}
}

function confetti() {
  const box = $("confetti");
  box.innerHTML = "";
  const icons = ["🎉", "⭐", "✨", "🌟", "💚", "🏆"];
  for (let i = 0; i < 55; i++) {
    const s = document.createElement("span");
    s.className = "piece";
    s.textContent = icons[Math.random() * icons.length | 0];
    s.style.left = Math.random() * 100 + "%";
    s.style.animationDelay = Math.random() + "s";
    s.style.fontSize = 15 + Math.random() * 17 + "px";
    box.appendChild(s);
  }
  setTimeout(() => box.innerHTML = "", 3500);
}

/* ========== INIT ========== */
function init() {
  // Restore session
  try {
    const saved = localStorage.getItem("pp_user");
    if (saved) {
      currentUser = JSON.parse(saved);
      enterApp();
    } else {
      showAuth("login");
    }
  } catch (e) {
    showAuth("login");
  }

  // Event bindings
  $("sound").onclick = () => {
    soundOn = !soundOn;
    $("sound").textContent = soundOn ? "🔊 Suara ON" : "🔇 Suara OFF";
    if (soundOn) tone("yes");
  };
  $("btnLogout").onclick = logout;
  $("btnShare").onclick = shareWA;
  $("btnAll").onclick = () => start(bank, "Semua Materi " + currentSubject.name);
  $("btnTen").onclick = () => start(mix(bank).slice(0, 10), "Tantangan 10 Soal");
  $("next").onclick = next;
  $("homeBtn").onclick = () => {
    if (confirm("Kembali ke beranda? Latihan ini akan diakhiri.")) page("subjectHome");
  };
  $("btnBackSubject").onclick = () => page("home");
  $("review").onclick = review;
  $("retry").onclick = () => start(last.filter(x => !x.ok).map(x => x.q), "Ulangi Soal yang Salah");
  $("again").onclick = () => start(bank, "Semua Materi");
  $("back").onclick = () => page("result");
  $("return").onclick = () => page("subjectHome");
  $("btnHall").onclick = () => { loadHall(); page("hall"); };
  $("btnHallBack").onclick = () => page("home");
}

document.addEventListener("DOMContentLoaded", init);
