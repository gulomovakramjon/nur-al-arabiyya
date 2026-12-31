import {
  LETTERS,
  RULES,
  TAJWID_CHANNEL,
  KALIMAHS,
  QURAN_AYN_WORDS,
  HARAKAT_SYLLABLES,
} from './data.js?v=19';
import { t, toScript } from './i18n.js?v=19';
import { setSpeed, playLetter, playQuranWord, playRuleExample, playQoriSample, playKalimahAudio, playArabic, getLetterQuranExample, QORI_READERS, setQori, getQori } from './audio.js?v=24';
import { createGamesController } from './games.js?v=24';
import { renderTeacherDashboard } from './teacher.js?v=30';
import { renderAdminPanel, logActivity, loadAdminUsers } from './admin.js?v=30';
import { DEVELOPER_EMAIL } from './config.js?v=19';
import {
  isSupabaseConfigured,
  getRuntimeConfig,
  saveRuntimeConfig,
  registerSimpleAccount,
  loginSimpleAccount,
  syncSimpleAccountProgress,
  heartbeatSimpleAccount,
  changeSimplePasswordCloud,
  changeEmailPasswordCloud,
  sendSupportMessageCloud,
  fetchMySupportMessagesCloud,
  fetchAllSupportMessagesCloud,
  fetchRuleOverridesCloud,
  saveRuleOverrideCloud,
  resetRuleOverrideCloud,
  signInWithEmail,
  signUpWithEmail,
  signOut,
  getCurrentUser,
  getCurrentProfile,
  startPresenceHeartbeat,
  syncProgressToCloud,
  fetchProgressFromCloud,
  logQuizAttempt,
} from './supabase.js?v=31';

const ORIGINAL_RULES = RULES.map((r) => ({ id: r.id, title: r.title, tag: r.tag || '', desc: r.desc, note: r.note || '' }));
let ruleOverridesMap = {};

async function loadRuleOverrides() {
  if (!isSupabaseConfigured()) return;
  ruleOverridesMap = await fetchRuleOverridesCloud();
  RULES.forEach((r) => {
    const orig = ORIGINAL_RULES.find((o) => o.id === r.id);
    const ov = ruleOverridesMap[r.id];
    if (ov) {
      r.title = ov.title || orig.title;
      r.tag = ov.tag !== null && ov.tag !== undefined ? ov.tag : orig.tag;
      r.desc = ov.desc_text || orig.desc;
      r.note = ov.note_text !== null && ov.note_text !== undefined ? ov.note_text : orig.note;
    } else if (orig) {
      r.title = orig.title;
      r.tag = orig.tag;
      r.desc = orig.desc;
      r.note = orig.note;
    }
  });
}

const STORAGE_KEY = 'nur_al_arabiyya_state_v4';
const STICKERS = [
  { id: 'first_letter', emoji: '🌱', lat: 'Birinchi harf', cyr: 'Биринчи ҳарф', check: (s) => s.seenLetters.length >= 1 },
  { id: 'half_alpha', emoji: '📘', lat: '14 ta harf', cyr: '14 та ҳарф', check: (s) => s.seenLetters.length >= 14 },
  { id: 'full_alpha', emoji: '👑', lat: '28 harf ustasi', cyr: '28 ҳарф устаси', check: (s) => s.seenLetters.length >= 28 },
  { id: 'first_rule', emoji: '📖', lat: 'Birinchi qoida', cyr: 'Биринчи қоида', check: (s) => s.learnedRules.length >= 1 },
  { id: 'half_rules', emoji: '✨', lat: '7 ta qoida', cyr: '7 та қоида', check: (s) => s.learnedRules.length >= 7 },
  { id: 'streak_5', emoji: '🔥', lat: '5 ketma-ket', cyr: '5 кетма-кет', check: (s) => s.bestStreak >= 5 },
  { id: 'score_20', emoji: '🎯', lat: '20 ta javob', cyr: '20 та жавоб', check: (s) => s.totalCorrect >= 20 },
  { id: 'all_rules', emoji: '🏆', lat: 'Tajvid ustasi', cyr: 'Тажвид устаси', check: (s) => s.learnedRules.length >= RULES.length },
];

function isLocalhostEnv() {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

function detectDeviceIsMobile() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('preview') === 'mobile') return true;
  if (params.get('preview') === 'desktop') return false;
  const narrow = window.innerWidth < 1024;
  const mobileUA = /Android|iPhone|iPod|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
  return narrow || mobileUA;
}

function defaultState() {
  const isMobile = detectDeviceIsMobile();
  return {
    onboarded: false,
    darkMode: isMobile,
    themeManual: false,
    lang: 'lat',
    seenLetters: [],
    learnedRules: [],
    completedKalimahs: [],
    stickers: [],
    totalCorrect: 0,
    currentStreak: 0,
    bestStreak: 0,
    devUnlocked: false,
    userEmail: '',
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('al_manhaj_state_v2');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (localStorage.getItem('nur_theme_clean_v10') !== '1') {
        parsed.darkMode = typeof window !== 'undefined' && window.innerWidth < 1024;
        localStorage.setItem('nur_theme_clean_v10', '1');
      }
      return { ...defaultState(), ...parsed };
    }
  } catch {}
  return defaultState();
}

let state = loadState();
let selectedLetterId = 18; // Default Ayn (ع)
let showAllDashCards = false;
let cloudRole = null;
let introTimer = null;

function uz(lat, cyr) {
  return state.lang === 'lat' ? lat : cyr;
}
function tx(key) {
  return t(key, state.lang);
}
function sc(str) {
  return toScript(str, state.lang);
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._tm);
  showToast._tm = setTimeout(() => el.classList.remove('show'), 2200);
}

function saveState() {
  STICKERS.forEach((st) => {
    if (st.check(state) && !state.stickers.includes(st.id)) {
      state.stickers.push(st.id);
      showToast(`🎉 ${st.emoji} ${uz(st.lat, st.cyr)}`);
    }
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (state.simpleAccount?.id) syncSimpleAccountProgress(state.simpleAccount.id, state, state.simpleAccount.session_token);
  syncProgressToCloud(state);
  renderRightStats();
  renderDashboardCards();
}

// ================= 3-TIER ROLE ACCESS (User / Teacher / Developer) =================
function getCurrentRole() {
  const norm = (r) => (r === 'admin' || r === 'developer' ? 'developer' : r === 'teacher' ? 'teacher' : 'student');
  if (cloudRole) return norm(cloudRole);
  if (state.simpleAccount?.role) return norm(state.simpleAccount.role);
  if (state.devUnlocked) return 'developer';
  if (state.userEmail && state.userEmail.toLowerCase() === DEVELOPER_EMAIL.toLowerCase()) return 'developer';
  if (state.userEmail) {
    const match = loadAdminUsers().find((u) => u.email.toLowerCase() === state.userEmail.toLowerCase());
    if (match) return norm(match.role);
  }
  return 'student';
}

function updateRoleNav() {
  const role = getCurrentRole();
  const showTeacher = role === 'teacher' || role === 'developer';
  const showDeveloper = role === 'developer';
  ['sideTeacherBtn', 'mobTeacherBtn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = showTeacher ? 'flex' : 'none';
  });
  ['sideAdminBtn', 'mobAdminBtn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = showDeveloper ? 'flex' : 'none';
  });
}

// ================= ANIMATED "NUR" ALIF INTRO =================
const alifIntro = document.getElementById('alifIntro');
const introKirishBtn = document.getElementById('introKirishBtn');

function hideIntro() {
  clearTimeout(introTimer);
  state.onboarded = true;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  alifIntro.classList.add('hidden');
}

function startIntro(isNewUser) {
  clearTimeout(introTimer);
  alifIntro.classList.remove('hidden');
  const durationSec = isNewUser ? 3 : 4;
  if (introKirishBtn) {
    introKirishBtn.style.display = isNewUser ? 'inline-flex' : 'none';
  }
  const bar = document.getElementById('introProgressBar');
  if (bar) {
    bar.style.animation = 'none';
    void bar.offsetHeight;
    bar.style.animation = `nurFillBar ${durationSec}s linear forwards`;
  }
  if (!isNewUser) {
    introTimer = setTimeout(hideIntro, 4000);
  }
}

document.getElementById('skipIntroBtn').onclick = hideIntro;
if (introKirishBtn) introKirishBtn.onclick = hideIntro;
document.getElementById('replayIntroBtn').onclick = () => startIntro(false);

// New users: 3s animation + Kirish button after letter animates
// Returning users (reopening/reloading): 4s animation then auto-enter
startIntro(!state.onboarded);

// ================= AUTOMATIC DEVICE MATCHING & THEME =================
const themeBtn = document.getElementById('themeToggleBtn');
function applyDeviceAndTheme() {
  const isMob = detectDeviceIsMobile();
  document.body.classList.toggle('device-mobile', isMob);
  document.body.classList.toggle('device-desktop', !isMob);
  if (!state.themeManual) {
    state.darkMode = isMob;
  }
  document.body.classList.toggle('dark', Boolean(state.darkMode));
  if (themeBtn) themeBtn.textContent = state.darkMode ? '☀️' : '🌙';
}
applyDeviceAndTheme();
window.addEventListener('resize', applyDeviceAndTheme);

themeBtn.onclick = () => {
  state.darkMode = !state.darkMode;
  state.themeManual = true;
  document.body.classList.toggle('dark', state.darkMode);
  themeBtn.textContent = state.darkMode ? '☀️' : '🌙';
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

// ================= LOCALHOST-ONLY MOBILE / DESKTOP VIEW TOGGLE =================
function initLocalDeviceToggle() {
  if (!isLocalhostEnv()) return;
  const params = new URLSearchParams(window.location.search);
  if (window.self !== window.top || params.has('preview')) return;

  const bar = document.createElement('div');
  bar.id = 'localDevToggle';
  bar.className = 'dev-device-toggle';
  bar.innerHTML = `
    <span class="dev-badge">LOCAL</span>
    <button type="button" class="dev-mode-btn active" data-dev-mode="desktop">🖥️ Desktop</button>
    <button type="button" class="dev-mode-btn" data-dev-mode="mobile">📱 Mobile</button>
  `;
  document.body.appendChild(bar);

  let overlay = null;
  function setMode(mode) {
    bar.querySelectorAll('.dev-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.devMode === mode));
    if (mode === 'mobile') {
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'localMobileOverlay';
        overlay.className = 'dev-mobile-overlay';
        const url = new URL(window.location.href);
        url.searchParams.set('preview', 'mobile');
        overlay.innerHTML = `
          <div class="dev-phone-frame">
            <div class="dev-phone-notch"></div>
            <iframe src="${url.toString()}" title="Mobile Preview (390x844)" class="dev-phone-iframe"></iframe>
          </div>
        `;
        document.body.appendChild(overlay);
      }
      overlay.classList.add('open');
      document.body.style.overflow = 'hidden';
    } else if (overlay) {
      overlay.classList.remove('open');
      document.body.style.overflow = '';
    }
  }

  bar.querySelectorAll('.dev-mode-btn').forEach((b) => {
    b.onclick = () => setMode(b.dataset.devMode);
  });
}
initLocalDeviceToggle();

document.getElementById('langToggleBtn').onclick = () => {
  state.lang = state.lang === 'lat' ? 'cyr' : 'lat';
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  applyTranslations();
  showToast(uz("O'zbek (Lotin)", 'Ўзбек (Кирилл)'));
};

document.querySelectorAll('.speed-btn[data-speed]').forEach((btn) => {
  btn.onclick = () => {
    const rate = Number(btn.dataset.speed);
    setSpeed(rate);
    document.querySelectorAll('.speed-btn[data-speed]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    showToast(`${uz('Audio tezligi:', 'Аудио тезлиги:')} ${rate}x`);
  };
});

const qoriSelect = document.getElementById('qoriSelect');
if (qoriSelect) {
  qoriSelect.value = getQori();
  qoriSelect.onchange = () => {
    setQori(qoriSelect.value);
    const r = QORI_READERS.find((x) => x.id === qoriSelect.value);
    if (r) showToast(`🎧 ${uz(r.nameLat, r.nameCyr)}`);
    playQoriSample(qoriSelect);
  };
}

document.getElementById('resetProgressBtn').onclick = () => {
  const keep = { lang: state.lang, darkMode: state.darkMode, devUnlocked: state.devUnlocked, userEmail: state.userEmail, onboarded: true };
  state = { ...defaultState(), ...keep };
  saveState();
  applyTranslations();
  showToast(uz('Natijalar tozalandi', 'Натижалар тозаланди'));
};

// ================= NAVIGATION & REAL-TIME PRESENCE =================
let currentActiveView = 'dashboard';
function pingSimplePresence(isOnline = true) {
  if (state.simpleAccount?.id) {
    heartbeatSimpleAccount(state.simpleAccount.id, isOnline, currentActiveView, state.simpleAccount.session_token);
  }
}
setInterval(() => pingSimplePresence(true), 20000);
window.addEventListener('beforeunload', () => pingSimplePresence(false));

function switchView(name) {
  const role = getCurrentRole();
  if (name === 'admin' && role !== 'developer') { showToast('Dasturchi ruxsati kerak'); return; }
  if (name === 'teacher' && role !== 'teacher' && role !== 'developer') { showToast('Ustoz ruxsati kerak'); return; }

  currentActiveView = name;
  pingSimplePresence(true);

  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(`view-${name}`)?.classList.add('active');
  document.querySelectorAll('[data-nav]').forEach((b) => {
    b.classList.toggle('active', b.dataset.nav === name);
  });
  if (name === 'qoidalar') renderRules();

  if (name === 'natijam' || name === 'account') renderProgress();
  if (name === 'teacher') renderTeacherDashboard(document.getElementById('teacherContainer'), state, showToast);
  if (name === 'admin') renderAdminPanel(document.getElementById('adminContainer'), showToast);
}

document.querySelectorAll('[data-nav]').forEach((btn) => {
  btn.onclick = () => switchView(btn.dataset.nav);
});

// Rules Sub-tabs
function setRulesSubTab(paneId) {
  document.querySelectorAll('.sub-tab').forEach((b) => b.classList.toggle('active', b.dataset.pane === paneId));
  ['pane-rules', 'pane-kalimahs', 'pane-ayn'].forEach((id) => {
    document.getElementById(id).style.display = id === paneId ? 'block' : 'none';
  });
}
document.querySelectorAll('.sub-tab').forEach((btn) => {
  btn.onclick = () => setRulesSubTab(btn.dataset.pane);
});

// ================= INSTANT SEARCH =================
const searchInput = document.getElementById('searchInput');
const searchDropdown = document.getElementById('searchDropdown');

searchInput.addEventListener('input', () => {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) { searchDropdown.classList.remove('open'); return; }
  const hits = [];
  LETTERS.forEach((l) => {
    if (l.ar.includes(q) || sc(l.name).toLowerCase().includes(q) || l.name.toLowerCase().includes(q)) {
      hits.push({ type: 'letter', id: l.id, label: `${l.ar} — ${sc(l.name)}`, sub: uz('Alifbo', 'Алифбо') });
    }
  });
  RULES.forEach((r) => {
    if (sc(r.title).toLowerCase().includes(q) || r.title.toLowerCase().includes(q)) {
      hits.push({ type: 'rule', id: r.id, label: sc(r.title), sub: uz('Qoida', 'Қоида') });
    }
  });
  KALIMAHS.forEach((k, i) => {
    if (k.ar.includes(q) || sc(k.read).toLowerCase().includes(q)) {
      hits.push({ type: 'kalima', id: i, label: `${k.ar} (${sc(k.read)})`, sub: uz('Kalima', 'Калима') });
    }
  });
  if (!hits.length) { searchDropdown.classList.remove('open'); return; }
  searchDropdown.innerHTML = hits.slice(0, 7).map((h, idx) => `
    <button class="search-row" data-hit="${idx}">
      <span>${h.label}</span>
      <span class="tag-pill">${h.sub}</span>
    </button>
  `).join('');
  searchDropdown.classList.add('open');
  searchDropdown.querySelectorAll('[data-hit]').forEach((b) => {
    b.onclick = () => {
      const h = hits[Number(b.dataset.hit)];
      searchInput.value = '';
      searchDropdown.classList.remove('open');
      if (h.type === 'letter') { selectedLetterId = h.id; renderAlphabet(); switchView('alifbo'); }
      else if (h.type === 'rule') { setRulesSubTab('pane-rules'); switchView('qoidalar'); }
      else { setRulesSubTab('pane-kalimahs'); switchView('qoidalar'); }
    };
  });
});
document.addEventListener('click', (e) => {
  if (!document.getElementById('searchWrap').contains(e.target)) searchDropdown.classList.remove('open');
});

// ================= DASHBOARD CARDS =================
document.getElementById('toggleAllCardsBtn').onclick = () => {
  showAllDashCards = !showAllDashCards;
  renderDashboardCards();
};

function renderDashboardCards() {
  const lPct = Math.round((state.seenLetters.length / 28) * 100);
  const rPct = Math.round((state.learnedRules.length / RULES.length) * 100);
  const kPct = Math.round(((state.completedKalimahs || []).length / KALIMAHS.length) * 100);
  const gPct = Math.min(100, state.totalCorrect * 5);

  document.getElementById('toggleAllCardsBtn').textContent = showAllDashCards ? uz('Kamroq', 'Камроқ') : uz('Barchasi', 'Барчаси');

  const cards = [
    {
      cardClass: 'featured',
      banner: 'bg-emerald',
      image: './assets/nav-alifbo.jpg',
      overlay: 'linear-gradient(180deg, rgba(7, 10, 15, 0.06) 0%, rgba(7, 10, 15, 0.18) 52%, rgba(7, 10, 15, 0.72) 100%)',
      kicker: uz("ASOSIY BO'LIM • 28 HARF", 'АСОСИЙ БЎЛИМ • 28 ҲАРФ'),
      ar: 'ا ب ت ث ج ح خ',
      tag: uz('ALIFBO', 'АЛИФБО'),
      title: uz('Arab alifbosi (28 harf)', 'Араб алифбоси (28 ҳарф)'),
      sub: uz("Maxraj, yozilish shakllari, harakatlar va jonli audio bilan to'liq asosiy kurs", 'Махраж, ёзилиш шакллари, ҳаракатлар ва жонли аудио билан тўлиқ асосий курс'),
      pct: lPct,
      action: () => switchView('alifbo'),
    },
    {
      cardClass: '',
      banner: 'bg-indigo',
      image: './assets/nav-ayn.jpg',
      overlay: 'linear-gradient(180deg, rgba(7, 10, 15, 0.06) 0%, rgba(7, 10, 15, 0.18) 52%, rgba(7, 10, 15, 0.72) 100%)',
      ar: 'عَ عِ عُ',
      tag: uz('MAXSUS DARS', 'МАХСУС ДАРС'),
      title: uz('«Ayn» (ع) maxsus darsi', '«Айн» (ع) махсус дарси'),
      sub: uz("Halqum o'rtasi va Qur'on misollari", 'Ҳалқум ўртаси ва Қуръон мисоллари'),
      pct: state.seenLetters.includes(18) ? 100 : 0,
      action: () => { setRulesSubTab('pane-ayn'); switchView('qoidalar'); },
    },
    {
      cardClass: '',
      banner: 'bg-amber',
      image: './assets/card-sukun.png',
      overlay: 'linear-gradient(180deg, rgba(7, 10, 15, 0.06) 0%, rgba(7, 10, 15, 0.18) 52%, rgba(7, 10, 15, 0.72) 100%)',
      ar: 'يَكُنْ • مِنْ',
      tag: uz('AMALIY MASHQ', 'АМАЛИЙ МАШҚ'),
      title: uz("Sukunli so'zlar mashqi", 'Сукунли сўзлар машқи'),
      sub: uz("Haqiqiy Qori audiosi bilan test", 'Ҳақиқий Қори аудиоси билан тест'),
      pct: gPct,
      action: () => switchView('oyinlar'),
    },
    {
      cardClass: showAllDashCards ? '' : 'wide-secondary',
      banner: 'bg-teal',
      image: './assets/card-tajvid.png',
      overlay: 'linear-gradient(180deg, rgba(7, 10, 15, 0.06) 0%, rgba(7, 10, 15, 0.18) 52%, rgba(7, 10, 15, 0.72) 100%)',
      ar: 'شَدَّة • مَدّ',
      tag: uz('QOIDALAR', 'ҚОИДАЛАР'),
      title: uz('Tajvid qoidalari (14)', 'Тажвид қоидалари (14)'),
      sub: uz('Muallim As-Soniy 35–59 darslar + YouTube video darslar', 'Муаллим Ас-Соний 35–59 дарслар + YouTube видео дарслар'),
      pct: rPct,
      action: () => { setRulesSubTab('pane-rules'); switchView('qoidalar'); },
    },
  ];
  if (showAllDashCards) {
    cards.push({
      cardClass: '',
      banner: 'bg-pink',
      image: '',
      overlay: '',
      ar: 'رَبِّ • كِتَابٌ',
      tag: uz('KALIMALAR', 'КАЛИМАЛАР'),
      title: uz('Kalimalar (61–68)', 'Калималар (61–68)'),
      sub: uz("O'qilishi, ma'nosi va audio", 'Ўқилиши, маъноси ва аудио'),
      pct: kPct,
      action: () => { setRulesSubTab('pane-kalimahs'); switchView('qoidalar'); },
    });
  }

  const wrap = document.getElementById('dashboardCards');
  wrap.innerHTML = cards.map((c, idx) => {
    const bgStyle = c.image
      ? `style="background-image: ${c.overlay}, url('${c.image}');"`
      : '';
    return `
    <button class="course-card ${c.cardClass || ''}" data-dcard="${idx}">
      <div class="course-banner ${c.banner} ${c.image ? 'has-bg' : ''}" ${bgStyle}>
        <div class="course-banner-content">
          ${c.kicker ? `<span class="course-banner-kicker">${c.kicker}</span>` : ''}
          <span class="arabic" style="font-size:2.3rem;">${c.ar}</span>
        </div>
        <span class="play-badge">▶</span>
      </div>
      <div class="course-body">
        <div class="course-meta-row">
          <span class="tag-pill">${c.tag}</span>
          <span class="course-pct-label">${c.pct}%</span>
        </div>
        <h3>${c.title}</h3>
        <p class="muted-sm">${c.sub}</p>
        <div class="prog-track"><div class="prog-fill" style="width:${c.pct}%"></div></div>
      </div>
    </button>
  `;
  }).join('');
  wrap.querySelectorAll('[data-dcard]').forEach((b) => {
    b.onclick = () => cards[Number(b.dataset.dcard)].action();
  });
}

// ================= ALPHABET RTL GRID + INLINE STUDIO =================
function renderAlphabet() {
  document.getElementById('alphaCountPill').textContent = `${state.seenLetters.length}/28`;
  const grid = document.getElementById('alphaGrid');
  grid.innerHTML = LETTERS.map((l) => `
    <div class="alpha-tile ${l.id === selectedLetterId ? 'selected' : ''} ${state.seenLetters.includes(l.id) ? 'seen' : ''}" data-id="${l.id}">
      <span class="seen-dot">✓</span>
      <div class="ar arabic">${l.ar}</div>
      <div class="nm">${sc(l.name)}</div>
    </div>
  `).join('');

  grid.querySelectorAll('.alpha-tile').forEach((tile) => {
    tile.onclick = () => {
      selectedLetterId = Number(tile.dataset.id);
      const l = LETTERS.find((x) => x.id === selectedLetterId);
      if (l) playLetter(l, 'name', tile);
      renderAlphabet();
      if (detectDeviceIsMobile()) openLetterModal();
    };
  });

  renderLetterStudio();
}

const letterModal = document.getElementById('letterModal');
const letterModalBody = document.getElementById('letterModalBody');
if (letterModal) {
  letterModal.onclick = (e) => { if (e.target === letterModal) letterModal.classList.remove('open'); };
}

function openLetterModal() {
  if (!letterModal || !letterModalBody) return;
  renderLetterStudioInto(letterModalBody, true);
  letterModal.classList.add('open');
}

function renderLetterStudio() {
  renderLetterStudioInto(document.getElementById('letterStudio'), false);
}

function renderLetterStudioInto(studio, isModal) {
  if (!studio) return;
  const l = LETTERS.find((x) => x.id === selectedLetterId) || LETTERS[0];
  const isLearned = state.seenLetters.includes(l.id);
  const syls = (HARAKAT_SYLLABLES[l.id] || ['а', 'и', 'у']).map(sc);
  const fatha = l.id === 1 ? 'أَ' : l.ar + 'َ';
  const kasra = l.id === 1 ? 'إِ' : l.ar + 'ِ';
  const damma = l.id === 1 ? 'أُ' : l.ar + 'ُ';
  const sukun = l.id === 1 ? 'بَأْ' : 'أَ' + l.ar + 'ْ';

  const qEx = getLetterQuranExample(l.id);
  studio.innerHTML = `
    ${isModal ? `<div class="flex-between" style="margin-bottom:10px;"><strong style="font-size:1.1rem;">${sc(l.name)} (${l.ar}) · #${l.id}</strong><button class="btn soft" id="closeLetterModalBtn" style="padding:6px 12px;min-height:34px;">✕ ${tx('close')}</button></div>` : ''}
    <div class="studio-layout">
      <div class="studio-left">
        <div class="studio-hero" id="studioHeroPlay">
          <div class="arabic">${l.ar}</div>
          <div class="muted-sm" style="margin-top:6px;color:var(--green);font-weight:700;">${tx('tapListen')}</div>
        </div>
        <div class="grid-2" style="margin-top:10px;">
          <button class="btn" id="stNameBtn">${tx('btnName')}</button>
          <button class="btn soft" id="stSoundBtn">${tx('btnSound')}</button>
        </div>
        ${qEx ? `<button class="btn soft full" id="stQoriExBtn" style="margin-top:8px;">🎧 ${uz('Qori misoli:', 'Қори мисоли:')} <span class="arabic" style="font-size:1.25rem;margin-left:4px;">${qEx.ar}</span></button>` : ''}
        <button class="btn ${isLearned ? '' : 'soft'} full" id="stLearnedBtn" style="margin-top:10px;">
          ${isLearned ? tx('unmarkLearned') : tx('markLearned')}
        </button>
      </div>

      <div class="studio-right">
        ${!isModal ? `<div class="flex-between" style="margin-bottom:8px;"><h2 style="font-size:1.25rem;font-weight:800;">${sc(l.name)} (${l.ar})</h2><span class="tag-pill">#${l.id}</span></div>` : ''}
        <div class="info-box"><strong>${tx('makhraj')}</strong> ${sc(l.makhraj || '')}</div>
        ${l.tip ? `<div class="info-box"><strong>${tx('tip')}</strong> ${sc(l.tip)}</div>` : ''}

        <div class="muted-sm" style="font-weight:700;margin-bottom:6px;text-transform:uppercase;">${uz('Yozilish shakllari', 'Ёзилиш шакллари')}</div>
        <div class="grid-4" dir="rtl" style="margin-bottom:14px;">
          <div class="stat-pill"><div class="arabic" style="font-size:1.7rem;color:var(--green);">${l.forms[0]}</div><small>${tx('isolated')}</small></div>
          <div class="stat-pill"><div class="arabic" style="font-size:1.7rem;color:var(--green);">${l.forms[1]}</div><small>${tx('initial')}</small></div>
          <div class="stat-pill"><div class="arabic" style="font-size:1.7rem;color:var(--green);">${l.forms[2]}</div><small>${tx('medial')}</small></div>
          <div class="stat-pill"><div class="arabic" style="font-size:1.7rem;color:var(--green);">${l.forms[3]}</div><small>${tx('final')}</small></div>
        </div>

        <div class="muted-sm" style="font-weight:700;margin-bottom:6px;text-transform:uppercase;">${uz('Harakatlar bilan talaffuz (bosing)', 'Ҳаракатлар билан талаффуз (босинг)')}</div>
        <div class="grid-4" style="margin-bottom:14px;">
          <button class="choice-btn" data-h="${fatha}"><div class="arabic" style="font-size:1.8rem;color:var(--green);">${fatha}</div><small>${syls[0]}</small></button>
          <button class="choice-btn" data-h="${kasra}"><div class="arabic" style="font-size:1.8rem;color:var(--green);">${kasra}</div><small>${syls[1]}</small></button>
          <button class="choice-btn" data-h="${damma}"><div class="arabic" style="font-size:1.8rem;color:var(--green);">${damma}</div><small>${syls[2]}</small></button>
          <button class="choice-btn" data-h="${sukun}"><div class="arabic" style="font-size:1.8rem;color:var(--green);">${sukun}</div><small>Sukun</small></button>
        </div>

        <div class="grid-2">
          <button class="btn soft" id="stPrevBtn">${tx('prev')}</button>
          <button class="btn" id="stNextBtn">${tx('next')}</button>
        </div>
      </div>
    </div>
  `;

  const closeBtn = studio.querySelector('#closeLetterModalBtn');
  if (closeBtn && letterModal) closeBtn.onclick = () => letterModal.classList.remove('open');
  studio.querySelector('#studioHeroPlay').onclick = (e) => playLetter(l, 'name', e.currentTarget);
  studio.querySelector('#stNameBtn').onclick = (e) => playLetter(l, 'name', e.currentTarget);
  studio.querySelector('#stSoundBtn').onclick = (e) => playLetter(l, 'sound', e.currentTarget);
  const qoriExBtn = studio.querySelector('#stQoriExBtn');
  if (qoriExBtn && qEx) qoriExBtn.onclick = () => playQuranWord(qEx.wbw, qEx.ar, qoriExBtn);
  studio.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => playArabic(b.dataset.h, b); });
  studio.querySelector('#stLearnedBtn').onclick = () => {
    if (state.seenLetters.includes(l.id)) state.seenLetters = state.seenLetters.filter((x) => x !== l.id);
    else {
      state.seenLetters.push(l.id);
      logActivity(state.userEmail || 'Student', 'lesson', `Completed letter ${l.ar} (${sc(l.name)})`);
    }
    saveState();
    renderAlphabet();
    if (isModal) openLetterModal();
  };
  studio.querySelector('#stPrevBtn').onclick = () => { selectedLetterId = l.id > 1 ? l.id - 1 : 28; renderAlphabet(); if (isModal) openLetterModal(); };
  studio.querySelector('#stNextBtn').onclick = () => { selectedLetterId = l.id < 28 ? l.id + 1 : 1; renderAlphabet(); if (isModal) openLetterModal(); };
}

// ================= RULES, KALIMAHS & AYN =================
function renderRules() {
  const pane = document.getElementById('pane-rules');
  const done = state.learnedRules.length;
  const pct = Math.round((done / RULES.length) * 100);
  pane.innerHTML = `
    <div class="lms-card">
      <div class="flex-between" style="font-size:0.86rem;font-weight:700;">
        <span>${tx('rulesProg')}</span>
        <span style="color:var(--green);">${done}/${RULES.length} (${pct}%)</span>
      </div>
      <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
      <div class="channel-banner">
        <span>🎬 ${uz('Barcha video darslar yagona ishonchli kanaldan:', 'Барча видео дарслар ягона ишончли каналдан:')} <a href="${TAJWID_CHANNEL.url}" target="_blank" rel="noopener noreferrer">${TAJWID_CHANNEL.name}</a></span>
        <a href="${TAJWID_CHANNEL.playlistUrl}" target="_blank" rel="noopener noreferrer">${uz("To'liq pleylist ↗", 'Тўлиқ плейлист ↗')}</a>
      </div>
    </div>
    ${RULES.map((r) => {
      const learned = state.learnedRules.includes(r.id);
      const canEditRules = ['teacher', 'developer'].includes(getCurrentRole());
      const isEdited = Boolean(ruleOverridesMap[r.id]);
      const video = r.video || null;
      const ytWatchUrl = video ? `https://www.youtube.com/watch?v=${video.videoId}` : TAJWID_CHANNEL.playlistUrl;
      const ytChannelName = (video && video.channel) || TAJWID_CHANNEL.name;
      return `
        <div class="lms-card rule-card" data-rule="${r.id}">
          <div class="rule-header">
            <div>
              <strong>${r.num}. ${escSupport(sc(r.title))}${isEdited ? ` <span class="tag-pill" style="font-size:0.65rem;margin-left:4px;">✏️</span>` : ''}</strong>
              <div class="muted-sm">${escSupport(sc(r.tag || r.lesson || ''))}</div>
            </div>
            <span style="font-size:0.8rem;font-weight:700;color:${learned ? 'var(--green)' : 'var(--muted)'};">
              ${learned ? tx('learned') : tx('openRule')}
            </span>
          </div>
          <div class="rule-body">
            <p style="font-size:0.88rem;margin-bottom:8px;">${escSupport(sc(r.desc))}</p>
            ${r.note ? `<div class="info-box" style="margin-bottom:10px;">${escSupport(sc(r.note))}</div>` : ''}
            <div class="example-grid">
              ${(r.examples || []).map((ex) => `
                <div class="example-chip" data-wbw="${ex.wbw || ''}" data-ar="${ex.ar}">
                  <div class="arabic">${ex.ar}</div>
                  <small class="muted-sm">${sc(ex.read || '')}</small>
                </div>
              `).join('')}
            </div>
            <div class="rule-actions">
              <button class="btn yt-btn" data-yt-toggle="${r.id}" data-yt-id="${video ? video.videoId : ''}" data-yt-title="${video ? video.title.replace(/"/g, '&quot;') : ''}">
                🎬 Video dars (YouTube)
              </button>
              <button class="btn ${learned ? 'soft' : ''}" data-toggle="${r.id}">
                ${learned ? tx('unmarkLearned') : tx('markLearned')}
              </button>
              ${canEditRules ? `<button class="btn soft" data-edit-rule="${r.id}">✏️ ${uz('Tahrirlash', 'Таҳрирлаш')}</button>` : ''}
            </div>
            ${canEditRules ? `
              <div class="info-box" id="rule-edit-${r.id}" style="display:none;margin-top:12px;border:1.5px solid rgba(15,110,74,0.35);">
                <div style="font-weight:800;font-size:0.86rem;margin-bottom:8px;">✏️ ${uz("Qoida ma'lumotini tahrirlash (Ustoz / Dasturchi)", 'Қоида маълумотини таҳрирлаш (Устоз / Дастурчи)')}</div>
                <label>${uz('Qoida nomi', 'Қоида номи')}</label>
                <input data-rf-title="${r.id}" value="${escSupport(r.title)}" />
                <label>${uz("Dars oralig'i / Teg", 'Дарс оралиғи / Тег')}</label>
                <input data-rf-tag="${r.id}" value="${escSupport(r.tag || '')}" />
                <label>${uz('Asosiy tushuntirish', 'Асосий тушунтириш')}</label>
                <textarea data-rf-desc="${r.id}" rows="3" style="width:100%;padding:10px;border-radius:12px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-family:inherit;font-size:0.86rem;margin-bottom:8px;">${escSupport(r.desc)}</textarea>
                <label>${uz('Izoh / Misol matni', 'Изоҳ / Мисол матни')}</label>
                <textarea data-rf-note="${r.id}" rows="3" style="width:100%;padding:10px;border-radius:12px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-family:inherit;font-size:0.86rem;margin-bottom:10px;">${escSupport(r.note || '')}</textarea>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <button class="btn" data-save-rule="${r.id}">💾 ${uz('Saqlash', 'Сақлаш')}</button>
                  ${isEdited ? `<button class="btn danger" data-reset-rule="${r.id}">↺ ${uz('Asl holiga qaytarish', 'Асл ҳолига қайтариш')}</button>` : ''}
                  <button class="btn soft" data-cancel-rule="${r.id}">${uz('Bekor qilish', 'Бекор қилиш')}</button>
                </div>
              </div>
            ` : ''}
            <div class="yt-panel" id="yt-panel-${r.id}">
              <div class="yt-embed-wrap" id="yt-wrap-${r.id}"></div>
              <div class="yt-meta">
                <div class="yt-channel-badge">
                  <span>📺 ${video ? video.title : sc(r.title)}</span>
                  <span>•</span>
                  <a href="${TAJWID_CHANNEL.url}" target="_blank" rel="noopener noreferrer">${ytChannelName}</a>
                </div>
                <a class="yt-direct-link" href="${ytWatchUrl}" target="_blank" rel="noopener noreferrer">YouTube da ochish ↗</a>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('')}
  `;
  pane.querySelectorAll('.rule-header').forEach((hdr) => { hdr.onclick = () => hdr.parentElement.classList.toggle('open'); });
  pane.querySelectorAll('.example-chip').forEach((chip) => {
    chip.onclick = (e) => { e.stopPropagation(); playRuleExample(chip.dataset.wbw, chip.dataset.ar, chip); };
  });
  pane.querySelectorAll('[data-yt-toggle]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const ruleId = btn.dataset.ytToggle;
      const videoId = btn.dataset.ytId;
      const title = btn.dataset.ytTitle || 'YouTube Video Lesson';
      const panel = pane.querySelector(`#yt-panel-${ruleId}`);
      const wrap = pane.querySelector(`#yt-wrap-${ruleId}`);
      if (!panel || !wrap) return;
      const isOpen = panel.classList.toggle('open');
      btn.classList.toggle('active', isOpen);
      if (isOpen && videoId) {
        wrap.innerHTML = `<iframe src="https://www.youtube.com/embed/${videoId}?rel=0" title="${title}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe>`;
      } else {
        wrap.innerHTML = '';
      }
    };
  });
  pane.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.toggle;
      if (state.learnedRules.includes(id)) state.learnedRules = state.learnedRules.filter((x) => x !== id);
      else state.learnedRules.push(id);
      saveState();
      renderRules();
    };
  });
  pane.querySelectorAll('[data-edit-rule]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.editRule;
      const box = pane.querySelector(`#rule-edit-${id}`);
      if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
    };
  });
  pane.querySelectorAll('[data-cancel-rule]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const box = pane.querySelector(`#rule-edit-${btn.dataset.cancelRule}`);
      if (box) box.style.display = 'none';
    };
  });
  pane.querySelectorAll('[data-save-rule]').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const id = btn.dataset.saveRule;
      const title = (pane.querySelector(`[data-rf-title="${id}"]`)?.value || '').trim();
      const tag = (pane.querySelector(`[data-rf-tag="${id}"]`)?.value || '').trim();
      const desc = (pane.querySelector(`[data-rf-desc="${id}"]`)?.value || '').trim();
      const note = (pane.querySelector(`[data-rf-note="${id}"]`)?.value || '').trim();
      if (!title || !desc) { showToast(uz('Qoida nomi va tushuntirishni kiriting', 'Қоида номи ва тушунтиришни киритинг')); return; }
      const res = await saveRuleOverrideCloud(id, title, tag, desc, note);
      if (res.error) { showToast(res.error); return; }
      await loadRuleOverrides();
      logActivity(state.userEmail || 'Staff', 'rule_edit', `Updated rule ${id}: ${title}`);
      showToast(uz("Qoida saqlandi! Barcha talabalar ko'radi.", 'Қоида сақланди! Барча талабалар кўради.'));
      renderRules();
      pane.querySelector(`[data-rule="${id}"]`)?.classList.add('open');
    };
  });
  pane.querySelectorAll('[data-reset-rule]').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const id = btn.dataset.resetRule;
      if (!window.confirm(uz('Asl matnga qaytarilsinmi?', 'Асл матнга қайтарилсинми?'))) return;
      const ok = await resetRuleOverrideCloud(id);
      if (ok) {
        await loadRuleOverrides();
        showToast(uz('Asl holiga qaytarildi', 'Асл ҳолига қайтарилди'));
        renderRules();
        pane.querySelector(`[data-rule="${id}"]`)?.classList.add('open');
      }
    };
  });
}

function renderKalimahs() {
  const pane = document.getElementById('pane-kalimahs');
  const completed = state.completedKalimahs || [];
  pane.innerHTML = KALIMAHS.map((k, i) => {
    const isDone = completed.includes(i);
    return `
      <div class="lms-card">
        <div class="flex-between">
          <h3 class="card-title">${sc(k.title)}</h3>
          ${isDone ? `<span class="tag-pill">${tx('learned')}</span>` : ''}
        </div>
        <div class="arabic" style="font-size:1.8rem;color:var(--green);margin:10px 0;">${k.ar}</div>
        <p style="font-size:0.86rem;margin-bottom:6px;"><strong>${tx('reading')}</strong> ${sc(k.read)}</p>
        <p class="muted-sm" style="margin-bottom:12px;">${sc(k.meaning)}</p>
        <div class="grid-2">
          <button class="btn soft" data-kplay="${i}">${tx('listen')}</button>
          <button class="btn ${isDone ? 'soft' : ''}" data-kdone="${i}">${isDone ? tx('unmarkLearned') : tx('markLearned')}</button>
        </div>
      </div>
    `;
  }).join('');
  pane.querySelectorAll('[data-kplay]').forEach((btn) => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.kplay);
      playKalimahAudio(idx, KALIMAHS[idx].ar, btn);
    };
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

function renderAyn() {
  const pane = document.getElementById('pane-ayn');
  pane.innerHTML = `
    <div class="lms-card">
      <h2 class="card-title">${tx('aynTitle')}</h2>
      <p class="card-sub">${tx('aynSub')}</p>
      <div class="example-grid">
        ${QURAN_AYN_WORDS.map((w) => `
          <div class="example-chip" data-wbw="${w.wbw || ''}" data-ar="${w.ar}">
            <div class="arabic">${w.ar}</div>
            <small class="muted-sm">${sc(w.read)}</small>
          </div>
        `).join('')}
      </div>
    </div>
  `;
  pane.querySelectorAll('.example-chip').forEach((chip) => {
    chip.onclick = () => playRuleExample(chip.dataset.wbw, chip.dataset.ar, chip);
  });
}

// ================= GAMES =================
const gamesCtrl = createGamesController(document.getElementById('gameContainer'), (gameType, good, streak) => {
  if (good) state.totalCorrect += 1;
  state.currentStreak = good ? streak : 0;
  if (streak > state.bestStreak) state.bestStreak = streak;
  document.getElementById('gameStreakBadge').textContent = `🔥 ${state.currentStreak}`;
  saveState();
  logQuizAttempt(gameType, good, streak);
  logActivity(state.userEmail || 'Student', 'quiz', `${gameType} (${good ? 'correct' : 'wrong'})`);
}, () => state.lang);

document.querySelectorAll('[data-game]').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('[data-game]').forEach((b) => b.classList.remove('green'));
    btn.classList.add('green');
    gamesCtrl.setGame(btn.dataset.game);
  };
});

// ================= RIGHT "STATISTIKA" SIDEBAR =================
function renderRightStats() {
  const doneL = state.seenLetters.length;
  const doneR = state.learnedRules.length;
  const doneK = (state.completedKalimahs || []).length;
  const totalItems = 28 + RULES.length + KALIMAHS.length;
  const totalDone = doneL + doneR + doneK;
  const pct = Math.round((totalDone / totalItems) * 100);

  const r = 46;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;

  const side = document.getElementById('rightStatSidebar');
  if (!side) return;
  side.innerHTML = `
    <div class="flex-between">
      <h2 style="font-size:1rem;font-weight:800;">${uz('Statistika', 'Статистика')}</h2>
      <span class="tag-pill">🔥 ${state.currentStreak || 0}</span>
    </div>

    <div style="text-align:center;">
      <div style="position:relative;width:116px;height:116px;margin:0 auto;">
        <svg viewBox="0 0 110 110" width="116" height="116" style="transform:rotate(-90deg);">
          <circle cx="55" cy="55" r="${r}" fill="none" stroke="var(--green-light)" stroke-width="8" />
          <circle cx="55" cy="55" r="${r}" fill="none" stroke="var(--green)" stroke-width="8" stroke-linecap="round"
            stroke-dasharray="${circ}" stroke-dashoffset="${offset}" style="transition:stroke-dashoffset 0.6s ease;" />
        </svg>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;">
          <span class="arabic" style="font-size:2rem;color:var(--green);line-height:1;">ا</span>
          <strong style="font-size:0.75rem;">${pct}%</strong>
        </div>
      </div>
      <div style="font-weight:800;font-size:0.9rem;margin-top:10px;">${uz('Assalomu alaykum! 👋', 'Ассалому алайкум! 👋')}</div>
      <p class="muted-sm" style="margin-top:4px;">${uz("Har kuni oz-ozdan mashq qilib maqsadingizga yeting!", 'Ҳар куни оз-оздан машқ қилиб мақсадингизга етинг!')}</p>
    </div>

    <div class="info-box" style="margin:0;">
      <div class="flex-between" style="margin-bottom:8px;"><span class="muted-sm">${uz('Harflar', 'Ҳарфлар')}</span><strong style="color:var(--green);">${doneL}/28</strong></div>
      <div class="flex-between" style="margin-bottom:8px;"><span class="muted-sm">${uz('Qoidalar', 'Қоидалар')}</span><strong>${doneR}/${RULES.length}</strong></div>
      <div class="flex-between"><span class="muted-sm">${uz('Kalimalar', 'Калималар')}</span><strong>${doneK}/${KALIMAHS.length}</strong></div>
    </div>

    <div>
      <div class="flex-between" style="margin-bottom:8px;">
        <strong style="font-size:0.86rem;">${uz("Stikerlar to'plami", 'Стикерлар тўплами')}</strong>
        <button class="pill-btn green" id="sideAllStickers" style="padding:3px 10px;font-size:0.7rem;">${uz('Barchasi', 'Барчаси')}</button>
      </div>
      ${STICKERS.slice(0, 4).map((st) => {
        const ok = state.stickers.includes(st.id) || st.check(state);
        return `
          <div class="info-box flex-between" style="padding:8px 10px;margin-bottom:6px;">
            <span style="font-size:0.8rem;font-weight:700;">${ok ? st.emoji : '🔒'} ${uz(st.lat, st.cyr)}</span>
            <span class="tag-pill">${ok ? '✓' : '—'}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;
  side.querySelector('#sideAllStickers').onclick = () => switchView('natijam');
}

// ================= NATIJAM & SUPABASE CONNECTION =================
async function renderProgress() {
  const doneL = state.seenLetters.length;
  const doneR = state.learnedRules.length;
  const doneK = (state.completedKalimahs || []).length;
  const totalItems = 28 + RULES.length + KALIMAHS.length;
  const totalDone = doneL + doneR + doneK;
  const pct = Math.round((totalDone / totalItems) * 100);

  document.getElementById('progressStats').innerHTML = `
    <div class="info-box">
      <div class="flex-between" style="font-weight:700;font-size:0.88rem;">
        <span>${uz('Umumiy natija', 'Умумий натижа')}</span>
        <span style="color:var(--green);">${totalDone}/${totalItems} (${pct}%)</span>
      </div>
      <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
    </div>
    <div class="grid-2">
      <div class="stat-pill"><strong style="color:var(--green);">${doneL}/28</strong><small>${tx('statLetters')}</small></div>
      <div class="stat-pill"><strong style="color:var(--green);">${doneR}/${RULES.length}</strong><small>${tx('statRules')}</small></div>
      <div class="stat-pill"><strong style="color:var(--green);">${doneK}/${KALIMAHS.length}</strong><small>${uz('Kalimalar', 'Калималар')}</small></div>
      <div class="stat-pill"><strong>${state.totalCorrect}</strong><small>${tx('statCorrect')} (🔥 ${state.bestStreak})</small></div>
    </div>
  `;

  document.getElementById('stickerGrid').innerHTML = STICKERS.map((st) => {
    const ok = state.stickers.includes(st.id) || st.check(state);
    return `
      <div class="sticker-card ${ok ? 'unlocked' : ''}">
        <div class="sticker-icon">${ok ? st.emoji : '🔒'}</div>
        <div style="font-size:0.78rem;font-weight:700;">${uz(st.lat, st.cyr)}</div>
        <div class="muted-sm" style="margin-top:2px;">${ok ? uz('Ochildi ✓', 'Очилди ✓') : uz('Qulflangan', 'Қулфланган')}</div>
      </div>
    `;
  }).join('');

  const authBox = document.getElementById('authFormContainer');
  const cloudBtn = document.getElementById('cloudStatusBtn');
  const cfg = getRuntimeConfig();

  if (!isSupabaseConfigured()) {
    cloudBtn.textContent = `🗄 ${tx('localStatus')}`;
    const isDev = getCurrentRole() === 'admin';
    authBox.innerHTML = `
      <div class="info-box">
        <strong>Supabase ulash (ixtiyoriy)</strong>
        <p class="muted-sm" style="margin:4px 0 10px;">Supabase Project URL va Anon Key kiritsangiz, real bulut sinxronizatsiyasi yoqiladi.</p>
        <label>Supabase URL</label>
        <input id="sbUrlInput" placeholder="https://xxxx.supabase.co" value="${cfg.url || ''}" />
        <label>Supabase Anon Key</label>
        <input id="sbKeyInput" type="password" placeholder="eyJhbGciOi..." value="${cfg.anonKey || ''}" />
        <button class="btn full" id="saveSbCfgBtn">Supabase ni ulash</button>
      </div>
      <div class="info-box">
        <label>Developer / Owner Access</label>
        <input id="devEmailInput" type="email" placeholder="Owner email" value="${state.userEmail || ''}" />
        <button class="btn ${isDev ? 'danger' : 'soft'} full" id="devUnlockBtn">
          ${isDev ? 'Lock Admin Panel' : 'Verify Owner Access'}
        </button>
      </div>
    `;
    authBox.querySelector('#saveSbCfgBtn').onclick = () => {
      const u = authBox.querySelector('#sbUrlInput').value.trim();
      const k = authBox.querySelector('#sbKeyInput').value.trim();
      if (!u || !k) { showToast('URL va Anon Key kiriting'); return; }
      saveRuntimeConfig(u, k);
      showToast('Supabase ulandi!');
      renderProgress();
    };
    authBox.querySelector('#devUnlockBtn').onclick = () => {
      if (isDev) {
        state.devUnlocked = false;
        state.userEmail = '';
        saveState();
        updateRoleNav();
        showToast('Admin Panel locked');
        renderProgress();
        return;
      }
      const em = authBox.querySelector('#devEmailInput').value.trim().toLowerCase();
      if (em === DEVELOPER_EMAIL.toLowerCase()) {
        state.devUnlocked = true;
        state.userEmail = em;
        saveState();
        updateRoleNav();
        logActivity(em, 'login', 'Developer unlocked Admin Panel');
        showToast('Developer access granted');
        renderProgress();
      } else {
        showToast('Access denied');
      }
    };
    return;
  }

  if (state.simpleAccount?.id) {
    const acc = state.simpleAccount;
    cloudRole = acc.role || 'student';
    updateRoleNav();
    cloudBtn.textContent = `👤 ${acc.first_name}`;
    authBox.innerHTML = `
      <div class="info-box flex-between">
        <div>
          <strong style="font-size:1.05rem;">${acc.full_name}</strong>
          <div class="muted-sm">${uz('Hisobingiz faol va natijalaringiz saqlanmoqda', 'Ҳисобингиз фаол ва натижаларингиз сақланмоқда')}</div>
        </div>
        <span class="tag-pill">✓ ${uz('Faol', 'Фаол')}</span>
      </div>
      <div class="grid-2" style="margin-top:8px;">
        <button class="btn soft" id="syncSimpleBtn">☁️ ${uz('Saqlash', 'Сақлаш')}</button>
        <button class="btn danger" id="logoutSimpleBtn">${uz('Chiqish', 'Чиқиш')}</button>
      </div>
      <details style="margin-top:10px;">
        <summary class="muted-sm" style="cursor:pointer;font-weight:700;">🔒 ${uz("Parolni o'zgartirish", 'Паролни ўзгартириш')}</summary>
        <div class="info-box" style="margin-top:8px;">
          <input id="chgOldPw" type="password" placeholder="${uz('Joriy parol', 'Жорий парол')}" />
          <input id="chgNewPw" type="password" placeholder="${uz('Yangi parol (kamida 4 belgi)', 'Янги парол (камида 4 белги)')}" />
          <button class="btn soft full" id="chgSimplePwBtn">${uz('Parolni saqlash', 'Паролни сақлаш')}</button>
        </div>
      </details>
    `;
    authBox.querySelector('#syncSimpleBtn').onclick = async () => {
      const ok = await syncSimpleAccountProgress(acc.id, state, acc.session_token);
      showToast(ok ? uz('Saqlandi!', 'Сақланди!') : uz('Xatolik', 'Хатолик'));
    };
    authBox.querySelector('#chgSimplePwBtn').onclick = async () => {
      const oldPw = authBox.querySelector('#chgOldPw').value;
      const newPw = authBox.querySelector('#chgNewPw').value;
      const res = await changeSimplePasswordCloud(acc.id, oldPw, newPw, acc.session_token);
      if (res.error) showToast(res.error);
      else {
        showToast(uz('Parolingiz yangilandi!', 'Паролингиз янгиланди!'));
        authBox.querySelector('#chgOldPw').value = '';
        authBox.querySelector('#chgNewPw').value = '';
      }
    };
    authBox.querySelector('#logoutSimpleBtn').onclick = () => {
      state.simpleAccount = null;
      cloudRole = null;
      saveState();
      updateRoleNav();
      showToast(uz('Hisobdan chiqdingiz', 'Ҳисобдан чиқдингиз'));
      renderProgress();
    };
    return;
  }

  const user = await getCurrentUser();
  if (user) {
    const profile = await getCurrentProfile();
    cloudRole = profile?.role || (user.email.toLowerCase() === DEVELOPER_EMAIL.toLowerCase() ? 'developer' : 'student');
    state.userEmail = user.email;
    updateRoleNav();
    startPresenceHeartbeat();
    cloudBtn.textContent = `👤 ${profile?.first_name || tx('cloudStatus')}`;
    authBox.innerHTML = `
      <div class="info-box flex-between">
        <div><strong>${profile?.full_name || user.email}</strong><div class="muted-sm">${user.email} • Rol: ${cloudRole}</div></div>
        <span class="tag-pill">Jonli ●</span>
      </div>
      <div class="grid-2">
        <button class="btn soft" id="syncNowBtn">☁️ Sinxronlash</button>
        <button class="btn danger" id="logoutBtn">Chiqish</button>
      </div>
      <details style="margin-top:10px;">
        <summary class="muted-sm" style="cursor:pointer;font-weight:700;">🔒 ${uz("Parolni o'zgartirish", 'Паролни ўзгартириш')}</summary>
        <div class="info-box" style="margin-top:8px;">
          <input id="chgEmailNewPw" type="password" placeholder="${uz('Yangi parol (kamida 6 belgi)', 'Янги парол (камида 6 белги)')}" />
          <button class="btn soft full" id="chgEmailPwBtn">${uz('Parolni saqlash', 'Паролни сақлаш')}</button>
        </div>
      </details>
    `;
    authBox.querySelector('#syncNowBtn').onclick = async () => {
      showToast((await syncProgressToCloud(state)) ? 'Sinxronlandi!' : 'Xatolik');
    };
    authBox.querySelector('#chgEmailPwBtn').onclick = async () => {
      const newPw = authBox.querySelector('#chgEmailNewPw').value;
      if (!newPw || newPw.length < 6) { showToast(uz('Kamida 6 belgi kiriting', 'Камида 6 белги киритинг')); return; }
      const res = await changeEmailPasswordCloud(newPw);
      if (res.error) showToast(res.error);
      else {
        showToast(uz('Parolingiz yangilandi!', 'Паролингиз янгиланди!'));
        authBox.querySelector('#chgEmailNewPw').value = '';
      }
    };
    authBox.querySelector('#logoutBtn').onclick = async () => {
      await signOut();
      cloudRole = null;
      state.devUnlocked = false;
      state.userEmail = '';
      updateRoleNav();
      renderProgress();
    };
  } else {
    cloudBtn.textContent = `👤 ${tx('loginStatus')}`;
    authBox.innerHTML = `
      <div class="info-box" style="padding:18px;">
        <div id="studentAuthPane">
          <p class="muted-sm" style="margin-bottom:12px;font-size:0.86rem;">
            ${uz("Email kerak emas! Faqat ism, familiya va oddiy parol kiriting (kamida 4 ta belgi).", 'Email керак эмас! Фақат исм, фамилия ва оддий парол киритинг (камида 4 та белги).')}
          </p>
          <label style="font-size:0.86rem;">${uz('Ismingiz', 'Исмингиз')}</label>
          <input id="simpleFirst" placeholder="${uz('Ismingizni kiriting', 'Исмингизни киритинг')}" style="font-size:1rem;padding:12px;" />
          <label style="font-size:0.86rem;">${uz('Familiyangiz', 'Фамилиянгиз')}</label>
          <input id="simpleLast" placeholder="${uz('Familiyangizni kiriting', 'Фамилиянгизни киритинг')}" style="font-size:1rem;padding:12px;" />
          <label style="font-size:0.86rem;">${uz('Parol (kamida 4 belgi)', 'Парол (камида 4 белги)')}</label>
          <input id="simplePass" type="password" placeholder="••••" style="font-size:1rem;padding:12px;" />
          <div class="grid-2" style="margin-top:10px;">
            <button class="btn" id="simpleLoginBtn">${uz('Kirish', 'Кириш')}</button>
            <button class="btn soft" id="simpleRegBtn">${uz("Ro'yxatdan o'tish", 'Рўйхатдан ўтиш')}</button>
          </div>
          <div style="margin-top:12px;text-align:center;">
            <button type="button" class="btn soft" id="forgotPwChatBtn" style="font-size:0.8rem;min-height:36px;padding:6px 14px;">
              🔑 ${uz("Parolni unutdingizmi? Adminga yozing 💬", 'Паролни унутдингизми? Админга ёзинг 💬')}
            </button>
          </div>
          <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);text-align:center;">
            <button type="button" class="pill-btn" id="switchToStaffBtn" style="font-weight:700;">
              👩‍🏫 ${uz("Ustoz yoki Adminmisiz? Shu yerga bosing →", 'Устоз ёки Админмисиз? Шу ерга босинг →')}
            </button>
          </div>
        </div>

        <div id="staffAuthPane" style="display:none;">
          <div class="flex-between" style="margin-bottom:10px;gap:8px;flex-wrap:wrap;">
            <strong>🛠️ ${uz('Ustoz / Dasturchi (Email bilan)', 'Устоз / Дастурчи (Email билан)')}</strong>
            <button type="button" class="pill-btn" id="switchToStudentBtn">← ${uz('Ortga', 'Ортга')}</button>
          </div>
          <div class="grid-2">
            <div><label>${uz('Ism', 'Исм')}</label><input id="staffFirst" placeholder="${uz('Ism', 'Исм')}" /></div>
            <div><label>${uz('Familiya', 'Фамилия')}</label><input id="staffLast" placeholder="${uz('Familiya', 'Фамилия')}" /></div>
          </div>
          <label>Email</label>
          <input id="authEmail" type="email" placeholder="email@example.com" />
          <label>${uz('Parol (kamida 6 belgi)', 'Парол (камида 6 белги)')}</label>
          <input id="authPass" type="password" placeholder="••••••" />
          <div class="grid-2" style="margin-top:10px;">
            <button class="btn" id="loginBtn">${uz('Kirish', 'Кириш')}</button>
            <button class="btn soft" id="staffSignupBtn">${uz("Ro'yxatdan o'tish", 'Рўйхатдан ўтиш')}</button>
          </div>
          <div style="margin-top:10px;text-align:center;">
            <button type="button" class="pill-btn" id="staffForgotChatBtn">🔑 ${uz("Parolni unutdingizmi? Adminga yozing 💬", 'Паролни унутдингизми? Админга ёзинг 💬')}</button>
          </div>
        </div>
      </div>
    `;
    const studentPane = authBox.querySelector('#studentAuthPane');
    const staffPane = authBox.querySelector('#staffAuthPane');
    authBox.querySelector('#switchToStaffBtn').onclick = () => {
      studentPane.style.display = 'none';
      staffPane.style.display = 'block';
    };
    authBox.querySelector('#switchToStudentBtn').onclick = () => {
      staffPane.style.display = 'none';
      studentPane.style.display = 'block';
    };
    const f1 = authBox.querySelector('#forgotPwChatBtn');
    const f2 = authBox.querySelector('#staffForgotChatBtn');
    if (f1) f1.onclick = () => openSupportChat();
    if (f2) f2.onclick = () => openSupportChat();
    authBox.querySelector('#simpleRegBtn').onclick = async () => {
      const fn = authBox.querySelector('#simpleFirst').value.trim();
      const ln = authBox.querySelector('#simpleLast').value.trim();
      const pw = authBox.querySelector('#simplePass').value;
      const res = await registerSimpleAccount(fn, ln, pw);
      if (res.error) { showToast(res.error); return; }
      state.simpleAccount = res.account;
      saveState();
      showToast(uz(`Xush kelibsiz, ${res.account.first_name}!`, `Хуш келибсиз, ${res.account.first_name}!`));
      renderProgress();
    };
    authBox.querySelector('#simpleLoginBtn').onclick = async () => {
      const fn = authBox.querySelector('#simpleFirst').value.trim();
      const ln = authBox.querySelector('#simpleLast').value.trim();
      const pw = authBox.querySelector('#simplePass').value;
      const res = await loginSimpleAccount(fn, ln, pw);
      if (res.error) { showToast(res.error); return; }
      state.simpleAccount = res.account;
      if (Array.isArray(res.account.seen_letters)) state.seenLetters = res.account.seen_letters;
      if (Array.isArray(res.account.learned_rules)) state.learnedRules = res.account.learned_rules;
      if (Array.isArray(res.account.completed_kalimahs)) state.completedKalimahs = res.account.completed_kalimahs;
      if (typeof res.account.total_correct === 'number') state.totalCorrect = res.account.total_correct;
      if (typeof res.account.best_streak === 'number') state.bestStreak = res.account.best_streak;
      saveState();
      showToast(uz(`Xush kelibsiz, ${res.account.first_name}!`, `Хуш келибсиз, ${res.account.first_name}!`));
      renderProgress();
    };
    authBox.querySelector('#loginBtn').onclick = async () => {
      const res = await signInWithEmail(
        authBox.querySelector('#authEmail').value.trim(),
        authBox.querySelector('#authPass').value
      );
      if (res.error) showToast(res.error.message);
      else {
        const remote = await fetchProgressFromCloud();
        if (remote) { state = { ...state, ...remote }; saveState(); }
        showToast(uz('Xush kelibsiz!', 'Хуш келибсиз!'));
        renderProgress();
      }
    };
    authBox.querySelector('#staffSignupBtn').onclick = async () => {
      const fn = authBox.querySelector('#staffFirst').value.trim();
      const ln = authBox.querySelector('#staffLast').value.trim();
      const em = authBox.querySelector('#authEmail').value.trim();
      const pw = authBox.querySelector('#authPass').value;
      if (!em || !pw || pw.length < 6) {
        showToast(uz('Email va kamida 6 belgili parol kiriting', 'Email ва камида 6 белгили парол киритинг'));
        return;
      }
      const res = await signUpWithEmail(em, pw, fn, ln);
      if (res.error) showToast(res.error.message);
      else {
        showToast(uz("Hisob yaratildi! Endi kirishingiz mumkin.", 'Ҳисоб яратилди! Энди киришингиз мумкин.'));
        renderProgress();
      }
    };
  }
}

// ================= TRANSLATIONS =================
function applyTranslations() {
  const map = {
    introBrandName: uz('Nur al-Arabiyya', 'Нур ал-Арабийя'),
    introBrandSub: uz('Muallim As-Soniy', 'Муаллим Ас-Соний'),
    introKirishBtn: uz('Kirish →', 'Кириш →'),
    skipIntroBtn: uz("O'tkazib yuborish ⏭", 'Ўтказиб юбориш ⏭'),
    sideBrandName: uz('Nur al-Arabiyya', 'Нур ал-Арабийя'),
    sideBrandSub: uz('Muallim As-Soniy', 'Муаллим Ас-Соний'),
    sideAsosiyLabel: uz('Asosiy', 'Асосий'),
    sNavHome: uz('Bosh sahifa', 'Бош саҳифа'),
    sNavAlpha: tx('navAlpha'),
    sNavRules: tx('navRules'),
    sNavGames: tx('navGames'),
    sNavProg: tx('navProg'),
    sNavAccount: uz('Kirish / Hisob', 'Кириш / Ҳисоб'),
    sNavTeacher: tx('navTeacher'),
    sReplayLabel: uz('Kirish animatsiyasi', 'Кириш анимацияси'),
    sResetLabel: uz('Natijalarni tozalash', 'Натижаларни тозалаш'),
    mNavHome: uz('Bosh', 'Бош'),
    mNavAlpha: tx('navAlpha'),
    mNavRules: uz('Qoida', 'Қоида'),
    mNavGames: uz('Mashq', 'Машқ'),
    mNavProg: uz('Natija', 'Натижа'),
    mNavAccount: uz('Kirish', 'Кириш'),
    dashHeading: uz("O'rganishni davom ettirish", 'Ўрганишни давом эттириш'),
    alphaTitle: tx('alphaTitle'),
    alphaSub: tx('alphaSub'),
    tabRules: tx('tabRules'),
    tabKalimahs: tx('tabKalimahs'),
    tabAyn: tx('tabAyn'),
    gamesTitle: tx('gamesTitle'),
    gamesSub: tx('gamesSub'),
    gameSukun: tx('gameSukun'),
    gameHarakat: tx('gameHarakat'),
    gameRules: tx('gameRules'),
    gameListen: tx('gameListen'),
    progTitle: tx('progTitle'),
    stickersTitle: tx('stickersTitle'),
    stickersSub: tx('stickersSub'),
  };
  Object.entries(map).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  });
  const optLat = document.getElementById('langOptLat');
  const optCyr = document.getElementById('langOptCyr');
  if (optLat && optCyr) {
    optLat.classList.toggle('active', state.lang === 'lat');
    optCyr.classList.toggle('active', state.lang === 'cyr');
  }
  searchInput.placeholder = uz('Harf, qoida yoki kalima qidiring...', 'Ҳарф, қоида ёки калима қидиринг...');

  renderDashboardCards();
  renderAlphabet();
  renderRules();
  renderKalimahs();
  renderAyn();
  renderRightStats();
  gamesCtrl.render();
  renderProgress();
}

// ================= REAL-TIME SUPPORT / FORGOT-PASSWORD CHAT =================
const SUPPORT_CLIENT_KEY = 'nur_support_client_key_v1';
function getSupportClientKey() {
  let k = localStorage.getItem(SUPPORT_CLIENT_KEY);
  if (!k || k.length < 12) {
    k = 'nur_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(SUPPORT_CLIENT_KEY, k);
  }
  return k;
}

function escSupport(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const supportModal = document.getElementById('supportChatModal');
const supportChatList = document.getElementById('supportChatList');
const supportSenderInput = document.getElementById('supportSenderName');
const supportMsgInput = document.getElementById('supportMsgInput');
const supportBadge = document.getElementById('supportBadge');
let supportPollTimer = null;

async function renderSupportChatMessages() {
  if (!supportChatList) return;
  const msgs = await fetchMySupportMessagesCloud(getSupportClientKey());
  if (!msgs.length) {
    supportChatList.innerHTML = `<div class="info-box muted-sm">${uz("Savolingiz yoki parol tiklash so'rovingizni yozing — admin tez orada javob beradi.", 'Саволингиз ёки парол тиклаш сўровингизни ёзинг — админ тез орада жавоб беради.')}</div>`;
    return;
  }
  supportChatList.innerHTML = msgs.map((m) => `
    <div class="info-box" style="margin:0;padding:10px 12px;">
      <div style="font-size:0.84rem;"><strong>${escSupport(m.sender_name)}:</strong> ${escSupport(m.message)}</div>
      ${m.admin_reply ? `<div style="font-size:0.82rem;margin-top:6px;color:var(--green);font-weight:600;">🛡️ Admin: ${escSupport(m.admin_reply)}</div>` : `<div class="muted-sm" style="margin-top:4px;">⏳ ${uz('Admin javobi kutilmoqda...', 'Админ жавоби кутилмоқда...')}</div>`}
    </div>
  `).join('');
  supportChatList.scrollTop = supportChatList.scrollHeight;
}

function openSupportChat() {
  if (getCurrentRole() === 'developer') {
    switchView('admin');
    setTimeout(() => document.getElementById('admSupportInboxCard')?.scrollIntoView({ behavior: 'smooth' }), 250);
    return;
  }
  if (!supportModal) return;
  if (state.simpleAccount?.full_name && !supportSenderInput.value) {
    supportSenderInput.value = state.simpleAccount.full_name;
  }
  supportModal.classList.add('open');
  renderSupportChatMessages();
  if (supportPollTimer) clearInterval(supportPollTimer);
  supportPollTimer = setInterval(() => {
    if (!supportModal.classList.contains('open')) {
      clearInterval(supportPollTimer);
      supportPollTimer = null;
      return;
    }
    renderSupportChatMessages();
  }, 8000);
}

const closeSupportBtn = document.getElementById('closeSupportModalBtn');
if (closeSupportBtn) closeSupportBtn.onclick = () => supportModal?.classList.remove('open');
if (supportModal) {
  supportModal.onclick = (e) => { if (e.target === supportModal) supportModal.classList.remove('open'); };
}

const supportIconBtn = document.getElementById('supportIconBtn');
if (supportIconBtn) supportIconBtn.onclick = () => openSupportChat();

const supportSendBtn = document.getElementById('supportSendBtn');
if (supportSendBtn) {
  supportSendBtn.onclick = async () => {
    const nm = (supportSenderInput?.value || '').trim();
    const msg = (supportMsgInput?.value || '').trim();
    if (!nm || !msg) {
      showToast(uz('Ismingiz va xabaringizni kiriting', 'Исмингиз ва хабарингизни киритинг'));
      return;
    }
    const res = await sendSupportMessageCloud(getSupportClientKey(), nm, msg);
    if (res.error) showToast(res.error);
    else {
      supportMsgInput.value = '';
      showToast(uz('Xabaringiz adminga yuborildi!', 'Хабарингиз админга юборилди!'));
      renderSupportChatMessages();
    }
  };
}

async function refreshDeveloperSupportBadge() {
  if (!supportBadge) return;
  if (getCurrentRole() !== 'developer' || !isSupabaseConfigured()) {
    supportBadge.style.display = 'none';
    return;
  }
  const msgs = await fetchAllSupportMessagesCloud();
  const openCount = (msgs || []).filter((m) => m.status === 'open').length;
  supportBadge.textContent = String(openCount);
  supportBadge.style.display = openCount > 0 ? 'inline-block' : 'none';
}
setInterval(refreshDeveloperSupportBadge, 10000);

// Boot
async function boot() {
  if (isSupabaseConfigured()) {
    await loadRuleOverrides();
    const user = await getCurrentUser();
    if (user) {
      const profile = await getCurrentProfile();
      cloudRole = profile?.role || (user.email.toLowerCase() === DEVELOPER_EMAIL.toLowerCase() ? 'developer' : 'student');
      state.userEmail = user.email;
      const remote = await fetchProgressFromCloud();
      if (remote) state = { ...state, ...remote };
      startPresenceHeartbeat();
    }
  }
  updateRoleNav();
  applyTranslations();
  gamesCtrl.render();
  refreshDeveloperSupportBadge();
}
boot();
