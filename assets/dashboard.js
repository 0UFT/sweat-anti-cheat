import { supabase, supabaseConfigured } from './supabase-client.js';

const $ = (selector, root = document) => root.querySelector(selector);
const PAGE_SIZE = 20;
let currentUserId = null;
let currentRole = 'user';

const state = {
  pins: [],
  pinOffset: 0,
  pinTotal: 0,
  pinsLoading: false,
  selectedPin: null,
  pinReports: [],
  pinReportOffset: 0,
  pinReportTotal: 0,
  pinReportsLoading: false,
  pinDetailRequest: 0,
  reports: [],
  reportOffset: 0,
  reportTotal: 0,
  reportsLoading: false,
};

const setText = (selector, value) => {
  const element = $(selector);
  if (element) element.textContent = value == null ? '' : String(value);
};

function node(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = String(text);
  return element;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatDuration(seconds) {
  const total = Math.max(0, Number(seconds || 0));
  if (!Number.isFinite(total)) return '—';
  if (total < 60) return `${Math.round(total)} sec`;
  const minutes = Math.floor(total / 60);
  const remaining = Math.round(total % 60);
  return `${minutes} min ${remaining} sec`;
}

function safeSummary(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  }
  return {};
}

function showPinMessage(text, kind = '') {
  const element = $('[data-pin-message]');
  if (!element) return;
  element.textContent = text;
  element.className = `muted small ${kind}`.trim();
}

function setListMessage(selector, text, isError = false) {
  const list = $(selector);
  if (!list) return;
  list.replaceChildren();
  const empty = node('div', isError ? 'empty-state error' : 'empty-state', text);
  list.append(empty);
}

const PIN_STATUS = {
  active: 'ACTIV',
  used: 'FOLOSIT',
  expired: 'EXPIRAT',
  revoked: 'REVOCAT',
};

const REPORT_STATUS = {
  pending: 'IN ASTEPTARE',
  completed: 'FINALIZAT',
  failed: 'ESUAT',
};

const VERDICT_LABELS = {
  no_known_indicators: 'Nu au fost gasiti indicatori cunoscuti',
  needs_review: 'Necesita verificare',
  inconclusive: 'Rezultat neconcludent',
  no_candidate_files_found: 'Nu au fost gasite fisiere candidate',
  clean: 'Nu au fost raportate detectii',
  suspicious: 'Elemente suspecte',
  malicious: 'Amenintari raportate',
};

const FINDING_STATUS = {
  verified: 'VERIFICAT',
  identified: 'IDENTIFICAT',
  unknown: 'NECUNOSCUT',
  warning: 'NECESITA VERIFICARE',
};

function statusClass(status) {
  const value = String(status || '').toLowerCase();
  if (['completed', 'active', 'verified', 'clean', 'no_known_indicators'].includes(value)) return 'good';
  if (['warning', 'suspicious', 'needs_review', 'unknown', 'inconclusive', 'pending'].includes(value)) return 'warn';
  if (['failed', 'revoked', 'expired', 'malicious'].includes(value)) return 'bad';
  return 'neutral';
}

function makeTag(text, tone = 'neutral') {
  return node('span', `report-tag ${tone}`, text);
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

function renderPinList() {
  const list = $('[data-pin-list]');
  if (!list) return;
  list.replaceChildren();

  if (!state.pins.length) {
    list.append(node('div', 'empty-state', 'Nu ai generat inca niciun PIN. Genereaza primul PIN pentru a incepe.'));
  } else {
    for (const pin of state.pins) {
      const button = node('button', `pin-history-item${state.selectedPin?.id === pin.id ? ' selected' : ''}`);
      button.type = 'button';
      button.dataset.pinId = pin.id;
      button.setAttribute('aria-label', `Deschide PIN ${pin.code_hint || 'mascat'}, creat la ${formatDate(pin.created_at)}`);

      const main = node('span', 'pin-history-main');
      const code = node('strong', 'pin-history-code', pin.code_hint || 'PIN mascat');
      const date = node('span', 'pin-history-date', `Creat la ${formatDate(pin.created_at)}`);
      main.append(code, date);

      const meta = node('span', 'pin-history-meta');
      const status = node('span', `pin-status-pill ${statusClass(pin.status)}`, PIN_STATUS[pin.status] || String(pin.status || 'NECUNOSCUT').toUpperCase());
      const used = node('span', 'pin-history-used', pin.used_at ? `Folosit la ${formatDate(pin.used_at)}` : 'Inca nefolosit');
      meta.append(status, used);

      const arrow = node('span', 'pin-history-arrow', '›');
      arrow.setAttribute('aria-hidden', 'true');
      button.append(main, meta, arrow);
      list.append(button);
    }
  }

  const totalTag = $('[data-pin-total-tag]');
  if (totalTag) totalTag.textContent = `${state.pinTotal} PIN-URI`;
  const caption = $('[data-pin-list-caption]');
  if (caption) caption.textContent = state.pinTotal ? `Afisezi ${state.pins.length} din ${state.pinTotal}. Apasa pe un PIN pentru detalii si rapoarte.` : 'Apasa pe un PIN pentru detalii si rapoarte.';
  const more = $('[data-load-more-pins]');
  if (more) more.hidden = state.pins.length >= state.pinTotal || state.pinTotal === 0;
}

async function loadPins({ reset = false } = {}) {
  if (!currentUserId || state.pinsLoading) return;
  if (reset) {
    state.pinOffset = 0;
    state.pins = [];
  }
  state.pinsLoading = true;
  const more = $('[data-load-more-pins]');
  if (more) { more.disabled = true; more.textContent = 'SE INCARCA...'; }
  try {
    const from = state.pinOffset;
    const to = from + PAGE_SIZE - 1;
    const { data, count, error } = await supabase
      .from('pins')
      .select('id, owner_id, code_hint, status, created_at, expires_at, used_at, redeemed_by', { count: 'exact' })
      .eq('owner_id', currentUserId)
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw error;
    const rows = data || [];
    state.pinTotal = Number(count ?? state.pinTotal ?? rows.length);
    state.pins = reset ? rows : [...state.pins, ...rows];
    state.pinOffset = state.pins.length;
    setText('[data-pin-count]', String(state.pinTotal));
    renderPinList();
  } catch (error) {
    console.error('Eroare la incarcarea PIN-urilor:', error);
    setListMessage('[data-pin-list]', `Nu am putut incarca PIN-urile: ${error.message || 'eroare necunoscuta'}.`, true);
  } finally {
    state.pinsLoading = false;
    if (more) { more.disabled = false; more.textContent = 'INCARCA MAI MULTE PIN-URI'; }
  }
}

function renderReportCard(report, context = 'all') {
  const summary = report._summary || {};
  const status = String(report.scan_status || 'pending').toLowerCase();
  const verdict = summary.verdict ? (VERDICT_LABELS[summary.verdict] || summary.verdict) : (REPORT_STATUS[status] || status.toUpperCase());
  const card = node('button', 'report-history-item');
  card.type = 'button';
  card.dataset.reportId = report.id;
  card.dataset.reportContext = context;
  const main = node('span', 'report-history-main');
  const title = node('strong', 'report-history-title', `Scanare ${String(report.id).slice(0, 8).toUpperCase()}`);
  const date = node('span', 'report-history-date', `Pornita la ${formatDate(report.created_at)}`);
  main.append(title, date);
  const meta = node('span', 'report-history-meta');
  meta.append(makeTag(REPORT_STATUS[status] || status.toUpperCase(), statusClass(status)));
  const detail = node('span', 'report-history-verdict', verdict);
  meta.append(detail);
  const arrow = node('span', 'pin-history-arrow', '›');
  arrow.setAttribute('aria-hidden', 'true');
  card.append(main, meta, arrow);
  return card;
}

function renderGlobalReports() {
  const list = $('[data-report-list]');
  if (!list) return;
  list.replaceChildren();
  if (!state.reports.length) {
    list.append(node('div', 'empty-state', 'Nu ai inca rapoarte de scanare. Dupa prima scanare finalizata, raportul va aparea aici si in detaliile PIN-ului folosit.'));
  } else {
    state.reports.forEach((report) => list.append(renderReportCard(report, 'all')));
  }
  const tag = $('[data-report-total-tag]');
  if (tag) tag.textContent = `${state.reportTotal} RAPOARTE`;
  const more = $('[data-load-more-reports]');
  if (more) more.hidden = state.reports.length >= state.reportTotal || state.reportTotal === 0;
}

async function loadGlobalReports({ reset = false } = {}) {
  if (!currentUserId || state.reportsLoading) return;
  if (reset) {
    state.reportOffset = 0;
    state.reports = [];
  }
  state.reportsLoading = true;
  const more = $('[data-load-more-reports]');
  if (more) { more.disabled = true; more.textContent = 'SE INCARCA...'; }
  try {
    const from = state.reportOffset;
    const to = from + PAGE_SIZE - 1;
    const { data, count, error } = await supabase
      .from('scan_reports')
      .select('id, pin_id, scan_status, created_at, completed_at, app_version', { count: 'exact' })
      // RLS limiteaza automat la rapoartele utilizatorului sau la rapoartele PIN-urilor create de el.
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw error;
    const rows = data || [];
    state.reportTotal = Number(count ?? state.reportTotal ?? rows.length);
    state.reports = reset ? rows : [...state.reports, ...rows];
    state.reportOffset = state.reports.length;
    setText('[data-report-count]', String(state.reportTotal));
    renderGlobalReports();
  } catch (error) {
    console.error('Eroare la incarcarea rapoartelor:', error);
    setListMessage('[data-report-list]', `Nu am putut incarca rapoartele: ${error.message || 'eroare necunoscuta'}.`, true);
  } finally {
    state.reportsLoading = false;
    if (more) { more.disabled = false; more.textContent = 'INCARCA MAI MULTE RAPOARTE'; }
  }
}

function renderPinReports() {
  const list = $('[data-pin-report-list]');
  if (!list) return;
  list.replaceChildren();
  if (!state.pinReports.length) {
    list.append(node('div', 'empty-state', 'Nu exista inca rapoarte asociate acestui PIN. Daca PIN-ul a fost folosit, raportul poate aparea dupa finalizarea scanarii.'));
  } else {
    state.pinReports.forEach((report) => list.append(renderReportCard(report, 'pin')));
  }
  const tag = $('[data-pin-report-tag]');
  if (tag) tag.textContent = `${state.pinReportTotal} RAPOARTE`;
  const count = $('[data-pin-detail-report-count]');
  if (count) count.textContent = String(state.pinReportTotal);
  const more = $('[data-load-more-pin-reports]');
  if (more) more.hidden = state.pinReports.length >= state.pinReportTotal || state.pinReportTotal === 0;
}

function showPinDetails(pin) {
  state.selectedPin = pin;
  state.pinDetailRequest += 1;
  const requestId = state.pinDetailRequest;
  state.pinReports = [];
  state.pinReportOffset = 0;
  state.pinReportTotal = 0;
  const panel = $('[data-pin-detail]');
  if (panel) panel.hidden = false;
  setText('[data-pin-detail-subtitle]', `PIN-ul tau · ${pin.id}`);
  setText('[data-pin-detail-code]', pin.code_hint || '******');
  setText('[data-pin-detail-status]', PIN_STATUS[pin.status] || String(pin.status || 'NECUNOSCUT').toUpperCase());
  setText('[data-pin-detail-created]', formatDate(pin.created_at));
  setText('[data-pin-detail-used]', pin.used_at ? formatDate(pin.used_at) : 'Nu a fost folosit');
  setText('[data-pin-detail-expires]', pin.expires_at ? formatDate(pin.expires_at) : 'Fara expirare');
  setText('[data-pin-detail-report-count]', '...');
  setListMessage('[data-pin-report-list]', 'Se incarca rapoartele acestui PIN...');
  renderPinList();
  panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  loadPinReports(pin.id, { reset: true, requestId }).catch((error) => {
    if (requestId !== state.pinDetailRequest) return;
    console.error('Eroare la incarcarea rapoartelor PIN:', error);
    setListMessage('[data-pin-report-list]', `Nu am putut incarca rapoartele: ${error.message || 'eroare necunoscuta'}.`, true);
  });
}

async function loadPinReports(pinId, { reset = false, requestId = state.pinDetailRequest } = {}) {
  if (state.pinReportsLoading && !reset) return;
  if (reset) {
    state.pinReportOffset = 0;
    state.pinReports = [];
  }
  state.pinReportsLoading = true;
  const more = $('[data-load-more-pin-reports]');
  if (more) { more.disabled = true; more.textContent = 'SE INCARCA...'; }
  try {
    const from = state.pinReportOffset;
    const to = from + PAGE_SIZE - 1;
    const { data, count, error } = await supabase
      .from('scan_reports')
      .select('id, pin_id, scan_status, created_at, completed_at, app_version', { count: 'exact' })
      .eq('pin_id', pinId)
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw error;
    if (requestId !== state.pinDetailRequest || state.selectedPin?.id !== pinId) return;
    const rows = data || [];
    state.pinReportTotal = Number(count ?? state.pinReportTotal ?? rows.length);
    state.pinReports = reset ? rows : [...state.pinReports, ...rows];
    state.pinReportOffset = state.pinReports.length;
    renderPinReports();
  } finally {
    if (requestId === state.pinDetailRequest) {
      state.pinReportsLoading = false;
      if (more) { more.disabled = false; more.textContent = 'INCARCA MAI MULTE RAPOARTE'; }
    }
  }
}

function closePinDetails() {
  const panel = $('[data-pin-detail]');
  if (panel) panel.hidden = true;
  state.selectedPin = null;
  state.pinDetailRequest += 1;
  state.pinReports = [];
  state.pinReportTotal = 0;
  renderPinList();
}

function addDetailRow(container, label, value, options = {}) {
  if (value === undefined || value === null || value === '') return;
  const row = node('div', 'report-detail-row');
  row.append(node('span', 'report-detail-label', label));
  const valueElement = node(options.code ? 'code' : 'span', options.code ? 'report-code' : 'report-detail-value', value);
  row.append(valueElement);
  container.append(row);
}

function renderFinding(finding, index) {
  const item = node('article', 'finding-card');
  const top = node('div', 'finding-card-top');
  const heading = node('div', 'finding-heading');
  heading.append(node('span', 'finding-index', String(index + 1).padStart(2, '0')));
  heading.append(node('strong', 'finding-name', finding.file_name || 'Fisier fara nume'));
  top.append(heading, makeTag(FINDING_STATUS[finding.status] || String(finding.status || 'unknown').toUpperCase(), statusClass(finding.status)));
  item.append(top);

  if (finding.relative_path) {
    const path = node('div', 'finding-path');
    path.append(node('span', 'report-detail-label', 'LOCATIE RELATIVA'), node('code', 'report-code', finding.relative_path));
    item.append(path);
  }

  const meta = node('div', 'finding-meta-grid');
  const fields = [
    ['Tip', finding.file_type], ['Dimensiune', formatBytes(finding.size_bytes)],
    ['Mod ID', finding.mod_id], ['Versiune', finding.mod_version],
    ['Nume declarat', finding.mod_name], ['Editor declarat', finding.publisher],
    ['Certificat', finding.signature_status], ['Tip dovada', finding.evidence_kind],
    ['Descriere', finding.product_description], ['SHA-256', finding.sha256],
  ];
  fields.forEach(([label, value]) => {
    if (value) {
      const cell = node('div', 'finding-meta-cell');
      cell.append(node('span', 'report-detail-label', label));
      cell.append(node(label === 'SHA-256' ? 'code' : 'span', label === 'SHA-256' ? 'report-code hash-value' : 'finding-meta-value', value));
      meta.append(cell);
    }
  });
  if (meta.childElementCount) item.append(meta);
  if (finding.explanation) item.append(node('p', 'finding-explanation', finding.explanation));
  return item;
}

function openReportModal(report) {
  const modal = $('[data-report-modal]');
  if (!modal) return;
  const title = $('[data-report-detail-title]');
  const body = $('[data-report-detail-body]');
  if (!body) return;
  body.replaceChildren(node('div', 'empty-state', 'Se incarca raportul...'));
  if (title) title.textContent = `Raport ${String(report.id).slice(0, 8).toUpperCase()}`;
  modal.hidden = false;
  document.body.classList.add('modal-open');
  $('[data-close-report-modal]', modal)?.focus();
  fetchReportDetails(report.id).then((fullReport) => renderReportDetails(fullReport)).catch((error) => {
    body.replaceChildren(node('div', 'empty-state error', `Nu am putut incarca raportul: ${error.message || 'eroare necunoscuta'}.`));
  });
}

async function fetchReportDetails(reportId) {
  const { data, error } = await supabase
    .from('scan_reports')
    .select('id, user_id, pin_id, scan_status, summary, created_at, completed_at, app_version')
    .eq('id', reportId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Raportul nu exista sau nu ai acces la el.');
  return data;
}

function renderReportDetails(report) {
  const body = $('[data-report-detail-body]');
  if (!body) return;
  body.replaceChildren();
  const summary = safeSummary(report.summary);
  const status = String(report.scan_status || 'pending').toLowerCase();
  const verdict = summary.verdict ? (VERDICT_LABELS[summary.verdict] || summary.verdict) : (REPORT_STATUS[status] || status.toUpperCase());

  const summaryBox = node('section', 'report-summary-box');
  const summaryHeader = node('div', 'report-summary-heading');
  summaryHeader.append(node('div', 'eyebrow', 'REZUMATUL SCANARII'), makeTag(REPORT_STATUS[status] || status.toUpperCase(), statusClass(status)));
  summaryBox.append(summaryHeader, node('h3', 'report-verdict-title', verdict));
  summaryBox.append(node('p', 'muted small', `Pornita: ${formatDate(report.created_at)} · Finalizata: ${formatDate(report.completed_at)}`));
  if (report.app_version) summaryBox.append(node('p', 'muted tiny', `Versiune SweatAC: ${report.app_version}`));
  if (summary.scope_summary) summaryBox.append(node('p', 'report-scope', summary.scope_summary));
  body.append(summaryBox);

  if (status === 'pending') {
    body.append(node('div', 'notice notice-warn', 'Raportul este in asteptare. Detaliile apar dupa ce aplicatia desktop termina scanarea si trimite rezultatul.'));
  } else if (status === 'failed') {
    body.append(node('div', 'notice notice-error', 'Scanarea nu a fost finalizata cu succes. Nu exista un rezultat complet pentru acest raport.'));
  }

  const metrics = node('div', 'report-metrics-grid');
  const metricItems = [
    ['Fisiere analizate', summary.files_scanned],
    ['Fisiere candidate', summary.candidate_files],
    ['Locatii alese', summary.roots_scanned],
    ['Durata', summary.duration_seconds == null ? null : formatDuration(summary.duration_seconds)],
    ['Date analizate', summary.bytes_scanned == null ? null : formatBytes(summary.bytes_scanned)],
    ['Versiuni verificate', summary.verified_count],
    ['Identificate', summary.identified_count],
    ['Necunoscute', summary.unknown_count],
    ['Avertismente', summary.warning_count],
  ];
  metricItems.forEach(([label, value]) => {
    if (value !== undefined && value !== null) {
      const card = node('div', 'report-metric');
      card.append(node('span', 'report-detail-label', label), node('strong', '', value));
      metrics.append(card);
    }
  });
  if (metrics.childElementCount) body.append(metrics);

  if (summary.limit_reached === true) {
    body.append(node('div', 'notice notice-warn', 'A fost atinsa limita de fisiere a acestei versiuni. Raportul poate sa nu includa toate fisierele candidate.'));
  }

  const findings = Array.isArray(summary.findings) ? summary.findings : [];
  const section = node('section', 'report-findings-section');
  const sectionHead = node('div', 'section-subhead');
  sectionHead.append(node('div', '', ''));
  sectionHead.firstChild.replaceChildren(node('h3', '', 'FISIERE SI INDICII'), node('p', 'muted tiny', `${findings.length} elemente incluse in raport.`));
  section.append(sectionHead);

  if (!findings.length) {
    section.append(node('div', 'empty-state', status === 'completed' ? 'Raportul nu contine elemente candidate listate.' : 'Nu exista inca rezultate de afisat.'));
  } else {
    findings.forEach((finding, index) => section.append(renderFinding(finding, index)));
  }
  body.append(section);
}

function closeReportModal() {
  const modal = $('[data-report-modal]');
  if (modal) modal.hidden = true;
  document.body.classList.remove('modal-open');
}

function displayBonusList(bonuses) {
  const list = $('[data-bonus-list]');
  if (!list) return;
  list.replaceChildren();
  if (!bonuses.length) {
    list.append(node('div', 'empty-state', 'Nu ai bonusuri active momentan.'));
    return;
  }
  const names = {
    sweat_plus: 'SweatAC+', pin_boost: 'PIN Boost (+5/zi)', pin_unlimited: 'PIN-uri nelimitate',
    scanner_access: 'File Scanner', scanner_boost: 'Scanner Boost (+5/zi)',
    scan_unlimited: 'Scanari nelimitate/zi', beta_access: 'Acces Beta'
  };
  bonuses.forEach((bonus) => {
    const row = node('div', 'data-row');
    row.append(node('span', '', names[bonus.bonus_type] || bonus.bonus_type));
    row.append(node('strong', '', bonus.expires_at ? `PANA LA ${new Date(bonus.expires_at).toLocaleDateString('ro-RO')}` : 'PERMANENT'));
    list.append(row);
  });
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
  if (!button || button.disabled) return;
  button.disabled = true;
  button.textContent = 'SE GENEREAZA...';
  showPinMessage('Se genereaza PIN-ul in siguranta...', '');
  if (resultBox) resultBox.hidden = true;
  try {
    const { data, error } = await supabase.rpc('sweat_generate_pin');
    if (error) {
      if (error.message?.includes('DAILY_PIN_LIMIT')) throw new Error('Ai folosit toate PIN-urile disponibile pentru astazi.');
      if (error.message?.includes('PIN_SECURITY_NOT_CONFIGURED')) throw new Error('Configurarea securitatii PIN nu este completa. Contacteaza Owner.');
      throw new Error(error.message || 'Nu s-a putut genera PIN-ul.');
    }
    const item = Array.isArray(data) ? data[0] : data;
    if (!item?.pin_code) throw new Error('Serverul nu a returnat PIN-ul. Incearca din nou.');
    if (codeEl) codeEl.textContent = item.pin_code;
    if (resultBox) resultBox.hidden = false;
    displayQuota({ plan_code: item.plan_code, daily_limit: item.daily_limit, daily_used: item.daily_used });
    showPinMessage('PIN generat. Copiaza-l acum. Codul complet nu va mai fi afisat dupa ce parasesti pagina.', 'success');
    await loadPins({ reset: true });
    await loadGlobalReports({ reset: true });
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
    setListMessage('[data-pin-list]', 'Supabase nu este configurat.', true);
    setListMessage('[data-report-list]', 'Supabase nu este configurat.', true);
    return;
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) { window.location.href = './login.html'; return; }
  currentUserId = user.id;
  setText('[data-account-email]', user.email || '');

  const { data: profile, error: profileError } = await supabase.from('profiles')
    .select('display_name, role, plan, plan_expires_at').eq('id', user.id).maybeSingle();
  if (profileError) console.error('Nu s-a putut citi profilul:', profileError.message);
  currentRole = profile?.role || 'user';
  setText('[data-account-name]', profile?.display_name || user.user_metadata?.display_name || 'Jucator');
  setText('[data-account-role]', currentRole.toUpperCase());
  setText('[data-account-plan]', currentRole === 'owner' ? 'OWNER' : profile?.plan === 'sweat_plus' ? 'SWEAT AC+' : 'FREE');

  const nowIso = new Date().toISOString();
  const [{ data: bonuses, error: bonusError }, { data: entitlements, error: entitlementError }] = await Promise.all([
    supabase.from('bonuses').select('id, bonus_type, expires_at, starts_at, revoked_at')
      .eq('user_id', user.id).lte('starts_at', nowIso).is('revoked_at', null).order('created_at', { ascending: false }),
    supabase.rpc('sweat_get_entitlements')
  ]);
  if (bonusError) console.warn('Bonusurile nu au putut fi incarcate:', bonusError.message);
  if (entitlementError) console.warn('Entitlements nu au putut fi incarcate:', entitlementError.message);
  const activeBonuses = (bonuses || []).filter((bonus) => !bonus.expires_at || new Date(bonus.expires_at) > new Date());
  displayBonusList(activeBonuses);
  const entitlement = Array.isArray(entitlements) ? entitlements[0] : Array.isArray(entitlements?.data) ? entitlements.data[0] : entitlements?.data;
  if (activeBonuses.some((bonus) => bonus.bonus_type === 'sweat_plus') || entitlement?.file_scanner_access) {
    setText('[data-account-plan]', currentRole === 'owner' ? 'OWNER' : 'SWEAT AC+');
  }

  await Promise.all([
    loadPins({ reset: true }),
    loadGlobalReports({ reset: true }),
    loadQuota(),
  ]);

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

  $('[data-load-more-pins]')?.addEventListener('click', () => loadPins());
  $('[data-load-more-reports]')?.addEventListener('click', () => loadGlobalReports());
  $('[data-load-more-pin-reports]')?.addEventListener('click', () => {
    if (state.selectedPin) loadPinReports(state.selectedPin.id);
  });
  $('[data-close-pin-detail]')?.addEventListener('click', closePinDetails);

  document.addEventListener('click', (event) => {
    const pinButton = event.target.closest('[data-pin-id]');
    if (pinButton) {
      const pin = state.pins.find((item) => item.id === pinButton.dataset.pinId);
      if (pin) showPinDetails(pin);
      return;
    }
    const reportButton = event.target.closest('[data-report-id]');
    if (reportButton) {
      openReportModal({ id: reportButton.dataset.reportId });
    }
  });

  document.querySelectorAll('[data-close-report-modal]').forEach((button) => button.addEventListener('click', closeReportModal));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('[data-report-modal]')?.hidden) closeReportModal();
  });
}

boot().catch((error) => {
  console.error('Eroare la incarcarea panoului personal:', error);
  setListMessage('[data-pin-list]', `Panoul nu a putut incarca datele: ${error.message || 'eroare necunoscuta'}.`, true);
  setListMessage('[data-report-list]', `Rapoartele nu au putut fi incarcate: ${error.message || 'eroare necunoscuta'}.`, true);
});
