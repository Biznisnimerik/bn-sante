// Sign-in for AI connectors (OAuth 2.1, public clients, PKCE S256). The owner approves on a page of the app; secrets are stored hashed.
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
export const HOME = 'https://sante.biznimerik.com', MCP = HOME + '/api/v1/mcp', DOOR = 'https://ia.biznimerik.com/mcp', META = HOME + '/.well-known/oauth-protected-resource/api/v1/mcp';
const SCOPES = ['figures', 'stock'];
const sha = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), fresh = () => hex(crypto.getRandomValues(new Uint8Array(24)));
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };   // no cookie is ever read here
const send = (status: number, body: unknown, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...CORS, ...extra } });
const no = (error: string, status = 400) => send(status, { error }), KNOWN = ['invalid_client', 'invalid_redirect_uri', 'invalid_request'];

export async function oauth(req: Request, rpc: Rpc): Promise<Response> {
  const u = new URL(req.url), step = /\/v1\/oauth\/([a-z-]+)\/?$/.exec(u.pathname)?.[1], ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    if (step === 'resource' && req.method === 'GET') return send(200, { resource: MCP, authorization_servers: [HOME], scopes_supported: SCOPES, bearer_methods_supported: ['header'], resource_name: 'BN Santé' });
    if (step === 'server' && req.method === 'GET') return send(200, { issuer: HOME, authorization_endpoint: HOME + '/api/v1/oauth/authorize', token_endpoint: HOME + '/api/v1/oauth/token', registration_endpoint: HOME + '/api/v1/oauth/register',
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], authorization_response_iss_parameter_supported: true, token_endpoint_auth_methods_supported: ['none'], scopes_supported: SCOPES });
    if (step === 'authorize' && req.method === 'GET') {
      const p = u.searchParams, res = p.get('resource')?.replace(/\/$/, ''); if (p.get('response_type') !== 'code' || p.get('code_challenge_method') !== 'S256' || (res !== undefined && res !== MCP && res !== DOOR)) return no('invalid_request');
      const id = await rpc('oauth_request', { p_client: p.get('client_id'), p_uri: p.get('redirect_uri'), p_state: p.get('state'), p_challenge: p.get('code_challenge'), p_ip: ip, p_door: res === DOOR });
      return new Response(null, { status: 302, headers: { Location: `${HOME}/#/konekte/${id}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
    }
    if (req.method !== 'POST') return no('invalid_request', step ? 405 : 404);
    const text = await req.text(); if (text.length > 10_000) return no('invalid_request', 413);
    if (step === 'register') {
      // deno-lint-ignore no-explicit-any
      let b: any; try { b = JSON.parse(text); } catch { return no('invalid_client_metadata'); }
      if (!Array.isArray(b?.redirect_uris) || !b.redirect_uris.every((x: unknown) => typeof x === 'string')) return no('invalid_redirect_uri');
      const id = await rpc('oauth_register', { p_name: typeof b.client_name === 'string' ? b.client_name : '', p_uris: b.redirect_uris, p_ip: ip });
      return send(201, { client_id: id, client_name: b.client_name, redirect_uris: b.redirect_uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' });
    }
    if (step === 'token') {
      const p = new URLSearchParams(text), kind = p.get('grant_type'), secret = kind === 'authorization_code' ? p.get('code') : kind === 'refresh_token' ? p.get('refresh_token') : null;
      if (kind !== 'authorization_code' && kind !== 'refresh_token') return no('unsupported_grant_type');
      const v = p.get('code_verifier') ?? ''; if (!secret || !p.get('client_id') || (kind === 'authorization_code' && !/^[A-Za-z0-9._~-]{43,128}$/.test(v))) return no('invalid_request');
      const access = 'snt_live_' + fresh(), refresh = 'snt_ref_' + fresh();
      const r = await rpc('oauth_token', { p_kind: kind === 'refresh_token' ? 'refresh' : 'code', p_client: p.get('client_id'), p_hash: hex(await sha(secret)), p_uri: p.get('redirect_uri'), p_challenge: b64(await sha(v)), p_access: hex(await sha(access)), p_refresh: hex(await sha(refresh)) }) as { expires_in: number; scope: string } | null;
      return r ? send(200, { access_token: access, token_type: 'Bearer', refresh_token: refresh, ...r }) : no('invalid_grant');
    }
    return no('not_found', 404);
  } catch (e) {
    const m = (e as { message?: string })?.message ?? ''; if (KNOWN.includes(m)) return no(m); if (m === 'rate_limited') return send(429, { error: 'slow_down' }, { 'Retry-After': '60' });
    console.error('oauth', m); return no('server_error', 500);
  }
}
