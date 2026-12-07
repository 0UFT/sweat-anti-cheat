import { supabase, isSupabaseConfigured } from './supabase-client.js';

const form = document.querySelector('[data-auth-form]');
const message = document.querySelector('[data-message]');

function showMessage(text, kind = '') {
  if (!message) return;
  message.hidden = false;
  message.className = `form-message ${kind}`.trim();
  message.textContent = text;
}

if (form) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!isSupabaseConfigured || !supabase) {
      showMessage('Conexiunea Supabase nu este configurata. Completeaza assets/supabase-config.js si reincarca pagina.', 'error');
      return;
    }

    const data = new FormData(form);
    const mode = form.dataset.mode;
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    const submit = form.querySelector('button[type="submit"]');

    if (!email || !password) {
      showMessage('Completeaza adresa de email si parola.', 'error');
      return;
    }

    let displayName = '';
    if (mode === 'signup') {
      displayName = String(data.get('display_name') || '').trim();
      const confirmation = String(data.get('password_confirm') || '');
      if (displayName.length < 2) return showMessage('Numele afisat trebuie sa aiba cel putin 2 caractere.', 'error');
      if (password.length < 8) return showMessage('Parola trebuie sa aiba cel putin 8 caractere.', 'error');
      if (password !== confirmation) return showMessage('Parolele nu se potrivesc.', 'error');
      if (!data.get('accept_terms')) return showMessage('Trebuie sa accepti regulile platformei pentru a continua.', 'error');
    }

    const originalText = submit?.innerHTML;
    if (submit) {
      submit.disabled = true;
      submit.querySelector('span').textContent = 'Se proceseaza...';
    }

    try {
      if (mode === 'signup') {
        const { data: result, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName },
            emailRedirectTo: `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}dashboard.html`
          }
        });
        if (error) throw error;

        if (result.session) {
          showMessage('Cont creat. Se deschide panoul tau...', 'success');
          window.setTimeout(() => { window.location.href = './dashboard.html'; }, 800);
        } else {
          showMessage('Cont creat. Verifica emailul pentru linkul de confirmare, apoi conecteaza-te.', 'success');
          form.reset();
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        showMessage('Conectare reusita. Se deschide panoul...', 'success');
        window.setTimeout(() => { window.location.href = './dashboard.html'; }, 650);
      }
    } catch (error) {
      showMessage(error?.message || 'A aparut o eroare. Incearca din nou.', 'error');
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.innerHTML = originalText || '<span>Continua</span><b aria-hidden="true">&#8594;</b>';
      }
    }
  });
}

const resetButton = document.querySelector('[data-reset-password]');
if (resetButton) {
  resetButton.addEventListener('click', async () => {
    if (!isSupabaseConfigured || !supabase) {
      showMessage('Configureaza mai intai conexiunea Supabase.', 'error');
      return;
    }
    const email = String(document.getElementById('email')?.value || '').trim().toLowerCase();
    if (!email) {
      showMessage('Scrie emailul in campul de mai sus, apoi apasa din nou.', 'error');
      return;
    }
    try {
      const redirectTo = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}login.html`;
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      showMessage('Am trimis un email cu pasii pentru resetarea parolei.', 'success');
    } catch (error) {
      showMessage(error?.message || 'Nu am putut trimite emailul de resetare.', 'error');
    }
  });
}
