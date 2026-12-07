import { supabase, isSupabaseConfigured } from './supabase-client.js';

const form = document.querySelector('[data-auth-form]');
const message = document.querySelector('[data-message]');
const submit = form?.querySelector('button[type="submit"]');

function showMessage(text, kind = 'info') {
  if (!message) return;
  message.textContent = text;
  message.dataset.kind = kind;
  message.hidden = false;
}

function setBusy(busy, label) {
  if (!submit) return;
  submit.disabled = busy;
  submit.dataset.originalText ||= submit.textContent;
  submit.textContent = busy ? label : submit.dataset.originalText;
}

if (form) {
  if (!isSupabaseConfigured) {
    showMessage('Supabase nu este configurat încă. Completează URL-ul și cheia publică în assets/supabase-config.js.', 'warning');
    if (submit) submit.disabled = true;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!supabase) return;

    const formData = new FormData(form);
    const email = String(formData.get('email') || '').trim().toLowerCase();
    const password = String(formData.get('password') || '');
    const mode = form.dataset.mode;

    setBusy(true, mode === 'signup' ? 'Se creează contul…' : 'Se conectează…');
    message.hidden = true;

    try {
      if (mode === 'signup') {
        const displayName = String(formData.get('display_name') || '').trim();
        if (password.length < 8) {
          showMessage('Parola trebuie să aibă cel puțin 8 caractere.', 'error');
          return;
        }
        const redirectTo = new URL('dashboard.html', window.location.href).href;
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName },
            emailRedirectTo: redirectTo
          }
        });
        if (error) throw error;

        if (data.session) {
          window.location.assign('dashboard.html');
        } else {
          showMessage('Cont creat. Verifică inboxul și confirmă adresa de email, apoi conectează-te.', 'success');
          form.reset();
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.location.assign('dashboard.html');
      }
    } catch (error) {
      showMessage(error.message || 'A apărut o eroare. Încearcă din nou.', 'error');
    } finally {
      setBusy(false);
    }
  });
}
