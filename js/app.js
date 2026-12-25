import {
  LETTERS,
  RULES,
  KALIMAHS,
  QURAN_AYN_WORDS,
  HARAKAT_SYLLABLES,
} from './data.js';
import { t, toScript } from './i18n.js';
import { setSpeed, playLetter, playQuranWord, playArabic } from './audio.js';
import { createGamesController } from './games.js';
import { renderTeacherDashboard } from './teacher.js';
import { renderAdminPanel, logActivity, loadAdminUsers } from './admin.js';
import { DEVELOPER_EMAIL } from './config.js';
import {
  isSupabaseConfigured,
  signInWithEmail,
  signUpWithEmail,
  signOut,
  getCurrentUser,
  syncProgressToCloud,
  fetchProgressFromCloud,
  logQuizAttempt,
} from './supabase.js';

const STORAGE_KEY = 'al_manhaj_state_v2';
const STICKERS = [
  { id: 'first_letter', emoji: '🌱', title: 'Birinchi harf', check: (s) => s.seenLetters.length >= 1 },
  { id: 'half_alpha', emoji: '🌙', title: '14 ta harf', check: (s) => s.seenLetters.length >= 14 },
  { id: 'full_alpha', emoji: '🏆', title: '28 harf ustasi', check: (s) => s.seenLetters.length >= 28 },
  { id: 'first_rule', emoji: '📖', title: 'Birinchi qoida', check: (s) => s.learnedRules.length >= 1 },
  { id: 'half_rules', emoji: '✨', title: '7 ta qoida', check: (s) => s.learnedRules.length >= 7 },
  { id: 'streak_5', emoji: '🔥', title: '5 ketma-ket', check: (s) => s.bestStreak >= 5 },
  { id: 'score_20', emoji: '⭐', title: '20 ta javob', check: (s) => s.totalCorrect >= 20 },
  { id: 'all_rules', emoji: '👑', title: 'Tajvid ustasi', check: (s) => s.learnedRules.length >= RULES.length },
];

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { lang: 'lat', darkMode: false, ...parsed };
    }
  } catch {}
  return {
    onboarded: false,
    darkMode: false,
    lang: 'lat',
    seenLetters: [],
    learnedRules: [],
    completedKalimahs: [],
    stickers: [],
    totalCorrect: 0,
    bestStreak: 0,
  };
}

let state = loadState();
let introTimer = null;

function saveState() {
  STICKERS.forEach((st) => {
    if (st.check(state) && !state.stickers.includes(st.id)) {
      state.stickers.push(st.id);
      showToast(`🎉 ${st.emoji} ${st.title}`);
    }
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  syncProgressToCloud(state);
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._tm);
  showToast._tm = setTimeout(() => el.classList.remove('show'), 2200);
}

function tx(key) {
  return t(key, state.lang);
}

function sc(str) {
  return toScript(str, state.lang);
}

// Apply all static UI strings for the active script (Latin / Cyrillic)
function applyTranslations() {
  const map = {
    introTitle: 'brandName',
    brandTitle: 'brandName',
    introTagline: 'introTagline',
    skipIntroBtn: 'skipBtn',
    enterPlatformBtn: 'enterBtn',
    brandSub: 'brandSub',
    speedLabel: 'speedLabel',
    alphaTitle: 'alphaTitle',
    alphaSub: 'alphaSub',
    tabRules: 'tabRules',
    tabKalimahs: 'tabKalimahs',
    tabAyn: 'tabAyn',
    gamesTitle: 'gamesTitle',
    gamesSub: 'gamesSub',
    gameSukun: 'gameSukun',
    gameHarakat: 'gameHarakat',
    gameRules: 'gameRules',
    gameListen: 'gameListen',
    progTitle: 'progTitle',
    stickersTitle: 'stickersTitle',
    stickersSub: 'stickersSub',
    syncTitle: 'syncTitle',
    authBoxDesc: 'syncSub',
    navAlpha: 'navAlpha',
    navRules: 'navRules',
    navGames: 'navGames',
    navProg: 'navProg',
    navTeacher: 'navTeacher',
  };
  Object.entries(map).forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = key === 'enterBtn' ? `${tx(key)} →` : tx(key);
  });

  const label = state.lang === 'lat' ? 'ЎЗ' : "O'Z";
  document.getElementById('langToggleBtn').textContent = label;
  document.getElementById('introLangBtn').textContent = state.lang === 'lat' ? "O'Z → ЎЗ" : "ЎЗ → O'Z";

  renderAlphabet();
  renderRules();
  renderKalimahs();
  renderAyn();
  if (document.getElementById('view-progress').classList.contains('active')) renderProgress();
}

function toggleLang() {
  state.lang = state.lang === 'lat' ? 'cyr' : 'lat';
  saveState();
  applyTranslations();
  showToast(state.lang === 'lat' ? "O'zbek (Lotin)" : 'Ўзбек (Кирилл)');
}

document.getElementById('langToggleBtn').onclick = toggleLang;
document.getElementById('introLangBtn').onclick = toggleLang;

// ================= ANIMATED ALIF INTRO =================
const alifIntro = document.getElementById('alifIntro');

function hideIntro() {
  clearTimeout(introTimer);
  state.onboarded = true;
  saveState();
  alifIntro.classList.add('hidden');
}

function replayIntro() {
  clearTimeout(introTimer);
  alifIntro.classList.remove('hidden');
  // Restart CSS animations cleanly
  const clone = alifIntro.querySelector('.intro-svg-wrap svg');
  if (clone) {
    clone.style.display = 'none';
    void clone.offsetHeight;
    clone.style.display = 'block';
  }
  const bar = document.getElementById('introProgressBar');
  if (bar) {
    bar.style.animation = 'none';
    void bar.offsetHeight;
    bar.style.animation = 'progressFill 4.8s linear forwards';
  }
  introTimer = setTimeout(hideIntro, 4800);
}

document.getElementById('skipIntroBtn').onclick = hideIntro;
document.getElementById('enterPlatformBtn').onclick = hideIntro;
document.getElementById('replayIntroBtn').onclick = replayIntro;

if (state.onboarded) {
  alifIntro.classList.add('hidden');
} else {
  introTimer = setTimeout(hideIntro, 4800);
}

// ================= THEME (Green & White default / Dark) =================
if (localStorage.getItem('nur_theme_v3') !== 'set') {
  state.darkMode = false;
  localStorage.setItem('nur_theme_v3', 'set');
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
document.body.classList.toggle('dark', Boolean(state.darkMode));
const themeBtn = document.getElementById('themeToggleBtn');
themeBtn.textContent = state.darkMode ? '☀️' : '🌙';
themeBtn.onclick = () => {
  state.darkMode = !state.darkMode;
  document.body.classList.toggle('dark', state.darkMode);
  themeBtn.textContent = state.darkMode ? '☀️' : '🌙';
  saveState();
};

// Speed buttons
document.querySelectorAll('.speed-btn[data-speed]').forEach((btn) => {
  btn.onclick = () => {
    const rate = Number(btn.dataset.speed);
    setSpeed(rate);
    document.querySelectorAll('.speed-btn[data-speed]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    showToast(`${tx('speedLabel')} ${rate}x`);
  };
});

// Developer-only access control for Admin & Teacher tabs
function getCurrentRole() {
  if (state.devUnlocked) return 'admin';
  if (state.userEmail && state.userEmail.toLowerCase() === DEVELOPER_EMAIL.toLowerCase()) return 'admin';
  if (state.userEmail) {
    const match = loadAdminUsers().find((u) => u.email.toLowerCase() === state.userEmail.toLowerCase());
    if (match) return match.role;
  }
  return 'student';
}

function updateRoleNav() {
  const role = getCurrentRole();
  const showTeacher = role === 'teacher' || role === 'admin';
  const showAdmin = role === 'admin';
  const tBtn = document.getElementById('navTeacherBtn');
  const aBtn = document.getElementById('navAdminBtn');
  const nav = document.getElementById('bottomNav');
  if (tBtn) tBtn.style.display = showTeacher ? 'flex' : 'none';
  if (aBtn) aBtn.style.display = showAdmin ? 'flex' : 'none';
  const cols = 4 + (showTeacher ? 1 : 0) + (showAdmin ? 1 : 0);
  if (nav) nav.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
}

// Bottom Navigation
function switchView(name) {
  const role = getCurrentRole();
  if (name === 'admin' && role !== 'admin') {
    showToast('Admin access required');
    return;
  }
  if (name === 'teacher' && role !== 'teacher' && role !== 'admin') {
    showToast('Teacher access required');
    return;
  }
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(`view-${name}`).classList.add('active');
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === name);
  });
  if (name === 'progress') renderProgress();
  if (name === 'teacher') renderTeacherDashboard(document.getElementById('teacherContainer'), state, showToast);
  if (name === 'admin') renderAdminPanel(document.getElementById('adminContainer'), showToast);
}
document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.onclick = () => switchView(btn.dataset.view);
});

// Rules Sub-tabs
document.querySelectorAll('.sub-tab').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('.sub-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    ['pane-rules', 'pane-kalimahs', 'pane-ayn'].forEach((id) => {
      document.getElementById(id).style.display = id === btn.dataset.pane ? 'block' : 'none';
    });
  };
});

// Render Alphabet
function renderAlphabet() {
  const grid = document.getElementById('alphaGrid');
  grid.innerHTML = LETTERS.map((l) => `
    <div class="alpha-tile ${l.id === 18 ? 'is-ayn' : ''} ${state.seenLetters.includes(l.id) ? 'seen' : ''}" data-id="${l.id}">
      <span class="seen-dot">✓</span>
      <div class="ar arabic">${l.ar}</div>
      <div class="nm">${sc(l.name)}</div>
    </div>
  `).join('');
  grid.querySelectorAll('.alpha-tile').forEach((tile) => {
    tile.onclick = () => openLetter(Number(tile.dataset.id));
  });
}

// Letter Detail Sheet
const sheet = document.getElementById('letterSheet');
const sheetBody = document.getElementById('letterSheetBody');
sheet.onclick = (e) => { if (e.target === sheet) sheet.classList.remove('open'); };

function openLetter(id) {
  const l = LETTERS.find((x) => x.id === id);
  if (!l) return;
  const isLearned = state.seenLetters.includes(id);
  const syls = (HARAKAT_SYLLABLES[l.id] || ['а', 'и', 'у']).map(sc);
  const fatha = l.id === 1 ? 'أَ' : l.ar + 'َ';
  const kasra = l.id === 1 ? 'إِ' : l.ar + 'ِ';
  const damma = l.id === 1 ? 'أُ' : l.ar + 'ُ';

  sheetBody.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong style="font-size:1.1rem;">${sc(l.name)} (${l.ar})</strong>
      <button class="btn soft" id="closeSheetBtn" style="padding:6px 12px;">${tx('close')}</button>
    </div>
    <div class="sheet-hero" id="heroPlay">
      <div class="arabic">${l.ar}</div>
      <small style="color:var(--muted);">${tx('tapListen')}</small>
    </div>
    <div class="grid-2" style="margin-bottom:10px;">
      <button class="btn" id="playNameBtn">${tx('btnName')}</button>
      <button class="btn soft" id="playSoundBtn">${tx('btnSound')}</button>
    </div>
    <div class="grid-3" style="margin-bottom:10px;">
      <button class="choice-btn" data-h="${fatha}"><div class="arabic" style="font-size:1.8rem;">${fatha}</div><small>${syls[0]}</small></button>
      <button class="choice-btn" data-h="${kasra}"><div class="arabic" style="font-size:1.8rem;">${kasra}</div><small>${syls[1]}</small></button>
      <button class="choice-btn" data-h="${damma}"><div class="arabic" style="font-size:1.8rem;">${damma}</div><small>${syls[2]}</small></button>
    </div>
    <div class="info-box"><strong>${tx('makhraj')}</strong> ${sc(l.makhraj || '')}</div>
    ${l.tip ? `<div class="info-box"><strong>${tx('tip')}</strong> ${sc(l.tip)}</div>` : ''}
    <div class="grid-4" style="text-align:center;margin-bottom:12px;">
      <div class="info-box"><div class="arabic" style="font-size:1.5rem;">${l.forms[0]}</div><small>${tx('isolated')}</small></div>
      <div class="info-box"><div class="arabic" style="font-size:1.5rem;">${l.forms[1]}</div><small>${tx('initial')}</small></div>
      <div class="info-box"><div class="arabic" style="font-size:1.5rem;">${l.forms[2]}</div><small>${tx('medial')}</small></div>
      <div class="info-box"><div class="arabic" style="font-size:1.5rem;">${l.forms[3]}</div><small>${tx('final')}</small></div>
    </div>
    <button class="btn ${isLearned ? 'soft' : ''} full" id="toggleLetterLearnedBtn" style="margin-bottom:10px;">
      ${isLearned ? tx('unmarkLearned') : tx('markLearned')}
    </button>
    <div class="grid-2">
      <button class="btn soft" id="prevLetterBtn">${tx('prev')}</button>
      <button class="btn" id="nextLetterBtn">${tx('next')}</button>
    </div>
  `;
  sheet.classList.add('open');

  sheetBody.querySelector('#closeSheetBtn').onclick = () => sheet.classList.remove('open');
  sheetBody.querySelector('#heroPlay').onclick = (e) => playLetter(l, 'name', e.currentTarget);
  sheetBody.querySelector('#playNameBtn').onclick = (e) => playLetter(l, 'name', e.currentTarget);
  sheetBody.querySelector('#playSoundBtn').onclick = (e) => playLetter(l, 'sound', e.currentTarget);
  sheetBody.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => playArabic(b.dataset.h, b); });
  sheetBody.querySelector('#toggleLetterLearnedBtn').onclick = () => {
    if (state.seenLetters.includes(id)) {
      state.seenLetters = state.seenLetters.filter((x) => x !== id);
    } else {
      state.seenLetters.push(id);
      logActivity(state.userEmail || 'Student', 'lesson', `Completed letter ${l.ar} (${sc(l.name)})`);
    }
    saveState();
    renderAlphabet();
    openLetter(id);
  };
  sheetBody.querySelector('#prevLetterBtn').onclick = () => openLetter(id > 1 ? id - 1 : 28);
  sheetBody.querySelector('#nextLetterBtn').onclick = () => openLetter(id < 28 ? id + 1 : 1);
}

// Render Rules
function renderRules() {
  const pane = document.getElementById('pane-rules');
  const done = state.learnedRules.length;
  const pct = Math.round((done / RULES.length) * 100);
  pane.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;font-size:0.84rem;font-weight:700;">
        <span>${tx('rulesProg')}</span>
        <span>${done}/${RULES.length} (${pct}%)</span>
      </div>
      <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
    </div>
    ${RULES.map((r) => {
      const learned = state.learnedRules.includes(r.id);
      return `
        <div class="card rule-card" data-rule="${r.id}">
          <div class="rule-header">
            <div>
              <strong>${sc(r.title)}</strong>
              <div style="font-size:0.78rem;color:var(--muted);">${sc(r.lesson || '')}</div>
            </div>
            <span style="font-size:0.8rem;font-weight:700;color:${learned ? 'var(--gold)' : 'var(--muted)'};">
              ${learned ? tx('learned') : tx('openRule')}
            </span>
          </div>
          <div class="rule-body">
            <p style="font-size:0.88rem;margin-bottom:8px;">${sc(r.desc)}</p>
            <div class="example-grid">
              ${(r.examples || []).map((ex) => `
                <div class="example-chip" data-wbw="${ex.wbw || ''}" data-ar="${ex.ar}">
                  <div class="arabic">${ex.ar}</div>
                  <small>${sc(ex.read || '')}</small>
                </div>
              `).join('')}
            </div>
            <button class="btn ${learned ? 'soft' : ''} full" data-toggle="${r.id}">
              ${learned ? tx('unmarkLearned') : tx('markLearned')}
            </button>
          </div>
        </div>
      `;
    }).join('')}
  `;
  pane.querySelectorAll('.rule-header').forEach((hdr) => {
    hdr.onclick = () => hdr.parentElement.classList.toggle('open');
  });
  pane.querySelectorAll('.example-chip').forEach((chip) => {
    chip.onclick = (e) => {
      e.stopPropagation();
      playQuranWord(chip.dataset.wbw, chip.dataset.ar, chip);
    };
  });
  pane.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = Number(btn.dataset.toggle);
      if (state.learnedRules.includes(id)) state.learnedRules = state.learnedRules.filter((x) => x !== id);
      else state.learnedRules.push(id);
      saveState();
      renderRules();
    };
  });
}

// Render Kalimahs
function renderKalimahs() {
  const pane = document.getElementById('pane-kalimahs');
  const completed = state.completedKalimahs || [];
  pane.innerHTML = KALIMAHS.map((k, i) => {
    const isDone = completed.includes(i);
    return `
      <div class="card">
        <div class="card-title" style="display:flex;justify-content:space-between;align-items:center;">
          <span>${sc(k.title)}</span>
          ${isDone ? `<span style="font-size:0.78rem;color:var(--gold);">${tx('learned')}</span>` : ''}
        </div>
        <div class="arabic" style="font-size:1.7rem;color:var(--gold);margin:8px 0;">${k.ar}</div>
        <p style="font-size:0.86rem;margin-bottom:6px;"><strong>${tx('reading')}</strong> ${sc(k.read)}</p>
        <p style="font-size:0.84rem;color:var(--muted);margin-bottom:10px;">${sc(k.meaning)}</p>
        <div class="grid-2">
          <button class="btn soft" data-kplay="${i}">${tx('listen')}</button>
          <button class="btn ${isDone ? 'soft' : ''}" data-kdone="${i}">
            ${isDone ? tx('unmarkLearned') : tx('markLearned')}
          </button>
        </div>
      </div>
    `;
  }).join('');
  pane.querySelectorAll('[data-kplay]').forEach((btn) => {
    btn.onclick = () => playArabic(KALIMAHS[Number(btn.dataset.kplay)].ar, btn);
  });
  pane.querySelectorAll('[data-kdone]').forEach((btn) => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.kdone);
      const list = state.completedKalimahs || [];
      state.completedKalimahs = list.includes(idx) ? list.filter((x) => x !== idx) : [...list, idx];
      saveState();
      renderKalimahs();
    };
  });
}

// Render Ayn Lesson
function renderAyn() {
  const pane = document.getElementById('pane-ayn');
  pane.innerHTML = `
    <div class="card">
      <div class="card-title">${tx('aynTitle')}</div>
      <div class="card-sub">${tx('aynSub')}</div>
      <div class="example-grid">
        ${QURAN_AYN_WORDS.map((w) => `
          <div class="example-chip" data-wbw="${w.wbw || ''}" data-ar="${w.ar}">
            <div class="arabic">${w.ar}</div>
            <small>${sc(w.read)}</small>
          </div>
        `).join('')}
      </div>
    </div>
  `;
  pane.querySelectorAll('.example-chip').forEach((chip) => {
    chip.onclick = () => playQuranWord(chip.dataset.wbw, chip.dataset.ar, chip);
  });
}

// Games Controller
const gamesCtrl = createGamesController(document.getElementById('gameContainer'), (gameType, good, streak) => {
  if (good) state.totalCorrect += 1;
  if (streak > state.bestStreak) state.bestStreak = streak;
  saveState();
  logQuizAttempt(gameType, good, streak);
  logActivity('Student', 'quiz', `${gameType} (${good ? 'correct' : 'wrong'})`);
});

document.querySelectorAll('[data-game]').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('[data-game]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    gamesCtrl.setGame(btn.dataset.game);
  };
});

// Progress & Stickers & Supabase Auth
async function renderProgress() {
  const doneLetters = state.seenLetters.length;
  const doneRules = state.learnedRules.length;
  const doneKalimahs = (state.completedKalimahs || []).length;
  const totalItems = 28 + RULES.length + KALIMAHS.length;
  const totalDone = doneLetters + doneRules + doneKalimahs;
  const overallPct = Math.round((totalDone / totalItems) * 100);

  document.getElementById('progressStats').innerHTML = `
    <div class="info-box" style="margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;font-size:0.84rem;font-weight:700;">
        <span>Umumiy natija</span>
        <span>${totalDone}/${totalItems} (${overallPct}%)</span>
      </div>
      <div class="prog-track"><div class="prog-fill" style="width:${overallPct}%"></div></div>
    </div>
    <div class="grid-2" style="margin-bottom:8px;">
      <div class="info-box"><strong>${doneLetters}/28</strong><div style="font-size:0.75rem;color:var(--muted);">${tx('statLetters')}</div></div>
      <div class="info-box"><strong>${doneRules}/${RULES.length}</strong><div style="font-size:0.75rem;color:var(--muted);">${tx('statRules')}</div></div>
      <div class="info-box"><strong>${doneKalimahs}/${KALIMAHS.length}</strong><div style="font-size:0.75rem;color:var(--muted);">Kalimalar</div></div>
      <div class="info-box"><strong>${state.totalCorrect}</strong><div style="font-size:0.75rem;color:var(--muted);">${tx('statCorrect')} (🔥 ${state.bestStreak})</div></div>
    </div>
  `;
  document.getElementById('stickerGrid').innerHTML = STICKERS.map((st) => {
    const unlocked = state.stickers.includes(st.id) || st.check(state);
    return `
      <div class="sticker-card ${unlocked ? 'unlocked' : ''}">
        <div class="sticker-emoji">${unlocked ? st.emoji : '🔒'}</div>
        <div class="sticker-title">${st.title}</div>
      </div>
    `;
  }).join('');

  const authContainer = document.getElementById('authFormContainer');
  const cloudBtn = document.getElementById('cloudStatusBtn');
  if (!isSupabaseConfigured()) {
    cloudBtn.textContent = tx('localStatus');
    const isDev = getCurrentRole() === 'admin';
    authContainer.innerHTML = `
      <div class="info-box">Supabase: <code>js/config.js</code></div>
      <div class="info-box">
        <label>Developer / Owner Access</label>
        <input id="devEmailInput" type="email" placeholder="Owner email" value="${state.userEmail || ''}" />
        <button class="btn ${isDev ? 'danger' : 'soft'} full" id="devUnlockBtn">
          ${isDev ? 'Lock Admin Panel' : 'Verify Owner Access'}
        </button>
      </div>
    `;
    authContainer.querySelector('#devUnlockBtn').onclick = () => {
      if (isDev) {
        state.devUnlocked = false;
        state.userEmail = '';
        saveState();
        updateRoleNav();
        showToast('Admin Panel locked');
        renderProgress();
        return;
      }
      const em = authContainer.querySelector('#devEmailInput').value.trim().toLowerCase();
      if (em === DEVELOPER_EMAIL.toLowerCase()) {
        state.devUnlocked = true;
        state.userEmail = em;
        saveState();
        updateRoleNav();
        logActivity(em, 'login', 'Developer unlocked Admin Panel');
        showToast('Developer access granted');
        renderProgress();
      } else {
        showToast('Access denied: not the developer email');
      }
    };
    return;
  }
  const user = await getCurrentUser();
  if (user) {
    cloudBtn.textContent = tx('cloudStatus');
    authContainer.innerHTML = `
      <div class="info-box"><strong>${user.email}</strong></div>
      <button class="btn soft full" id="syncNowBtn" style="margin-bottom:8px;">☁️ Sync</button>
      <button class="btn danger full" id="logoutBtn">Logout</button>
    `;
    authContainer.querySelector('#syncNowBtn').onclick = async () => {
      showToast((await syncProgressToCloud(state)) ? 'Synced!' : 'Sync error');
    };
    authContainer.querySelector('#logoutBtn').onclick = async () => {
      await signOut();
      renderProgress();
    };
  } else {
    cloudBtn.textContent = tx('loginStatus');
    authContainer.innerHTML = `
      <label>Email</label><input id="authEmail" type="email" placeholder="talaba@example.com" />
      <label>Password</label><input id="authPass" type="password" placeholder="••••••" />
      <div class="grid-2">
        <button class="btn" id="loginBtn">Login</button>
        <button class="btn soft" id="signupBtn">Sign Up</button>
      </div>
    `;
    authContainer.querySelector('#loginBtn').onclick = async () => {
      const res = await signInWithEmail(
        authContainer.querySelector('#authEmail').value.trim(),
        authContainer.querySelector('#authPass').value
      );
      if (res.error) showToast(res.error.message);
      else {
        const remote = await fetchProgressFromCloud();
        if (remote) {
          state = { ...state, ...remote };
          saveState();
        }
        renderProgress();
      }
    };
    authContainer.querySelector('#signupBtn').onclick = async () => {
      const res = await signUpWithEmail(
        authContainer.querySelector('#authEmail').value.trim(),
        authContainer.querySelector('#authPass').value,
        'Talaba'
      );
      showToast(res.error ? res.error.message : 'OK!');
    };
  }
}

// Initial render
updateRoleNav();
applyTranslations();
gamesCtrl.render();
