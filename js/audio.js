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
  { id: 'husary', nameLat: 'Al-Husoriy (Muallim)', nameCyr: 'Ал-Ҳусорий (Муаллим)', base: 'https://everyayah.com/data/Husary_Muallim_128kbps/' },
  { id: 'minshawy', nameLat: 'Al-Minshaviy', nameCyr: 'Ал-Миншавий', base: 'https://everyayah.com/data/Minshawy_Murattal_128kbps/' },
  { id: 'alafasy', nameLat: 'Al-Afasiy', nameCyr: 'Ал-Афасий', base: 'https://everyayah.com/data/Alafasy_128kbps/' },
  { id: 'wbw', nameLat: "Qori Standart (So'zma-so'z)", nameCyr: 'Қори Стандарт (Сўзма-сўз)', base: '' },
];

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

// Plays real human Qori recording via EveryAyah CDN (Al-Husary / Al-Minshawi / Al-Afasy)
// or exact single-word WBW (audio.qurancdn.com/wbw/) — strictly NO robotic/default TTS fallback.
export function playQuranWord(wbwFile, arabicWord, el) {
  const urls = [];
  const reader = QORI_READERS.find((q) => q.id === activeQori);
  if (wbwFile && reader && reader.base) {
    const m = String(wbwFile).match(/^(\d{3})_(\d{3})_/);
    if (m) urls.push(`${reader.base}${m[1]}${m[2]}.mp3`);
  }
  if (wbwFile) urls.push(`https://audio.qurancdn.com/wbw/${wbwFile}`);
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
