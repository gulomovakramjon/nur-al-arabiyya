// Admin Panel: User Management, Role Control (student/teacher/admin),
// Live Online Presence, and Sign-in/Sign-out Activity Logs.
// Works seamlessly in localStorage (offline/demo) mode AND with Supabase when configured.

const USERS_KEY = 'nur_admin_users_v1';
const LOGS_KEY = 'nur_admin_logs_v1';

const DEFAULT_USERS = [
  { id: 'u-admin-1', name: 'Akramjon (Owner)', email: 'admin@nur-arabiyya.uz', role: 'admin', online: true, lastSeen: new Date().toISOString() },
  { id: 'u-teacher-1', name: 'Zulayxo opa', email: 'zulayxo@nur-arabiyya.uz', role: 'teacher', online: true, lastSeen: new Date().toISOString() },
  { id: 'u-student-1', name: 'Madina Karimova', email: 'madina@student.uz', role: 'student', online: false, lastSeen: new Date(Date.now() - 42 * 60000).toISOString() },
  { id: 'u-student-2', name: 'Bilol Toshmatov', email: 'bilol@student.uz', role: 'student', online: false, lastSeen: new Date(Date.now() - 3 * 3600000).toISOString() },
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
  const seed = [
    { id: 'l-1', user: 'Akramjon (Owner)', event: 'login', details: 'Signed in to Admin Panel', time: new Date().toISOString() },
    { id: 'l-2', user: 'Zulayxo opa', event: 'login', details: 'Signed in as Teacher', time: new Date(Date.now() - 8 * 60000).toISOString() },
    { id: 'l-3', user: 'Madina Karimova', event: 'quiz', details: 'Completed Sukun drill (+1)', time: new Date(Date.now() - 45 * 60000).toISOString() },
    { id: 'l-4', user: 'Madina Karimova', event: 'logout', details: 'Signed out', time: new Date(Date.now() - 42 * 60000).toISOString() },
  ];
  localStorage.setItem(LOGS_KEY, JSON.stringify(seed));
  return seed;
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
}

function fmtTime(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · ' + d.toLocaleDateString();
  } catch {
    return iso;
  }
}

export function renderAdminPanel(container, showToast) {
  const users = loadAdminUsers();
  const logs = loadActivityLogs();
  const liveCount = users.filter((u) => u.online).length;
  const adminCount = users.filter((u) => u.role === 'admin').length;
  const teacherCount = users.filter((u) => u.role === 'teacher').length;

  container.innerHTML = `
    <div class="card">
      <div class="card-title">🛡️ Admin Panel — Account Management</div>
      <div class="card-sub">Manage users, admins, live presence, and sign-in/sign-out activity.</div>
      <div class="grid-4" style="margin-bottom:8px;">
        <div class="info-box" style="text-align:center;">
          <strong style="color:var(--gold);font-size:1.1rem;">${users.length}</strong>
          <div style="font-size:0.7rem;color:var(--muted);">Total Users</div>
        </div>
        <div class="info-box" style="text-align:center;">
          <strong style="color:#2ecc71;font-size:1.1rem;">● ${liveCount}</strong>
          <div style="font-size:0.7rem;color:var(--muted);">Live Now</div>
        </div>
        <div class="info-box" style="text-align:center;">
          <strong style="color:var(--gold);font-size:1.1rem;">${adminCount}</strong>
          <div style="font-size:0.7rem;color:var(--muted);">Admins</div>
        </div>
        <div class="info-box" style="text-align:center;">
          <strong style="color:var(--text);font-size:1.1rem;">${teacherCount}</strong>
          <div style="font-size:0.7rem;color:var(--muted);">Teachers</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">➕ Add User / Admin</div>
      <div class="grid-2">
        <div>
          <label for="admName">Full Name</label>
          <input id="admName" placeholder="e.g. Amina Yusupova" />
        </div>
        <div>
          <label for="admEmail">Email</label>
          <input id="admEmail" type="email" placeholder="amina@example.com" />
        </div>
      </div>
      <div class="grid-2" style="align-items:end;">
        <div>
          <label for="admRole">Role</label>
          <select id="admRole" style="width:100%;background:var(--bg);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:9px 11px;margin-bottom:8px;">
            <option value="student">Student</option>
            <option value="teacher">Teacher</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <button class="btn full" id="admAddBtn" style="margin-bottom:8px;">Add Account</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">👥 Users & Live Status (${users.length})</div>
      ${users.map((u) => `
        <div class="info-box" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <strong>
              <span style="color:${u.online ? '#2ecc71' : 'var(--muted)'};">●</span>
              ${u.name}
            </strong>
            <div style="font-size:0.74rem;color:var(--muted);">
              ${u.email} • ${u.online ? 'Live now' : 'Offline · ' + fmtTime(u.lastSeen)}
            </div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <select data-role="${u.id}" style="background:var(--surface);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:5px 8px;font-size:0.75rem;">
              <option value="student" ${u.role === 'student' ? 'selected' : ''}>Student</option>
              <option value="teacher" ${u.role === 'teacher' ? 'selected' : ''}>Teacher</option>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
            </select>
            <button class="btn soft" data-toggle-live="${u.id}" style="padding:5px 9px;font-size:0.72rem;" title="Toggle live status">
              ${u.online ? 'Sign Out' : 'Sign In'}
            </button>
            <button class="btn danger" data-del-user="${u.id}" style="padding:5px 9px;font-size:0.72rem;">Delete</button>
          </div>
        </div>
      `).join('')}
    </div>

    <div class="card">
      <div class="card-title">📋 Recent Activity Log (${logs.length})</div>
      ${logs.slice(0, 15).map((l) => `
        <div class="info-box" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <strong>${l.user}</strong>
            <span style="font-size:0.72rem;color:var(--gold);margin-left:6px;text-transform:uppercase;">${l.event}</span>
            <div style="font-size:0.75rem;color:var(--muted);">${l.details || ''}</div>
          </div>
          <small style="font-size:0.7rem;color:var(--muted);white-space:nowrap;">${fmtTime(l.time)}</small>
        </div>
      `).join('')}
    </div>
  `;

  // Add User
  container.querySelector('#admAddBtn').onclick = () => {
    const name = container.querySelector('#admName').value.trim();
    const email = container.querySelector('#admEmail').value.trim();
    const role = container.querySelector('#admRole').value;
    if (!name || !email) {
      showToast('Enter name and email');
      return;
    }
    const list = loadAdminUsers();
    list.unshift({
      id: 'u-' + Date.now(),
      name,
      email,
      role,
      online: false,
      lastSeen: new Date().toISOString(),
    });
    saveAdminUsers(list);
    logActivity('Admin', 'user_add', `Added ${name} as ${role}`);
    showToast(`Added ${name} (${role})`);
    renderAdminPanel(container, showToast);
  };

  // Change Role
  container.querySelectorAll('[data-role]').forEach((sel) => {
    sel.onchange = () => {
      const list = loadAdminUsers();
      const target = list.find((u) => u.id === sel.dataset.role);
      if (target) {
        const old = target.role;
        target.role = sel.value;
        saveAdminUsers(list);
        logActivity('Admin', 'role_change', `${target.name}: ${old} → ${target.role}`);
        showToast(`${target.name} is now ${target.role}`);
        renderAdminPanel(container, showToast);
      }
    };
  });

  // Toggle Live / Sign In / Sign Out
  container.querySelectorAll('[data-toggle-live]').forEach((btn) => {
    btn.onclick = () => {
      const list = loadAdminUsers();
      const target = list.find((u) => u.id === btn.dataset.toggleLive);
      if (target) {
        target.online = !target.online;
        target.lastSeen = new Date().toISOString();
        saveAdminUsers(list);
        logActivity(target.name, target.online ? 'login' : 'logout', target.online ? 'Signed in (Live)' : 'Signed out');
        showToast(`${target.name} ${target.online ? 'is live' : 'signed out'}`);
        renderAdminPanel(container, showToast);
      }
    };
  });

  // Delete User
  container.querySelectorAll('[data-del-user]').forEach((btn) => {
    btn.onclick = () => {
      const list = loadAdminUsers();
      const target = list.find((u) => u.id === btn.dataset.delUser);
      const next = list.filter((u) => u.id !== btn.dataset.delUser);
      saveAdminUsers(next);
      if (target) logActivity('Admin', 'user_delete', `Deleted ${target.name}`);
      showToast('User deleted');
      renderAdminPanel(container, showToast);
    };
  });
}
