// BN Santé connector for AI. Deploy WITHOUT the Supabase JWT check (the caller has a BN token, not a session): supabase functions deploy ia --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle } from './handler.ts';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
Deno.serve((req) => handle(req, async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; }));
