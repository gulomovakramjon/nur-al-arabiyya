import { SUPABASE_CONFIG } from './config.js';

let client = null;

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}

export async function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (client) return client;
  try {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    client = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
    return client;
  } catch (err) {
    console.warn('Supabase client load failed, falling back to local mode:', err);
    return null;
  }
}

export async function signInWithEmail(email, password) {
  const sb = await getSupabase();
  if (!sb) return { error: { message: 'Supabase ulanmagan (mahalliy rejim)' } };
  return sb.auth.signInWithPassword({ email, password });
}

export async function signUpWithEmail(email, password, fullName, role = 'student') {
  const sb = await getSupabase();
  if (!sb) return { error: { message: 'Supabase ulanmagan (mahalliy rejim)' } };
  const res = await sb.auth.signUp({ email, password });
  if (res.data?.user && !res.error) {
    await sb.from('profiles').upsert({
      id: res.data.user.id,
      full_name: fullName,
      role,
    });
  }
  return res;
}

export async function signOut() {
  const sb = await getSupabase();
  if (!sb) return;
  await sb.auth.signOut();
}

export async function getCurrentUser() {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getUser();
  return data?.user || null;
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

export async function fetchTeacherStudents() {
  const sb = await getSupabase();
  if (!sb) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const { data, error } = await sb
    .from('enrollments')
    .select('classroom_id, profiles:student_id(id, full_name, telegram_username), student_progress:student_id(seen_letters, learned_rules, total_correct, best_streak, updated_at)')
    .order('joined_at', { ascending: false });
  if (error) return null;
  return data;
}
