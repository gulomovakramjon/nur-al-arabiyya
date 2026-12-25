import { isSupabaseConfigured, fetchTeacherStudents } from './supabase.js';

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
  const students = cloud ? await fetchTeacherStudents() : null;
  const homeworks = loadHomeworks();

  const studentRows = students && students.length
    ? students.map((row) => {
        const name = row.full_name || row.email || 'Talaba';
        const p = Array.isArray(row.student_progress) ? (row.student_progress[0] || {}) : (row.student_progress || {});
        return `
          <div class="info-box flex-between">
            <div>
              <strong><span style="color:${row.is_online ? '#10B981' : 'var(--muted)'};">●</span> ${name}</strong>
              <div class="muted-sm">
                Harflar: ${(p.seen_letters || []).length}/28 • Qoidalar: ${(p.learned_rules || []).length}/14 • Kalimalar: ${(p.completed_kalimahs || []).length}/8
              </div>
            </div>
            <span style="font-weight:700;color:var(--green);">✅ ${p.total_correct || 0}</span>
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
      <p class="card-sub">Guruh kodi: <code>NUR-01</code> • Talabalar natijasi va uy vazifalarini boshqaring.</p>
      <div style="margin-bottom:8px;font-weight:700;font-size:0.86rem;">Talabalar ro'yxati</div>
      ${studentRows}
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
            <strong>${hw.title}</strong>
            <div class="muted-sm">${hw.lesson || ''} ${hw.due ? '• ' + hw.due : ''}</div>
          </div>
          <button class="btn danger" data-del="${i}" style="padding:6px 10px;font-size:0.74rem;">O'chirish</button>
        </div>
      `).join('')}
    </div>
  `;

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

  container.querySelectorAll('[data-del]').forEach((btn) => {
    btn.onclick = () => {
      const list = loadHomeworks();
      list.splice(Number(btn.dataset.del), 1);
      saveHomeworks(list);
      renderTeacherDashboard(container, localState, showToast);
    };
  });
}
