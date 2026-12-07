import { supabase, isSupabaseConfigured } from './supabase-client.js';

const setText = (selector, value) => {
  document.querySelectorAll(selector).forEach((element) => { element.textContent = value; });
};

function showPreview() {
  const notice = document.querySelector('[data-demo-notice]');
  if (notice) notice.hidden = false;
  setText('[data-display-name]', 'Cont demonstrativ');
  setText('[data-profile-name]', 'Cont demonstrativ');
  setText('[data-profile-email]', 'Supabase neconfigurat');
  setText('[data-profile-role]', 'USER');
  setText('[data-profile-plan]', 'FREE');
  setText('[data-role]', 'USER');
  setText('[data-plan-name]', 'FREE');
  setText('[data-avatar]', 'S');
}

async function loadDashboard() {
  if (!isSupabaseConfigured || !supabase) {
    showPreview();
    return;
  }
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    window.location.replace('./login.html');
    return;
  }

  const user = authData.user;
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('display_name,email,role,plan,plan_expires_at')
    .eq('id', user.id)
    .maybeSingle();
  if (error) throw error;

  const name = profile?.display_name || user.user_metadata?.display_name || 'Jucator';
  const email = profile?.email || user.email || '-';
  const role = profile?.role || 'user';
  const plan = profile?.plan || 'free';
  setText('[data-display-name]', name);
  setText('[data-profile-name]', name);
  setText('[data-profile-email]', email);
  setText('[data-profile-role]', role.toUpperCase());
  setText('[data-profile-plan]', plan.toUpperCase());
  setText('[data-role]', role.toUpperCase());
  setText('[data-plan-name]', plan.toUpperCase());
  setText('[data-avatar]', name.trim().charAt(0).toUpperCase() || 'U');

  if (role === 'owner' || role === 'admin') {
    const shortcut = document.createElement('a');
    shortcut.className = 'side-link';
    shortcut.href = './admin.html';
    shortcut.innerHTML = '<span class="side-icon">07</span>Control Center';
    document.querySelector('.side-nav')?.append(shortcut);
  }

  const { data: pins, error: pinsError } = await supabase
    .from('pins').select('id,status,created_at,expires_at,used_at,code_hint')
    .eq('owner_id', user.id).order('created_at', { ascending: false }).limit(5);
  if (!pinsError && pins?.length) {
    const empty = document.querySelector('#pins .empty-state');
    if (empty) {
      empty.innerHTML = `<strong>${pins.length} cod(uri) gasite in cont.</strong><p>Lista detaliata va fi activata impreuna cu generatorul PIN.</p>`;
    }
  }
}

loadDashboard().catch((error) => {
  console.error('Nu am putut incarca panoul:', error);
  const notice = document.querySelector('[data-demo-notice]');
  if (notice) {
    notice.hidden = false;
    notice.textContent = 'Nu am putut incarca datele contului. Verifica schema Supabase si regulile de acces.';
  }
});
