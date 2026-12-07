const year = document.querySelector('[data-year]');
if (year) year.textContent = String(new Date().getFullYear());

const menuButton = document.querySelector('[data-mobile-toggle]');
const menu = document.querySelector('[data-mobile-nav]');
if (menuButton && menu) {
  menuButton.addEventListener('click', () => {
    const open = menu.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(open));
  });
  menu.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      menu.classList.remove('open');
      menuButton.setAttribute('aria-expanded', 'false');
    });
  });
}

document.querySelectorAll('[data-toggle-password]').forEach((button) => {
  button.addEventListener('click', () => {
    const input = document.getElementById(button.dataset.togglePassword);
    if (!input) return;
    const visible = input.type === 'text';
    input.type = visible ? 'password' : 'text';
    button.textContent = visible ? 'ARATA' : 'ASCUNDE';
  });
});

document.querySelectorAll('[data-logout]').forEach((button) => {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const { supabase } = await import('./supabase-client.js');
      if (supabase) await supabase.auth.signOut();
    } catch (error) {
      console.error('Eroare la deconectare:', error);
    }
    window.location.href = './login.html';
  });
});
