// SÈLMAN pou apèsi a: tout bagay rete nan memwa, pa gen sèvè, pa gen vrè kont.
import { BackendError } from './backend.js';
import { DEFAULT_PLANS, CYCLE_MONTHS } from '../core/plans.js';
import CITIES from './preview-cities.js';
import { createMemoryInventory } from './memory-inventory.js';
import { demoInventory } from './demo.js';
import { createMemorySales } from './memory-sales.js';
import { createMemoryPurchasing } from './memory-purchasing.js';
import { createMemoryFinance } from './memory-finance.js';
import { createMemoryIntelligence } from './memory-intelligence.js';
import { createMemoryClinic } from './memory-clinic.js';
import { createMemoryAdmin } from './memory-admin.js';
export function createPreviewBackend() {
  let user = null, establishment = null, seq = 0;
  const places = [], moves = [];
  let team = [], invites = [], mfaOn = false, requests = [], profile = null;
  // ?offline dans l'URL: apèsi a montre vant san entènèt (sèlman pou tès yo)
  const controls = { points: [], readings: [], licences: [] };
  const names = {};
  const FEATURES = { offline: typeof location !== 'undefined' && /[?&]offline/.test(location.search), patients: 'none', multi_branch: false };
  // Egzanp envante pou montre panèl admin lan
  const later = (days) => new Date(Date.now() + days * 864e5).toISOString();
  const sample = (id, name, city, verification, plan_code, status, days) => ({ id, name, kind: id === 'egzanp-c' ? 'clinic' : 'pharmacy', department: 'Nord', city, locality: city ? null : 'Zòn egzanp',
    verification, owner_email: `${id}@egzanp.ht`, plan_code, status, valid_until: later(days), active_members: 2 });
  const shops = [sample('egzanp-a', 'Famasi Egzanp A', 'Cap-Haïtien', 'pending', 'free', 'trial', 24),
    sample('egzanp-b', 'Famasi Egzanp B', 'Limbé', 'verified', 'basic', 'active', 5), sample('egzanp-c', 'Klinik Egzanp C', null, 'pending', 'clinic-free', 'read_only', -3)];
  const history = {};
  const plans = DEFAULT_PLANS.map((p) => ({ ...p, prices: { ...p.prices } }));
  const quote = (x) => ({ amount_minor: x.amount, period_start: later(0), period_end: later((CYCLE_MONTHS[x.cycle] || 1) * 30), credit_minor: 0 });
  const login = async (email) => { user = { id: 'preview-user', email, made: new Date().toISOString() }; return { session: {} }; };
  const inventory = createMemoryInventory(FEATURES.offline ? { products: demoInventory() } : {});   // ?offline = tès: katalòg demo deja ladan
  const sales = createMemorySales(inventory, { establishment: () => ({ name: establishment?.name || 'Famasi' }) });
  const purchasing = createMemoryPurchasing(inventory);
  const finance = createMemoryFinance(sales, inventory);
  const intelligence = createMemoryIntelligence(sales, inventory);
  const clinic = createMemoryClinic({ clinical: true }); // apèsi: pwopriyetè klinik la se doktè tou
  const bnAdmin = createMemoryAdmin({ shops, history, plans, me: () => user, establishment: () => establishment });
  return {
    inventory,
    sales,
    purchasing,
    finance,
    intelligence,
    clinic,
    billing: clinic.billing,
    bn: bnAdmin.bn,
    admin: bnAdmin.admin,
    currentUser: async () => user, rememberGuide: async () => {},
    onAuth: () => {},
    signUp: login, signIn: login, signInGoogle: () => login('google@egzanp.ht'),
    resetPassword: async () => ({}), updatePassword: async () => ({}),
    signOut: async () => { user = null; },
    isAdmin: async () => Boolean(user?.email.startsWith('admin@')),
    // shortcut: nan apèsi a tout sikisal yo pataje menm stock memwa a; vrè separasyon an nan sèvè a (0031)
    controls: {
      snapshot: async () => structuredClone({ ...controls, today: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' }) }),
      async read(id, op, x) { const c = controls.points.find((q) => q.id === x.point); controls.readings.unshift({ id: op, point_id: c.id, point: c.name, temp_c: x.temp, min_c: c.min_c, max_c: c.max_c, note: x.note, read_at: x.at || new Date().toISOString(), by: 'demo' }); },
      async save(id, kind, p) {
        const list = kind === 'point' ? 'points' : 'licences', { remove, ...x } = p;
        if (remove) controls[list] = controls[list].filter((q) => q.id !== p.id);
        else if (p.id) Object.assign(controls[list].find((q) => q.id === p.id), x);
        else controls[list].push({ ...x, id: crypto.randomUUID() });
      },
    },
    transfers: {
      snapshot: async (id) => ({ places: places.filter((e) => e.id !== id), transfers: moves.filter((m) => id === m.from || id === m.to).map((m) => ({ ...m, outgoing: m.from === id, place: places.find((e) => e.id === (m.from === id ? m.to : m.from)).name })) }),
      async send(id, op, x) {
        const { products } = await inventory.snapshot(id), p = products.find((q) => q.lots.some((l) => l.id === x.lot)), l = p.lots.find((q) => q.id === x.lot);
        await inventory.stockOut(id, op, { lot: x.lot, level: 'base', quantity: x.quantity, reason: 'other', note: 'Transfè' });
        moves.unshift({ id: `t${moves.length}`, from: id, to: x.to, status: 'sent', quantity: x.quantity, note: x.note || null, sent_at: new Date().toISOString(), product: p.name, unit: p.base_unit, lot_number: l.lot_number, expiry: l.expiry });
      },
      receive: async (id, op, t) => { moves.find((m) => m.id === t).status = 'received'; }, cancel: async (id, op, t) => { moves.find((m) => m.id === t).status = 'cancelled'; },
    },
    care: {
      openLink: (token, pin) => clinic.linkOpen(token, pin),
      directory: async () => [{ id: 'demo-klinik', n: 'Klinik Egzanp BN', k: 'clinic', a: 18.5402, o: -72.3331, c: 'Port-au-Prince', p: '3700 0000', h: false, s: ['gwoses', 'timoun', 'swivi'], about: 'Egzanp: etablisman an ekri prezantasyon li isit la.', book: true }],
      request: async (id, x) => { requests.push({ id: `r${requests.length}`, name: x.name, phone: x.phone, day: x.day, need: x.need || null }); },
      profile: async () => ({ verified: false, profile }), saveProfile: async (id, p) => { profile = p; },
      inbox: async () => requests.map((r) => ({ ...r })), answer: async (id, req) => { requests = requests.filter((r) => r.id !== req); },
    },
    ia: { request: async () => ({ name: 'Claude', host: 'claude.ai' }), approve: async () => { throw new BackendError('inv.err.ai_old'); }, list: async () => [{ id: '1', name: 'Claude', scopes: ['figures', 'stock'], last_used_at: null }], cut: async () => {} },
    securityStatus: async () => ({ has_factor: mfaOn, required: false, aal2: mfaOn, need_code: false, need_enroll: false }),
    mfaEnroll: async () => ({ factorId: 'demo', qr: '', secret: 'DEMO SECRET KEY' }),
    mfaVerify: async (factorId) => { if (factorId === 'demo') mfaOn = true; },
    mfaDisable: async () => { mfaOn = false; },
    adminResetMfa: async () => 0,
    adminList: async (filter, search) => {
      const q = search.toLowerCase();
      const found = shops.filter((s) => (filter !== 'pending' || s.verification === 'pending')
        && (filter !== 'expiring' || (s.status === 'active' && Date.parse(s.valid_until) < Date.now() + 7 * 864e5))
        && (!q || s.name.toLowerCase().includes(q) || s.owner_email.includes(q)));
      return found.map((s) => ({ ...s, total: found.length }));
    },
    adminPayments: async (id) => history[id] || [],
    adminSetVerification: async (id, value) => { shops.find((s) => s.id === id).verification = value; },
    adminQuote: async (x) => quote(x),
    adminRecord: async (x) => {
      if (Object.values(history).flat().some((h) => h.reference === x.reference.toUpperCase())) throw new BackendError('error.duplicateReference');
      const q = quote(x);
      (history[x.id] ||= []).unshift({ ...q, plan_code: x.plan, cycle: x.cycle, method: x.method, reference: x.reference.toUpperCase(), converted: false });
      Object.assign(shops.find((s) => s.id === x.id), { plan_code: x.plan, status: 'active', valid_until: q.period_end });
    },
    memberships: async () => places.map((e) => ({ role: 'owner', is_clinician: e.kind === 'clinic', in_pharmacy: false, establishment: e })),
    cities: async () => CITIES,
    plans: async () => plans.map((p) => ({ ...p })),
    adminUpdatePlan: async (x) => {
      const p = plans.find((q) => q.code === x.code);
      Object.assign(p, { name: x.name, max_members: x.max, is_active: x.active, prices: x.month ? { HTG: { month: x.month } } : {} });
      return { ...p };
    },
    saveLetterhead: async () => {},
    printSigners: async () => ({ ...names }), setPrintName: async (id, name) => { names[user.email] = names['demo@bn-sante.ht'] = { name, role: 'nurse' }; },
    createEstablishment: async (name, _city, _locality, kind = 'pharmacy') => {
      establishment = { id: places.length ? `preview-${places.length + 1}` : 'preview-establishment', name, kind, verification: 'pending' }; places.push(establishment);
      team = [{ user_id: 'preview-user', email: user.email, role: 'owner', is_active: true }]; invites = [];
      return establishment.id;
    },
    entitlement: async () => ({ plan_code: ['clinic', 'laboratory'].includes(establishment?.kind) ? `${establishment.kind}-free` : 'free', status: 'trial', max_members: establishment?.kind === 'clinic' ? 5 : 3, features: FEATURES, can_write: true,
      active_members: 1, offline_max_days: 7, valid_until: new Date(Date.now() + 15 * 864e5).toISOString() }),
    team: async () => team,
    invitations: async () => invites,
    invite: async (_, email, role) => {
      if (team.length + invites.length >= 3) throw new BackendError('error.memberLimit');
      invites.push({ id: `inv-${++seq}`, email: email.toLowerCase(), role });
    },
    revoke: async (id) => { invites = invites.filter((i) => i.id !== id); },
    myInvitations: async () => [],
    accept: async () => {}, setMember: async () => {},
  };
}
