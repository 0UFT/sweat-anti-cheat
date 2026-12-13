import { supabase, supabaseConfigured } from './supabase-client.js';

const form = document.querySelector('[data-auth-form]');
const message = document.querySelector('[data-form-message]');
const submit = form?.querySelector('button[type="submit"]');

function showMessage(text, kind = '') {
  if (!message) return;
  message.textContent = text;
  message.className = `form-message show ${kind}`;
}

if (form) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!supabaseConfigured) {
      showMessage('Conexiunea Supabase nu este configurata. Completeaza assets/supabase-config.js.', 'error');
      return;
    }

    const data = new FormData(form);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    const action = form.dataset.authForm;
    if (submit) { submit.disabled = true; submit.textContent = 'SE VERIFICA...'; }

    try {
      if (action === 'register') {
        const displayName = String(data.get('display_name') || '').trim();
        if (password.length < 8) throw new Error('Parola trebuie sa aiba cel putin 8 caractere.');
        const { data: result, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName || 'Jucator' },
            emailRedirectTo: `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}login.html`
          }
        });
        if (error) throw error;
        if (result.session) {
          showMessage('Cont creat. Te ducem in panoul tau...', 'success');
          window.setTimeout(() => window.location.href = './dashboard.html', 900);
        } else {
          showMessage('Cont creat. Verifica emailul pentru confirmarea contului, apoi conecteaza-te.', 'success');
          form.reset();
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        showMessage('Conectare reusita. Se deschide panoul...', 'success');
        const maintenanceAdminLogin = new URLSearchParams(window.location.search).get('maintenance-admin') === '1';
        const destination = maintenanceAdminLogin ? './admin.html' : './dashboard.html';
        window.setTimeout(() => window.location.href = destination, 650);
      }
    } catch (error) {
      showMessage(error.message || 'A aparut o eroare. Incearca din nou.', 'error');
    } finally {
      if (submit) { submit.disabled = false; submit.textContent = action === 'register' ? 'CREEAZA CONTUL' : 'CONECTEAZA-TE'; }
    }
  });
}

const recovery = document.querySelector('[data-password-recovery]');
if (recovery) {
  recovery.addEventListener('click', async (event) => {
    event.preventDefault();
    if (!supabaseConfigured) return showMessage('Configureaza mai intai conexiunea Supabase.', 'error');
    const email = String(form?.querySelector('[name="email"]')?.value || '').trim().toLowerCase();
    if (!email) return showMessage('Introdu adresa de email, apoi apasa din nou.', 'error');
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}login.html`
    });
    if (error) showMessage(error.message, 'error');
    else showMessage('Am trimis un email pentru resetarea parolei.', 'success');
  });
}
