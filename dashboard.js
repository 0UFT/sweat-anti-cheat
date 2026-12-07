import { supabase, isSupabaseConfigured } from './supabase-client.js';

const loading = document.querySelector('[data-loading]');
const accountPanel = document.querySelector('[data-account-panel]');
const message = document.querySelector('[data-message]');
const signOutButton = document.querySelector('[data-signout]');

function showMessage(text, kind = 'info') {
  if (!message) return;
  message.textContent = text;
  message.dataset.kind = kind;
  message.hidden = false;
}

function setText(selector, value) {
  document.querySelectorAll(selector).forEach((element) => { element.textContent = value || '—'; });
}

function formatDate(value) {
  if (!value) return 'Fără expirare';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('ro-RO', { day: '2-digit', month: 'long', year: 'numeric' });
}

async function loadAccount() {
  if (!isSupabaseConfigured || !supabase) {
    if (loading) loading.hidden = true;
    showMessage('Conexiunea Supabase nu este configurată. Completează assets/supabase-config.js și rulează supabase/schema.sql.', 'warning');
    return;
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const user = sessionData.session?.user;
  if (!user) {
    window.location.replace('login.html');
    return;
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('email, display_name, role, plan_code, plan_expires_at, created_at')
    .eq('id', user.id)
    .single();

  if (loading) loading.hidden = true;
  if (error) {
    showMessage('Contul este conectat, dar profilul nu a putut fi încărcat. Verifică dacă schema SQL a fost executată. Detalii: ' + error.message, 'error');
    return;
  }

  const name = profile.display_name || user.user_metadata?.display_name || 'Membru Sweat';
  const email = profile.email || user.email || '';
  const role = String(profile.role || 'user').toUpperCase();
  const plan = profile.plan_code === 'sweatac_plus' ? 'SWEAT ANTI-CHEAT+' : 'FREE';
  setText('[data-name]', name);
  setText('[data-avatar]', name.trim().charAt(0).toUpperCase() || 'S');
  setText('[data-email]', email);
  setText('[data-role]', role);
  setText('[data-plan]', plan);
  setText('[data-joined]', formatDate(profile.created_at));
  setText('[data-plan-expiry]', formatDate(profile.plan_expires_at));
  if (accountPanel) accountPanel.hidden = false;
}

if (signOutButton) {
  signOutButton.addEventListener('click', async () => {
    if (!supabase) return;
    signOutButton.disabled = true;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      window.location.replace('index.html');
    } catch (error) {
      showMessage(error?.message || 'Nu te-am putut deconecta. Încearcă din nou.', 'error');
      signOutButton.disabled = false;
    }
  });
}

loadAccount().catch((error) => {
  if (loading) loading.hidden = true;
  showMessage(error?.message || 'A apărut o eroare neașteptată.', 'error');
});
