// Panèl admin ak abònman an memwa pou vèsyon apèsi a (menm repons ak RPC 0020_admin_console.sql yo).
// Tout done yo se egzanp: yo disparèt lè paj la rechaje.
import { BackendError } from './backend.js';
import { planAmount, monthPrice } from '../core/plans.js';

const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString();
const copy = (x) => JSON.parse(JSON.stringify(x));
const fail = (code) => { throw new BackendError(`inv.err.${code}`); };
const haitiDay = (ms = Date.now()) => new Date(ms).toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10);
// Foto egzanp: yon ti resi desine (pa gen okenn vrè done)
const sampleProof = (label) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="520" viewBox="0 0 360 520"><rect width="360" height="520" fill="#f3f8fa"/><rect x="24" y="24" width="312" height="472" rx="18" fill="#fff" stroke="#dbe6ec"/><text x="180" y="90" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#1f3f63">${label}</text><text x="180" y="130" font-family="sans-serif" font-size="14" text-anchor="middle" fill="#56697d">Resi egzanp (apèsi)</text>${[180, 220, 260, 300, 340].map((y) => `<rect x="56" y="${y}" width="248" height="12" rx="6" fill="#e6eff4"/>`).join('')}</svg>`)}`;

export function createMemoryAdmin({ shops, history, plans, me, establishment }) {
  const settings = { usd_rate: 132.5, usd_rate_date: haitiDay(Date.now() - DAY), rate_updated_at: iso(Date.now() - DAY) };
  const methods = [
    { code: 'moncash', label: 'MonCash', currency: 'HTG', account_kind: 'phone', account_number: '3700-0000', account_name: 'BN Egzanp', instructions: 'Voye montan egzak la, apre sa voye foto resi a.', pay_link: '', qr_path: '', active: true },
    { code: 'natcash', label: 'NatCash', currency: 'HTG', account_kind: 'phone', account_number: '', account_name: '', instructions: '', pay_link: '', qr_path: '', active: false },
    { code: 'binance', label: 'Binance Pay', currency: 'USD', account_kind: 'pay_id', account_number: '12345678', account_name: 'BN Egzanp', instructions: '', pay_link: '', qr_path: '', active: true },
    { code: 'meru', label: 'Meru', currency: 'USD', account_kind: 'email', account_number: '', account_name: '', instructions: '', pay_link: '', qr_path: '', active: false },
  ];
  const images = new Map();            // chemen → data URL (foto prèv ak QR)
  const requests = [], messages = [], journal = [], notes = new Map(), banners = new Map();
  const admins = [{ user_id: 'admin-1', email: 'admin@egzanp.ht', mfa: true, added_at: iso(Date.now() - 90 * DAY), added_by: null }];
  const log = (action, est, details = {}) => journal.unshift({ at: iso(Date.now()), action, actor: me()?.email || 'admin@egzanp.ht', establishment: est ? nameOf(est) : null, establishment_id: est, details });
  const nameOf = (id) => shops.find((s) => s.id === id)?.name || establishment()?.name || null;
  const kindOf = (id) => shops.find((s) => s.id === id)?.kind || establishment()?.kind || 'pharmacy';
  const json = (r) => ({ ...copy(r), reference: r.reference.startsWith('FOTO-') ? null : r.reference });

  // Egzanp: yon prèv k ap tann, yon mesaj ki poko li, kèk liy nan jounal la
  const seedProof = 'egzanp-a/resi-1.jpg';
  images.set(seedProof, sampleProof('MonCash'));
  requests.push({ id: 'req-1', establishment_id: 'egzanp-a', plan_code: 'basic', cycle: 'month', amount_htg: 50000, currency: 'HTG', amount_usd_cents: null, usd_rate: null,
    method: 'moncash', sender: '3712-3456', reference: 'FOTO-EGZ0000001', proof_path: seedProof, status: 'pending', admin_note: null,
    created_at: iso(Date.now() - 3 * 36e5), reviewed_at: null, by: 'egzanp-a@egzanp.ht' });
  messages.push({ id: 'msg-1', establishment_id: 'egzanp-b', from_bn: false, body: 'Bonjou, èske nou ka ajoute yon dezyèm kès?', created_at: iso(Date.now() - 5 * 36e5), by: 'egzanp-b@egzanp.ht', read_at: null });
  journal.push({ at: iso(Date.now() - 2 * DAY), action: 'establishment.verification', actor: 'admin@egzanp.ht', establishment: 'Famasi Egzanp B', establishment_id: 'egzanp-b', details: { from: 'pending', to: 'verified' } });

  const amountFor = (code, cycle) => planAmount(monthPrice(plans.find((p) => p.code === code)), cycle);
  const thread = (id) => messages.filter((m) => m.establishment_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const approve = (r) => {
    const end = iso(Date.now() + ({ month: 1, quarter: 3, half: 6, year: 12 }[r.cycle]) * 30 * DAY);
    (history[r.establishment_id] ||= []).unshift({ plan_code: r.plan_code, cycle: r.cycle, amount_minor: r.amount_htg, method: r.method, reference: r.reference, period_start: iso(Date.now()), period_end: end, converted: false });
    const s = shops.find((x) => x.id === r.establishment_id);
    if (s) Object.assign(s, { plan_code: r.plan_code, status: 'active', valid_until: end });
  };

  const bn = {
    async options(id) {
      return { methods: methods.filter((m) => m.active).map(({ active, ...m }) => copy(m)), usd_rate: settings.usd_rate, usd_rate_date: settings.usd_rate_date,
        requests: requests.filter((r) => r.establishment_id === id).map(json) };
    },
    async submit(id, x, file) {
      const m = methods.find((y) => y.code === x.method && y.active) || fail('method_unavailable');
      if (m.currency === 'USD' && String(x.reference || '').trim().length < 4) fail('reference_required');
      if (requests.filter((r) => r.establishment_id === id && r.status === 'pending').length >= 3) fail('too_many_pending');
      const ref = String(x.reference || '').trim().toUpperCase() || `FOTO-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
      if (requests.some((r) => r.method === x.method && r.reference === ref)) fail('reference_used');
      const path = `${id}/${crypto.randomUUID()}.jpg`;
      images.set(path, await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(file); }));
      const htg = amountFor(x.plan, x.cycle);
      const r = { id: crypto.randomUUID(), establishment_id: id, plan_code: x.plan, cycle: x.cycle, amount_htg: htg, currency: m.currency,
        amount_usd_cents: m.currency === 'USD' ? Math.round(htg / settings.usd_rate) : null, usd_rate: m.currency === 'USD' ? settings.usd_rate : null,
        method: m.code, sender: x.sender.trim(), reference: ref, proof_path: path, status: 'pending', admin_note: null, created_at: iso(Date.now()), reviewed_at: null, by: me()?.email };
      requests.unshift(r);
      return json(r);
    },
    proofUrl: async (path) => images.get(path) || '',
    qrUrl: (path) => images.get(path) || '',
    async status(id) {
      return { banner: banners.get(id) || null, unread: messages.filter((m) => m.establishment_id === id && m.from_bn && !m.read_at).length };
    },
    async thread(id) {
      messages.forEach((m) => { if (m.establishment_id === id && m.from_bn) m.read_at ||= iso(Date.now()); });
      return thread(id).map((m) => ({ id: m.id, from_bn: m.from_bn, body: m.body, created_at: m.created_at, by: m.from_bn ? null : m.by }));
    },
    feedback: async (id, kind, body) => { if (String(body || '').trim().length < 3) fail('invalid_message'); await bn.send(id, `BN:feedback_${kind}\n${body.trim()}`); },
    async send(id, body) {
      if (!String(body || '').trim()) fail('invalid_message');
      messages.push({ id: crypto.randomUUID(), establishment_id: id, from_bn: false, body: body.trim(), created_at: iso(Date.now()), by: me()?.email, read_at: null });
      return bn.thread(id);
    },
  };

  const admin = {
    async stats() {
      const now = new Date(), series = [];
      for (let i = 11; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const revenue = Object.values(history).flat().filter((h) => h.period_start.slice(0, 7) === key).reduce((a, h) => a + h.amount_minor, 0);
        series.push({ month: key, signups: i === 0 ? shops.length : 0, revenue });
      }
      const by = (f) => shops.reduce((o, s) => ({ ...o, [f(s)]: (o[f(s)] || 0) + 1 }), {});
      return { generated_at: iso(Date.now()), establishments: shops.length, by_kind: by((s) => s.kind), by_status: by((s) => s.status),
        pending_verification: shops.filter((s) => s.verification === 'pending').length,
        expiring: shops.filter((s) => ['active', 'grace'].includes(s.status) && Date.parse(s.valid_until) < Date.now() + 7 * DAY).length,
        pending_payments: requests.filter((r) => r.status === 'pending').length,
        unread_messages: messages.filter((m) => !m.from_bn && !m.read_at).length, users: shops.length * 2,
        revenue_month: series[11].revenue, revenue_by_method: {}, series, usd_rate: settings.usd_rate, usd_rate_date: settings.usd_rate_date };
    },
    async requests(status) {
      return requests.filter((r) => status === 'all' || r.status === status)
        .sort((a, b) => (a.status === 'pending') !== (b.status === 'pending') ? (a.status === 'pending' ? -1 : 1) : a.status === 'pending' ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at))
        .map((r) => ({ ...json(r), establishment: nameOf(r.establishment_id), kind: kindOf(r.establishment_id), reference_full: r.reference, reviewer: r.reviewer || null }));
    },
    async review(id, ok, note) {
      const r = requests.find((x) => x.id === id) || fail('not_found');
      if (r.status !== 'pending') fail('already_reviewed');
      if (!ok && !String(note || '').trim()) fail('reason_required');
      if (ok) approve(r);
      Object.assign(r, { status: ok ? 'approved' : 'rejected', admin_note: note?.trim() || null, reviewed_at: iso(Date.now()), reviewer: me()?.email });
      messages.push({ id: crypto.randomUUID(), establishment_id: r.establishment_id, from_bn: true, body: ok ? 'BN:payment_approved' : `BN:payment_rejected: ${note.trim()}`, created_at: iso(Date.now()), read_at: null });
      log(ok ? 'payment.approve' : 'payment.reject', r.establishment_id, { plan: r.plan_code, cycle: r.cycle, amount_htg: r.amount_htg, method: r.method, note: note || null });
      return json(r);
    },
    proofUrl: async (path) => images.get(path) || '',
    async settings() { return { methods: copy(methods), ...settings }; },
    async setMethod(x) {
      const m = methods.find((y) => y.code === x.code) || fail('not_found');
      if (x.link && !/^https:\/\/\S{4,}$/.test(x.link)) fail('invalid_link');
      const digits = String(x.number || '').replace(/\D/g, '');
      if (x.active && x.kind === 'phone' && (digits.length < 8 || digits.length > 11)) fail('invalid_phone');
      if (x.active && x.kind === 'agent' && (!/^\d{6}$/.test(digits) || String(x.name || '').trim().length < 2)) fail('invalid_agent');
      if (x.active && x.kind === 'pay_id' && ((!x.number && !x.link && !m.qr_path) || (x.number && !/^\d{6,12}$/.test(digits)))) fail('invalid_pay_id');
      if (x.active && x.kind === 'email' && ((!x.number && !x.link && !m.qr_path) || (x.number && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.number.trim())))) fail('invalid_email');
      Object.assign(m, { account_kind: x.kind, account_number: ['agent', 'pay_id'].includes(x.kind) ? digits : String(x.number || '').trim(), account_name: String(x.name || '').trim(),
        instructions: String(x.instructions || '').trim(), pay_link: String(x.link || '').trim(), active: x.active });
      log('settings.payment_method', null, { code: m.code, active: m.active });
      return copy(m);
    },
    async setQr(code, file) {
      const m = methods.find((y) => y.code === code) || fail('not_found');
      if (file) {
        const path = `${code}/qr-${Date.now().toString(36)}.png`;
        images.set(path, await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(file); }));
        m.qr_path = path;
      } else {
        if (m.active && m.currency === 'USD' && !m.account_number && !m.pay_link) fail('invalid_pay_id');
        m.qr_path = '';
      }
      log('settings.payment_qr', null, { code, qr: Boolean(file) });
      return copy(m);
    },
    qrUrl: (path) => images.get(path) || '',
    async setRate(rate, date) {
      if (!(rate >= 50 && rate <= 1000) || !date || date > haitiDay()) fail('invalid_rate');
      log('settings.usd_rate', null, { from: settings.usd_rate, to: rate, date });
      Object.assign(settings, { usd_rate: rate, usd_rate_date: date, rate_updated_at: iso(Date.now()) });
    },
    async detail(id) {
      const s = shops.find((x) => x.id === id) || fail('not_found');
      return { ...copy(s), created_at: iso(Date.now() - 40 * DAY), trial_ends_at: iso(Date.now() - 25 * DAY), banner: banners.get(id) || null, note: notes.get(id) || null,
        max_members: s.kind === 'clinic' ? 5 : 3,
        members: [{ email: s.owner_email, role: 'owner', active: true, mfa: true, since: iso(Date.now() - 40 * DAY) },
          { email: `kesye.${s.id}@egzanp.ht`, role: 'cashier', active: true, mfa: false, since: iso(Date.now() - 20 * DAY) }],
        usage: { members: 2, products: s.kind === 'clinic' ? 12 : 148, patients: s.kind === 'clinic' ? 64 : 0, visits_30d: s.kind === 'clinic' ? 41 : 0, sales_30d: s.kind === 'clinic' ? 3 : 212 },
        requests: requests.filter((r) => r.establishment_id === id).map((r) => ({ ...json(r), reference_full: r.reference })),
        unread: messages.filter((m) => m.establishment_id === id && !m.from_bn && !m.read_at).length };
    },
    async grantDays(id, days, reason) {
      if (!(days >= 1 && days <= 365)) fail('invalid_days');
      if (String(reason || '').trim().length < 3) fail('reason_required');
      const s = shops.find((x) => x.id === id) || fail('not_found');
      s.valid_until = iso(Math.max(Date.now(), Date.parse(s.valid_until)) + days * DAY);
      if (s.status === 'read_only' || s.status === 'grace') s.status = s.plan_code.endsWith('free') ? 'trial' : 'active';
      log('establishment.gift_days', id, { days, reason: reason.trim() });
      return admin.detail(id);
    },
    async setBanner(id, text) { if (text?.trim()) banners.set(id, text.trim()); else banners.delete(id); log('establishment.banner', id, { text: text?.trim() || null }); },
    async setNote(id, text) { if (text?.trim()) notes.set(id, text.trim()); else notes.delete(id); log('establishment.note', id); },
    async admins() { return admins.map((a) => ({ ...a, me: a.email === me()?.email })); },
    async addAdmin(email) {
      const e = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new BackendError('error.noAccount');
      if (admins.some((a) => a.email === e)) fail('already_admin');
      admins.push({ user_id: crypto.randomUUID(), email: e, mfa: false, added_at: iso(Date.now()), added_by: me()?.email });
      log('admin.add', null, { email: e });
      return admin.admins();
    },
    async removeAdmin(id) {
      const a = admins.find((x) => x.user_id === id) || fail('not_found');
      if (a.email === me()?.email) fail('admin_self');
      if (admins.length <= 1) fail('admin_last');
      admins.splice(admins.indexOf(a), 1);
      log('admin.remove', null, { email: a.email });
      return admin.admins();
    },
    async journal(before) { return copy(journal.filter((j) => !before || j.at < before).slice(0, 100)); },
    async inbox() {
      const ids = [...new Set(messages.map((m) => m.establishment_id))];
      return ids.map((id) => {
        const t = thread(id), last = t[t.length - 1];
        return { establishment_id: id, name: nameOf(id), kind: kindOf(id), last_at: last.created_at, last: last.body, last_from_bn: last.from_bn,
          unread: t.filter((m) => !m.from_bn && !m.read_at).length };
      }).sort((a, b) => b.last_at.localeCompare(a.last_at));
    },
    async thread(id) {
      messages.forEach((m) => { if (m.establishment_id === id && !m.from_bn) m.read_at ||= iso(Date.now()); });
      return { establishment: { id, name: nameOf(id), kind: kindOf(id) }, messages: copy(thread(id)) };
    },
    async send(id, body) {
      if (!String(body || '').trim()) fail('invalid_message');
      messages.push({ id: crypto.randomUUID(), establishment_id: id, from_bn: true, body: body.trim(), created_at: iso(Date.now()), by: me()?.email, read_at: null });
      log('message.send', id);
      return admin.thread(id);
    },
  };
  return { bn, admin };
}
