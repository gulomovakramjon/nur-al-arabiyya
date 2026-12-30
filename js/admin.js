import {
  isSupabaseConfigured,
  fetchAllProfilesCloud,
  fetchAllSimpleAccounts,
  createSimpleAccountAdminCloud,
  updateSimpleRoleCloud,
  deleteSimpleAccountCloud,
  resetSimplePasswordCloud,
  updateUserRoleCloud,
  deleteProfileCloud,
  fetchActivityLogsCloud,
  logCloudActivity,
  fetchAllSupportMessagesCloud,
  replySupportMessageCloud,
} from './supabase.js?v=30';

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let liveRefreshTimer = null;

const VIEW_LABELS = {
  dashboard: '🏠 Bosh sahifa',
  alifbo: 'ا ب Alifbo',
  qoidalar: '📖 Qoidalar',
  oyinlar: '✍️ Mashqlar',
  natijam: '⭐ Natijam',
  account: '👤 Hisob',
  teacher: '👩‍🏫 Ustoz paneli',
  admin: '🛠️ Dasturchi paneli',
};

function fmtAgo(iso) {
  if (!iso) return 'hozirgina';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 15) return 'hozirgina';
  if (sec < 60) return `${sec} soniya oldin`;
  const min = Math.floor(sec / 60);
  return `${min} daqiqa oldin`;
}

const USERS_KEY = 'nur_admin_users_v1';
const LOGS_KEY = 'nur_admin_logs_v1';

const DEFAULT_USERS = [
  { id: 'u-dev-1', name: 'Akramjon (Dasturchi)', email: 'gulomovakramjon308@gmail.com', role: 'developer', online: true, lastSeen: new Date().toISOString() },
];

function normalizeRole(r) {
  if (r === 'admin' || r === 'developer') return 'developer';
  if (r === 'teacher') return 'teacher';
  return 'student';
}

function roleLabel(r) {
  const n = normalizeRole(r);
  if (n === 'developer') return '🛠️ Dasturchi';
  if (n === 'teacher') return '👩‍🏫 Ustoz';
  return '👤 Foydalanuvchi';
}

export function loadAdminUsers() {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  localStorage.setItem(USERS_KEY, JSON.stringify(DEFAULT_USERS));
  return [...DEFAULT_USERS];
}

export function saveAdminUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function loadActivityLogs() {
  try {
    const raw = localStorage.getItem(LOGS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

export function logActivity(user, event, details) {
  const logs = loadActivityLogs();
  logs.unshift({
    id: 'l-' + Date.now(),
    user: user || 'Guest',
    event,
    details,
    time: new Date().toISOString(),
  });
  localStorage.setItem(LOGS_KEY, JSON.stringify(logs.slice(0, 80)));
  if (isSupabaseConfigured()) {
    logCloudActivity(event, details);
  }
}

function fmtTime(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · ' + d.toLocaleDateString();
  } catch {
    return iso;
  }
}

function isRecentlyOnline(profile) {
  if (!profile.is_online) return false;
  if (!profile.last_seen_at) return true;
  return Date.now() - new Date(profile.last_seen_at).getTime() < 2 * 60 * 1000;
}

export async function renderAdminPanel(container, showToast) {
  if (liveRefreshTimer) {
    clearInterval(liveRefreshTimer);
    liveRefreshTimer = null;
  }
  const cloud = isSupabaseConfigured();
  let users = [];
  let logs = [];
  let supportMsgs = [];
  let modeLabel = 'Mahalliy (Offline)';

  if (cloud) {
    const remoteUsers = await fetchAllProfilesCloud();
    const simpleUsers = await fetchAllSimpleAccounts();
    const remoteLogs = await fetchActivityLogsCloud();
    supportMsgs = await fetchAllSupportMessagesCloud();
    if (remoteUsers || simpleUsers) {
      modeLabel = 'Supabase Cloud (Jonli)';
      const combined = [];
      (simpleUsers || []).forEach((p, idx) => {
        combined.push({
          id: p.id,
          code: p.user_code || `NUR-${1001 + idx}`,
          name: p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Foydalanuvchi',
          email: 'Oddiy kirish (Ism + Parol)',
          role: normalizeRole(p.role),
          online: isRecentlyOnline(p),
          lastSeen: p.last_seen_at,
          currentView: p.current_view || 'dashboard',
          isSimple: true,
        });
      });
      (remoteUsers || []).forEach((p, idx) => {
        combined.push({
          id: p.id,
          code: p.user_code || `NUR-${2001 + idx}`,
          name: p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.email || 'Foydalanuvchi',
          email: p.email || '—',
          role: normalizeRole(p.role),
          online: isRecentlyOnline(p),
          lastSeen: p.last_seen_at,
          currentView: p.current_view || 'dashboard',
          isSimple: false,
        });
      });
      users = combined;
    }
    if (remoteLogs) {
      logs = remoteLogs.map((l) => ({
        id: l.id,
        user: l.user_name || 'Foydalanuvchi',
        event: l.event_type,
        details: l.details,
        time: l.created_at,
      }));
    }
  }

  if (!cloud) {
    users = loadAdminUsers().map((u) => ({ ...u, role: normalizeRole(u.role) }));
    logs = loadActivityLogs();
  }

  const liveUsers = users.filter((u) => u.online);
  const liveCount = liveUsers.length;
  const studentCount = users.filter((u) => u.role === 'student').length;
  const teacherCount = users.filter((u) => u.role === 'teacher').length;
  const devCount = users.filter((u) => u.role === 'developer').length;

  // Hidden duplicate numbers (#1, #2...) for identical full names (visible ONLY to Developer & Teacher)
  const nameTotals = {};
  users.forEach((u) => {
    const key = (u.name || '').trim().toLowerCase();
    nameTotals[key] = (nameTotals[key] || 0) + 1;
  });
  const nameSeen = {};
  users = users.map((u, i) => {
    const key = (u.name || '').trim().toLowerCase();
    nameSeen[key] = (nameSeen[key] || 0) + 1;
    return {
      ...u,
      code: u.code || `NUR-${1001 + i}`,
      dupNum: nameTotals[key] > 1 ? nameSeen[key] : null,
    };
  });

  container.innerHTML = `
    <div class="lms-card">
      <div class="flex-between" style="margin-bottom:12px;flex-wrap:wrap;gap:8px;">
        <div>
          <h2 class="card-title">🛠️ Dasturchi boshqaruv paneli</h2>
          <p class="card-sub" style="margin-bottom:0;">To'liq nazorat • 3 daraja: Foydalanuvchi, Ustoz, Dasturchi • <strong>${modeLabel}</strong></p>
        </div>
        <button class="btn soft" id="admRefreshBtn">↻ Yangilash</button>
      </div>
      <div class="grid-4">
        <div class="stat-pill"><strong style="color:#0F6E4A;">● ${liveCount}</strong><small>Jonli (${users.length} jami)</small></div>
        <div class="stat-pill"><strong>${studentCount}</strong><small>👤 Foydalanuvchi</small></div>
        <div class="stat-pill"><strong>${teacherCount}</strong><small>👩‍🏫 Ustoz</small></div>
        <div class="stat-pill"><strong>${devCount}</strong><small>🛠️ Dasturchi</small></div>
      </div>
    </div>

    <div class="lms-card" style="border:1.5px solid rgba(16,185,129,0.4);">
      <div class="flex-between" style="margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <div>
          <h3 class="card-title" style="margin:0;">🟢 Jonli foydalanuvchilar (Real-time: ${liveCount})</h3>
          <p class="muted-sm" style="margin-top:2px;">Har 10 soniyada avtomatik yangilanadi • Hozir platformada faol bo'lganlar</p>
        </div>
        <span class="tag-pill" style="background:rgba(16,185,129,0.16);color:#10B981;">● LIVE</span>
      </div>
      ${liveUsers.length === 0
        ? `<div class="info-box">Hozircha boshqa faol foydalanuvchi yo'q. Foydalanuvchilar tizimga kirishi bilan bu yerda jonli ko'rinadi.</div>`
        : liveUsers.map((u) => `
          <div class="info-box flex-between" style="flex-wrap:wrap;gap:8px;">
            <div>
              <strong>
                <span style="color:#10B981;">●</span> ${escHtml(u.name)}
                <span class="tag-pill" style="margin-left:4px;">${escHtml(u.code)}</span>
                <span class="tag-pill" style="margin-left:4px;">${roleLabel(u.role)}</span>
              </strong>
              <div class="muted-sm">Bo'lim: <strong>${escHtml(VIEW_LABELS[u.currentView] || u.currentView || 'Bosh sahifa')}</strong> • Faol: ${fmtAgo(u.lastSeen)}</div>
            </div>
          </div>
        `).join('')}
    </div>

    <div class="lms-card">
      <h3 class="card-title">➕ Yangi hisob qo'shish</h3>
      <p class="card-sub">Yangi foydalanuvchi, ustoz yoki dasturchi qo'shing (avtomatik <code>NUR-XXXX</code> ID beriladi).</p>
      <div class="grid-2">
        <div><label for="admFirstName">Ism</label><input id="admFirstName" placeholder="Ism" /></div>
        <div><label for="admLastName">Familiya</label><input id="admLastName" placeholder="Familiya" /></div>
      </div>
      <div class="grid-2" style="align-items:end;">
        <div><label for="admPassword">Parol (kamida 4 belgi)</label><input id="admPassword" type="password" placeholder="••••" /></div>
        <div>
          <label for="admRole">Rol (Daraja)</label>
          <select id="admRole">
            <option value="student">👤 Foydalanuvchi (Oddiy)</option>
            <option value="teacher">👩‍🏫 Ustoz (Talabalar nazorati)</option>
            <option value="developer">🛠️ Dasturchi (To'liq boshqaruv)</option>
          </select>
        </div>
      </div>
      <button class="btn full" id="admAddBtn" style="margin-top:6px;">Hisob yaratish</button>
    </div>

    <div class="lms-card">
      <div class="flex-between" style="margin-bottom:10px;gap:8px;flex-wrap:wrap;">
        <h3 class="card-title" style="margin:0;">👥 Barcha hisoblar (${users.length})</h3>
        <input id="admSearchInput" placeholder="Ism, familiya yoki ID (NUR-...) qidirish..." style="max-width:260px;margin:0;" />
      </div>
      <div class="game-tabs" style="margin-bottom:12px;">
        <button class="pill-btn green" data-role-filter="all">Barchasi (${users.length})</button>
        <button class="pill-btn" data-role-filter="student">👤 Foydalanuvchi (${studentCount})</button>
        <button class="pill-btn" data-role-filter="teacher">👩‍🏫 Ustoz (${teacherCount})</button>
        <button class="pill-btn" data-role-filter="developer">🛠️ Dasturchi (${devCount})</button>
      </div>
      ${users.length === 0 ? `<div class="info-box">Hozircha ro'yxatdan o'tgan hisob yo'q.</div>` : ''}
      <div id="admUsersList">
      ${users.map((u) => `
        <div class="info-box flex-between adm-user-row" data-role-type="${u.role}" data-search="${(u.name + ' ' + u.email + ' ' + u.code).toLowerCase()}" style="flex-wrap:wrap;gap:8px;">
          <div>
            <strong>
              <span style="color:${u.online ? '#10B981' : 'var(--muted)'};">●</span>
              ${escHtml(u.name)}
              ${u.dupNum ? `<span class="tag-pill" style="margin-left:4px;background:rgba(245,158,11,0.18);color:#f59e0b;">#${u.dupNum}</span>` : ''}
              <span class="tag-pill" style="margin-left:4px;">${escHtml(u.code)}</span>
              <span class="tag-pill" style="margin-left:4px;">${roleLabel(u.role)}</span>
            </strong>
            <div class="muted-sm">${escHtml(u.email)} • ${u.online ? 'Jonli' : 'Oflayn · ' + fmtTime(u.lastSeen)}</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <select data-role="${u.id}" data-simple="${u.isSimple ? '1' : '0'}" style="width:auto;margin:0;padding:6px 10px;font-size:0.76rem;">
              <option value="student" ${u.role === 'student' ? 'selected' : ''}>👤 Foydalanuvchi</option>
              <option value="teacher" ${u.role === 'teacher' ? 'selected' : ''}>👩‍🏫 Ustoz</option>
              <option value="developer" ${u.role === 'developer' ? 'selected' : ''}>🛠️ Dasturchi</option>
            </select>
            ${u.isSimple ? `<button class="btn soft" data-reset-pw="${u.code}" style="padding:6px 10px;font-size:0.74rem;min-height:32px;">🔑 Parol</button>` : ''}
            <button class="btn danger" data-del-user="${u.id}" data-simple="${u.isSimple ? '1' : '0'}" style="padding:6px 10px;font-size:0.74rem;min-height:32px;">O'chirish</button>
          </div>
        </div>
      `).join('')}
      </div>
    </div>

    <div class="lms-card" id="admSupportInboxCard" style="border:1.5px solid rgba(245,158,11,0.38);">
      <div class="flex-between" style="margin-bottom:10px;gap:8px;flex-wrap:wrap;">
        <h3 class="card-title" style="margin:0;">💬 Foydalanuvchi xabarlari (${supportMsgs.filter((m) => m.status === 'open').length} yangi)</h3>
        <span class="tag-pill">Real-time</span>
      </div>
      ${supportMsgs.length === 0
        ? `<div class="info-box">Hozircha yangi xabar yo'q.</div>`
        : supportMsgs.map((m) => `
          <div class="info-box" style="margin-bottom:8px;">
            <div class="flex-between" style="gap:8px;margin-bottom:4px;">
              <strong>${escHtml(m.sender_name)}</strong>
              <span class="tag-pill" style="${m.status === 'open' ? 'background:rgba(225,29,72,0.14);color:#e11d48;' : ''}">${m.status === 'open' ? 'Yangi' : 'Javob berilgan ✓'}</span>
            </div>
            <div style="font-size:0.88rem;margin-bottom:6px;">${escHtml(m.message)}</div>
            ${m.admin_reply ? `<div class="muted-sm" style="margin-bottom:6px;color:var(--green);">↳ Sizning javobingiz: ${escHtml(m.admin_reply)}</div>` : ''}
            <div style="display:flex;gap:6px;">
              <input data-reply-input="${m.id}" placeholder="Javob yozing..." style="margin:0;flex:1;padding:6px 10px;font-size:0.82rem;" />
              <button class="btn soft" data-reply-send="${m.id}" style="padding:6px 12px;font-size:0.76rem;min-height:32px;">Javob berish</button>
            </div>
          </div>
        `).join('')}
    </div>

    <div class="lms-card">
      <h3 class="card-title">📋 Platforma faoliyat tarixi (${logs.length})</h3>
      ${logs.length === 0 ? `<div class="info-box">Hozircha faoliyat qayd etilmagan.</div>` : ''}
      ${logs.slice(0, 25).map((l) => `
        <div class="info-box flex-between" style="gap:8px;">
          <div>
            <strong>${escHtml(l.user)}</strong>
            <span class="tag-pill" style="margin-left:6px;">${escHtml(l.event)}</span>
            <div class="muted-sm">${escHtml(l.details || '')}</div>
          </div>
          <small class="muted-sm" style="white-space:nowrap;">${fmtTime(l.time)}</small>
        </div>
      `).join('')}
    </div>
  `;

  container.querySelector('#admRefreshBtn').onclick = () => renderAdminPanel(container, showToast);

  // Auto-refresh real-time online users every 10s while Developer panel is active
  if (cloud) {
    liveRefreshTimer = setInterval(() => {
      const adminView = document.getElementById('view-admin');
      if (!adminView || !adminView.classList.contains('active')) {
        clearInterval(liveRefreshTimer);
        liveRefreshTimer = null;
        return;
      }
      const activeEl = document.activeElement;
      if (activeEl && container.contains(activeEl) && ['INPUT', 'SELECT', 'TEXTAREA'].includes(activeEl.tagName)) return;
      renderAdminPanel(container, showToast);
    }, 10000);
  }

  let activeFilter = 'all';
  const applyFilters = () => {
    const q = (container.querySelector('#admSearchInput')?.value || '').trim().toLowerCase();
    container.querySelectorAll('.adm-user-row').forEach((row) => {
      const matchRole = activeFilter === 'all' || row.dataset.roleType === activeFilter;
      const matchSearch = !q || row.dataset.search.includes(q);
      row.style.display = matchRole && matchSearch ? 'flex' : 'none';
    });
  };

  container.querySelectorAll('[data-role-filter]').forEach((btn) => {
    btn.onclick = () => {
      activeFilter = btn.dataset.roleFilter;
      container.querySelectorAll('[data-role-filter]').forEach((b) => b.classList.toggle('green', b === btn));
      applyFilters();
    };
  });

  const admSearch = container.querySelector('#admSearchInput');
  if (admSearch) admSearch.oninput = applyFilters;

  const addBtn = container.querySelector('#admAddBtn');
  if (addBtn) {
    addBtn.onclick = async () => {
      const fn = container.querySelector('#admFirstName').value.trim();
      const ln = container.querySelector('#admLastName').value.trim();
      const pw = container.querySelector('#admPassword').value;
      const role = container.querySelector('#admRole').value;
      if (!fn || !ln) { showToast('Ism va familiyani kiriting'); return; }
      if (!pw || pw.length < 4) { showToast('Parol kamida 4 ta belgi bo\'lsin'); return; }

      if (cloud) {
        const res = await createSimpleAccountAdminCloud(fn, ln, pw, role);
        if (res.error) { showToast(res.error); return; }
        await logCloudActivity('user_add', `Created ${fn} ${ln} (${role}) [${res.account?.user_code || ''}]`);
        showToast(`${fn} ${ln} qo'shildi (${res.account?.user_code || ''})`);
      } else {
        const list = loadAdminUsers();
        list.unshift({ id: 'u-' + Date.now(), name: `${fn} ${ln}`, email: 'Mahalliy hisob', role, online: false, lastSeen: new Date().toISOString() });
        saveAdminUsers(list);
        logActivity('Dasturchi', 'user_add', `Added ${fn} ${ln} (${role})`);
        showToast(`${fn} ${ln} qo'shildi`);
      }
      renderAdminPanel(container, showToast);
    };
  }

  container.querySelectorAll('[data-role]').forEach((sel) => {
    sel.onchange = async () => {
      const id = sel.dataset.role;
      const isSimple = sel.dataset.simple === '1';
      const newRole = sel.value;
      if (cloud) {
        const ok = isSimple ? await updateSimpleRoleCloud(id, newRole) : await updateUserRoleCloud(id, newRole);
        if (ok) {
          await logCloudActivity('role_change', `Changed role to ${newRole}`);
          showToast(`Rol yangilandi: ${roleLabel(newRole)}`);
        } else {
          showToast('Rolni o\'zgartirishda xatolik');
        }
      } else {
        const list = loadAdminUsers();
        const target = list.find((u) => u.id === id);
        if (target) {
          target.role = newRole;
          saveAdminUsers(list);
          logActivity('Dasturchi', 'role_change', `${target.name} → ${newRole}`);
          showToast(`${target.name}: ${roleLabel(newRole)}`);
        }
      }
      renderAdminPanel(container, showToast);
    };
  });

  container.querySelectorAll('[data-reset-pw]').forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.dataset.resetPw;
      const newPw = window.prompt(`${code} uchun yangi parol (kamida 4 belgi):`);
      if (!newPw || newPw.length < 4) { showToast('Kamida 4 belgi kiriting'); return; }
      const ok = await resetSimplePasswordCloud(code, newPw);
      showToast(ok ? `${code} paroli yangilandi!` : 'Xatolik');
    };
  });

  container.querySelectorAll('[data-reply-send]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.replySend;
      const inp = container.querySelector(`[data-reply-input="${id}"]`);
      const text = (inp?.value || '').trim();
      if (!text) { showToast('Javob matnini kiriting'); return; }
      const ok = await replySupportMessageCloud(id, text);
      showToast(ok ? 'Javob yuborildi!' : 'Xatolik');
      renderAdminPanel(container, showToast);
    };
  });

  container.querySelectorAll('[data-del-user]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.delUser;
      const isSimple = btn.dataset.simple === '1';
      if (!window.confirm('Ushbu hisobni o\'chirishni tasdiqlaysizmi?')) return;
      if (cloud) {
        const ok = isSimple ? await deleteSimpleAccountCloud(id) : await deleteProfileCloud(id);
        showToast(ok ? 'O\'chirildi' : 'Xatolik');
      } else {
        const list = loadAdminUsers().filter((u) => u.id !== id);
        saveAdminUsers(list);
        logActivity('Dasturchi', 'user_delete', `Deleted user ${id}`);
        showToast('O\'chirildi');
      }
      renderAdminPanel(container, showToast);
    };
  });
}
