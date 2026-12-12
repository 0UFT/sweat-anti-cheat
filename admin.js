import { supabase, supabaseConfigured } from './supabase-client.js';
const $ = (selector) => document.querySelector(selector);
const setText = (selector, value) => { const el = $(selector); if (el) el.textContent = value; };
const bonusNames = {
  sweat_plus: 'SweatAC+', pin_boost: 'PIN Boost (+5/zi)', pin_unlimited: 'PIN-uri nelimitate',
  scanner_access: 'File Scanner', scanner_boost: 'Scanner Boost (+5/zi)',
  scan_unlimited: 'Scanari nelimitate/zi', beta_access: 'Acces Beta'
};
const fmtDate = (value) => value ? new Date(value).toLocaleString('ro-RO') : 'Permanent';
let isOwner = false;

function showBonusMessage(message, kind = '') {
  const el = $('[data-bonus-message]');
  if (!el) return;
  el.textContent = message;
  el.className = `muted small ${kind}`;
}

function toggleDuration() {
  const permanent = $('[data-permanent]')?.checked;
  const row = $('[data-duration-row]');
  if (row) row.hidden = Boolean(permanent);
  const amount = $('[name="duration_amount"]');
  const unit = $('[name="duration_unit"]');
  if (amount) amount.required = !permanent;
  if (amount) amount.disabled = Boolean(permanent);
  if (unit) unit.disabled = Boolean(permanent);
}

async function loadBonusHistory() {
  const tbody = $('[data-bonus-table]');
  if (!tbody) return;
  tbody.replaceChildren();
  const { data: bonuses, error } = await supabase.from('bonuses')
    .select('id,user_id,bonus_type,starts_at,expires_at,created_at,revoked_at,note')
    .order('created_at', { ascending: false }).limit(40);
  if (error) throw error;
  if (!bonuses?.length) {
    const tr = document.createElement('tr'); const td = document.createElement('td');
    td.colSpan = 5; td.textContent = 'Nu au fost acordate bonusuri.'; tr.append(td); tbody.append(tr); return;
  }
  const ids = [...new Set(bonuses.map((b) => b.user_id).filter(Boolean))];
  const { data: profiles } = ids.length ? await supabase.from('profiles').select('id,email,display_name').in('id', ids) : { data: [] };
  const profileMap = new Map((profiles || []).map((p) => [p.id, p]));
  for (const bonus of bonuses) {
    const profile = profileMap.get(bonus.user_id);
    const tr = document.createElement('tr');
    const values = [profile?.display_name || 'Utilizator', profile?.email || '—', bonusNames[bonus.bonus_type] || bonus.bonus_type, fmtDate(bonus.expires_at)];
    // table has 5 columns: user email is combined in first column for a compact layout
    const userCell = document.createElement('td');
    const userStrong = document.createElement('strong'); userStrong.textContent = values[0];
    const userSmall = document.createElement('small'); userSmall.textContent = values[1]; userSmall.style.display = 'block'; userSmall.style.color = '#a9b5c2';
    userCell.append(userStrong, userSmall); tr.append(userCell);
    for (const value of [values[2], values[3]]) { const td = document.createElement('td'); td.textContent = value; tr.append(td); }
    const statusCell = document.createElement('td');
    const status = document.createElement('span'); status.className = 'pin-status';
    const active = !bonus.revoked_at && (!bonus.expires_at || new Date(bonus.expires_at) > new Date()) && new Date(bonus.starts_at) <= new Date();
    status.textContent = bonus.revoked_at ? 'REVOCAT' : active ? 'ACTIV' : 'EXPIRAT';
    status.classList.toggle('used', !active); statusCell.append(status); tr.append(statusCell);
    const actionCell = document.createElement('td');
    if (isOwner && active) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'btn btn-red btn-small'; button.textContent = 'REVOCA';
      button.addEventListener('click', async () => {
        if (!window.confirm('Revoci acest bonus?')) return;
        button.disabled = true;
        const { error: revokeError } = await supabase.rpc('sweat_revoke_bonus', { p_bonus_id: bonus.id });
        if (revokeError) { showBonusMessage(revokeError.message || 'Nu s-a putut revoca bonusul.', 'error'); button.disabled = false; return; }
        showBonusMessage('Bonus revocat.', 'success'); await loadBonusHistory();
      });
      actionCell.append(button);
    } else actionCell.textContent = '—';
    tr.append(actionCell); tbody.append(tr);
  }
}

async function grantBonus(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const button = $('[data-grant-bonus]');
  const permanent = data.get('permanent') === 'on';
  const args = {
    p_email: String(data.get('email') || '').trim().toLowerCase(),
    p_bonus_type: String(data.get('bonus_type') || ''),
    p_permanent: permanent,
    p_duration_amount: permanent ? null : Number(data.get('duration_amount')),
    p_duration_unit: permanent ? null : String(data.get('duration_unit') || ''),
    p_note: String(data.get('note') || '').trim() || null
  };
  if (!args.p_email) return showBonusMessage('Introdu emailul utilizatorului.', 'error');
  if (!permanent && (!Number.isInteger(args.p_duration_amount) || args.p_duration_amount < 1)) return showBonusMessage('Durata trebuie sa fie un numar pozitiv.', 'error');
  button.disabled = true; button.textContent = 'SE ACORDA...';
  showBonusMessage('Se verifica utilizatorul si se acorda bonusul...');
  try {
    const { data: result, error } = await supabase.rpc('sweat_grant_bonus', args);
    if (error) throw error;
    const item = Array.isArray(result) ? result[0] : result;
    const expiry = item?.expires_at ? ` pana la ${fmtDate(item.expires_at)}` : ' permanent';
    showBonusMessage(`Bonus acordat cu succes${expiry}.`, 'success');
    form.reset(); toggleDuration(); await loadBonusHistory();
  } catch (error) {
    const message = error.message || 'Nu s-a putut acorda bonusul.';
    showBonusMessage(message.includes('OWNER_REQUIRED') ? 'Doar Owner poate acorda bonusuri.' : message, 'error');
  } finally {
    button.disabled = false; button.textContent = 'ACORDA BONUS';
  }
}

async function boot() {
  if (!supabaseConfigured) { setText('[data-admin-status]', 'Configureaza Supabase pentru a activa Control Center.'); return; }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) { window.location.href = './login.html'; return; }
  const { data: profile, error } = await supabase.from('profiles').select('display_name, role').eq('id', user.id).maybeSingle();
  if (error) throw error;
  if (!profile || !['owner', 'admin'].includes(profile.role)) {
    $('[data-admin-locked]')?.removeAttribute('hidden'); $('[data-admin-content]')?.setAttribute('hidden', '');
    setText('[data-admin-status]', 'Contul tau nu are acces la Control Center.'); return;
  }
  isOwner = profile.role === 'owner';
  setText('[data-admin-name]', profile.display_name || user.email || 'Administrator');
  setText('[data-admin-status]', `Sesiune verificata. Acces: ${profile.role.toUpperCase()}`);
  const [{ count: users }, { count: pins }, { count: reports }, { count: fileScans }] = await Promise.all([
    supabase.from('profiles').select('*', { count: 'exact', head: true }),
    supabase.from('pins').select('id', { count: 'exact', head: true }),
    supabase.from('scan_reports').select('*', { count: 'exact', head: true }),
    supabase.from('file_scans').select('id', { count: 'exact', head: true })
  ]);
  setText('[data-admin-users]', String(users ?? 0)); setText('[data-admin-pins]', String(pins ?? 0)); setText('[data-admin-file-scans]', String(fileScans ?? 0));
  const { data: latestUsers } = await supabase.from('profiles').select('display_name, email, role, created_at').order('created_at', { ascending: false }).limit(8);
  const tbody = $('[data-user-table]');
  if (tbody) {
    tbody.replaceChildren();
    (latestUsers || []).forEach((item) => {
      const tr = document.createElement('tr');
      [item.display_name, item.email, String(item.role).toUpperCase(), new Date(item.created_at).toLocaleDateString('ro-RO')].forEach((value) => { const td = document.createElement('td'); td.textContent = value || '—'; tr.append(td); });
      tbody.append(tr);
    });
    if (!latestUsers?.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 4; td.textContent = 'Nu exista utilizatori de afisat.'; tr.append(td); tbody.append(tr); }
  }
  if (isOwner) { $('[data-owner-tools]')?.removeAttribute('hidden'); $('[data-owner-badge]')?.classList.add('owner-badge'); }
  else $('[data-owner-only-message]')?.removeAttribute('hidden');
  $('[data-bonus-form]')?.addEventListener('submit', grantBonus);
  $('[data-permanent]')?.addEventListener('change', toggleDuration); toggleDuration();
  await loadBonusHistory();
}
boot().catch((error) => setText('[data-admin-status]', error.message || 'Eroare la incarcarea Control Center.'));
