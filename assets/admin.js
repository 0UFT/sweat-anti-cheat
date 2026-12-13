import { supabase, supabaseConfigured } from './supabase-client.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
let currentRole = null;
const ADMIN_PAGE_SIZE = 20;
let adminPins = [];
let adminPinOffset = 0;
let adminPinTotal = 0;
let adminPinsLoading = false;
let selectedAdminPin = null;
let adminPinReports = [];
let adminPinReportOffset = 0;
let adminPinReportTotal = 0;
let adminPinReportsLoading = false;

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

function reportStatusText(status) {
  const map = { pending: 'IN ASTEPTARE', completed: 'FINALIZAT', failed: 'ESUAT' };
  return map[String(status || '').toLowerCase()] || String(status || 'NECUNOSCUT').toUpperCase();
}

function adminPinStatusText(status) {
  const map = { active: 'ACTIV', used: 'FOLOSIT', expired: 'EXPIRAT', revoked: 'REVOCAT' };
  return map[String(status || '').toLowerCase()] || String(status || 'NECUNOSCUT').toUpperCase();
}

function safeReportSummary(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { const parsed = JSON.parse(value); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; }
    catch { return {}; }
  }
  return {};
}

function reportVerdictLabel(value) {
  const labels = {
    no_known_indicators: 'Nu au fost gasiti indicatori cunoscuti',
    needs_review: 'Necesita verificare',
    inconclusive: 'Rezultat neconcludent',
    no_candidate_files_found: 'Nu au fost gasite fisiere candidate',
    clean: 'Nu au fost raportate detectii',
    suspicious: 'Elemente suspecte',
    malicious: 'Amenintari raportate'
  };
  return labels[value] || value || 'Fara verdict';
}

function adminStatusTone(value) {
  const status = String(value || '').toLowerCase();
  if (['completed','verified','active','clean','no_known_indicators'].includes(status)) return 'good';
  if (['pending','warning','unknown','inconclusive','needs_review','suspicious'].includes(status)) return 'warn';
  if (['failed','revoked','expired','malicious'].includes(status)) return 'off';
  return '';
}

function adminNode(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = String(text);
  return element;
}

function renderAdminPins() {
  const body = $('[data-admin-pin-table]');
  if (!body) return;
  body.replaceChildren();
  if (!adminPins.length) {
    const row = document.createElement('tr'); const cell = document.createElement('td');
    cell.colSpan = 5; cell.textContent = 'Nu exista PIN-uri inregistrate.'; row.append(cell); body.append(row);
  } else {
    for (const pin of adminPins) {
      const row = document.createElement('tr');
      const userCell = document.createElement('td');
      const name = adminNode('strong', '', pin._displayName || 'Utilizator');
      const email = adminNode('small', '', pin._email || 'Email indisponibil');
      email.style.display = 'block'; email.style.color = '#aebcac';
      userCell.append(name, email); row.append(userCell);
      addCell(row, pin.code_hint || '******');
      const statusCell = document.createElement('td');
      const badge = adminNode('span', `status-pill${pin.status === 'used' || pin.status === 'active' ? '' : ' off'}`, adminPinStatusText(pin.status));
      statusCell.append(badge); row.append(statusCell);
      addCell(row, formatDate(pin.created_at));
      const actionCell = document.createElement('td');
      const button = adminNode('button', 'button button-quiet button-small', 'DETALII');
      button.type = 'button'; button.dataset.adminPinId = pin.id;
      actionCell.append(button); row.append(actionCell);
      body.append(row);
    }
  }
  setText('[data-admin-pin-total]', `${adminPinTotal} PIN-URI`);
  const more = $('[data-admin-pin-load-more]');
  if (more) more.hidden = adminPins.length >= adminPinTotal || adminPinTotal === 0;
}

async function loadAdminPins({ reset = false } = {}) {
  if (adminPinsLoading) return;
  if (reset) { adminPinOffset = 0; adminPins = []; }
  adminPinsLoading = true;
  const more = $('[data-admin-pin-load-more]');
  if (more) { more.disabled = true; more.textContent = 'SE INCARCA...'; }
  try {
    const from = adminPinOffset;
    const to = from + ADMIN_PAGE_SIZE - 1;
    const { data, count, error } = await supabase.from('pins')
      .select('id,owner_id,code_hint,status,created_at,expires_at,used_at,redeemed_by', { count: 'exact' })
      .order('created_at', { ascending: false }).range(from, to);
    if (error) throw error;
    const pins = data || [];
    const userIds = [...new Set(pins.map((pin) => pin.owner_id).filter(Boolean))];
    const { data: profiles, error: profileError } = userIds.length
      ? await supabase.from('profiles').select('id,email,display_name').in('id', userIds)
      : { data: [], error: null };
    if (profileError) throw profileError;
    const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
    pins.forEach((pin) => {
      const profile = profileMap.get(pin.owner_id);
      pin._displayName = profile?.display_name || 'Utilizator';
      pin._email = profile?.email || 'Email indisponibil';
    });
    adminPinTotal = Number(count ?? adminPinTotal ?? pins.length);
    adminPins = reset ? pins : [...adminPins, ...pins];
    adminPinOffset = adminPins.length;
    renderAdminPins();
  } catch (error) {
    showTableMessage('[data-admin-pin-table]', friendlyDatabaseError(error, 'istoricul PIN-urilor'), 5);
    showNotice('[data-admin-warning]', friendlyDatabaseError(error, 'incarcarea PIN-urilor'), 'warn');
  } finally {
    adminPinsLoading = false;
    if (more) { more.disabled = false; more.textContent = 'INCARCA MAI MULTE PIN-URI'; }
  }
}

function showAdminPinDetails(pin) {
  selectedAdminPin = pin;
  adminPinReports = [];
  adminPinReportOffset = 0;
  adminPinReportTotal = 0;
  const panel = $('[data-admin-pin-detail]');
  if (panel) panel.hidden = false;
  setText('[data-admin-pin-code]', pin.code_hint || '******');
  setText('[data-admin-pin-user]', `${pin._displayName || 'Utilizator'} · ${pin._email || 'Email indisponibil'}`);
  setText('[data-admin-pin-status]', adminPinStatusText(pin.status));
  setText('[data-admin-pin-created]', formatDate(pin.created_at));
  setText('[data-admin-pin-used]', pin.used_at ? formatDate(pin.used_at) : 'Nu a fost folosit');
  setText('[data-admin-pin-expires]', pin.expires_at ? formatDate(pin.expires_at) : 'Fara expirare');
  const list = $('[data-admin-pin-reports]');
  if (list) { list.replaceChildren(adminNode('div','empty-state','Se incarca rapoartele PIN-ului...')); }
  panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  loadAdminPinReports(pin.id, true).catch((error) => {
    const target = $('[data-admin-pin-reports]');
    if (target) { target.replaceChildren(adminNode('div','notice notice-error',friendlyDatabaseError(error,'incarcarea rapoartelor PIN-ului'))); }
  });
}

async function loadAdminPinReports(pinId, reset = false) {
  if (adminPinReportsLoading) return;
  if (reset) { adminPinReportOffset = 0; adminPinReports = []; }
  adminPinReportsLoading = true;
  const more = $('[data-admin-pin-report-load-more]');
  if (more) { more.disabled = true; more.textContent = 'SE INCARCA...'; }
  try {
    const from = adminPinReportOffset;
    const to = from + ADMIN_PAGE_SIZE - 1;
    const { data, count, error } = await supabase.from('scan_reports')
      .select('id,pin_id,scan_status,created_at,completed_at,app_version', { count: 'exact' })
      .eq('pin_id', pinId).order('created_at', { ascending: false }).range(from, to);
    if (error) throw error;
    if (selectedAdminPin?.id !== pinId) return;
    const rows = data || [];
    adminPinReportTotal = Number(count ?? adminPinReportTotal ?? rows.length);
    adminPinReports = reset ? rows : [...adminPinReports, ...rows];
    adminPinReportOffset = adminPinReports.length;
    const list = $('[data-admin-pin-reports]');
    if (list) {
      list.replaceChildren();
      if (!adminPinReports.length) list.append(adminNode('div','empty-state','Nu exista rapoarte asociate acestui PIN.'));
      for (const report of adminPinReports) {
        const button = adminNode('button','admin-report-row');
        button.type = 'button'; button.dataset.adminReportId = report.id;
        const left = adminNode('span','admin-report-row-main');
        left.append(adminNode('strong','',`Raport ${String(report.id).slice(0,8).toUpperCase()}`));
        left.append(adminNode('small','',`Pornit: ${formatDate(report.created_at)} · Finalizat: ${formatDate(report.completed_at)}`));
        const right = adminNode('span','admin-report-row-status');
        right.append(adminNode('span',`status-pill${adminStatusTone(report.scan_status) === 'off' ? ' off' : ''}`,reportStatusText(report.scan_status)));
        right.append(adminNode('small','',report.app_version ? `SweatAC ${report.app_version}` : 'SweatAC Desktop'));
        button.append(left,right); list.append(button);
      }
    }
    setText('[data-admin-pin-report-total]', `${adminPinReportTotal} RAPOARTE`);
    if (more) more.hidden = adminPinReports.length >= adminPinReportTotal || adminPinReportTotal === 0;
  } finally {
    adminPinReportsLoading = false;
    if (more) { more.disabled = false; more.textContent = 'INCARCA MAI MULTE RAPOARTE'; }
  }
}

async function openAdminReport(reportId) {
  const modal = $('[data-admin-report-modal]');
  const body = $('[data-admin-report-body]');
  if (!modal || !body) return;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  body.replaceChildren(adminNode('div','empty-state','Se incarca raportul...'));
  setText('[data-admin-report-title]', `Raport ${String(reportId).slice(0,8).toUpperCase()}`);
  try {
    const { data: report, error } = await supabase.from('scan_reports')
      .select('id,user_id,pin_id,scan_status,summary,created_at,completed_at,app_version')
      .eq('id', reportId).maybeSingle();
    if (error) throw error;
    if (!report) throw new Error('Raportul nu exista.');
    renderAdminReport(report);
  } catch (error) {
    body.replaceChildren(adminNode('div','notice notice-error',friendlyDatabaseError(error,'deschiderea raportului')));
  }
}

function renderAdminReport(report) {
  const body = $('[data-admin-report-body]');
  if (!body) return;
  body.replaceChildren();
  const summary = safeReportSummary(report.summary);
  const verdict = reportVerdictLabel(summary.verdict);
  const header = adminNode('section','admin-report-summary');
  header.append(adminNode('span','tag',reportStatusText(report.scan_status)));
  header.append(adminNode('h3','',verdict));
  header.append(adminNode('p','',`Pornit: ${formatDate(report.created_at)} · Finalizat: ${formatDate(report.completed_at)} · Versiune: ${report.app_version || summary.scan_version || '—'}`));
  if (summary.scope_summary) header.append(adminNode('p','',summary.scope_summary));
  body.append(header);

  const metrics = adminNode('div','admin-report-metrics');
  const metricValues = [
    ['Fisiere analizate', summary.files_scanned], ['Fisiere candidate', summary.candidate_files],
    ['Locatii', summary.roots_scanned], ['Durata', summary.duration_seconds == null ? null : `${summary.duration_seconds} sec`],
    ['Date analizate', summary.bytes_scanned == null ? null : `${(Number(summary.bytes_scanned)/1024/1024).toFixed(2)} MB`],
    ['Avertismente', summary.warning_count], ['Necunoscute', summary.unknown_count],
    ['Identificate', summary.identified_count], ['Verificate', summary.verified_count]
  ];
  for (const [label,value] of metricValues) {
    if (value !== undefined && value !== null) {
      const item = adminNode('div','admin-report-metric');
      item.append(adminNode('small','',label),adminNode('strong','',value)); metrics.append(item);
    }
  }
  if (metrics.childElementCount) body.append(metrics);
  if (summary.limit_reached) body.append(adminNode('div','notice notice-warn','A fost atinsa limita de fisiere a versiunii scanate. Raportul poate fi incomplet.'));

  const findings = Array.isArray(summary.findings) ? summary.findings : [];
  body.append(adminNode('h3','admin-report-findings-title',`FISIERE SI INDICII (${findings.length})`));
  if (!findings.length) body.append(adminNode('div','empty-state','Raportul nu contine elemente candidate listate.'));
  findings.forEach((finding,index) => {
    const card = adminNode('article','admin-finding');
    const heading = adminNode('div','admin-finding-heading');
    heading.append(adminNode('strong','',`${index+1}. ${finding.file_name || 'Fisier fara nume'}`));
    heading.append(adminNode('span',`status-pill${adminStatusTone(finding.status)==='off'?' off':''}`,String(finding.status || 'unknown').toUpperCase()));
    card.append(heading);
    const fields = [
      ['Locatie relativa',finding.relative_path],['Tip fisier',finding.file_type],['Dimensiune',finding.size_bytes ? `${finding.size_bytes} bytes` : null],
      ['SHA-256',finding.sha256],['Mod ID',finding.mod_id],['Nume declarat',finding.mod_name],['Versiune',finding.mod_version],
      ['Editor declarat',finding.publisher],['Semnatura',finding.signature_status],['Tip dovada',finding.evidence_kind],
      ['Indicator intern',finding.matched_indicator],['Descriere',finding.product_description]
    ];
    for (const [label,value] of fields) {
      if (value) {
        const line = adminNode('div','admin-finding-line');
        line.append(adminNode('small','',label),adminNode('span','',value)); card.append(line);
      }
    }
    if (finding.explanation) card.append(adminNode('p','',finding.explanation));
    body.append(card);
  });
}

function closeAdminReport() {
  const modal = $('[data-admin-report-modal]');
  if (modal) modal.hidden = true;
  document.body.style.overflow = '';
}

function setMaintenanceFeedback(message, isError = false) {
  const element = $('[data-maintenance-feedback]');
  if (!element) return;
  element.textContent = message;
  element.style.color = isError ? '#f0b5ae' : '';
}

function renderMaintenanceState(settings) {
  const enabled = Boolean(settings?.maintenance_enabled);
  const status = $('[data-maintenance-status]');
  const state = $('[data-maintenance-state]');
  const enableButton = $('[data-maintenance-enable]');
  const disableButton = $('[data-maintenance-disable]');
  const message = $('[data-maintenance-message]');

  if (status) {
    status.textContent = enabled ? 'MENTENANTA ACTIVA' : 'SITE ONLINE';
    status.className = `tag ${enabled ? 'tag-off' : 'tag-owner'}`;
  }
  if (state) {
    state.textContent = enabled
      ? 'Mentenanta este ACTIVATA. Vizitatorii si utilizatorii vad pagina de mentenanta.'
      : 'Site-ul este ONLINE. Paginile sunt disponibile utilizatorilor.';
    state.classList.toggle('is-on', enabled);
    state.classList.toggle('is-off', !enabled);
  }
  if (enableButton) enableButton.disabled = enabled;
  if (disableButton) disableButton.disabled = !enabled;
  if (message && settings?.maintenance_message) message.value = settings.maintenance_message;
}

async function loadMaintenanceSettings() {
  const { data, error } = await supabase
    .from('sweat_site_control')
    .select('maintenance_enabled,maintenance_message,updated_at')
    .eq('id', 'global')
    .maybeSingle();
  if (error) {
    throw new Error(friendlyDatabaseError(error, 'citirea starii de mentenanta') + ' Ruleaza supabase/site-maintenance.sql.');
  }
  if (!data) throw new Error('Nu exista configurarea globala de mentenanta. Ruleaza supabase/site-maintenance.sql.');
  renderMaintenanceState(data);
  setMaintenanceFeedback(`Ultima actualizare: ${formatDate(data.updated_at)}.`);
}

async function setMaintenanceMode(enabled) {
  if (currentRole !== 'owner') {
    setMaintenanceFeedback('Doar Owner poate modifica mentenanta.', true);
    return;
  }
  const message = String($('[data-maintenance-message]')?.value || '').trim();
  if (message.length > 240) {
    setMaintenanceFeedback('Mesajul trebuie sa aiba maximum 240 de caractere.', true);
    return;
  }
  const actionText = enabled ? 'Activezi mentenanta pentru toti vizitatorii?' : 'Dezactivezi mentenanta si redeschizi site-ul?';
  if (!window.confirm(actionText)) return;

  const buttons = $$('[data-maintenance-enable], [data-maintenance-disable]');
  buttons.forEach((button) => { button.disabled = true; });
  setMaintenanceFeedback(enabled ? 'Se activeaza mentenanta...' : 'Se dezactiveaza mentenanta...');
  try {
    const { data, error } = await supabase.rpc('set_sweat_maintenance', {
      p_enabled: enabled,
      p_message: message
    });
    if (error) throw error;
    renderMaintenanceState(data);
    setMaintenanceFeedback(enabled
      ? 'Mentenanta a fost activata. Paginile publice vor afisa acum mesajul ales.'
      : 'Mentenanta a fost dezactivata. Site-ul este din nou disponibil.');
  } catch (error) {
    setMaintenanceFeedback(friendlyDatabaseError(error, enabled ? 'activarea mentenantei' : 'dezactivarea mentenantei'), true);
    await loadMaintenanceSettings().catch(() => {});
  } finally {
    const enabledNow = $('[data-maintenance-status]')?.textContent === 'MENTENANTA ACTIVA';
    const enableButton = $('[data-maintenance-enable]');
    const disableButton = $('[data-maintenance-disable]');
    if (enableButton) enableButton.disabled = enabledNow;
    if (disableButton) disableButton.disabled = !enabledNow;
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
  $('[data-admin-pin-load-more]')?.addEventListener('click', () => loadAdminPins());
  $('[data-admin-pin-report-load-more]')?.addEventListener('click', () => {
    if (selectedAdminPin) loadAdminPinReports(selectedAdminPin.id);
  });
  $('[data-admin-close-pin]')?.addEventListener('click', () => {
    selectedAdminPin = null;
    const panel = $('[data-admin-pin-detail]');
    if (panel) panel.hidden = true;
  });
  document.addEventListener('click', (event) => {
    const pinButton = event.target.closest('[data-admin-pin-id]');
    if (pinButton) {
      const pin = adminPins.find((item) => item.id === pinButton.dataset.adminPinId);
      if (pin) showAdminPinDetails(pin);
      return;
    }
    const reportButton = event.target.closest('[data-admin-report-id]');
    if (reportButton) openAdminReport(reportButton.dataset.adminReportId);
  });
  document.querySelectorAll('[data-admin-close-report]').forEach((button) => button.addEventListener('click', closeAdminReport));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeAdminReport(); });
  toggleDuration();

  if (currentRole === 'owner') {
    $('[data-owner-tools]')?.removeAttribute('hidden');
    $('[data-owner-badge]')?.classList.add('tag-owner');
    $('[data-owner-maintenance]')?.removeAttribute('hidden');
    $('[data-maintenance-enable]')?.addEventListener('click', () => setMaintenanceMode(true));
    $('[data-maintenance-disable]')?.addEventListener('click', () => setMaintenanceMode(false));
  } else {
    $('[data-owner-only-message]')?.removeAttribute('hidden');
  }

  // Fiecare zona se incarca separat; o tabela lipsa nu mai blocheaza tot Control Center.
  const tasks = [loadStats(), loadRecentUsers(), loadBonusHistory(), loadAdminPins({ reset: true })];
  if (currentRole === 'owner') tasks.push(loadMaintenanceSettings());
  await Promise.allSettled(tasks);
}

boot().catch((error) => {
  showBootError('Control Center nu a putut termina incarcarea.', error?.message || String(error));
});
