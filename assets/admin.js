import { supabase, supabaseConfigured } from './supabase-client.js';
const setText = (selector, value) => { const el = document.querySelector(selector); if (el) el.textContent = value; };

async function boot() {
  if (!supabaseConfigured) { setText('[data-admin-status]', 'Configureaza Supabase pentru a activa Control Center.'); return; }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) { window.location.href = './login.html'; return; }
  const { data: profile, error } = await supabase.from('profiles').select('display_name, role').eq('id', user.id).maybeSingle();
  if (error) throw error;
  if (!profile || !['owner', 'admin'].includes(profile.role)) {
    document.querySelector('[data-admin-locked]')?.removeAttribute('hidden');
    document.querySelector('[data-admin-content]')?.setAttribute('hidden', '');
    setText('[data-admin-status]', 'Contul tau nu are acces la Control Center.');
    return;
  }
  setText('[data-admin-name]', profile.display_name || user.email || 'Administrator');
  const [{ count: users }, { count: pins }, { count: reports }] = await Promise.all([
    supabase.from('profiles').select('*', { count: 'exact', head: true }),
    supabase.from('pins').select('*', { count: 'exact', head: true }),
    supabase.from('scan_reports').select('*', { count: 'exact', head: true })
  ]);
  setText('[data-admin-users]', String(users ?? 0));
  setText('[data-admin-pins]', String(pins ?? 0));
  setText('[data-admin-reports]', String(reports ?? 0));
  setText('[data-admin-status]', 'Sesiune verificata. Acces: ' + profile.role.toUpperCase());
  const { data: latestUsers } = await supabase.from('profiles').select('display_name, email, role, created_at').order('created_at', { ascending: false }).limit(8);
  const tbody = document.querySelector('[data-user-table]');
  if (tbody) {
    tbody.innerHTML = '';
    (latestUsers || []).forEach((item) => {
      const tr = document.createElement('tr');
      [item.display_name, item.email, String(item.role).toUpperCase(), new Date(item.created_at).toLocaleDateString('ro-RO')].forEach((value) => {
        const td = document.createElement('td'); td.textContent = value || '—'; tr.append(td);
      });
      tbody.append(tr);
    });
    if (!latestUsers?.length) tbody.innerHTML = '<tr><td colspan="4">Nu exista utilizatori de afisat.</td></tr>';
  }
}
boot().catch((error) => setText('[data-admin-status]', error.message || 'Eroare la incarcarea Control Center.'));
