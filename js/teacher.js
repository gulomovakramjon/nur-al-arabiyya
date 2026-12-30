import { isSupabaseConfigured, fetchTeacherStudents, fetchAllSimpleAccounts, fetchActivityLogsCloud, resetSimplePasswordCloud } from './supabase.js?v=29';

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const HW_KEY = 'al_manhaj_homeworks_v1';

function loadHomeworks() {
  try {
    return JSON.parse(localStorage.getItem(HW_KEY)) || [
      { title: "Sukunli so'zlarni Qori audiosi bilan takrorlash", lesson: 'Muallim As-Soniy 35–42', due: '2026-12-26' },
    ];
  } catch {
    return [];
  }
}

function saveHomeworks(list) {
  localStorage.setItem(HW_KEY, JSON.stringify(list));
}

export async function renderTeacherDashboard(container, localState, showToast) {
  const cloud = isSupabaseConfigured();
  const simpleStudents = cloud ? await fetchAllSimpleAccounts() : null;
  const authStudents = cloud ? await fetchTeacherStudents() : null;
  const recentLogs = cloud ? (await fetchActivityLogsCloud()) || [] : [];
  const students = [
    ...((simpleStudents || []).filter((s) => s.role === 'student').map((s) => ({
      ...s,
      isSimple: true,
      student_progress: {
        seen_letters: s.seen_letters || [],
        learned_rules: s.learned_rules || [],
        completed_kalimahs: s.completed_kalimahs || [],
        total_correct: s.total_correct || 0,
      },
    }))),
    ...(authStudents || []),
  ];
  const liveStudents = students.filter((s) => s.is_online).length;
  const homeworks = loadHomeworks();

  // Hidden unique IDs & duplicate disambiguators (visible ONLY to Teacher & Admin)
  const nameTotals = {};
  (students || []).forEach((row) => {
    const nm = (row.full_name || `${row.first_name || ''} ${row.last_name || ''}`.trim() || 'Talaba').toLowerCase();
    nameTotals[nm] = (nameTotals[nm] || 0) + 1;
  });
  const nameSeen = {};

  const studentRows = students && students.length
    ? students.map((row, idx) => {
        const name = row.full_name || `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.email || 'Talaba';
        const key = name.toLowerCase();
        nameSeen[key] = (nameSeen[key] || 0) + 1;
        const dupNum = nameTotals[key] > 1 ? nameSeen[key] : null;
        const code = row.user_code || `NUR-${1001 + idx}`;
        const p = Array.isArray(row.student_progress) ? (row.student_progress[0] || {}) : (row.student_progress || {});
        return `
          <div class="info-box flex-between tchr-student-row" data-search="${(name + ' ' + (row.email || '') + ' ' + code).toLowerCase()}">
            <div>
              <strong>
                <span style="color:${row.is_online ? '#10B981' : 'var(--muted)'};">●</span>
                ${escHtml(name)}
                ${dupNum ? `<span class="tag-pill" style="margin-left:4px;background:rgba(245,158,11,0.18);color:#f59e0b;">#${dupNum}</span>` : ''}
                <span class="tag-pill" style="margin-left:4px;">${escHtml(code)}</span>
              </strong>
              <div class="muted-sm">
                Harflar: ${(p.seen_letters || []).length}/28 • Qoidalar: ${(p.learned_rules || []).length}/14 • Kalimalar: ${(p.completed_kalimahs || []).length}/8
              </div>
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              ${row.isSimple ? `<button class="btn soft" data-tchr-reset="${code}" style="padding:5px 9px;font-size:0.72rem;min-height:30px;">🔑 Parol</button>` : ''}
              <span style="font-weight:700;color:var(--green);">✅ ${p.total_correct || 0}</span>
            </div>
          </div>
        `;
      }).join('')
    : `
      <div class="info-box flex-between">
        <div>
          <strong>Mahalliy talaba</strong>
          <div class="muted-sm">
            Harflar: ${localState.seenLetters.length}/28 • Qoidalar: ${localState.learnedRules.length}/14 • Kalimalar: ${(localState.completedKalimahs || []).length}/8
          </div>
        </div>
        <span style="font-weight:700;color:var(--green);">✅ ${localState.totalCorrect}</span>
      </div>
    `;

  container.innerHTML = `
    <div class="lms-card">
      <h2 class="card-title">👩‍🏫 Ustoz paneli</h2>
      <p class="card-sub">Guruh kodi: <code>NUR-01</code> • Jami: <strong>${students.length}</strong> talaba • Jonli: <strong style="color:#0F6E4A;">● ${liveStudents}</strong></p>
      <div class="flex-between" style="margin-bottom:8px;gap:8px;flex-wrap:wrap;">
        <div style="font-weight:700;font-size:0.86rem;">Talabalar ro'yxati</div>
        <input id="tchrSearchInput" placeholder="Ism, familiya yoki ID (NUR-...) qidirish..." style="max-width:250px;margin:0;" />
      </div>
      ${studentRows}
    </div>

    <div class="lms-card">
      <h3 class="card-title">📊 Talabalar faoliyati (Kim nima qilmoqda)</h3>
      ${recentLogs.length === 0 ? `<div class="info-box">Hozircha faoliyat qayd etilmagan.</div>` : recentLogs.slice(0, 15).map((l) => `
        <div class="info-box flex-between" style="gap:8px;">
          <div>
            <strong>${escHtml(l.user_name || 'Talaba')}</strong>
            <span class="tag-pill" style="margin-left:6px;">${escHtml(l.event_type)}</span>
            <div class="muted-sm">${escHtml(l.details || '')}</div>
          </div>
          <small class="muted-sm" style="white-space:nowrap;">${new Date(l.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
        </div>
      `).join('')}
    </div>

    <div class="lms-card">
      <h3 class="card-title">📝 Yangi uy vazifasi berish</h3>
      <label for="hwTitle">Vazifa nomi</label>
      <input id="hwTitle" placeholder="Masalan: 36-dars Tashdid qoidasini yodlash" />
      <div class="grid-2">
        <div><label for="hwLesson">Dars oralig'i</label><input id="hwLesson" placeholder="35–40 darslar" /></div>
        <div><label for="hwDue">Topshirish sanasi</label><input id="hwDue" type="date" /></div>
      </div>
      <button class="btn full" id="addHwBtn">Vazifa qo'shish</button>
    </div>

    <div class="lms-card">
      <h3 class="card-title">Berilgan vazifalar (${homeworks.length})</h3>
      ${homeworks.map((hw, i) => `
        <div class="info-box flex-between" style="gap:8px;">
          <div>
            <strong>${escHtml(hw.title)}</strong>
            <div class="muted-sm">${escHtml(hw.lesson || '')} ${hw.due ? '• ' + escHtml(hw.due) : ''}</div>
          </div>
          <button class="btn danger" data-del="${i}" style="padding:6px 10px;font-size:0.74rem;">O'chirish</button>
        </div>
      `).join('')}
    </div>
  `;

  const tchrSearch = container.querySelector('#tchrSearchInput');
  if (tchrSearch) {
    tchrSearch.oninput = () => {
      const q = tchrSearch.value.trim().toLowerCase();
      container.querySelectorAll('.tchr-student-row').forEach((row) => {
        row.style.display = !q || row.dataset.search.includes(q) ? 'flex' : 'none';
      });
    };
  }

  container.querySelector('#addHwBtn').onclick = () => {
    const title = container.querySelector('#hwTitle').value.trim();
    if (!title) {
      showToast('Vazifa nomini kiriting');
      return;
    }
    const list = loadHomeworks();
    list.unshift({
      title,
      lesson: container.querySelector('#hwLesson').value.trim(),
      due: container.querySelector('#hwDue').value,
    });
    saveHomeworks(list);
    showToast("Uy vazifasi qo'shildi");
    renderTeacherDashboard(container, localState, showToast);
  };

  container.querySelectorAll('[data-tchr-reset]').forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.dataset.tchrReset;
      const newPw = window.prompt(`${code} uchun yangi parol (kamida 4 belgi):`);
      if (!newPw || newPw.length < 4) { showToast('Kamida 4 belgi kiriting'); return; }
      const ok = await resetSimplePasswordCloud(code, newPw);
      showToast(ok ? `${code} paroli yangilandi!` : 'Xatolik');
    };
  });

  container.querySelectorAll('[data-del]').forEach((btn) => {
    btn.onclick = () => {
      const list = loadHomeworks();
      list.splice(Number(btn.dataset.del), 1);
      saveHomeworks(list);
      renderTeacherDashboard(container, localState, showToast);
    };
  });
}
