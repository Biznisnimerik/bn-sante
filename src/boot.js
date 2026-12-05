import { start } from './main.js';
import { createBackend } from './data/backend.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
start(() => createBackend(globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})));
