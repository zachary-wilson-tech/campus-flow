// Safe to publish. This key only lets a browser ask; the database rules in db/setup.sql decide
// what it gets. Never put a "secret" or "service_role" key here.
export const SUPABASE_URL = 'https://lnwjfhbdoxdzlvgizykx.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_ZbIS_mFZZf1yilnqwiW4ew_tghf8TTH';

// Turns on "Forgot password". It needs an email sender set up in Supabase first.
export const EMAIL_READY = false;
