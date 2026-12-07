import { supabase, isSupabaseConfigured } from './supabase-client.js';

const form = document.querySelector('[data-auth-form]');
const message = document.querySelector('[data-message]');
const submit = form?.querySelector('button[type="submit"]');
const resetButton = document.querySelector('[data-reset-password]');

function showMessage(text, kind = 'info') {
  if (!message) return;
  message.textContent = text;
  message.dataset.kind = kind;
  message.hidden = false;
}

function setBusy(busy, label) {
  if (!submit) return;
  submit.disabled = busy;
  const text = submit.querySelector('span');
  if (text) text.textContent = busy ? label : (form?.dataset.mode === 'signup' ? 'Creează contul' : 'Conectează-te');
}

if (form) {
  if (!isSupabaseConfigured || !supabase) {
    showMessage('Conectarea la Supabase nu este configurată încă. Completează Project URL și Publishable Key în assets/supabase-config.js.', 'warning');
    if (submit) submit.disabled = true;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!supabase) return;

    const data = new FormData(form);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    const mode = form.dataset.mode;

    if (!email || !password) {
      showMessage('Completează adresa de email și parola.', 'error');
      return;
    }

    if (mode === 'signup') {
      const displayName = String(data.get('display_name') || '').trim();
      const confirmation = String(data.get('password_confirm') || '');
      if (displayName.length < 2) {
        showMessage('Numele afișat trebuie să aibă cel puțin 2 caractere.', 'error');
        return;
      }
      if (password.length < 8) {
        showMessage('Parola trebuie să aibă cel puțin 8 caractere.', 'error');
        return;
      }
      if (password !== confirmation) {
        showMessage('Parolele nu coincid. Verifică cele două câmpuri.', 'error');
        return;
      }
      if (!data.get('accept_terms')) {
        showMessage('Confirmă că ai acces la adresa de email și că datele sunt corecte.', 'error');
        return;
      }
    }

    setBusy(true, mode === 'signup' ? 'Se creează contul…' : 'Se conectează…');
    message.hidden = true;

    try {
      if (mode === 'signup') {
        const displayName = String(data.get('display_name') || '').trim();
        const emailRedirectTo = new URL('dashboard.html', window.location.href).href;
        const { data: result, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName }, emailRedirectTo }
        });
        if (error) throw error;

        if (result.session) {
          window.location.assign('dashboard.html');
        } else {
          form.reset();
          showMessage('Contul a fost creat. Verifică inboxul și confirmă adresa de email, apoi conectează-te.', 'success');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.location.assign('dashboard.html');
      }
    } catch (error) {
      const messageText = error?.message || 'A apărut o eroare. Încearcă din nou.';
      showMessage(messageText, 'error');
    } finally {
      setBusy(false);
    }
  });
}

if (resetButton) {
  resetButton.addEventListener('click', async () => {
    if (!supabase) {
      showMessage('Configurează mai întâi conexiunea Supabase.', 'warning');
      return;
    }
    const emailInput = document.getElementById('email');
    const email = String(emailInput?.value || '').trim().toLowerCase();
    if (!email) {
      showMessage('Introdu adresa de email în câmpul de mai sus, apoi apasă din nou „Ai uitat parola?”.', 'warning');
      emailInput?.focus();
      return;
    }
    resetButton.disabled = true;
    try {
      const redirectTo = new URL('login.html', window.location.href).href;
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      showMessage('Dacă adresa este înregistrată, vei primi un email cu instrucțiunile de resetare.', 'success');
    } catch (error) {
      showMessage(error?.message || 'Nu am putut trimite emailul de resetare.', 'error');
    } finally {
      resetButton.disabled = false;
    }
  });
}
