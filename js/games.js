import {
  LETTERS,
  BLEND_SUKUN_QARI,
  BLEND_SHORT_QARI,
  RULES_QUIZ,
  HARAKAT_MARKS,
  HARAKAT_KEYS,
  getHarakatDisplay,
  getHarakatRead,
} from './data.js?v=13';
import { toScript } from './i18n.js?v=13';
import { playQuranWord, playRuleExample, playArabic, playLetter, chime } from './audio.js?v=13';

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createGamesController(container, onResult, getLang = () => 'lat') {
  let activeGame = 'sukun';
  let streak = 0;

  const uz = (lat, cyr) => (getLang() === 'lat' ? lat : cyr);
  const sc = (str) => toScript(str, getLang());

  function render() {
    if (activeGame === 'sukun') renderSukun();
    else if (activeGame === 'harakat') renderHarakat();
    else if (activeGame === 'rules') renderRulesQuiz();
    else renderListen();
  }

  function setGame(game) {
    activeGame = game;
    render();
  }

  function renderSukun() {
    const pool = [...BLEND_SUKUN_QARI, ...BLEND_SHORT_QARI];
    const target = pool[Math.floor(Math.random() * pool.length)];
    const choices = shuffle([target, ...shuffle(pool.filter((x) => x.ar !== target.ar)).slice(0, 3)]);

    container.innerHTML = `
      <div class="info-box" style="text-align:center;">
        <div style="font-size:0.8rem;color:var(--muted);margin-bottom:6px;">
          ✅ ${uz("Haqiqiy Qori audiosi — sukun to'g'ri talaffuz qilinadi", 'Ҳақиқий Қори аудиоси — сукун тўғри талаффуз қилинади')}
        </div>
        <button class="btn full" id="gPlaySukun">🔊 ${uz("So'zni tinglash", 'Сўзни тинглаш')}</button>
        <div style="margin-top:8px;font-size:0.82rem;color:var(--muted);">
          ${uz("Bo'g'inlar:", 'Бўғинлар:')} <span class="arabic" style="font-size:1.2rem;color:var(--green);">${target.parts.join(' • ')}</span>
        </div>
      </div>
      <div class="grid-2" id="gChoices">
        ${choices.map((c, i) => `
          <button class="choice-btn" data-idx="${i}">
            <div class="arabic" style="font-size:1.8rem;">${c.ar}</div>
            <div style="font-size:0.75rem;color:var(--muted);">${sc(c.read)}</div>
          </button>
        `).join('')}
      </div>
      <div id="gMsg" style="margin-top:10px;font-size:0.88rem;font-weight:600;"></div>
      <button class="btn soft full" id="gNext" style="margin-top:10px;display:none;">${uz("Keyingi so'z →", 'Кейинги сўз →')}</button>
    `;

    const playBtn = container.querySelector('#gPlaySukun');
    playBtn.onclick = () => playQuranWord(target.wbw, target.ar, playBtn);

    let locked = false;
    container.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.onclick = () => {
        if (locked) return;
        locked = true;
        const chosen = choices[Number(btn.dataset.idx)];
        const good = chosen.ar === target.ar;
        streak = good ? streak + 1 : 0;
        chime(good);
        onResult('sukun', good, streak);
        btn.classList.add(good ? 'correct' : 'wrong');
        if (!good) {
          const rightIdx = choices.findIndex((c) => c.ar === target.ar);
          container.querySelector(`[data-idx="${rightIdx}"]`)?.classList.add('correct');
        }
        container.querySelector('#gMsg').innerHTML = good
          ? `✅ ${uz('Barakalla!', 'Баракалла!')} ${sc(target.note)}`
          : `❌ ${uz("To'g'risi:", 'Тўғриси:')} <b>${target.ar}</b> (${sc(target.read)}) — ${sc(target.note)}`;
        container.querySelector('#gNext').style.display = 'inline-flex';
      };
    });
    container.querySelector('#gNext').onclick = renderSukun;
  }

  function renderHarakat() {
    const letter = LETTERS[Math.floor(Math.random() * LETTERS.length)];
    const targetKey = HARAKAT_KEYS[Math.floor(Math.random() * 3)];
    const targetText = getHarakatDisplay(letter, targetKey);
    const choices = shuffle(HARAKAT_KEYS).map((hk) => ({
      hk,
      ar: getHarakatDisplay(letter, hk),
      read: sc(getHarakatRead(letter, hk)),
      label: sc(HARAKAT_MARKS[hk].name),
    }));

    container.innerHTML = `
      <div class="info-box" style="text-align:center;">
        <button class="btn full" id="gPlayH">🔊 ${uz('Harakatni tinglash', 'Ҳаракатни тинглаш')}</button>
      </div>
      <div class="grid-3" id="gChoices">
        ${choices.map((c, i) => `
          <button class="choice-btn" data-idx="${i}">
            <div class="arabic" style="font-size:2.1rem;">${c.ar}</div>
            <div style="font-size:0.74rem;color:var(--muted);">${c.label}</div>
          </button>
        `).join('')}
      </div>
      <div id="gMsg" style="margin-top:10px;font-size:0.88rem;font-weight:600;"></div>
      <button class="btn soft full" id="gNext" style="margin-top:10px;display:none;">${uz('Keyingi →', 'Кейинги →')}</button>
    `;

    const playBtn = container.querySelector('#gPlayH');
    playBtn.onclick = () => playArabic(targetText, playBtn);

    let locked = false;
    container.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.onclick = () => {
        if (locked) return;
        locked = true;
        const chosen = choices[Number(btn.dataset.idx)];
        const good = chosen.hk === targetKey;
        streak = good ? streak + 1 : 0;
        chime(good);
        onResult('harakat', good, streak);
        btn.classList.add(good ? 'correct' : 'wrong');
        if (!good) {
          const rightIdx = choices.findIndex((c) => c.hk === targetKey);
          container.querySelector(`[data-idx="${rightIdx}"]`)?.classList.add('correct');
        }
        container.querySelector('#gMsg').textContent = good
          ? `✅ ${uz("To'g'ri!", 'Тўғри!')} ${targetText} — ${chosen.read}`
          : `❌ ${uz("To'g'risi:", 'Тўғриси:')} ${targetText} (${sc(getHarakatRead(letter, targetKey))})`;
        container.querySelector('#gNext').style.display = 'inline-flex';
      };
    });
    container.querySelector('#gNext').onclick = renderHarakat;
  }

  function renderRulesQuiz() {
    const item = RULES_QUIZ[Math.floor(Math.random() * RULES_QUIZ.length)];
    container.innerHTML = `
      <div class="info-box" style="text-align:center;">
        <div style="font-size:0.85rem;margin-bottom:6px;">${sc(item.q)}</div>
        <div class="arabic" style="font-size:2.4rem;color:var(--green);margin-bottom:8px;">${item.ar}</div>
        <button class="btn soft" id="gPlayR">🔊 ${uz('Qori audiosini tinglash', 'Қори аудиосини тинглаш')}</button>
      </div>
      <div style="display:grid;gap:8px;">
        ${item.opts.map((opt, i) => `<button class="choice-btn" style="text-align:left;" data-idx="${i}">${sc(opt)}</button>`).join('')}
      </div>
      <div id="gMsg" style="margin-top:10px;font-size:0.88rem;font-weight:600;"></div>
      <button class="btn soft full" id="gNext" style="margin-top:10px;display:none;">${uz('Keyingi savol →', 'Кейинги савол →')}</button>
    `;

    const playBtn = container.querySelector('#gPlayR');
    playBtn.onclick = () => playRuleExample(item.wbw, item.ar, playBtn);

    let locked = false;
    container.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.onclick = () => {
        if (locked) return;
        locked = true;
        const idx = Number(btn.dataset.idx);
        const good = idx === item.correct;
        streak = good ? streak + 1 : 0;
        chime(good);
        onResult('rules', good, streak);
        btn.classList.add(good ? 'correct' : 'wrong');
        if (!good) container.querySelector(`[data-idx="${item.correct}"]`)?.classList.add('correct');
        container.querySelector('#gMsg').textContent = sc(item.explain);
        container.querySelector('#gNext').style.display = 'inline-flex';
      };
    });
    container.querySelector('#gNext').onclick = renderRulesQuiz;
  }

  function renderListen() {
    const pool = shuffle(LETTERS);
    const target = pool[0];
    const choices = shuffle([target, pool[1], pool[2]]);
    container.innerHTML = `
      <div class="info-box" style="text-align:center;">
        <button class="btn full" id="gPlayL">🔊 ${uz('Harfni tinglash', 'Ҳарфни тинглаш')}</button>
      </div>
      <div class="grid-3">
        ${choices.map((c, i) => `
          <button class="choice-btn" data-idx="${i}">
            <div class="arabic" style="font-size:2.3rem;">${c.ar}</div>
            <div style="font-size:0.74rem;color:var(--muted);">${sc(c.name)}</div>
          </button>
        `).join('')}
      </div>
      <div id="gMsg" style="margin-top:10px;font-size:0.88rem;font-weight:600;"></div>
      <button class="btn soft full" id="gNext" style="margin-top:10px;display:none;">${uz('Keyingi harf →', 'Кейинги ҳарф →')}</button>
    `;

    const playBtn = container.querySelector('#gPlayL');
    playBtn.onclick = () => playLetter(target, 'name', playBtn);

    let locked = false;
    container.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.onclick = () => {
        if (locked) return;
        locked = true;
        const chosen = choices[Number(btn.dataset.idx)];
        const good = chosen.id === target.id;
        streak = good ? streak + 1 : 0;
        chime(good);
        onResult('listen', good, streak);
        btn.classList.add(good ? 'correct' : 'wrong');
        if (!good) {
          const rightIdx = choices.findIndex((c) => c.id === target.id);
          container.querySelector(`[data-idx="${rightIdx}"]`)?.classList.add('correct');
        }
        container.querySelector('#gMsg').textContent = good
          ? `✅ ${uz("To'g'ri! Bu", 'Тўғри! Бу')} «${sc(target.name)}» (${target.ar})`
          : `❌ ${uz("To'g'risi:", 'Тўғриси:')} «${sc(target.name)}» (${target.ar})`;
        container.querySelector('#gNext').style.display = 'inline-flex';
      };
    });
    container.querySelector('#gNext').onclick = renderListen;
  }

  return { setGame, render };
}
