import { supabase, supabaseConfigured } from './supabase-client.js';

const $ = (selector) => document.querySelector(selector);
const setText = (selector, value) => { const el = $(selector); if (el) el.textContent = value; };

async function boot() {
  if (!supabaseConfigured) {
    setText('[data-account-name]', 'Cont demo');
    setText('[data-account-email]', 'Supabase nu este configurat');
    setText('[data-account-plan]', 'NECONFIGURAT');
    setText('[data-pin-count]', '—');
    return;
  }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) { window.location.href = './login.html'; return; }
  setText('[data-account-email]', user.email || '');

  const { data: profile, error } = await supabase.from('profiles')
    .select('display_name, role, plan, plan_expires_at').eq('id', user.id).maybeSingle();
  if (error) console.error('Nu s-a putut citi profilul:', error.message);
  setText('[data-account-name]', profile?.display_name || user.user_metadata?.display_name || 'Jucator');
  setText('[data-account-role]', (profile?.role || 'user').toUpperCase());
  setText('[data-account-plan]', profile?.plan === 'sweat_plus' ? 'SWEAT AC+' : 'FREE');

  const [{ count: pinCount }, { data: reports }, { data: bonuses }] = await Promise.all([
    supabase.from('pins').select('*', { count: 'exact', head: true }).eq('owner_id', user.id),
    supabase.from('scan_reports').select('id, scan_status, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(5),
    supabase.from('bonuses').select('id, bonus_type, expires_at').eq('user_id', user.id).gt('expires_at', new Date().toISOString()).order('expires_at', { ascending: true })
  ]);
  setText('[data-pin-count]', String(pinCount ?? 0));
  setText('[data-report-count]', String(reports?.length ?? 0));
  const reportList = $('[data-report-list]');
  if (reportList) {
    reportList.innerHTML = '';
    if (!reports?.length) reportList.innerHTML = '<div class="empty-state">Nu ai inca rapoarte de scanare.</div>';
    else reports.forEach((report) => {
      const row = document.createElement('div'); row.className = 'data-row';
      const date = document.createElement('span');
      date.textContent = new Date(report.created_at).toLocaleString('ro-RO');
      const status = document.createElement('strong');
      status.textContent = String(report.scan_status).toUpperCase();
      row.append(date, status);
      reportList.append(row);
    });
  }
  const bonusList = $('[data-bonus-list]');
  if (bonusList) {
    bonusList.innerHTML = '';
    if (!bonuses?.length) bonusList.innerHTML = '<div class="empty-state">Nu ai bonusuri active momentan.</div>';
    else bonuses.forEach((bonus) => {
      const row = document.createElement('div'); row.className = 'data-row';
      const type = document.createElement('span');
      type.textContent = bonus.bonus_type === 'sweat_plus' ? 'Sweat AC+' : bonus.bonus_type;
      const expiry = document.createElement('strong');
      expiry.textContent = `PANA LA ${new Date(bonus.expires_at).toLocaleDateString('ro-RO')}`;
      row.append(type, expiry);
      bonusList.append(row);
    });
  }
}
boot().catch((error) => console.error(error));
