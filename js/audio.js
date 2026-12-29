// Synchronous Word-by-Word (So'zma-so'z) audio engine for EVERY Qori reciter!
// Uses pre-baked millisecond timestamps from js/qori-segments.js so player.play()
// runs synchronously inside the click gesture (never blocked on iOS Safari / mobile Chrome).
import { QORI_SEGMENTS } from './qori-segments.js?v=16';

const player = new Audio();
let playbackRate = 0.85;
let playToken = 0;
let stopTimer = null;
let cachedVoices = [];

export const QORI_READERS = [
  { id: 'husary', nameLat: "Al-Husoriy (So'zma-so'z)", nameCyr: 'Ал-Ҳусорий (Сўзма-сўз)' },
  { id: 'minshawy', nameLat: "Al-Minshaviy (So'zma-so'z)", nameCyr: 'Ал-Миншавий (Сўзма-сўз)' },
  { id: 'alafasy', nameLat: "Al-Afasiy (So'zma-so'z)", nameCyr: 'Ал-Афасий (Сўзма-сўз)' },
  { id: 'wbw', nameLat: "Qori Standart (So'zma-so'z)", nameCyr: 'Қори Стандарт (Сўзма-сўз)' },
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

export function playUrlChain(urls, fallbackArabic, el, onDone) {
  const token = ++playToken;
  markPlaying(el);
  let i = 0;
  function tryNext() {
    if (token !== playToken) return;
    if (i >= urls.length) {
      speakTTS(fallbackArabic, token, onDone);
      return;
    }
    const url = urls[i++];
    resetPlayer();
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

// Synchronous word-by-word playback using pre-baked timestamps for activeQori
export function playQuranWord(wbwFile, arabicWord, el) {
  const fallback = () => {
    const urls = [];
    if (wbwFile) urls.push(`https://audio.qurancdn.com/wbw/${wbwFile}`);
    urls.push(...gttsUrls(arabicWord));
    playUrlChain(urls, arabicWord, el);
  };

  if (!wbwFile || activeQori === 'wbw') {
    fallback();
    return;
  }

  const seg = QORI_SEGMENTS.segments?.[activeQori]?.[wbwFile];
  const ch = String(Number(String(wbwFile).slice(0, 3)));
  const audioUrl = QORI_SEGMENTS.chapters?.[activeQori]?.[ch];
  if (!seg || !audioUrl) {
    fallback();
    return;
  }

  const token = ++playToken;
  markPlaying(el);
  resetPlayer();

  const startSec = Math.max(0, seg[0] / 1000);
  const endSec = Math.max(startSec + 0.16, (seg[1] + 55) / 1000);
  const urlWithFragment = `${audioUrl}#t=${startSec.toFixed(3)},${endSec.toFixed(3)}`;

  const armStop = () => {
    if (token !== playToken) return;
    try {
      if (Math.abs(player.currentTime - startSec) > 0.2) player.currentTime = startSec;
      player.playbackRate = playbackRate;
    } catch {}
    player.ontimeupdate = () => {
      if (token !== playToken) return;
      if (player.currentTime >= endSec) {
        resetPlayer();
        clearPlaying();
      }
    };
    const maxMs = Math.ceil(((endSec - startSec) / Math.max(0.5, playbackRate)) * 1000) + 600;
    stopTimer = setTimeout(() => {
      if (token === playToken) { resetPlayer(); clearPlaying(); }
    }, maxMs);
  };

  player.onerror = () => { if (token === playToken) fallback(); };
  player.onloadedmetadata = armStop;
  player.src = urlWithFragment;
  player.playbackRate = playbackRate;
  // Synchronous play() inside user tap gesture — never blocked by iOS/Chrome!
  const p = player.play();
  if (p && p.then) p.then(armStop).catch(() => { if (token === playToken) fallback(); });
}

export function playRuleExample(wbwFile, arabicWord, el) {
  return playQuranWord(wbwFile, arabicWord, el);
}

export function playQoriSample(el) {
  return playQuranWord('001_001_001.mp3', 'بِسْمِ', el);
}

export function playLetter(letter, kind, el) {
  const iso = `https://arabicreadingcourse.com/audio/isolated-letters/${letter.slug}.mp3`;
  const snd = `https://arabicreadingcourse.com/audio/${letter.slug}.mp3`;
  const tts = gttsUrls(letter.speak || letter.ar);
  const chain = kind === 'sound' ? [snd, iso, ...tts] : [iso, snd, ...tts];
  playUrlChain(chain, letter.speak || letter.ar, el);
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
