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

function showValue(selector, value) {
  document.querySelectorAll(selector).forEach((element) => {
    element.textContent = value || '—';
  });
}

function formatDate(value) {
  if (!value) return 'Fără expirare';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ro-RO');
}

async function loadAccount() {
  if (!isSupabaseConfigured || !supabase) {
    showMessage('Supabase nu este configurat. Completează assets/supabase-config.js și rulează schema.sql.', 'warning');
    if (loading) loading.hidden = true;
    return;
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    showMessage(sessionError.message, 'error');
    return;
  }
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
    showMessage('Nu am putut încărca profilul. Verifică dacă ai executat supabase/schema.sql în proiectul tău. Detalii: ' + error.message, 'error');
    return;
  }

  showValue('[data-name]', profile.display_name || 'Sweat member');
  showValue('[data-avatar]', (profile.display_name || user.email || 'S').trim().charAt(0).toUpperCase());
  showValue('[data-email]', profile.email || user.email);
  showValue('[data-role]', String(profile.role || 'user').toUpperCase());
  showValue('[data-plan]', profile.plan_code === 'sweatac_plus' ? 'SWEAT ANTI-CHEAT+' : 'FREE');
  showValue('[data-joined]', formatDate(profile.created_at));
  showValue('[data-plan-expiry]', formatDate(profile.plan_expires_at));

  if (accountPanel) accountPanel.hidden = false;
}

if (signOutButton) {
  signOutButton.addEventListener('click', async () => {
    if (!supabase) return;
    signOutButton.disabled = true;
    const { error } = await supabase.auth.signOut();
    if (error) {
      showMessage(error.message, 'error');
      signOutButton.disabled = false;
      return;
    }
    window.location.replace('index.html');
  });
}

loadAccount().catch((error) => {
  if (loading) loading.hidden = true;
  showMessage(error.message || 'A apărut o eroare neașteptată.', 'error');
});
