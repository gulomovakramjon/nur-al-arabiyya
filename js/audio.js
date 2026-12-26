// Audio engine with fixed Sukun pronunciation:
// Always prefers verified Qur'an Word-by-Word (WBW) audio over TTS for sukun words,
// avoiding tatweel fragment mispronunciation.

const player = new Audio();
let playbackRate = 0.85;
let playToken = 0;
let cachedVoices = [];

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
  try {
    player.playbackRate = rate;
  } catch {}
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
    u.onend = () => {
      if (token !== playToken) return;
      clearPlaying();
      if (onDone) onDone();
    };
    u.onerror = () => {
      if (token !== playToken) return;
      clearPlaying();
      if (onDone) onDone();
    };
    window.speechSynthesis.speak(u);
  } catch {
    if (token !== playToken) return;
    clearPlaying();
    if (onDone) onDone();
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
    player.pause();
    player.onended = null;
    player.onerror = null;
    player.src = url;
    player.load();
    player.playbackRate = playbackRate;
    player.onended = () => {
      if (token !== playToken) return;
      clearPlaying();
      if (onDone) onDone();
    };
    player.onerror = () => {
      if (token !== playToken) return;
      tryNext();
    };
    const p = player.play();
    if (p && p.catch) {
      p.catch(() => {
        if (token !== playToken) return;
        tryNext();
      });
    }
  }
  tryNext();
}

export function playLetter(letter, kind, el) {
  const iso = `https://arabicreadingcourse.com/audio/isolated-letters/${letter.slug}.mp3`;
  const snd = `https://arabicreadingcourse.com/audio/${letter.slug}.mp3`;
  const tts = gttsUrls(letter.speak || letter.ar);
  const chain = kind === 'sound' ? [snd, iso, ...tts] : [iso, snd, ...tts];
  playUrlChain(chain, letter.speak || letter.ar, el);
}

// Primary fix for sukun words: use real Qari WBW recording from quran.com CDN
export function playQuranWord(wbwFile, arabicWord, el) {
  const urls = [];
  if (wbwFile) urls.push(`https://audio.qurancdn.com/wbw/${wbwFile}`);
  urls.push(...gttsUrls(arabicWord));
  playUrlChain(urls, arabicWord, el);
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
