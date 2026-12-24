// Vant nan memwa: mòd demonstrasyon ak apèsi a SÈLMAN. Anyen pa sove.
// Moun ki sèvi ak demo a se "pwopriyetè", kidonk pa gen apwobasyon pou mande.
import { BackendError } from './backend.js';
import { bucket, sortLots } from '../core/inventory.js';
import { totals, tender, toHtg, ratesOf, lineRefund } from '../core/sales.js';

const fail = (code) => { throw new BackendError(`inv.err.${code}`); };
const copy = (v) => JSON.parse(JSON.stringify(v));
const CURS = ['HTG', 'USD', 'DOP'];

export function createMemorySales(inventory, { establishment = () => ({ name: 'Famasi Demo', city: 'Cap-Haïtien' }) } = {}) {
  const { items, move, today, once } = inventory.internal;
  const settings = { max_discount_bp: 0, tax_enabled: false, tax_rate_bp: 1000, tax_included: true, tax_number: null, usd_rate: null, dop_rate: null, receipt_footer: null, cash_mode: 'direct' };
  const exempt = new Set(), customers = [], sessions = [], sales = [], money = [], entries = [], quarantine = [];
  const debts = [];
  let serial = 0;
  const id = (p) => `${p}-${++serial}`;
  const now = () => new Date().toISOString();
  const rates = () => ratesOf(settings);
  const balance = (c) => entries.filter((e) => e.customer === c).reduce((n, e) => n + e.amount, 0);
  const open = () => sessions.find((s) => !s.closed_at);
  // Mòd dirèk: menm jan ak private.my_open_cash, nou ouvri yon kès dirèk otomatikman
  const mustOpen = () => open() || (settings.cash_mode === 'direct'
    ? (sessions.push({ id: id('cash'), opened_at: now(), opening: {}, is_direct: true }), open()) : fail('cash_closed'));
  const sale = (sid) => sales.find((s) => s.id === sid) || fail('not_found');
  const expected = (s) => Object.fromEntries(CURS.map((c) => [c, (s.opening[c] || 0)
    + money.filter((m) => m.session === s.id && m.method === 'cash' && m.currency === c).reduce((n, m) => n + m.amount, 0)]));
  const htg = (minor, currency) => { const v = toHtg(minor, currency, rates()); return v === null ? fail('rate_missing') : v; };

  function quote(x) {
    if (!x.lines?.length) fail('empty_cart');
    if (!(x.discount_bp >= 0 && x.discount_bp <= 10000)) fail('invalid_discount');
    const lines = x.lines.map((l) => {
      const p = items.find((i) => i.id === l.product_id) || fail('not_found');
      if (p.status !== 'active') fail('archived');
      const unit = p.units.find((u) => u.level === l.level) || fail('invalid_units');
      if (unit.price_minor === null || unit.price_minor === undefined) fail('no_price');
      if (!Number.isInteger(l.quantity) || l.quantity < 1) fail('invalid_quantity');
      return { product_id: p.id, name: p.name, level: unit.level, factor: unit.factor, base_unit: p.base_unit, quantity: l.quantity,
        unit_price_minor: htg(unit.price_minor, p.currency), regulated: p.is_regulated, tax_exempt: exempt.has(p.id) };
    });
    const q = totals(lines, x.discount_bp || 0, settings);
    const credit = x.credit_minor || 0;
    if (credit < 0 || credit > q.total_minor) fail('invalid_amount');
    if (credit > 0 && !x.customer_id) fail('customer_required');
    return { ...q, credit_minor: credit, customer_id: x.customer_id || null, needs: [] };
  }
  const conflicts = [];
  function create(x, offline = false) {
    const session = mustOpen();
    const q = quote(x);
    const found = [];
    if (offline && (x.customer_id || x.credit_minor)) fail('offline_not_allowed');
    if (x.expected_total_minor !== q.total_minor) { if (!offline) fail('price_changed'); found.push(['price_changed', { phone_total_minor: x.expected_total_minor, server_total_minor: q.total_minor }]); }
    const due = q.total_minor - q.credit_minor;
    const result = tender(x.payments, due, rates());
    if (result.error === 'payment_short' && offline) found.push(['payment_short', { due_minor: due, received_minor: result.tendered }]);
    else if (result.error) fail(result.error);
    for (const p of x.payments) {
      if (p.method !== 'cash' && money.some((m) => m.method === p.method && m.reference?.toUpperCase() === p.reference.trim().toUpperCase())) fail('reference_used');
    }
    // Nou verifye tout stock la anvan nou ekri anyen
    const need = new Map();
    for (const l of q.lines) need.set(l.product_id, (need.get(l.product_id) || 0) + l.quantity * l.factor);
    for (const [pid, qty] of need) {
      const usable = items.find((p) => p.id === pid).lots.filter((l) => bucket(l.expiry, today()) !== 'expired').reduce((n, l) => n + l.on_hand, 0);
      if (usable < qty) { if (!offline) fail('stock_insufficient'); found.push(['stock_short', { product_id: pid, missing_base_qty: qty - usable }]); }
    }
    const record = { ...q, id: id('sale'), receipt_no: sales.length + 1, session: session.id, change_minor: result.change, paid_minor: due, created_at: now(),
      payments: x.payments.map((p) => ({ ...p, reference: p.reference?.trim() || null })), void: null, returns: [] };
    for (const line of record.lines) {
      const p = items.find((i) => i.id === line.product_id);
      let left = line.quantity * line.factor;
      line.allocations = [];
      line.returned = 0;
      for (const lot of sortLots(p.lots.filter((l) => l.on_hand > 0 && bucket(l.expiry, today()) !== 'expired'))) {
        if (!left) break;
        const real = p.lots.find((l) => l.id === lot.id);
        const take = Math.min(left, real.on_hand);
        move(p, real, 'sale', -take, line.level, line.factor, { note: `#${record.receipt_no}` });
        line.allocations.push({ lot: real.id, qty: take });
        left -= take;
      }
    }
    for (const p of record.payments) money.push({ session: session.id, sale: record.id, method: p.method, currency: p.currency, amount: p.amount_minor, reference: p.reference });
    if (result.change) money.push({ session: session.id, sale: record.id, method: 'cash', currency: 'HTG', amount: -result.change });
    if (q.credit_minor) entries.push({ customer: q.customer_id, amount: q.credit_minor });
    sales.push(record);
    for (const [kind, detail] of found) conflicts.push({ id: id('cf'), kind, detail, created_at: now(), receipt_no: record.receipt_no, total_minor: record.total_minor, resolved: false });
    return { sale_id: record.id, receipt_no: record.receipt_no, change_minor: result.change, ...(offline ? { conflicts: found.length } : {}) };
  }
  const live = (list) => list.filter((s) => !s.void);

  return {
    syncOffline: async (_, op, x) => once(op, ['offline', x], () => create(x, true)),
    conflicts: async (_, openOnly = true) => copy(conflicts.filter((c) => !openOnly || !c.resolved)),
    resolveConflict: async (_, op, cid, note) => once(op, ['resolve', cid, note], () => {
      const c = conflicts.find((k) => k.id === cid) || fail('not_found');
      if (String(note || '').trim().length < 3) fail('reason_required');
      if (c.resolved) fail('already_resolved');
      Object.assign(c, { resolved: true, resolution: note.trim() });
      return { ok: true };
    }),
    snapshot: async () => {
      const mine = open();
      const todays = live(sales);
      return copy({ settings, exempt: [...exempt], last_counted: [...sessions].reverse().find((x) => x.closed_at)?.counted || null,
        session: mine ? { id: mine.id, opened_at: mine.opened_at, opening: mine.opening, sales_count: todays.filter((s) => s.session === mine.id).length, expected: expected(mine) } : null,
        sessions: [...sessions].reverse().slice(0, 20).map((s) => {
          const own = todays.filter((x) => x.session === s.id);
          return { id: s.id, email: 'demo', mine: true, opened_at: s.opened_at, closed_at: s.closed_at || null, note: s.note || null,
            counted: s.counted || null, expected: s.expected || expected(s), sales_count: own.length, sales_total_minor: own.reduce((n, x) => n + x.total_minor, 0) };
        }),
        customers: customers.map((c) => ({ ...c, balance_minor: balance(c.id) })).sort((a, b) => a.name.localeCompare(b.name)),
        approvals: [],
        quarantine: quarantine.filter((r) => !r.decision),
        today: { count: todays.length, total_minor: todays.reduce((n, s) => n + s.total_minor, 0), credit_minor: todays.reduce((n, s) => n + s.credit_minor, 0),
          refunds_minor: sales.flatMap((s) => s.returns).reduce((n, r) => n + r.refund_minor, 0) } });
    },
    // Done brit pou rapò finansye a (demo sèlman). Pri a pran nan lo yo.
    accountingFacts: () => ({ settings, list: sales, debts }),
    financeFacts: async () => {
      const lotCost = (lotId) => { for (const p of items) { const l = p.lots.find((x) => x.id === lotId); if (l) return l.cost; } return null; };
      const lineCost = (line) => {
        const out = {}; let unknown = 0;
        for (const a of line.allocations || []) {
          const c = lotCost(a.lot);
          if (!c) { unknown++; continue; }
          out[c.currency] = (out[c.currency] || 0) + Math.round(a.qty * c.cost_minor / c.quantity);
        }
        return { cost: out, unknown };
      };
      return copy({ rates: rates(),
        sales: sales.map((x) => ({ id: x.id, at: x.created_at, void: Boolean(x.void), total_minor: x.total_minor, tax_minor: x.tax_minor || 0, discount_minor: x.discount_minor || 0,
          credit_minor: x.credit_minor || 0, lines: x.lines.map((l) => ({ line_no: l.line_no, quantity: l.quantity, ...lineCost(l) })), returns: x.returns.map((r) => ({ at: r.at, refund_minor: r.refund_minor })) })),
        restocks: quarantine.filter((q) => q.decision === 'restock').map((q) => ({ sale: q.sale, line_no: q.line_no, quantity: q.quantity, at: q.created_at })) });
    },
    // Vant demo yo an inite baz (pou BN Stock Intelligence).
    demandFacts: async () => sales.map((x) => ({ void: Boolean(x.void),
      day: new Date(x.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' }),
      lines: x.lines.map((l) => ({ product_id: l.product_id, base: l.quantity * l.factor })) })),
    saveSettings: async (_, next) => { Object.assign(settings, next); },
    setCashMode: async (_, mode) => { settings.cash_mode = mode; },
    setProductTax: async (_, product, value) => { if (value) exempt.add(product); else exempt.delete(product); },
    saveCustomer: async (_, c) => {
      if (!c.name || c.name.trim().length < 2) fail('invalid');
      const old = customers.find((x) => x.id === c.id);
      const next = { id: c.id, name: c.name.trim(), phone: c.phone?.trim() || null, credit_limit_minor: c.credit_limit_minor ?? old?.credit_limit_minor ?? 0 };
      if (old) Object.assign(old, next); else customers.push(next);
      return c.id;
    },
    openCash: async (_, op, opening) => once(op, ['cash_open', opening], () => {
      if (open()?.is_direct) open().closed_at = now();   // menm jan ak sèvè a (0044)
      if (open()) fail('cash_already_open');
      const s = { id: id('cash'), opened_at: now(), opening: { HTG: 0, USD: 0, DOP: 0, ...opening } };
      sessions.push(s);
      return { session_id: s.id };
    }),
    closeCash: async (_, op, sid, counted, note) => once(op, ['cash_close', sid, counted, note], () => {
      const s = sessions.find((x) => x.id === sid) || fail('not_found');
      if (s.closed_at) fail('cash_closed');
      Object.assign(s, { expected: expected(s), counted: { HTG: 0, USD: 0, DOP: 0, ...counted }, closed_at: now(), note: note || null });
      return { counted: s.counted, expected: s.expected };
    }),
    quote: async (_, x) => copy(quote(x)),
    requestApproval: async () => fail('approval_not_needed'),
    decideApproval: async () => fail('approval_invalid'),
    create: async (_, op, x) => once(op, ['sale', x], () => create(x)),
    voidSale: async (_, op, sid, reason) => once(op, ['void', sid, reason], () => {
      const s = sale(sid);
      if (s.void) fail('already_voided');
      if (s.returns.length) fail('has_returns');
      if (sessions.find((x) => x.id === s.session).closed_at) fail('void_closed');
      if (s.credit_minor && balance(s.customer_id) < s.credit_minor) fail('debt_paid');
      if (!reason || reason.trim().length < 3) fail('note_required');
      for (const line of s.lines) {
        const p = items.find((i) => i.id === line.product_id);
        for (const a of line.allocations) move(p, p.lots.find((l) => l.id === a.lot), 'void', a.qty, line.level, line.factor, { note: `#${s.receipt_no}` });
      }
      for (const m of money.filter((x) => x.sale === sid)) money.push({ ...m, amount: -m.amount, reference: null });
      if (s.credit_minor) entries.push({ customer: s.customer_id, amount: -s.credit_minor });
      s.void = { reason: reason.trim(), at: now() };
      return { voided: true };
    }),
    returnSale: async (_, op, x) => once(op, ['return', x], () => {
      const s = sale(x.sale);
      if (s.void) fail('already_voided');
      if (!x.reason || x.reason.trim().length < 3) fail('note_required');
      if (!x.lines?.length) fail('invalid_quantity');
      const parts = x.lines.map((l) => {
        const line = s.lines.find((i) => i.line_no === l.line_no) || fail('not_found');
        if (!Number.isInteger(l.quantity) || l.quantity < 1 || line.returned + l.quantity > line.quantity) fail('return_too_many');
        return { line, quantity: l.quantity, refund: lineRefund(line.total_minor, line.quantity, line.returned, l.quantity) };
      });
      const refund = parts.reduce((n, p) => n + p.refund, 0);
      const debt = s.credit_minor ? Math.max(0, Math.min(refund, s.credit_minor - s.returns.reduce((n, r) => n + r.debt_part_minor, 0), balance(s.customer_id))) : 0;
      const cashBack = refund - debt;
      let session = null;
      if (cashBack > 0) {
        if (!['cash', 'moncash', 'natcash'].includes(x.method)) fail('invalid_payment');
        session = mustOpen();
      }
      for (const part of parts) {
        part.line.returned += part.quantity;
        quarantine.push({ id: id('ret'), sale: s.id, line_no: part.line.line_no, receipt_no: s.receipt_no, name: part.line.name, level: part.line.level,
          base_unit: part.line.base_unit, quantity: part.quantity, reason: x.reason.trim(), created_at: now(), regulated: part.line.regulated, decision: null });
      }
      s.returns.push({ refund_minor: refund, debt_part_minor: debt, method: cashBack ? x.method : null, reason: x.reason.trim(), at: now() });
      if (cashBack) money.push({ session: session.id, sale: s.id, method: x.method, currency: 'HTG', amount: -cashBack });
      if (debt) entries.push({ customer: s.customer_id, amount: -debt });
      return { refund_minor: refund, debt_part_minor: debt, money_minor: cashBack };
    }),
    decideReturn: async (_, op, rid, decision, note) => once(op, ['decide', rid, decision, note], () => {
      const r = quarantine.find((q) => q.id === rid) || fail('not_found');
      if (r.decision) fail('already_decided');
      if (decision === 'discard' && !note?.trim()) fail('note_required');
      if (decision === 'restock') {
        const line = sale(r.sale).lines.find((l) => l.line_no === r.line_no);
        const p = items.find((i) => i.id === line.product_id);
        let skip = quarantine.filter((q) => q.sale === r.sale && q.line_no === r.line_no && q.decision === 'restock').reduce((n, q) => n + q.quantity, 0) * line.factor;
        let left = r.quantity * line.factor;
        const plan = [];
        for (const a of [...line.allocations].reverse()) {
          if (!left) break;
          const used = Math.min(skip, a.qty);
          skip -= used;
          const take = Math.min(left, a.qty - used);
          if (!take) continue;
          const lot = p.lots.find((l) => l.id === a.lot);
          if (bucket(lot.expiry, today()) === 'expired') fail('already_expired');
          plan.push({ lot, take });
          left -= take;
        }
        for (const { lot, take } of plan) move(p, lot, 'return', take, line.level, line.factor, { note: `#${r.receipt_no}` });
      }
      r.decision = decision;
      return { decision };
    }),
    debtPayment: async (_, op, customer, pay) => once(op, ['debt', customer, pay], () => {
      const session = mustOpen();
      if (pay.method !== 'cash' && !(pay.reference?.trim().length >= 3)) fail('reference_required');
      const value = htg(pay.amount_minor, pay.currency);
      if (value < 1 || value > balance(customer)) fail('payment_over');
      money.push({ session: session.id, method: pay.method, currency: pay.currency, amount: pay.amount_minor, reference: pay.reference || null });
      entries.push({ customer, amount: -value });
      debts.push({ id: op, at: now(), method: pay.method, amount: value, reference: pay.reference || null, name: customers.find((c) => c.id === customer)?.name || null });
      return { balance_minor: balance(customer) };
    }),
    list: async (_, before, receipt) => copy([...sales].reverse().filter((s) => (!before || s.receipt_no < before) && (!receipt || s.receipt_no === receipt)).slice(0, 30)
      .map((s) => ({ id: s.id, receipt_no: s.receipt_no, total_minor: s.total_minor, credit_minor: s.credit_minor, created_at: s.created_at,
        customer_name: customers.find((c) => c.id === s.customer_id)?.name || null, voided: Boolean(s.void), returned_minor: s.returns.reduce((n, r) => n + r.refund_minor, 0) }))),
    detail: async (_, sid) => {
      const s = sale(sid);
      return copy({ ...s, establishment: establishment(), cashier: 'demo', approved: false, tax_number: settings.tax_number, footer: settings.receipt_footer,
        customer_name: customers.find((c) => c.id === s.customer_id)?.name || null, session_open: !sessions.find((x) => x.id === s.session).closed_at,
        payments: s.payments.map(({ method, currency, amount_minor, reference }) => ({ method, currency, amount_minor, reference })) });
    },
  };
}
