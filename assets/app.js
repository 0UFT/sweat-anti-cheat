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

// Site-wide maintenance gate. The state is read from Supabase on every page.
// A signed-in Owner can always reach the site and switch maintenance off.
// When maintenance is active, visitors can only open the dedicated admin login route.
async function applySiteMaintenanceGate() {
  try {
    const { supabase, supabaseConfigured } = await import('./supabase-client.js');
    if (!supabaseConfigured || !supabase) return;

    const { data: control, error: controlError } = await supabase
      .from('sweat_site_control')
      .select('maintenance_enabled,maintenance_message')
      .eq('id', 'global')
      .maybeSingle();

    if (controlError) {
      console.warn('Sweat maintenance status could not be loaded:', controlError.message);
      return; // Fail open for availability if Supabase cannot be reached.
    }
    if (!control?.maintenance_enabled) return;

    const fileName = window.location.pathname.split('/').pop()?.toLowerCase() || 'index.html';
    const maintenanceAdminLogin = fileName === 'login.html'
      && new URLSearchParams(window.location.search).get('maintenance-admin') === '1';
    if (maintenanceAdminLogin) return;

    const { data: sessionResult } = await supabase.auth.getSession();
    const userId = sessionResult?.session?.user?.id;
    if (userId) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle();
      if (!profileError && profile?.role === 'owner') return;
    }

    renderMaintenanceScreen(control.maintenance_message);
  } catch (error) {
    console.warn('Sweat maintenance gate failed:', error);
  }
}

function renderMaintenanceScreen(message) {
  if (document.querySelector('.sweat-maintenance-screen')) return;

  const style = document.createElement('style');
  style.textContent = `
    .sweat-maintenance-screen{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;overflow:auto;padding:28px 18px;background:radial-gradient(ellipse at 18% 12%,rgba(57,133,91,.22),transparent 38%),radial-gradient(ellipse at 85% 88%,rgba(39,112,101,.18),transparent 42%),#07130f;color:#f3f7f2;font-family:Inter,Segoe UI,Arial,sans-serif}
    .sweat-maintenance-card{width:min(590px,100%);padding:clamp(28px,6vw,52px);border:1px solid rgba(161,197,170,.2);border-radius:22px;background:linear-gradient(145deg,rgba(23,43,33,.98),rgba(12,26,21,.98));box-shadow:0 28px 90px rgba(0,0,0,.42),inset 0 1px rgba(255,255,255,.04);text-align:center}
    .sweat-maintenance-mark{width:54px;height:54px;margin:0 auto 22px;display:grid;place-items:center;border:1px solid rgba(153,205,157,.35);border-radius:16px;background:linear-gradient(145deg,#2c7147,#174432);font-size:23px;font-weight:800;box-shadow:0 10px 28px rgba(20,105,63,.22)}
    .sweat-maintenance-eyebrow{margin:0 0 14px;color:#9bc9a2;font-size:11px;font-weight:800;letter-spacing:2.5px;text-transform:uppercase}
    .sweat-maintenance-card h1{margin:0;color:#f5faf5;font-size:clamp(28px,5vw,39px);line-height:1.12;letter-spacing:-1.3px}
    .sweat-maintenance-copy{max-width:430px;margin:17px auto 0;color:#bacabe;font-size:15px;line-height:1.75;overflow-wrap:anywhere}
    .sweat-maintenance-divider{height:1px;margin:28px 0 20px;background:linear-gradient(90deg,transparent,rgba(174,209,178,.25),transparent)}
    .sweat-maintenance-foot{margin:0;color:#85988a;font-size:11px;letter-spacing:.5px}
    .sweat-maintenance-admin{display:inline-flex;margin-top:22px;color:#a8d7af;font-size:12px;font-weight:700;text-decoration:none}
    .sweat-maintenance-admin:hover{color:#e0f1e2;text-decoration:underline}
  `;
  document.head.append(style);

  const screen = document.createElement('main');
  screen.className = 'sweat-maintenance-screen';
  screen.setAttribute('role', 'alertdialog');
  screen.setAttribute('aria-modal', 'true');
  screen.setAttribute('aria-labelledby', 'sweat-maintenance-title');

  const card = document.createElement('section');
  card.className = 'sweat-maintenance-card';
  const mark = document.createElement('div');
  mark.className = 'sweat-maintenance-mark';
  mark.textContent = 'S';
  const eyebrow = document.createElement('p');
  eyebrow.className = 'sweat-maintenance-eyebrow';
  eyebrow.textContent = 'SWEAT STUDIOS · SYSTEM STATUS';
  const title = document.createElement('h1');
  title.id = 'sweat-maintenance-title';
  title.textContent = 'Revenim in curand.';
  const copy = document.createElement('p');
  copy.className = 'sweat-maintenance-copy';
  copy.textContent = message || 'Sweat Anti-Cheat este temporar in mentenanta. Revenim in curand.';
  const divider = document.createElement('div');
  divider.className = 'sweat-maintenance-divider';
  const foot = document.createElement('p');
  foot.className = 'sweat-maintenance-foot';
  foot.textContent = 'SWEAT ANTI-CHEAT · POWERED BY SWEAT STUDIOS';
  const adminLink = document.createElement('a');
  adminLink.className = 'sweat-maintenance-admin';
  adminLink.href = './login.html?maintenance-admin=1';
  adminLink.textContent = 'Acces administrator';
  card.append(mark, eyebrow, title, copy, divider, foot, adminLink);
  screen.append(card);
  document.body.append(screen);
  document.body.style.overflow = 'hidden';
}

void applySiteMaintenanceGate();
