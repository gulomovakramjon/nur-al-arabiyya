// Audio engine with fixed Sukun pronunciation:
// Always prefers verified Qur'an Word-by-Word (WBW) audio over TTS for sukun words,
// avoiding tatweel fragment mispronunciation.

const player = new Audio();
let playbackRate = 0.85;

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

function speakTTS(text, onDone) {
  if (!('speechSynthesis' in window)) {
    clearPlaying();
    if (onDone) onDone();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const ar = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ar'));
    if (ar) u.voice = ar;
    u.lang = 'ar-SA';
    u.rate = playbackRate;
    u.onend = () => {
      clearPlaying();
      if (onDone) onDone();
    };
    u.onerror = () => {
      clearPlaying();
      if (onDone) onDone();
    };
    window.speechSynthesis.speak(u);
  } catch {
    clearPlaying();
    if (onDone) onDone();
  }
}

export function playUrlChain(urls, fallbackArabic, el, onDone) {
  markPlaying(el);
  let i = 0;
  function tryNext() {
    if (i >= urls.length) {
      speakTTS(fallbackArabic, onDone);
      return;
    }
    const url = urls[i++];
    player.pause();
    player.src = url;
    player.playbackRate = playbackRate;
    player.onended = () => {
      clearPlaying();
      if (onDone) onDone();
    };
    player.onerror = tryNext;
    const p = player.play();
    if (p && p.catch) p.catch(tryNext);
  }
  tryNext();
}

export function playLetter(letter, kind, el) {
  const iso = `https://arabicreadingcourse.com/audio/isolated-letters/${letter.slug}.mp3`;
  const snd = `https://arabicreadingcourse.com/audio/${letter.slug}.mp3`;
  const gtts = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&q=${encodeURIComponent(letter.speak || letter.ar)}`;
  const chain = kind === 'sound' ? [snd, iso, gtts] : [iso, snd, gtts];
  playUrlChain(chain, letter.speak || letter.ar, el);
}

// Primary fix for sukun words: use real Qari WBW recording from quran.com CDN
export function playQuranWord(wbwFile, arabicWord, el) {
  const urls = [];
  if (wbwFile) urls.push(`https://audio.qurancdn.com/wbw/${wbwFile}`);
  urls.push(`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&q=${encodeURIComponent(arabicWord)}`);
  playUrlChain(urls, arabicWord, el);
}

export function playArabic(arabicText, el) {
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&q=${encodeURIComponent(arabicText)}`;
  playUrlChain([url], arabicText, el);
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
