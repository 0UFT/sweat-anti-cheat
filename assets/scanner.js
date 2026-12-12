import { supabase, supabaseConfigured } from './supabase-client.js';
const $ = (selector) => document.querySelector(selector);
const MAX_BYTES = 25 * 1024 * 1024;
const fmtDate = (value) => new Date(value).toLocaleString('ro-RO', { dateStyle: 'short', timeStyle: 'short' });

function message(text, kind = '') {
  const el = $('[data-scan-message]'); if (!el) return;
  el.textContent = text; el.className = `muted small ${kind}`;
}
function showResult(title, body, kind = '') {
  const box = $('[data-scan-result]'); if (!box) return;
  box.replaceChildren(); box.hidden = false; box.className = `scan-result ${kind}`;
  const h = document.createElement('strong'); h.textContent = title;
  const p = document.createElement('p'); p.textContent = body; box.append(h, p);
}
function renderHistory(rows) {
  const list = $('[data-scan-history]'); if (!list) return;
  list.replaceChildren();
  if (!rows?.length) { const empty = document.createElement('div'); empty.className = 'empty-state'; empty.textContent = 'Nu ai inca scanari inregistrate.'; list.append(empty); return; }
  rows.forEach((item) => {
    const row = document.createElement('div'); row.className = 'data-row';
    const left = document.createElement('span'); left.textContent = `${item.file_name} · ${fmtDate(item.created_at)}`;
    const right = document.createElement('strong'); right.textContent = item.verdict ? item.verdict.toUpperCase() : item.status.toUpperCase();
    row.append(left, right); list.append(row);
  });
}
async function loadHistory(userId) {
  const { data, error } = await supabase.from('file_scans').select('id,file_name,status,verdict,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10);
  if (error) { console.warn('Istoricul scanarilor nu este disponibil:', error.message); return; }
  renderHistory(data || []);
}
function showVerdict(result) {
  const verdict = String(result.verdict || 'unknown').toLowerCase();
  const titleMap = { clean: 'NU AU FOST DETECTATE AMENINTARI', suspicious: 'FISIER SUSPECT', malicious: 'AU FOST DETECTATE AMENINTARI' };
  const kind = verdict === 'malicious' ? 'danger' : verdict === 'suspicious' ? 'warning' : 'success';
  const threats = Array.isArray(result.threats) ? result.threats : [];
  const body = `${result.file?.name || 'Fisier'} · ${threats.length} detectii raportate. Rezultatul este un indicator, nu o garantie ca fisierul este sigur.`;
  showResult(titleMap[verdict] || 'REZULTAT NECONCLUDENT', body, kind);
  const box = $('[data-scan-result]');
  if (threats.length) {
    const list = document.createElement('ul');
    threats.slice(0, 12).forEach((item) => { const li = document.createElement('li'); li.textContent = [item.engine, item.name || item.rule || item.severity].filter(Boolean).join(' — '); list.append(li); });
    box.append(list);
  }
}

async function boot() {
  if (!supabaseConfigured) { message('Supabase nu este configurat.', 'error'); return; }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) { window.location.href = './login.html'; return; }
  const { data, error } = await supabase.rpc('sweat_get_entitlements');
  if (error) { message('Ruleaza mai intai migratia bonuses-and-file-scanner.sql in Supabase.', 'error'); return; }
  const ent = Array.isArray(data) ? data[0] : data;
  if (!ent?.file_scanner_access) {
    $('[data-scanner-locked]')?.removeAttribute('hidden');
    return;
  }
  $('[data-scanner-content]')?.removeAttribute('hidden');
  const limitText = ent.daily_scan_limit == null ? 'FARA LIMITA ZILNICA APLICATIEI' : `${ent.daily_scan_used} / ${ent.daily_scan_limit} SCANARI AZI`;
  const plan = $('[data-scanner-plan]'); if (plan) { plan.textContent = limitText; plan.classList.toggle('warn', true); }
  await loadHistory(user.id);
  // Scanner remains disabled until a provider that permits this multi-user integration is approved and configured server-side.
  const input = $('[data-scan-file]'); const consent = $('[data-scan-consent]'); const button = $('[data-start-scan]');
  if (input) input.disabled = true; if (consent) consent.disabled = true; if (button) button.disabled = true;
  message('Interfata este pregatita. Backend-ul de scanare asteapta configurarea unui furnizor aprobat.', '');
  button?.addEventListener('click', () => message('Scanarea nu este activa inca. Nu a fost incarcat niciun fisier.', 'error'));
}
boot().catch((error) => message(error.message || 'Eroare la incarcarea File Scanner.', 'error'));
