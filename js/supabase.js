import { SUPABASE_CONFIG, DEVELOPER_EMAIL } from './config.js';

const RUNTIME_CFG_KEY = 'nur_supabase_runtime_cfg_v1';
let client = null;
let heartbeatTimer = null;

export function getRuntimeConfig() {
  try {
    const raw = localStorage.getItem(RUNTIME_CFG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.url && parsed.anonKey) return parsed;
    }
  } catch {}
  return SUPABASE_CONFIG;
}

export function saveRuntimeConfig(url, anonKey) {
  client = null;
  if (!url || !anonKey) {
    localStorage.removeItem(RUNTIME_CFG_KEY);
    return;
  }
  localStorage.setItem(RUNTIME_CFG_KEY, JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }));
}

export function isSupabaseConfigured() {
  const cfg = getRuntimeConfig();
  return Boolean(cfg.url && cfg.anonKey);
}

export async function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (client) return client;
  try {
    const cfg = getRuntimeConfig();
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    client = createClient(cfg.url, cfg.anonKey);
    return client;
  } catch (err) {
    console.warn('Supabase client load failed, using local mode:', err);
    return null;
  }
}

export async function getCurrentUser() {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getUser();
  return data?.user || null;
}

export async function getCurrentProfile() {
  const sb = await getSupabase();
  if (!sb) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const { data } = await sb.from('profiles').select('*').eq('id', user.id).single();
  return data || null;
}

export async function setPresence(isOnline) {
  const sb = await getSupabase();
  if (!sb) return;
  const user = await getCurrentUser();
  if (!user) return;
  await sb.from('profiles').update({
    is_online: isOnline,
    last_seen_at: new Date().toISOString(),
  }).eq('id', user.id);
}

export function startPresenceHeartbeat() {
  stopPresenceHeartbeat();
  setPresence(true);
  heartbeatTimer = setInterval(() => setPresence(true), 60000);
  window.addEventListener('beforeunload', () => setPresence(false), { once: true });
}

export function stopPresenceHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

export async function signInWithEmail(email, password) {
  const sb = await getSupabase();
  if (!sb) return { error: { message: 'Supabase ulanmagan (mahalliy rejim)' } };
  const res = await sb.auth.signInWithPassword({ email, password });
  if (res.data?.user && !res.error) {
    const em = email.trim().toLowerCase();
    const isDev = [DEVELOPER_EMAIL.toLowerCase(), 'gulomovakramjon@gmail.com', 'gulomovakramjon@gmial.com'].includes(em);
    const { data: existing } = await sb.from('profiles').select('role').eq('id', res.data.user.id).maybeSingle();
    const finalRole = isDev ? 'developer' : (existing?.role || 'student');
    await sb.from('profiles').upsert({
      id: res.data.user.id,
      email: res.data.user.email,
      full_name: res.data.user.user_metadata?.full_name || email.split('@')[0],
      role: finalRole,
      is_online: true,
      last_seen_at: new Date().toISOString(),
    }, { onConflict: 'id' });
    await logCloudActivity('login', 'Signed in');
    startPresenceHeartbeat();
  }
  return res;
}

export async function registerSimpleAccount(firstName, lastName, password) {
  const sb = await getSupabase();
  if (!sb) return { error: 'Supabase ulanmagan' };
  const { data, error } = await sb.rpc('register_simple_account', {
    p_first_name: firstName,
    p_last_name: lastName,
    p_password: password,
  });
  if (error) return { error: error.message };
  if (data?.error) return { error: data.error };
  return { account: data };
}

export async function loginSimpleAccount(firstName, lastName, password) {
  const sb = await getSupabase();
  if (!sb) return { error: 'Supabase ulanmagan' };
  const { data, error } = await sb.rpc('login_simple_account', {
    p_first_name: firstName,
    p_last_name: lastName,
    p_password: password,
  });
  if (error) return { error: error.message };
  if (data?.error) return { error: data.error };
  return { account: data };
}

export async function syncSimpleAccountProgress(accountId, state, sessionToken) {
  const sb = await getSupabase();
  if (!sb || !accountId) return false;
  const { error } = await sb.rpc('sync_simple_progress', {
    p_account_id: accountId,
    p_seen_letters: state.seenLetters || [],
    p_learned_rules: state.learnedRules || [],
    p_completed_kalimahs: state.completedKalimahs || [],
    p_unlocked_stickers: state.stickers || [],
    p_total_correct: state.totalCorrect || 0,
    p_best_streak: state.bestStreak || 0,
    p_session_token: sessionToken || null,
  });
  return !error;
}

export async function heartbeatSimpleAccount(accountId, isOnline = true, currentView = 'dashboard', sessionToken = null) {
  const sb = await getSupabase();
  if (!sb || !accountId) return false;
  const { error } = await sb.rpc('heartbeat_simple_account', {
    p_account_id: accountId,
    p_is_online: isOnline,
    p_current_view: currentView,
    p_session_token: sessionToken || null,
  });
  return !error;
}

export async function fetchAllSimpleAccounts() {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc('list_simple_accounts');
  return error ? null : data;
}

export async function resetSimplePasswordCloud(userCode, newPassword) {
  const sb = await getSupabase();
  if (!sb) return false;
  const { data, error } = await sb.rpc('admin_reset_simple_password', {
    p_user_code: userCode,
    p_new_password: newPassword,
  });
  return !error && Boolean(data);
}

export async function createSimpleAccountAdminCloud(firstName, lastName, password, role = 'student') {
  const sb = await getSupabase();
  if (!sb) return { error: 'Supabase ulanmagan' };
  const { data, error } = await sb.rpc('admin_create_simple_account', {
    p_first_name: firstName,
    p_last_name: lastName,
    p_password: password,
    p_role: role,
  });
  if (error) return { error: error.message };
  if (data?.error) return { error: data.error };
  return { account: data };
}

export async function updateSimpleRoleCloud(accountId, role) {
  const sb = await getSupabase();
  if (!sb) return false;
  const { data, error } = await sb.rpc('admin_update_simple_role', {
    p_account_id: accountId,
    p_role: role,
  });
  return !error && Boolean(data);
}

export async function deleteSimpleAccountCloud(accountId) {
  const sb = await getSupabase();
  if (!sb) return false;
  const { data, error } = await sb.rpc('admin_delete_simple_account', {
    p_account_id: accountId,
  });
  return !error && Boolean(data);
}

export async function changeSimplePasswordCloud(accountId, oldPassword, newPassword, sessionToken) {
  const sb = await getSupabase();
  if (!sb || !accountId) return { error: 'Supabase ulanmagan' };
  const { data, error } = await sb.rpc('change_simple_password', {
    p_account_id: accountId,
    p_old_password: oldPassword,
    p_new_password: newPassword,
    p_session_token: sessionToken || '',
  });
  if (error) return { error: error.message };
  if (data?.error) return { error: data.error };
  return { ok: true };
}

export async function changeEmailPasswordCloud(newPassword) {
  const sb = await getSupabase();
  if (!sb) return { error: 'Supabase ulanmagan' };
  const { error } = await sb.auth.updateUser({ password: newPassword });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function sendSupportMessageCloud(clientKey, senderName, message) {
  const sb = await getSupabase();
  if (!sb) return { error: 'Supabase ulanmagan' };
  const { data, error } = await sb.rpc('send_support_message', {
    p_client_key: clientKey,
    p_sender_name: senderName,
    p_message: message,
  });
  if (error) return { error: error.message };
  if (data?.error) return { error: data.error };
  return { ok: true, id: data?.id };
}

export async function fetchMySupportMessagesCloud(clientKey) {
  const sb = await getSupabase();
  if (!sb || !clientKey) return [];
  const { data, error } = await sb.rpc('get_my_support_messages', { p_client_key: clientKey });
  return error ? [] : (data || []);
}

export async function fetchAllSupportMessagesCloud() {
  const sb = await getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.rpc('list_support_messages');
  return error ? [] : (data || []);
}

export async function replySupportMessageCloud(msgId, reply) {
  const sb = await getSupabase();
  if (!sb) return false;
  const { data, error } = await sb.rpc('reply_support_message', {
    p_msg_id: msgId,
    p_reply: reply,
  });
  return !error && Boolean(data);
}

// Qoida (Tajwid Rules) live editing for Teachers & Developers
export async function fetchRuleOverridesCloud() {
  const sb = await getSupabase();
  if (!sb) return {};
  const { data, error } = await sb.from('rule_overrides').select('rule_id, title, tag, desc_text, note_text, updated_at');
  if (error || !Array.isArray(data)) return {};
  const map = {};
  data.forEach((row) => { map[row.rule_id] = row; });
  return map;
}

export async function saveRuleOverrideCloud(ruleId, title, tag, descText, noteText) {
  const sb = await getSupabase();
  if (!sb) return { error: 'Supabase ulanmagan' };
  const { data, error } = await sb.rpc('save_rule_override', {
    p_rule_id: ruleId,
    p_title: title,
    p_tag: tag || '',
    p_desc_text: descText,
    p_note_text: noteText || '',
  });
  if (error) return { error: error.message };
  return { ok: Boolean(data) };
}

export async function resetRuleOverrideCloud(ruleId) {
  const sb = await getSupabase();
  if (!sb) return false;
  const { data, error } = await sb.rpc('reset_rule_override', { p_rule_id: ruleId });
  return !error && Boolean(data);
}

export async function signUpWithEmail(email, password, firstName, lastName) {
  const sb = await getSupabase();
  if (!sb) return { error: { message: 'Supabase ulanmagan (mahalliy rejim)' } };
  const fn = (firstName || '').trim();
  const ln = (lastName || '').trim();
  const fullName = `${fn} ${ln}`.trim() || email.split('@')[0];
  const isDev = email.trim().toLowerCase() === DEVELOPER_EMAIL.toLowerCase();
  const res = await sb.auth.signUp({
    email,
    password,
    options: { data: { first_name: fn, last_name: ln, full_name: fullName } },
  });
  if (res.data?.user && !res.error) {
    await sb.from('profiles').upsert({
      id: res.data.user.id,
      email,
      first_name: fn,
      last_name: ln,
      full_name: fullName,
      role: isDev ? 'developer' : 'student',
      is_online: true,
      last_seen_at: new Date().toISOString(),
    });
    await logCloudActivity('login', `Account created: ${fullName}`);
    startPresenceHeartbeat();
  }
  return res;
}

export async function signOut() {
  await logCloudActivity('logout', 'Signed out');
  await setPresence(false);
  stopPresenceHeartbeat();
  const sb = await getSupabase();
  if (!sb) return;
  await sb.auth.signOut();
}

export async function syncProgressToCloud(state) {
  const sb = await getSupabase();
  if (!sb) return false;
  const user = await getCurrentUser();
  if (!user) return false;
  const { error } = await sb.from('student_progress').upsert({
    student_id: user.id,
    seen_letters: state.seenLetters || [],
    learned_rules: state.learnedRules || [],
    completed_kalimahs: state.completedKalimahs || [],
    unlocked_stickers: state.stickers || [],
    total_correct: state.totalCorrect || 0,
    best_streak: state.bestStreak || 0,
    updated_at: new Date().toISOString(),
  });
  return !error;
}

export async function fetchProgressFromCloud() {
  const sb = await getSupabase();
  if (!sb) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const { data, error } = await sb
    .from('student_progress')
    .select('*')
    .eq('student_id', user.id)
    .single();
  if (error || !data) return null;
  return {
    seenLetters: data.seen_letters || [],
    learnedRules: data.learned_rules || [],
    completedKalimahs: data.completed_kalimahs || [],
    stickers: data.unlocked_stickers || [],
    totalCorrect: data.total_correct || 0,
    bestStreak: data.best_streak || 0,
  };
}

export async function logQuizAttempt(gameType, isCorrect, streak) {
  const sb = await getSupabase();
  if (!sb) return;
  const user = await getCurrentUser();
  if (!user) return;
  await sb.from('quiz_attempts').insert({
    student_id: user.id,
    game_type: gameType,
    is_correct: isCorrect,
    streak,
  });
}

export async function logCloudActivity(eventType, details) {
  const sb = await getSupabase();
  if (!sb) return;
  const user = await getCurrentUser();
  if (!user) return;
  await sb.from('activity_logs').insert({
    user_id: user.id,
    user_name: user.user_metadata?.full_name || user.email,
    event_type: eventType,
    details,
  });
}

// Admin Supabase APIs
export async function fetchAllProfilesCloud() {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.from('profiles').select('*').order('last_seen_at', { ascending: false });
  return error ? null : data;
}

export async function updateUserRoleCloud(userId, role) {
  const sb = await getSupabase();
  if (!sb) return false;
  const { error } = await sb.from('profiles').update({ role }).eq('id', userId);
  return !error;
}

export async function deleteProfileCloud(userId) {
  const sb = await getSupabase();
  if (!sb) return false;
  const { error } = await sb.from('profiles').delete().eq('id', userId);
  return !error;
}

export async function fetchActivityLogsCloud() {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(40);
  return error ? null : data;
}

// Teacher Supabase APIs
export async function fetchTeacherStudents() {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from('profiles')
    .select('id, user_code, first_name, last_name, full_name, email, role, is_online, last_seen_at, student_progress(seen_letters, learned_rules, completed_kalimahs, total_correct, best_streak)')
    .eq('role', 'student')
    .order('created_at', { ascending: true });
  return error ? null : data;
}
