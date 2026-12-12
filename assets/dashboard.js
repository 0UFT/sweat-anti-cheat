import { supabase, supabaseConfigured } from './supabase-client.js';

const $ = (selector) => document.querySelector(selector);
let currentUserId = null;
const setText = (selector, value) => { const el = $(selector); if (el) el.textContent = value; };
const formatDate = (value) => new Date(value).toLocaleString('ro-RO', { dateStyle: 'short', timeStyle: 'short' });

function showPinMessage(text, kind = '') {
  const el = $('[data-pin-message]');
  if (!el) return;
  el.textContent = text;
  el.className = `muted small ${kind}`;
}

function statusLabel(status) {
  const labels = { active: 'ACTIV', used: 'FOLOSIT', expired: 'EXPIRAT', revoked: 'REVOCAT' };
  return labels[status] || String(status).toUpperCase();
}

function renderPins(pins) {
  const list = $('[data-pin-list]');
  if (!list) return;
  list.replaceChildren();
  if (!pins?.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Nu ai generat inca niciun PIN.';
    list.append(empty);
    return;
  }
  pins.forEach((pin) => {
    const row = document.createElement('div');
    row.className = 'data-row';
    const left = document.createElement('span');
    left.textContent = `${pin.code_hint} · ${formatDate(pin.created_at)}`;
    const right = document.createElement('strong');
    right.className = `pin-status ${pin.status}`;
    right.textContent = statusLabel(pin.status);
    row.append(left, right);
    list.append(row);
  });
}

function displayQuota(quota) {
  const label = $('[data-pin-quota]');
  if (!label || !quota) return;
  const used = Number(quota.daily_used || 0);
  if (quota.plan_code === 'owner' || quota.daily_limit === null) {
    label.textContent = `OWNER · ${used} PIN-uri generate astazi / NELIMITAT`;
  } else {
    const plan = quota.plan_code === 'sweat_plus' ? 'SWEAT AC+' : 'FREE';
    label.textContent = `${plan} · ${used} / ${quota.daily_limit} PIN-uri astazi`;
  }
}

async function loadPins(userId) {
  const [{ count: pinCount, error: countError }, { data: pins, error: pinsError }] = await Promise.all([
    supabase.from('pins').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
    supabase.from('pins').select('id, code_hint, status, created_at').eq('owner_id', userId).order('created_at', { ascending: false }).limit(8)
  ]);
  if (countError) console.error('Nu s-a putut numara PIN-urile:', countError.message);
  if (pinsError) console.error('Nu s-au putut incarca PIN-urile:', pinsError.message);
  setText('[data-pin-count]', String(pinCount ?? 0));
  renderPins(pins || []);
}

async function loadQuota() {
  const { data, error } = await supabase.rpc('sweat_pin_quota');
  if (error) {
    setText('[data-pin-quota]', 'Limita nu este disponibila. Verifica instalarea PIN Manager.');
    console.error('Eroare la citirea limitei PIN:', error.message);
    return;
  }
  displayQuota(Array.isArray(data) ? data[0] : data);
}

async function generatePin() {
  const button = $('[data-generate-pin]');
  const resultBox = $('[data-pin-result]');
  const codeEl = $('[data-generated-pin]');
  if (!button) return;
  button.disabled = true;
  button.textContent = 'SE GENEREAZA...';
  showPinMessage('Se genereaza PIN-ul in siguranta...', '');
  if (resultBox) resultBox.hidden = true;
  try {
    const { data, error } = await supabase.rpc('sweat_generate_pin');
    if (error) {
      if (error.message?.includes('DAILY_PIN_LIMIT')) {
        throw new Error('Ai folosit deja toate PIN-urile disponibile pentru astazi. Limita se reseteaza la miezul noptii UTC.');
      }
      if (error.message?.includes('PIN_SECURITY_NOT_CONFIGURED')) {
        throw new Error('Configurarea securitatii PIN nu este completa. Contacteaza Owner.');
      }
      throw new Error(error.message || 'Nu s-a putut genera PIN-ul.');
    }
    const item = Array.isArray(data) ? data[0] : data;
    if (!item?.pin_code) throw new Error('Serverul nu a returnat PIN-ul. Incearca din nou.');
    if (codeEl) codeEl.textContent = item.pin_code;
    if (resultBox) resultBox.hidden = false;
    displayQuota({ plan_code: item.plan_code, daily_limit: item.daily_limit, daily_used: item.daily_used });
    showPinMessage('PIN generat. Copiaza-l si pastreaza-l; codul complet nu va mai fi afisat.', 'success');
    if (currentUserId) await loadPins(currentUserId);
  } catch (error) {
    showPinMessage(error.message || 'A aparut o eroare la generarea PIN-ului.', 'error');
    await loadQuota();
  } finally {
    button.disabled = false;
    button.textContent = 'GENEREAZA PIN';
  }
}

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
  currentUserId = user.id;
  setText('[data-account-email]', user.email || '');

  const { data: profile, error } = await supabase.from('profiles')
    .select('display_name, role, plan, plan_expires_at').eq('id', user.id).maybeSingle();
  if (error) console.error('Nu s-a putut citi profilul:', error.message);
  setText('[data-account-name]', profile?.display_name || user.user_metadata?.display_name || 'Jucator');
  setText('[data-account-role]', (profile?.role || 'user').toUpperCase());
  setText('[data-account-plan]', profile?.role === 'owner' ? 'OWNER' : profile?.plan === 'sweat_plus' ? 'SWEAT AC+' : 'FREE');

  const nowIso = new Date().toISOString();
  const [{ data: reports }, { data: bonuses }, { data: entitlements }] = await Promise.all([
    supabase.from('scan_reports').select('id, scan_status, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(5),
    supabase.from('bonuses').select('id, bonus_type, expires_at, starts_at, revoked_at').eq('user_id', user.id).lte('starts_at', nowIso).is('revoked_at', null).order('created_at', { ascending: false }),
    supabase.rpc('sweat_get_entitlements')
  ]);
  const activeBonuses = (bonuses || []).filter((bonus) => !bonus.expires_at || new Date(bonus.expires_at) > new Date());
  setText('[data-report-count]', String(reports?.length ?? 0));
  if (activeBonuses.some((bonus) => bonus.bonus_type === 'sweat_plus')) setText('[data-account-plan]', profile?.role === 'owner' ? 'OWNER' : 'SWEAT AC+');
  const entitlement = Array.isArray(entitlements?.data) ? entitlements.data[0] : entitlements?.data;
  if (entitlement?.file_scanner_access) setText('[data-account-plan]', profile?.role === 'owner' ? 'OWNER' : 'SWEAT AC+');

  const reportList = $('[data-report-list]');
  if (reportList) {
    reportList.replaceChildren();
    if (!reports?.length) {
      const empty = document.createElement('div'); empty.className = 'empty-state'; empty.textContent = 'Nu ai inca rapoarte de scanare.'; reportList.append(empty);
    } else reports.forEach((report) => {
      const row = document.createElement('div'); row.className = 'data-row';
      const date = document.createElement('span'); date.textContent = formatDate(report.created_at);
      const status = document.createElement('strong'); status.textContent = String(report.scan_status).toUpperCase();
      row.append(date, status); reportList.append(row);
    });
  }
  const bonusList = $('[data-bonus-list]');
  if (bonusList) {
    bonusList.replaceChildren();
    if (!activeBonuses.length) {
      const empty = document.createElement('div'); empty.className = 'empty-state'; empty.textContent = 'Nu ai bonusuri active momentan.'; bonusList.append(empty);
    } else activeBonuses.forEach((bonus) => {
      const row = document.createElement('div'); row.className = 'data-row';
      const names = { sweat_plus: 'SweatAC+', pin_boost: 'PIN Boost (+5/zi)', pin_unlimited: 'PIN-uri nelimitate', scanner_access: 'File Scanner', scanner_boost: 'Scanner Boost (+5/zi)', scan_unlimited: 'Scanari nelimitate/zi', beta_access: 'Acces Beta' };
      const type = document.createElement('span'); type.textContent = names[bonus.bonus_type] || bonus.bonus_type;
      const expiry = document.createElement('strong'); expiry.textContent = bonus.expires_at ? `PANA LA ${new Date(bonus.expires_at).toLocaleDateString('ro-RO')}` : 'PERMANENT';
      row.append(type, expiry); bonusList.append(row);
    });
  }

  await Promise.all([loadPins(user.id), loadQuota()]);
  $('[data-generate-pin]')?.addEventListener('click', generatePin);
  $('[data-copy-pin]')?.addEventListener('click', async () => {
    const code = $('[data-generated-pin]')?.textContent?.trim();
    if (!code || !/^\d{6}$/.test(code)) return;
    try {
      await navigator.clipboard.writeText(code);
      showPinMessage('PIN copiat in clipboard.', 'success');
    } catch {
      showPinMessage('Nu am putut copia automat. Selecteaza PIN-ul si copiaza-l manual.', 'error');
    }
  });
}

boot().catch((error) => console.error(error));
