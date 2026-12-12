const menuButton = document.querySelector('[data-menu-toggle]');
const nav = document.querySelector('[data-site-nav]');
if (menuButton && nav) {
  menuButton.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(open));
  });
}

const toast = document.querySelector('[data-toast]');
export function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(showToast.timeoutId);
  showToast.timeoutId = window.setTimeout(() => toast.classList.remove('show'), 3200);
}

document.querySelectorAll('[data-signout]').forEach((button) => {
  button.addEventListener('click', async () => {
    const { supabase } = await import('./supabase-client.js');
    if (supabase) await supabase.auth.signOut();
    window.location.href = './login.html';
  });
});
