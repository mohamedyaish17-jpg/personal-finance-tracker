/**
 * Supabase connection settings.
 *
 * Fill these two values from Supabase Dashboard → Project Settings → API:
 *   - Project URL                    → SUPABASE_URL
 *   - anon / publishable public key  → SUPABASE_ANON_KEY
 *
 * The anon/publishable key is designed to be public: Row Level Security
 * policies in the database are what protect each user's data.
 *
 * NEVER put the service_role / secret key in this file or anywhere in
 * the frontend. It bypasses Row Level Security.
 */
export const SUPABASE_URL = 'https://jsfyfjpfrknawzevcxaj.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_aN5EXAlmw5xAuHq6ZN9igg_1QzlIXLl';

/** Name shown in the UI. */
export const APP_NAME = 'My Money Manager';

/** Currency used until the user picks another one in Settings. */
export const DEFAULT_CURRENCY = 'MVR';
