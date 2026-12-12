import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

const projectUrl = String(SUPABASE_URL || '').trim();
const publishableKey = String(SUPABASE_PUBLISHABLE_KEY || '').trim();

// Cheia sb_publishable_ este destinata folosirii in browser.
// Nu pune niciodata aici sb_secret_ sau service_role.
const validUrl = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl);
const validPublishableKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey);

export const supabaseConfigured = validUrl && validPublishableKey;

export const supabase = supabaseConfigured
  ? createClient(projectUrl, publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;
