/**
 * Single shared Supabase client for the whole app.
 * Uses the official supabase-js v2 ES module build from the jsDelivr CDN.
 */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

/** True once config.js holds real values instead of the placeholders. */
export const isConfigured =
  /^https:\/\/.+/.test(SUPABASE_URL) &&
  !SUPABASE_URL.includes('YOUR-PROJECT-REF') &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.startsWith('YOUR-');

// Guard against the most dangerous misconfiguration: a service-role key in
// browser code. Legacy JWT keys carry their role in the payload; new-style
// secret keys start with "sb_secret_".
function looksLikeServiceRoleKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

export const hasServiceRoleKey = looksLikeServiceRoleKey(SUPABASE_ANON_KEY);

export const supabase = createClient(
  isConfigured ? SUPABASE_URL : 'https://placeholder.supabase.co',
  isConfigured && !hasServiceRoleKey ? SUPABASE_ANON_KEY : 'public-anon-key-placeholder',
  {
    auth: {
      persistSession: true,      // keep users signed in across visits
      autoRefreshToken: true,    // refresh the JWT before it expires
      detectSessionInUrl: true,  // needed for e-mail confirmation & password reset links
      storageKey: 'pft-auth',
    },
  }
);
