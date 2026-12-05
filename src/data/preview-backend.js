// SÈLMAN pou apèsi a: tout bagay rete nan memwa, pa gen sèvè, pa gen vrè kont.
import { BackendError } from './backend.js';
import CITIES from './preview-cities.js';
import { createMemoryInventory } from './memory-inventory.js';
import { demoInventory } from './demo.js';
import { createMemorySales } from './memory-sales.js';
import { createMemoryPurchasing } from './memory-purchasing.js';
import { createMemoryFinance } from './memory-finance.js';
import { createMemoryIntelligence } from './memory-intelligence.js';
export function createPreviewBackend() {
  let user = null, establishment = null, seq = 0;
  let team = [], invites = [];
  // ?offline dans l'URL: apèsi a montre vant san entènèt (sèlman pou tès yo)
  const FEATURES = { offline: typeof location !== 'undefined' && /[?&]offline/.test(location.search), network: false, patients: 'none', multi_branch: false };
  // Egzanp envante pou montre panèl admin lan
  const later = (days) => new Date(Date.now() + days * 864e5).toISOString();
  const sample = (id, name, city, verification, plan_code, status, days) => ({ id, name, department: 'Nord', city, locality: city ? null : 'Zòn egzanp',
    verification, owner_email: `${id}@egzanp.ht`, plan_code, status, valid_until: later(days), active_members: 2 });
  const shops = [sample('egzanp-a', 'Famasi Egzanp A', 'Cap-Haïtien', 'pending', 'free', 'trial', 24),
    sample('egzanp-b', 'Famasi Egzanp B', 'Limbé', 'verified', 'basic', 'active', 5), sample('egzanp-c', 'Famasi Egzanp C', null, 'pending', 'free', 'read_only', -3)];
  const history = {};
  const quote = (x) => ({ amount_minor: x.amount, period_start: later(0), period_end: later(x.cycle === 'year' ? 365 : 30), credit_minor: 0 });
  const login = async (email) => { user = { id: 'preview-user', email }; return { session: {} }; };
  const inventory = createMemoryInventory(FEATURES.offline ? { products: demoInventory() } : {});   // ?offline = tès: katalòg demo deja ladan
  const sales = createMemorySales(inventory, { establishment: () => ({ name: establishment?.name || 'Famasi' }) });
  const purchasing = createMemoryPurchasing(inventory);
  const finance = createMemoryFinance(sales, inventory);
  const intelligence = createMemoryIntelligence(sales, inventory);
  return {
    inventory,
    sales,
    purchasing,
    finance,
    intelligence,
    currentUser: async () => user,
    onAuth: () => {},
    signUp: login, signIn: login,
    resetPassword: async () => ({}), updatePassword: async () => ({}),
    signOut: async () => { user = null; },
    isAdmin: async () => Boolean(user?.email.startsWith('admin@')),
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
    memberships: async () => (establishment ? [{ role: 'owner', establishment }] : []),
    cities: async () => CITIES,
    createEstablishment: async (name) => {
      establishment = { id: 'preview-establishment', name, verification: 'pending' };
      team = [{ user_id: 'preview-user', email: user.email, role: 'owner', is_active: true }]; invites = [];
      return establishment.id;
    },
    entitlement: async () => ({ plan_code: 'free', status: 'trial', max_members: 2, features: FEATURES, can_write: true,
      active_members: 1, offline_max_days: 7, valid_until: new Date(Date.now() + 30 * 864e5).toISOString() }),
    team: async () => team,
    invitations: async () => invites,
    invite: async (_, email, role) => {
      if (team.length + invites.length >= 2) throw new BackendError('error.memberLimit');
      invites.push({ id: `inv-${++seq}`, email: email.toLowerCase(), role });
    },
    revoke: async (id) => { invites = invites.filter((i) => i.id !== id); },
    myInvitations: async () => [],
    accept: async () => {}, setMember: async () => {},
  };
}
