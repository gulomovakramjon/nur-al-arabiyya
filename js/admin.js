import {
  isSupabaseConfigured,
  fetchAllProfilesCloud,
  fetchAllSimpleAccounts,
  resetSimplePasswordCloud,
  updateUserRoleCloud,
  deleteProfileCloud,
  fetchActivityLogsCloud,
  logCloudActivity,
} from './supabase.js?v=19';

const USERS_KEY = 'nur_admin_users_v1';
const LOGS_KEY = 'nur_admin_logs_v1';

const DEFAULT_USERS = [
  { id: 'u-admin-1', name: 'Akramjon (Owner)', email: 'gulomovakramjon308@gmail.com', role: 'admin', online: true, lastSeen: new Date().toISOString() },
];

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
  return Date.now() - new Date(profile.last_seen_at).getTime() < 5 * 60 * 1000;
}

export async function renderAdminPanel(container, showToast) {
  const cloud = isSupabaseConfigured();
  let users = [];
  let logs = [];
  let modeLabel = 'Mahalliy (Offline)';

  if (cloud) {
    const remoteUsers = await fetchAllProfilesCloud();
    const simpleUsers = await fetchAllSimpleAccounts();
    const remoteLogs = await fetchActivityLogsCloud();
    if (remoteUsers || simpleUsers) {
      modeLabel = 'Supabase Cloud (Jonli)';
      const combined = [];
      (simpleUsers || []).forEach((p, idx) => {
        combined.push({
          id: p.id,
          code: p.user_code || `NUR-${1001 + idx}`,
          name: p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Talaba',
          email: 'Email siz (Oddiy kirish)',
          role: p.role || 'student',
          online: isRecentlyOnline(p),
          lastSeen: p.last_seen_at,
          isSimple: true,
        });
      });
      (remoteUsers || []).forEach((p, idx) => {
        combined.push({
          id: p.id,
          code: p.user_code || `NUR-${2001 + idx}`,
          name: p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.email || 'User',
          email: p.email || '—',
          role: p.role || 'student',
          online: isRecentlyOnline(p),
          lastSeen: p.last_seen_at,
          isSimple: false,
        });
      });
      users = combined;
    }
    if (remoteLogs) {
      logs = remoteLogs.map((l) => ({
        id: l.id,
        user: l.user_name || 'User',
        event: l.event_type,
        details: l.details,
        time: l.created_at,
      }));
    }
  }

  if (!cloud || users.length === 0) {
    if (!cloud) {
      users = loadAdminUsers();
      logs = loadActivityLogs();
    }
  }

  const liveCount = users.filter((u) => u.online).length;
  const adminCount = users.filter((u) => u.role === 'admin').length;
  const teacherCount = users.filter((u) => u.role === 'teacher').length;

  // Compute hidden duplicate numbers (#1, #2...) for identical full names (visible ONLY to Admin & Teacher)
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
      <div class="flex-between" style="margin-bottom:12px;">
        <div>
          <h2 class="card-title">🛡️ Admin Panel</h2>
          <p class="card-sub" style="margin-bottom:0;">Manba: <strong>${modeLabel}</strong></p>
        </div>
        <button class="btn soft" id="admRefreshBtn">↻ Yangilash</button>
      </div>
      <div class="grid-4">
        <div class="stat-pill"><strong>${users.length}</strong><small>Jami</small></div>
        <div class="stat-pill"><strong style="color:#0F6E4A;">● ${liveCount}</strong><small>Jonli</small></div>
        <div class="stat-pill"><strong>${adminCount}</strong><small>Adminlar</small></div>
        <div class="stat-pill"><strong>${teacherCount}</strong><small>Ustozlar</small></div>
      </div>
    </div>

    ${!cloud ? `
    <div class="lms-card">
      <h3 class="card-title">➕ Foydalanuvchi / Admin qo'shish (Mahalliy)</h3>
      <div class="grid-2">
        <div><label for="admName">Ism</label><input id="admName" placeholder="Amina Yusupova" /></div>
        <div><label for="admEmail">Email</label><input id="admEmail" type="email" placeholder="amina@example.com" /></div>
      </div>
      <div class="grid-2" style="align-items:end;">
        <div>
          <label for="admRole">Rol</label>
          <select id="admRole">
            <option value="student">Student</option>
            <option value="teacher">Teacher</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <button class="btn full" id="admAddBtn" style="margin-bottom:8px;">Qo'shish</button>
      </div>
    </div>` : ''}

    <div class="lms-card">
      <div class="flex-between" style="margin-bottom:10px;gap:8px;flex-wrap:wrap;">
        <h3 class="card-title" style="margin:0;">👥 Foydalanuvchilar (${users.length})</h3>
        <input id="admSearchInput" placeholder="Ism, familiya yoki ID (NUR-...) qidirish..." style="max-width:260px;margin:0;" />
      </div>
      ${users.length === 0 ? `<div class="info-box">Hozircha ro'yxatdan o'tgan foydalanuvchi yo'q.</div>` : ''}
      <div id="admUsersList">
      ${users.map((u) => `
        <div class="info-box flex-between adm-user-row" data-search="${(u.name + ' ' + u.email + ' ' + u.code).toLowerCase()}" style="flex-wrap:wrap;gap:8px;">
          <div>
            <strong>
              <span style="color:${u.online ? '#10B981' : 'var(--muted)'};">●</span>
              ${u.name}
              ${u.dupNum ? `<span class="tag-pill" style="margin-left:4px;background:rgba(245,158,11,0.18);color:#f59e0b;">#${u.dupNum}</span>` : ''}
              <span class="tag-pill" style="margin-left:4px;">${u.code}</span>
            </strong>
            <div class="muted-sm">${u.email} • ${u.online ? 'Jonli' : 'Oflayn · ' + fmtTime(u.lastSeen)}</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <select data-role="${u.id}" style="width:auto;margin:0;padding:6px 10px;font-size:0.76rem;">
              <option value="student" ${u.role === 'student' ? 'selected' : ''}>Student</option>
              <option value="teacher" ${u.role === 'teacher' ? 'selected' : ''}>Teacher</option>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
            </select>
            ${u.isSimple ? `<button class="btn soft" data-reset-pw="${u.code}" style="padding:6px 10px;font-size:0.74rem;min-height:32px;">🔑 Parol</button>` : ''}
            <button class="btn danger" data-del-user="${u.id}" style="padding:6px 10px;font-size:0.74rem;min-height:32px;">O'chirish</button>
          </div>
        </div>
      `).join('')}
      </div>
    </div>

    <div class="lms-card">
      <h3 class="card-title">📋 Faoliyat tarixi (${logs.length})</h3>
      ${logs.length === 0 ? `<div class="info-box">Hozircha faoliyat qayd etilmagan.</div>` : ''}
      ${logs.slice(0, 20).map((l) => `
        <div class="info-box flex-between" style="gap:8px;">
          <div>
            <strong>${l.user}</strong>
            <span class="tag-pill" style="margin-left:6px;">${l.event}</span>
            <div class="muted-sm">${l.details || ''}</div>
          </div>
          <small class="muted-sm" style="white-space:nowrap;">${fmtTime(l.time)}</small>
        </div>
      `).join('')}
    </div>
  `;

  container.querySelector('#admRefreshBtn').onclick = () => renderAdminPanel(container, showToast);

  const admSearch = container.querySelector('#admSearchInput');
  if (admSearch) {
    admSearch.oninput = () => {
      const q = admSearch.value.trim().toLowerCase();
      container.querySelectorAll('.adm-user-row').forEach((row) => {
        row.style.display = !q || row.dataset.search.includes(q) ? 'flex' : 'none';
      });
    };
  }

  const addBtn = container.querySelector('#admAddBtn');
  if (addBtn) {
    addBtn.onclick = () => {
      const name = container.querySelector('#admName').value.trim();
      const email = container.querySelector('#admEmail').value.trim();
      const role = container.querySelector('#admRole').value;
      if (!name || !email) {
        showToast('Ism va email kiriting');
        return;
      }
      const list = loadAdminUsers();
      list.unshift({ id: 'u-' + Date.now(), name, email, role, online: false, lastSeen: new Date().toISOString() });
      saveAdminUsers(list);
      logActivity('Admin', 'user_add', `Added ${name} (${role})`);
      showToast(`${name} qo'shildi`);
      renderAdminPanel(container, showToast);
    };
  }

  container.querySelectorAll('[data-role]').forEach((sel) => {
    sel.onchange = async () => {
      const id = sel.dataset.role;
      const newRole = sel.value;
      if (cloud) {
        const ok = await updateUserRoleCloud(id, newRole);
        if (ok) {
          await logCloudActivity('role_change', `Changed role to ${newRole}`);
          showToast(`Rol yangilandi: ${newRole}`);
        } else {
          showToast('Rolni o\'zgartirishda xatolik');
        }
      } else {
        const list = loadAdminUsers();
        const target = list.find((u) => u.id === id);
        if (target) {
          target.role = newRole;
          saveAdminUsers(list);
          logActivity('Admin', 'role_change', `${target.name} → ${newRole}`);
          showToast(`${target.name}: ${newRole}`);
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

  container.querySelectorAll('[data-del-user]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.delUser;
      if (cloud) {
        const ok = await deleteProfileCloud(id);
        showToast(ok ? 'O\'chirildi' : 'Xatolik');
      } else {
        const list = loadAdminUsers().filter((u) => u.id !== id);
        saveAdminUsers(list);
        logActivity('Admin', 'user_delete', `Deleted user ${id}`);
        showToast('O\'chirildi');
      }
      renderAdminPanel(container, showToast);
    };
  });
}
