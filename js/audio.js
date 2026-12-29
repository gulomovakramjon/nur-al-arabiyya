// Audio engine with TRUE Word-by-Word (So'zma-so'z) playback for EVERY Qori reciter!
// Uses QuranCDN QDC word-level millisecond segments for Al-Husary Muallim, Al-Minshawi,
// and Al-Afasy, plus direct WBW MP3s and no-referrer TTS fallback for isolated harakat.

const player = new Audio();
let playbackRate = 0.85;
let playToken = 0;
let stopTimer = null;
let cachedVoices = [];
const chapterCache = new Map();

export const QORI_READERS = [
  { id: 'husary', qdcId: 12, nameLat: "Al-Husoriy (So'zma-so'z)", nameCyr: 'Ал-Ҳусорий (Сўзма-сўз)', base: 'https://everyayah.com/data/Husary_Muallim_128kbps/' },
  { id: 'minshawy', qdcId: 9, nameLat: "Al-Minshaviy (So'zma-so'z)", nameCyr: 'Ал-Миншавий (Сўзма-сўз)', base: 'https://everyayah.com/data/Minshawy_Murattal_128kbps/' },
  { id: 'alafasy', qdcId: 7, nameLat: "Al-Afasiy (So'zma-so'z)", nameCyr: 'Ал-Афасий (Сўзма-сўз)', base: 'https://everyayah.com/data/Alafasy_128kbps/' },
  { id: 'wbw', qdcId: null, nameLat: "Qori Standart (So'zma-so'z)", nameCyr: 'Қори Стандарт (Сўзма-сўз)', base: '' },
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

async function getChapterSegments(qdcId, chapter) {
  const key = `${qdcId}:${chapter}`;
  if (chapterCache.has(key)) return chapterCache.get(key);
  const res = await fetch(`https://api.qurancdn.com/api/qdc/audio/reciters/${qdcId}/audio_files?chapter=${chapter}&segments=true`);
  if (!res.ok) throw new Error('QDC fetch failed');
  const json = await res.json();
  const af = json?.audio_files?.[0];
  if (!af || !af.audio_url) throw new Error('No audio file');
  chapterCache.set(key, af);
  return af;
}

function playAudioSegment(audioUrl, startMs, endMs, token, onFallback) {
  resetPlayer();
  const startSec = Math.max(0, startMs / 1000);
  const endSec = Math.max(startSec + 0.15, (endMs + 45) / 1000);

  const begin = () => {
    if (token !== playToken) return;
    try {
      player.currentTime = startSec;
      player.playbackRate = playbackRate;
    } catch {}
    player.ontimeupdate = () => {
      if (token !== playToken) return;
      if (player.currentTime >= endSec) {
        resetPlayer();
        clearPlaying();
      }
    };
    const p = player.play();
    if (p && p.catch) p.catch(() => { if (token === playToken) onFallback(); });
    const maxMs = Math.ceil(((endSec - startSec) / Math.max(0.5, playbackRate)) * 1000) + 450;
    stopTimer = setTimeout(() => {
      if (token === playToken) { resetPlayer(); clearPlaying(); }
    }, maxMs);
  };

  player.onerror = () => { if (token === playToken) onFallback(); };
  if (player.src === audioUrl && player.readyState >= 1) {
    begin();
  } else {
    player.src = audioUrl;
    player.onloadedmetadata = begin;
    player.load();
  }
}

// Plays ANY Qur'an word word-by-word (so'zma-so'z) using the currently selected Qori!
export async function playQuranWord(wbwFile, arabicWord, el) {
  const reader = QORI_READERS.find((q) => q.id === activeQori);
  const fallback = () => {
    const urls = [];
    if (wbwFile) urls.push(`https://audio.qurancdn.com/wbw/${wbwFile}`);
    urls.push(...gttsUrls(arabicWord));
    playUrlChain(urls, arabicWord, el);
  };

  if (!wbwFile || !reader || !reader.qdcId) {
    fallback();
    return;
  }

  const m = String(wbwFile).match(/^(\d{3})_(\d{3})_(\d{3})\.mp3$/);
  if (!m) {
    fallback();
    return;
  }

  const chapter = Number(m[1]);
  const ayah = Number(m[2]);
  const wordPos = Number(m[3]);
  const verseKey = `${chapter}:${ayah}`;
  const token = ++playToken;
  markPlaying(el);

  try {
    const af = await getChapterSegments(reader.qdcId, chapter);
    if (token !== playToken) return;
    const vt = (af.verse_timings || []).find((v) => v.verse_key === verseKey);
    const seg = vt && (vt.segments || []).find((s) => Array.isArray(s) && Number(s[0]) === wordPos && s.length >= 3);
    if (!seg) {
      fallback();
      return;
    }
    playAudioSegment(af.audio_url, Number(seg[1]), Number(seg[2]), token, fallback);
  } catch {
    if (token === playToken) fallback();
  }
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
