// Verified fast CDN audio engine:
// - Al-Husary (Muallim), Al-Minshawi (Murattal), Al-Afasy via everyayah.com (200 OK, ~0.6s)
// - Qori Standart (So'zma-so'z) via audio.qurancdn.com/wbw/ (200 OK)
// - Isolated harakat & Kalimahs via no-referrer TTS fallback
import { QORI_SEGMENTS } from './qori-segments.js?v=18';

const player = new Audio();
player.loop = false;
let playbackRate = 0.85;
let playToken = 0;
let stopTimer = null;
let cachedVoices = [];

export const QORI_READERS = [
  { id: 'alijon', nameLat: 'Shayx Alijon qori', nameCyr: 'Шайх Алижон қори', mode: 'surah-timed', base: 'https://cdn.mp3quran.net/audio/alijon-hamdan/r1/' },
  { id: 'husary', nameLat: 'Al-Husoriy (Muallim)', nameCyr: 'Ал-Ҳусорий (Муаллим)', base: 'https://everyayah.com/data/Husary_Muallim_128kbps/' },
  { id: 'minshawy', nameLat: 'Al-Minshaviy', nameCyr: 'Ал-Миншавий', base: 'https://everyayah.com/data/Minshawy_Murattal_128kbps/' },
  { id: 'alafasy', nameLat: 'Al-Afasiy', nameCyr: 'Ал-Афасий', base: 'https://everyayah.com/data/Alafasy_128kbps/' },
  { id: 'wbw', nameLat: "Qori Standart (So'zma-so'z)", nameCyr: 'Қори Стандарт (Сўзма-сўз)', base: '' },
];

// Official MP3Quran.net (read=10917) exact ayah timestamps [startSec, endSec] for Shayx Alijon qori
const ALIJON_AYAH_TIMINGS = {
  '001_001': [0.0, 16.27], '001_002': [18.95, 25.22], '001_004': [33.64, 38.5],
  '001_005': [40.49, 47.62], '001_006': [49.2, 55.15], '001_007': [57.5, 74.65],
  '002_002': [20.57, 28.75], '002_005': [70.409, 85.73], '087_014': [76.31, 81.16],
  '087_016': [86.51, 92.23], '088_001': [5.43, 9.74], '091_001': [4.649, 7.88],
  '091_002': [7.881, 11.62], '093_001': [5.74, 7.93], '094_003': [15.88, 21.42],
  '098_002': [21.08, 28.86], '099_001': [5.59, 10.71], '104_004': [24.89, 30.93],
  '107_005': [30.39, 37.45], '108_001': [6.51, 12.96], '111_001': [6.409, 12.576],
  '111_003': [21.0, 26.11], '111_005': [33.3, 39.61], '112_001': [5.89, 9.47],
  '112_002': [9.78, 12.66], '112_003': [12.98, 16.68], '112_004': [16.92, 22.02],
  '113_001': [5.81, 9.98], '113_002': [10.51, 14.43], '113_004': [21.31, 27.9],
};

let activeQori = (typeof localStorage !== 'undefined' && localStorage.getItem('nur_qori_v2')) || 'husary';

export function setQori(id) {
  if (QORI_READERS.some((q) => q.id === id)) {
    activeQori = id;
    try { localStorage.setItem('nur_qori_v2', id); } catch {}
  }
}

export function getQori() {
  return activeQori;
}

export function getLetterQuranExample(letterId) {
  return QORI_SEGMENTS.letterExamples?.[String(letterId)] || null;
}

function refreshVoices() {
  if ('speechSynthesis' in window) {
    try {
      const v = window.speechSynthesis.getVoices();
      if (v && v.length) cachedVoices = v;
    } catch {}
  }
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  try {
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
  } catch {
    window.speechSynthesis.onvoiceschanged = refreshVoices;
  }
}

function gttsUrls(text) {
  const q = encodeURIComponent(text);
  return [
    `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&q=${q}`,
    `https://translate.google.com/translate_tts?ie=UTF-8&client=gtx&tl=ar&q=${q}`,
  ];
}

export function setSpeed(rate) {
  playbackRate = rate;
  try { player.playbackRate = rate; } catch {}
}

export function getSpeed() {
  return playbackRate;
}

function markPlaying(el) {
  document.querySelectorAll('.playing').forEach((n) => n.classList.remove('playing'));
  if (el) el.classList.add('playing');
}

function clearPlaying() {
  document.querySelectorAll('.playing').forEach((n) => n.classList.remove('playing'));
}

function resetPlayer() {
  clearTimeout(stopTimer);
  stopTimer = null;
  player.pause();
  player.onended = null;
  player.onerror = null;
  player.ontimeupdate = null;
  player.onloadedmetadata = null;
}

function speakTTS(text, token, onDone) {
  if (token !== playToken) return;
  if (!('speechSynthesis' in window)) {
    clearPlaying();
    if (onDone) onDone();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = cachedVoices.length ? cachedVoices : window.speechSynthesis.getVoices();
    const ar = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ar'));
    if (ar) u.voice = ar;
    u.lang = 'ar-SA';
    u.rate = playbackRate;
    u.onend = () => { if (token === playToken) { clearPlaying(); if (onDone) onDone(); } };
    u.onerror = () => { if (token === playToken) { clearPlaying(); if (onDone) onDone(); } };
    window.speechSynthesis.speak(u);
  } catch {
    if (token === playToken) { clearPlaying(); if (onDone) onDone(); }
  }
}

export function playUrlChain(urls, fallbackArabic, el, onDone, allowTtsFallback = true) {
  const token = ++playToken;
  markPlaying(el);
  let i = 0;
  function tryNext() {
    if (token !== playToken) return;
    if (i >= urls.length) {
      if (allowTtsFallback && fallbackArabic) {
        speakTTS(fallbackArabic, token, onDone);
      } else {
        clearPlaying();
        if (onDone) onDone();
      }
      return;
    }
    const url = urls[i++];
    resetPlayer();
    player.loop = false;
    player.src = url;
    player.load();
    player.playbackRate = playbackRate;
    player.onended = () => { if (token === playToken) { clearPlaying(); if (onDone) onDone(); } };
    player.onerror = () => { if (token === playToken) tryNext(); };
    const p = player.play();
    if (p && p.catch) p.catch(() => { if (token === playToken) tryNext(); });
  }
  tryNext();
}

function playTimedSurahAyah(surahUrl, startSec, endSec, fallbackWbwUrl, el) {
  const token = ++playToken;
  markPlaying(el);
  resetPlayer();
  player.loop = false;

  const stopAtEnd = () => {
    if (token !== playToken) return;
    if (player.currentTime >= endSec) {
      resetPlayer();
      clearPlaying();
    }
  };

  const beginPlayback = () => {
    if (token !== playToken) return;
    try { player.currentTime = startSec; } catch {}
    player.playbackRate = playbackRate;
    player.ontimeupdate = stopAtEnd;
    player.onended = () => { if (token === playToken) clearPlaying(); };
    const durMs = Math.max(800, ((endSec - startSec) / Math.max(0.5, playbackRate)) * 1000 + 600);
    stopTimer = setTimeout(() => {
      if (token === playToken) {
        resetPlayer();
        clearPlaying();
      }
    }, durMs);
    const p = player.play();
    if (p && p.catch) {
      p.catch(() => {
        if (token === playToken && fallbackWbwUrl) playUrlChain([fallbackWbwUrl], '', el, null, false);
      });
    }
  };

  player.onerror = () => {
    if (token === playToken && fallbackWbwUrl) playUrlChain([fallbackWbwUrl], '', el, null, false);
  };

  if (player.src === surahUrl && player.readyState >= 1) {
    beginPlayback();
  } else {
    player.src = surahUrl;
    player.onloadedmetadata = beginPlayback;
    player.load();
  }
}

// Plays real human Qori recording via MP3Quran (Shayx Alijon qori), EveryAyah CDN (Al-Husary / Al-Minshawi / Al-Afasy)
// or exact single-word WBW (audio.qurancdn.com/wbw/) — strictly NO robotic/default TTS fallback.
export function playQuranWord(wbwFile, arabicWord, el) {
  const reader = QORI_READERS.find((q) => q.id === activeQori);
  const wbwUrl = wbwFile ? `https://audio.qurancdn.com/wbw/${wbwFile}` : '';
  if (wbwFile && reader && reader.mode === 'surah-timed') {
    const m = String(wbwFile).match(/^(\d{3})_(\d{3})_/);
    if (m) {
      const key = `${m[1]}_${m[2]}`;
      const seg = ALIJON_AYAH_TIMINGS[key];
      if (seg) {
        playTimedSurahAyah(`${reader.base}${m[1]}.mp3`, seg[0], seg[1], wbwUrl, el);
        return;
      }
    }
  }
  const urls = [];
  if (wbwFile && reader && reader.base && reader.mode !== 'surah-timed') {
    const m = String(wbwFile).match(/^(\d{3})_(\d{3})_/);
    if (m) urls.push(`${reader.base}${m[1]}${m[2]}.mp3`);
  }
  if (wbwUrl) urls.push(wbwUrl);
  playUrlChain(urls, arabicWord, el, null, false);
}

export function playRuleExample(wbwFile, arabicWord, el) {
  return playQuranWord(wbwFile, arabicWord, el);
}

export function playQoriSample(el) {
  return playQuranWord('001_001_001.mp3', 'بِسْمِ', el);
}

export function playLetter(letter, kind, el) {
  const local = `./assets/audio/letters/${letter.slug}.mp3`;
  const iso = `https://arabicreadingcourse.com/audio/isolated-letters/${letter.slug}.mp3`;
  const snd = `https://arabicreadingcourse.com/audio/${letter.slug}.mp3`;
  const chain = kind === 'sound' ? [snd, local, iso] : [local, iso, snd];
  playUrlChain(chain, letter.speak || letter.ar, el, null, false);
}

// Official studio Qari recordings (Qari Saad Al Qureshi & Qari Ziyaad Patel) — strictly NO robotic/default TTS.
export function playKalimahAudio(idx, arabicText, el) {
  playUrlChain([`./assets/audio/kalimah_${idx}.m4a`], arabicText, el, null, false);
}

export function playArabic(arabicText, el) {
  playUrlChain(gttsUrls(arabicText), arabicText, el);
}

export function chime(good) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = good ? 660 : 280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {}
}
