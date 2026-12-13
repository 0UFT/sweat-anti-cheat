// Sweat Anti-Cheat - server-side file scan adapter.
// Secrets required: BOUNCER_API_KEY and BOUNCER_INTEGRATION_APPROVED=true.
// Deploy only after confirming the provider permits this multi-user product integration.
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const providerKey = Deno.env.get('BOUNCER_API_KEY');
  const providerApproved = Deno.env.get('BOUNCER_INTEGRATION_APPROVED') === 'true';
  if (!providerKey || !providerApproved) {
    return json({ error: 'SCANNER_NOT_CONFIGURED', message: 'Serviciul extern de scanare nu este configurat sau integrarea nu a fost aprobata.' }, 503);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authHeader = req.headers.get('Authorization');
  if (!url || !publicKey || !serviceKey || !authHeader) return json({ error: 'SERVER_CONFIG_MISSING' }, 500);

  const userClient = createClient(url, publicKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  const user = userData?.user;
  if (userError || !user) return json({ error: 'AUTH_REQUIRED' }, 401);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    const body = await req.json();
    const action = String(body?.action || '');
    const now = new Date();
    const { data: profile, error: profileError } = await admin.from('profiles')
      .select('id,role,plan,plan_expires_at').eq('id', user.id).maybeSingle();
    if (profileError || !profile) return json({ error: 'PROFILE_NOT_FOUND' }, 404);

    const { data: bonusRows, error: bonusError } = await admin.from('bonuses')
      .select('bonus_type,starts_at,expires_at,revoked_at').eq('user_id', user.id).lte('starts_at', now.toISOString()).is('revoked_at', null);
    if (bonusError) return json({ error: 'ENTITLEMENTS_UNAVAILABLE' }, 500);
    const activeTypes = new Set((bonusRows || []).filter((b) => !b.expires_at || new Date(b.expires_at) > now).map((b) => b.bonus_type));
    const plus = (profile.plan === 'sweat_plus' && (!profile.plan_expires_at || new Date(profile.plan_expires_at) > now)) || activeTypes.has('sweat_plus');
    const scannerAccess = profile.role === 'owner' || plus || activeTypes.has('scanner_access');
    if (!scannerAccess) return json({ error: 'SWEAT_PLUS_REQUIRED' }, 403);

    if (action === 'create') {
      const fileName = String(body.file_name || '').replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 180);
      const mimeType = String(body.mime_type || 'application/octet-stream').slice(0, 120);
      const fileSize = Number(body.file_size);
      if (!fileName || !Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > 25 * 1024 * 1024) {
        return json({ error: 'FILE_INVALID_OR_TOO_LARGE', message: 'Fisierul trebuie sa aiba intre 1 byte si 25 MB.' }, 400);
      }
      const today = new Date(); today.setUTCHours(0, 0, 0, 0);
      const { count, error: countError } = await admin.from('file_scans').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', today.toISOString());
      if (countError) return json({ error: 'QUOTA_CHECK_FAILED' }, 500);
      const scanLimit = profile.role === 'owner' || activeTypes.has('scan_unlimited') ? null : 3 + (activeTypes.has('scanner_boost') ? 5 : 0);
      if (scanLimit !== null && (count || 0) >= scanLimit) return json({ error: 'DAILY_SCAN_LIMIT', message: `Ai folosit limita de ${scanLimit} scanari pentru astazi.` }, 429);

      const providerResponse = await fetch('https://api.usebouncer.dev/v2/scan', {
        method: 'POST', headers: { 'X-API-Key': providerKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_name: fileName, mime_type: mimeType }),
      });
      const providerJson = await providerResponse.json().catch(() => ({}));
      if (!providerResponse.ok || !providerJson?.data?.scan_id || !providerJson?.data?.upload?.url || !providerJson?.data?.upload?.fields) {
        return json({ error: providerJson?.error?.code || 'PROVIDER_CREATE_FAILED', message: providerJson?.error?.message || `Furnizorul a raspuns cu HTTP ${providerResponse.status}.` }, 502);
      }
      const providerScanId = String(providerJson.data.scan_id);
      const { data: scanRow, error: insertError } = await admin.from('file_scans').insert({
        user_id: user.id, file_name: fileName, file_size: fileSize, mime_type: mimeType,
        provider: 'bouncer', provider_scan_id: providerScanId, status: 'uploading', verdict: 'unknown'
      }).select('id').single();
      if (insertError) return json({ error: 'SCAN_RECORD_CREATE_FAILED' }, 500);
      return json({ file_scan_id: scanRow.id, scan_id: providerScanId, upload: providerJson.data.upload });
    }

    if (action === 'result') {
      const fileScanId = String(body.file_scan_id || '');
      if (!/^[0-9a-f-]{36}$/i.test(fileScanId)) return json({ error: 'SCAN_ID_INVALID' }, 400);
      const { data: row, error: rowError } = await admin.from('file_scans').select('*').eq('id', fileScanId).eq('user_id', user.id).maybeSingle();
      if (rowError || !row) return json({ error: 'SCAN_NOT_FOUND' }, 404);
      const providerResponse = await fetch(`https://api.usebouncer.dev/v2/scan/${encodeURIComponent(row.provider_scan_id)}`, { headers: { 'X-API-Key': providerKey } });
      const providerJson = await providerResponse.json().catch(() => ({}));
      if (!providerResponse.ok || !providerJson?.data) return json({ error: providerJson?.error?.code || 'PROVIDER_RESULT_FAILED', message: providerJson?.error?.message || `Furnizorul a raspuns cu HTTP ${providerResponse.status}.` }, 502);
      const result = providerJson.data;
      const status = ['pending','scanning','completed','failed'].includes(result.status) ? result.status : 'pending';
      const verdict = ['clean','suspicious','malicious'].includes(result.verdict) ? result.verdict : 'unknown';
      const threats = Array.isArray(result.threats) ? result.threats : [];
      const update = {
        status, verdict, sha256: result.file?.sha256 || row.sha256,
        detection_count: threats.length, engine_results: { threats, engines: result.engines || {} },
        updated_at: new Date().toISOString(), completed_at: status === 'completed' || status === 'failed' ? new Date().toISOString() : null,
      };
      const { error: updateError } = await admin.from('file_scans').update(update).eq('id', row.id).eq('user_id', user.id);
      if (updateError) return json({ error: 'SCAN_RESULT_SAVE_FAILED' }, 500);
      return json({ file_scan_id: row.id, status, verdict, file: result.file || { name: row.file_name, size: row.file_size }, threats, engines: result.engines || {}, scanned_at: result.scanned_at || null });
    }

    if (action === 'fail') {
      const fileScanId = String(body.file_scan_id || '');
      if (!/^[0-9a-f-]{36}$/i.test(fileScanId)) return json({ error: 'SCAN_ID_INVALID' }, 400);
      await admin.from('file_scans').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', fileScanId).eq('user_id', user.id);
      return json({ ok: true });
    }
    return json({ error: 'ACTION_INVALID' }, 400);
  } catch (error) {
    console.error('sweat-file-scan error:', error);
    return json({ error: 'INTERNAL_ERROR', message: 'A aparut o eroare interna. Verifica logurile Edge Function.' }, 500);
  }
});
