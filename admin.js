import { supabase, isSupabaseConfigured } from './supabase-client.js';

async function protectAdminPanel() {
  const notice = document.querySelector('[data-admin-demo]');
  if (!isSupabaseConfigured || !supabase) {
    if (notice) notice.hidden = false;
    const name = document.querySelector('[data-admin-name]');
    if (name) name.textContent = 'Previzualizare';
    return;
  }

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    window.location.replace('./login.html');
    return;
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('display_name,role')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (error || !profile || !['owner', 'admin'].includes(profile.role)) {
    window.location.replace('./dashboard.html?access=denied');
    return;
  }

  const name = document.querySelector('[data-admin-name]');
  if (name) name.textContent = profile.display_name || 'Administrator';

  if (profile.role !== 'owner') {
    document.querySelectorAll('[data-owner-only]').forEach((element) => element.remove());
  }

  const { count, error: countError } = await supabase
    .from('profiles').select('id', { count: 'exact', head: true });
  if (!countError && Number.isInteger(count)) {
    const countElement = document.querySelector('[data-user-count]');
    if (countElement) countElement.textContent = String(count);
  }
}

protectAdminPanel().catch((error) => {
  console.error('Nu am putut verifica accesul de administrator:', error);
  window.location.replace('./dashboard.html');
});
