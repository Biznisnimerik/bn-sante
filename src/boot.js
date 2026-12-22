import { start } from './main.js';
import { createBackend } from './data/backend.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
const xmas = new Date(); document.documentElement.classList.toggle('noel', xmas.getMonth() === 11 || (xmas.getMonth() === 0 && xmas.getDate() < 7)); // Christmas dress of the BN logo: 1 December to 6 January
start(() => createBackend(globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})));
