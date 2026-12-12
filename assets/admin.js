import { supabase, supabaseConfigured } from './supabase-client.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
let currentRole = null;

const BONUS_NAMES = {
  sweat_plus: 'SweatAC+',
  pin_boost: 'PIN Boost (+5/zi)',
  pin_unlimited: 'PIN-uri nelimitate/zi',
  scanner_access: 'File Scanner',
  scanner_boost: 'Scanner Boost (+5/zi)',
  scan_unlimited: 'Scanari nelimitate/zi',
  beta_access: 'Acces Beta'
};

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = value == null ? '' : String(value);
}

function showNotice(selector, message, tone = 'warn') {
  const element = $(selector);
  if (!element) return;
  element.hidden = false;
  element.className = `notice notice-${tone}`;
  element.textContent = message;
}

function hideNotice(selector) {
  const element = $(selector);
  if (element) element.hidden = true;
}

function setStatus(message, state = 'wait') {
  setText('[data-admin-status]', message);
  const tag = $('[data-access-tag]');
  if (!tag) return;
  tag.textContent = state === 'ok' ? 'ACCES CONFIRMAT' : state === 'error' ? 'EROARE' : state === 'off' ? 'FARA ACCES' : 'SE VERIFICA';
  tag.className = `tag ${state === 'ok' ? 'tag-owner' : state === 'error' || state === 'off' ? 'tag-off' : 'tag-wait'}`;
}

function showBootError(message, detail = '') {
  setStatus(message, 'error');
  const text = detail ? `${message} Detalii: ${detail}` : message;
  showNotice('[data-admin-error]', text, 'error');
  const content = $('[data-admin-content]');
  if (content) content.hidden = true;
}

function formatDate(value) {
  if (!value) return 'Permanent';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ro-RO');
}

function isBonusActive(bonus) {
  const startsAt = bonus.starts_at ? new Date(bonus.starts_at) : new Date(0);
  const expiresAt = bonus.expires_at ? new Date(bonus.expires_at) : null;
  return !bonus.revoked_at && startsAt <= new Date() && (!expiresAt || expiresAt > new Date());
}

function addCell(row, value, className = '') {
  const cell = document.createElement('td');
  cell.textContent = value == null || value === '' ? '—' : String(value);
  if (className) cell.className = className;
  row.append(cell);
  return cell;
}

function showTableMessage(selector, message, columns) {
  const body = $(selector);
  if (!body) return;
  body.replaceChildren();
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.colSpan = columns;
  cell.textContent = message;
  row.append(cell);
  body.append(row);
}

function toggleDuration() {
  const permanent = Boolean($('[data-permanent]')?.checked);
  const row = $('[data-duration-row]');
  const amount = $('[name="duration_amount"]');
  const unit = $('[name="duration_unit"]');
  if (row) row.hidden = permanent;
  if (amount) {
    amount.required = !permanent;
    amount.disabled = permanent;
  }
  if (unit) unit.disabled = permanent;
}

function friendlyDatabaseError(error, operation) {
  const message = String(error?.message || error || 'Eroare necunoscuta');
  const lower = message.toLowerCase();
  if (lower.includes('does not exist') || lower.includes('could not find the table') || lower.includes('schema cache')) {
    return `Lipseste o parte din configurarea bazei de date pentru ${operation}. Verifica daca ai rulat fisierele SQL din folderul supabase, in ordinea indicata in README.`;
  }
  if (lower.includes('permission denied') || lower.includes('row-level security') || error?.code === '42501') {
    return `Supabase a blocat accesul pentru ${operation}. Verifica politicile RLS si rolul contului.`;
  }
  return message;
}

async function getCount(table, column = 'id') {
  try {
    const { count, error } = await supabase.from(table).select(column, { count: 'exact', head: true });
    if (error) return { value: '—', error };
    return { value: String(count ?? 0), error: null };
  } catch (error) {
    return { value: '—', error };
  }
}

async function loadStats() {
  const results = await Promise.all([
    getCount('profiles'),
    getCount('pins'),
    getCount('file_scans')
  ]);
  setText('[data-admin-users]', results[0].value);
  setText('[data-admin-pins]', results[1].value);
  setText('[data-admin-file-scans]', results[2].value);

  const missing = results.filter((result) => result.error);
  if (missing.length) {
    showNotice('[data-admin-warning]', 'Unele statistici nu sunt disponibile. Daca File Scanner sau migratia bonusurilor nu au fost configurate, este normal ca anumite valori sa apara ca —. Restul Control Center poate fi folosit.', 'warn');
  }
}

async function loadRecentUsers() {
  const selector = '[data-user-table]';
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('display_name,email,role,created_at')
      .order('created_at', { ascending: false })
      .limit(12);
    if (error) throw error;
    if (!data?.length) {
      showTableMessage(selector, 'Nu exista utilizatori de afisat.', 4);
      return;
    }

    const body = $(selector);
    body.replaceChildren();
    for (const profile of data) {
      const row = document.createElement('tr');
      addCell(row, profile.display_name || 'Jucator');
      addCell(row, profile.email || '—');
      addCell(row, String(profile.role || 'user').toUpperCase());
      addCell(row, formatDate(profile.created_at));
      body.append(row);
    }
  } catch (error) {
    showTableMessage(selector, friendlyDatabaseError(error, 'lista de utilizatori'), 4);
  }
}

async function revokeBonus(bonusId, button) {
  if (!window.confirm('Revoci acest bonus?')) return;
  button.disabled = true;
  try {
    const { error } = await supabase.rpc('sweat_revoke_bonus', { p_bonus_id: bonusId });
    if (error) throw error;
    showBonusMessage('Bonusul a fost revocat.', 'success');
    await loadBonusHistory();
  } catch (error) {
    showBonusMessage(friendlyDatabaseError(error, 'revocarea bonusului'), 'error');
    button.disabled = false;
  }
}

async function loadBonusHistory() {
  const selector = '[data-bonus-table]';
  try {
    const { data: bonuses, error } = await supabase
      .from('bonuses')
      .select('id,user_id,bonus_type,starts_at,expires_at,created_at,revoked_at,note')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;

    if (!bonuses?.length) {
      showTableMessage(selector, 'Nu au fost acordate bonusuri.', 5);
      return;
    }

    const userIds = [...new Set(bonuses.map((bonus) => bonus.user_id).filter(Boolean))];
    let profileMap = new Map();
    if (userIds.length) {
      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('id,email,display_name')
        .in('id', userIds);
      if (profileError) throw profileError;
      profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
    }

    const body = $(selector);
    body.replaceChildren();
    for (const bonus of bonuses) {
      const profile = profileMap.get(bonus.user_id);
      const row = document.createElement('tr');
      const userCell = document.createElement('td');
      const name = document.createElement('strong');
      name.textContent = profile?.display_name || 'Utilizator';
      const email = document.createElement('small');
      email.textContent = profile?.email || 'Email indisponibil';
      email.style.display = 'block';
      email.style.color = '#aebcac';
      userCell.append(name, email);
      row.append(userCell);
      addCell(row, BONUS_NAMES[bonus.bonus_type] || bonus.bonus_type || 'Bonus');
      addCell(row, formatDate(bonus.expires_at));

      const active = isBonusActive(bonus);
      const statusCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `status-pill${bonus.revoked_at ? ' revoked' : active ? '' : ' off'}`;
      badge.textContent = bonus.revoked_at ? 'REVOCAT' : active ? 'ACTIV' : 'EXPIRAT';
      statusCell.append(badge);
      row.append(statusCell);

      const actionCell = document.createElement('td');
      if (currentRole === 'owner' && active) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'revoke-button';
        button.textContent = 'REVOCA';
        button.addEventListener('click', () => revokeBonus(bonus.id, button));
        actionCell.append(button);
      } else {
        actionCell.textContent = '—';
      }
      row.append(actionCell);
      body.append(row);
    }
  } catch (error) {
    showTableMessage(selector, friendlyDatabaseError(error, 'istoricul bonusurilor'), 5);
    const message = String(error?.message || '').toLowerCase();
    if (message.includes('does not exist') || message.includes('schema cache') || message.includes('could not find the table')) {
      showNotice('[data-admin-warning]', 'Control Center s-a incarcat, dar istoricul si acordarea bonusurilor au nevoie de migrarea supabase/bonuses-and-file-scanner.sql. Ruleaz-o o singura data in Supabase SQL Editor daca nu ai facut deja acest lucru.', 'warn');
    }
  }
}

function showBonusMessage(message, tone = '') {
  const element = $('[data-bonus-message]');
  if (!element) return;
  element.textContent = message;
  element.className = `form-message${tone ? ` ${tone}` : ''}`;
}

async function grantBonus(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $('[data-grant-bonus]');
  const formData = new FormData(form);
  const permanent = formData.get('permanent') === 'on';
  const amount = permanent ? null : Number(formData.get('duration_amount'));
  if (!permanent && (!Number.isInteger(amount) || amount < 1)) {
    showBonusMessage('Introdu o durata valida, mai mare decat zero.', 'error');
    return;
  }

  button.disabled = true;
  button.textContent = 'SE ACORDA...';
  showBonusMessage('Se verifica utilizatorul si se acorda bonusul...');

  try {
    const { data, error } = await supabase.rpc('sweat_grant_bonus', {
      p_email: String(formData.get('email') || '').trim().toLowerCase(),
      p_bonus_type: String(formData.get('bonus_type') || ''),
      p_permanent: permanent,
      p_duration_amount: amount,
      p_duration_unit: permanent ? null : String(formData.get('duration_unit') || ''),
      p_note: String(formData.get('note') || '').trim() || null
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    showBonusMessage(result?.expires_at ? `Bonus acordat pana la ${formatDate(result.expires_at)}.` : 'Bonus permanent acordat cu succes.', 'success');
    form.reset();
    toggleDuration();
    await loadBonusHistory();
  } catch (error) {
    const raw = String(error?.message || 'Eroare la acordarea bonusului.');
    let message = friendlyDatabaseError(error, 'acordarea bonusului');
    if (raw.includes('OWNER_REQUIRED')) message = 'Doar contul Owner poate acorda bonusuri.';
    else if (raw.includes('USER_NOT_FOUND')) message = 'Nu exista un cont cu aceasta adresa de email.';
    else if (raw.includes('BONUS_TYPE_INVALID')) message = 'Tipul de bonus selectat nu este valid.';
    showBonusMessage(message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'ACORDA BONUS';
  }
}

async function handleSignOut() {
  const button = $('[data-signout]');
  if (button) button.disabled = true;
  try {
    if (supabase) await supabase.auth.signOut();
  } finally {
    window.location.href = './login.html';
  }
}

async function boot() {
  hideNotice('[data-admin-error]');
  hideNotice('[data-admin-warning]');

  if (!supabaseConfigured || !supabase) {
    showBootError('Conexiunea Supabase nu este configurata.', 'Verifica assets/supabase-config.js si assets/supabase-client.js.');
    return;
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    showBootError('Nu s-a putut verifica sesiunea.', friendlyDatabaseError(sessionError, 'autentificare'));
    return;
  }
  if (!sessionData?.session) {
    setStatus('Nu esti conectat. Conecteaza-te cu un cont Owner sau Admin.', 'off');
    $('[data-admin-locked]')?.removeAttribute('hidden');
    return;
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData?.user) {
    showBootError('Sesiunea nu mai este valida. Iesi din cont si conecteaza-te din nou.', userError?.message || 'Utilizator indisponibil.');
    return;
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('display_name,role,email')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (profileError) {
    showBootError('Nu s-a putut citi profilul din baza de date.', friendlyDatabaseError(profileError, 'verificarea rolului'));
    return;
  }
  if (!profile || !['owner', 'admin'].includes(profile.role)) {
    setStatus('Contul conectat nu are acces la Control Center.', 'off');
    $('[data-admin-locked]')?.removeAttribute('hidden');
    return;
  }

  currentRole = profile.role;
  setStatus(`Sesiune verificata. Rol: ${currentRole.toUpperCase()}.`, 'ok');
  setText('[data-admin-name]', profile.display_name || profile.email || userData.user.email || 'Administrator');
  const content = $('[data-admin-content]');
  if (content) content.hidden = false;

  const signOutButton = $('[data-signout]');
  if (signOutButton) signOutButton.addEventListener('click', handleSignOut);
  $('[data-permanent]')?.addEventListener('change', toggleDuration);
  $('[data-bonus-form]')?.addEventListener('submit', grantBonus);
  toggleDuration();

  if (currentRole === 'owner') {
    $('[data-owner-tools]')?.removeAttribute('hidden');
    $('[data-owner-badge]')?.classList.add('tag-owner');
  } else {
    $('[data-owner-only-message]')?.removeAttribute('hidden');
  }

  // Fiecare zona se incarca separat; o tabela lipsa nu mai blocheaza tot Control Center.
  await Promise.allSettled([loadStats(), loadRecentUsers(), loadBonusHistory()]);
}

boot().catch((error) => {
  showBootError('Control Center nu a putut termina incarcarea.', error?.message || String(error));
});
