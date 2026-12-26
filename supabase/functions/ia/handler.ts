import { mcp } from './mcp.ts';
import { META, oauth, type Rpc } from './oauth.ts';
const KEY = /^Bearer (snt_live_[0-9a-f]{48})$/;
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function handle(req: Request, rpc: Rpc): Promise<Response> {
  const path = new URL(req.url).pathname, sign = { 'WWW-Authenticate': `Bearer resource_metadata="${META}"` };
  const send = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(status === 401 ? sign : {}), ...(status === 429 ? { 'Retry-After': '60' } : {}) } });
  if (/\/v1\/oauth\//.test(path)) return oauth(req, rpc);
  if (!/\/v1\/mcp\/?$/.test(path)) return send(404, { error: { code: 'NOT_FOUND' } });
  if (req.method !== 'POST') return send(405, { error: { code: 'METHOD_NOT_ALLOWED' } });
  const key = KEY.exec(req.headers.get('authorization') ?? '')?.[1]; if (!key) return send(401, { error: { code: 'INVALID_KEY' } });
  try {
    const hash = await sha(key), ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null;
    return await mcp(req, (what, since = null) => rpc('ai_read', { p_hash: hash, p_ip: ip, p_what: what, p_since: since }) as Promise<{ status: number }>, send);
  } catch (e) { console.error('ia', (e as { message?: string })?.message); return send(500, { error: { code: 'SERVER_ERROR' } }); }
}
