import { supabase, isSupabaseConfigured } from './supabase-client.js';

const loading = document.querySelector('[data-loading]');
const adminPanel = document.querySelector('[data-admin-panel]');
const message = document.querySelector('[data-message]');
const signOutButton = document.querySelector('[data-signout]');

function showMessage(text, kind = 'info') {
  if (!message) return;
  message.textContent = text;
  message.dataset.kind = kind;
  message.hidden = false;
}

async function verifyStaff() {
  if (!isSupabaseConfigured || !supabase) {
    if (loading) loading.hidden = true;
    showMessage('Conexiunea Supabase nu este configurată.', 'warning');
    return;
  }
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const user = sessionData.session?.user;
  if (!user) {
    window.location.replace('login.html');
    return;
  }
  const { data: profile, error } = await supabase.from('profiles').select('display_name, role').eq('id', user.id).single();
  if (loading) loading.hidden = true;
  if (error) throw error;
  if (!['owner', 'admin'].includes(profile.role)) {
    showMessage('Acces refuzat. Această zonă este disponibilă numai conturilor Owner și Admin.', 'error');
    return;
  }
  const role = String(profile.role).toUpperCase();
  const roleElement = document.querySelector('[data-admin-role]');
  const nameElement = document.querySelector('[data-admin-name]');
  if (roleElement) roleElement.textContent = role;
  if (nameElement) nameElement.textContent = profile.display_name || user.email || 'STAFF';
  if (adminPanel) adminPanel.hidden = false;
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
      showMessage(error?.message || 'Nu te-am putut deconecta.', 'error');
      signOutButton.disabled = false;
    }
  });
}

verifyStaff().catch((error) => {
  if (loading) loading.hidden = true;
  showMessage(error?.message || 'Nu am putut verifica permisiunile.', 'error');
});
