// Acha nan memwa: mòd demonstrasyon ak apèsi a SÈLMAN. Anyen pa sove.
import { BackendError } from './backend.js';

const fail = (code) => { throw new BackendError(`inv.err.${code}`); };
const copy = (v) => JSON.parse(JSON.stringify(v));
const CURS = ['HTG', 'USD', 'DOP'];
const nat = (v, lo, hi, err = 'invalid_quantity') => { if (!Number.isInteger(v) || v < lo || v > hi) fail(err); return v; };

export function createMemoryPurchasing(inventory) {
  const { items, today, once } = inventory.internal;
  const suppliers = [], orders = [], receipts = [], entries = [];
  inventory.internal.supplierEntries = entries;   // pou kontablite demo a
  let serial = 0, poNo = 0, rcNo = 0;
  const id = (p) => `${p}-${++serial}`;
  const now = () => new Date().toISOString();
  const sup = (sid) => suppliers.find((s) => s.id === sid) || fail('not_found');
  const po = (pid) => orders.find((o) => o.id === pid) || fail('not_found');
  const product = (pid) => items.find((p) => p.id === pid) || fail('not_found');
  const balance = (sid, cur) => entries.filter((e) => e.supplier_id === sid && e.currency === cur).reduce((n, e) => n + e.amount_minor, 0);
  const received = (pid, ln) => receipts.filter((r) => r.po_id === pid).flatMap((r) => r.lines).filter((l) => l.po_line_no === ln).reduce((n, l) => n + l.quantity, 0);
  const poTotal = (o) => o.lines.reduce((n, l) => n + l.quantity * l.unit_cost_minor, 0);

  function checkLines(lines, { withPo } = {}) {
    if (!Array.isArray(lines) || lines.length < 1 || lines.length > 200) fail('invalid_operation');
    const seen = new Set();
    return lines.map((l, i) => {
      const p = product(l.product_id);
      if (p.status !== 'active') fail('archived');
      const level = l.level || 'base';
      if (!p.units.some((u) => u.level === level)) fail('invalid_units');
      const quantity = nat(l.quantity, 1, 1000000, 'invalid_quantity');
      const unit_cost_minor = nat(l.unit_cost_minor, 0, 100000000000, 'invalid_cost');
      if (quantity * unit_cost_minor > 100000000000) fail('invalid_cost');
      if (!withPo) { const k = `${p.id}|${level}`; if (seen.has(k)) fail('duplicate_line'); seen.add(k); }
      return { line_no: i + 1, product_id: p.id, level, quantity, unit_cost_minor };
    });
  }

  return {
    snapshot: async () => copy({
      suppliers: suppliers.map((s) => ({ ...s, balances: Object.fromEntries(CURS.map((c) => [c, balance(s.id, c)]).filter(([, v]) => v !== 0)) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      orders: orders.slice().sort((a, b) => b.no - a.no).map((o) => ({ id: o.id, no: o.no, supplier_id: o.supplier_id, status: o.status, currency: o.currency,
        expected_date: o.expected_date, created_at: o.created_at, ordered_at: o.ordered_at, total_minor: poTotal(o), lines: o.lines.length })),
      receipts: receipts.slice().sort((a, b) => b.no - a.no).map(({ lines, note, ...r }) => r),
    }),
    saveSupplier: async (_, x) => {
      const name = (x.name || '').trim();
      if (!x.id || name.length < 2 || name.length > 120) fail('invalid_operation');
      const status = x.status || 'active';
      if (status === 'active' && suppliers.some((s) => s.id !== x.id && s.status === 'active' && s.name.toLowerCase() === name.toLowerCase())) fail('duplicate_name');
      const row = { id: x.id, name, phone: x.phone || null, email: x.email || null, address: x.address || null, notes: x.notes || null, status };
      const old = suppliers.find((s) => s.id === x.id);
      if (old) Object.assign(old, row); else suppliers.push({ ...row, created_at: now() });
      return x.id;
    },
    savePo: async (_, x) => {
      const s = suppliers.find((v) => v.id === x.supplier_id && v.status === 'active') || fail('not_found');
      if (!CURS.includes(x.currency)) fail('invalid_currency');
      const lines = checkLines(x.lines);
      const old = orders.find((o) => o.id === x.id);
      if (old) {
        if (old.status !== 'draft') fail('not_draft');
        Object.assign(old, { supplier_id: s.id, currency: x.currency, expected_date: x.expected_date || null, note: x.note || null, lines });
      } else orders.push({ id: x.id, no: ++poNo, supplier_id: s.id, status: 'draft', currency: x.currency, expected_date: x.expected_date || null,
        note: x.note || null, created_at: now(), ordered_at: null, lines });
      return x.id;
    },
    orderPo: async (_, pid) => { const o = po(pid); if (o.status !== 'draft') fail('invalid_state'); o.status = 'ordered'; o.ordered_at = now(); },
    cancelPo: async (_, pid) => {
      const o = po(pid);
      if (!['draft', 'ordered'].includes(o.status)) fail('invalid_state');
      if (receipts.some((r) => r.po_id === pid)) fail('has_receipts');
      o.status = 'cancelled';
    },
    closePo: async (_, pid) => { const o = po(pid); if (o.status !== 'partial') fail('invalid_state'); o.status = 'closed'; },
    receive: async (_, op, x) => once(op, ['receive', x], () => {
      const s = sup(x.supplier_id);
      const o = x.po_id ? po(x.po_id) : null;
      if (o) {
        if (!['ordered', 'partial'].includes(o.status)) fail('invalid_state');
        if (o.supplier_id !== s.id) fail('supplier_mismatch');
        if (x.currency && x.currency !== o.currency) fail('invalid_currency');
      } else if (!CURS.includes(x.currency)) fail('invalid_currency');
      const currency = o ? o.currency : x.currency;
      const inv = (x.invoice_no || '').trim() || null;
      if (inv && receipts.some((r) => r.supplier_id === s.id && r.invoice_no?.toLowerCase() === inv.toLowerCase())) fail('duplicate_invoice');
      const base = checkLines(x.lines, { withPo: Boolean(o) });
      const lines = base.map((l, i) => {
        const raw = x.lines[i];
        if (!o) { if (raw.po_line_no != null) fail('invalid_operation'); return { ...l, po_line_no: null }; }
        const pl = o.lines.find((v) => v.line_no === raw.po_line_no);
        if (!pl || pl.product_id !== l.product_id || pl.level !== l.level) fail('po_line_mismatch');
        const got = base.reduce((n, v, j) => n + (x.lines[j].po_line_no === pl.line_no ? v.quantity : 0), 0);
        if (received(o.id, pl.line_no) + got > pl.quantity) fail('over_receipt');
        return { ...l, po_line_no: pl.line_no };
      });
      const total = lines.reduce((n, l) => n + l.quantity * l.unit_cost_minor, 0);
      const stage = lines.map((l, i) => {
        const p = product(l.product_id), raw = x.lines[i];
        return { product_id: p.id, level: l.level, quantity: l.quantity, lot_number: raw.lot_number || null, expiry: raw.expiry || null,
          cost_minor: l.unit_cost_minor * l.quantity, cost_currency: currency, supplier: s.name };
      });
      const rno = ++rcNo, rid = op;
      for (const e of stage) inventory.stockIn(null, `${op}:${e.product_id}:${e.level}:${e.lot_number}`, e);
      receipts.push({ id: rid, no: rno, supplier_id: s.id, po_id: o?.id || null, invoice_no: inv, currency, total_minor: total, note: x.note || null, created_at: now(),
        lines: lines.map((l, i) => ({ ...l, lot_number: x.lines[i].lot_number || null, expiry: x.lines[i].expiry || null })) });
      if (total > 0) entries.push({ id: `${rid}:inv`, supplier_id: s.id, kind: 'invoice', currency, amount_minor: total, receipt_id: rid, created_at: now() });
      let st = null;
      if (o) { st = o.lines.some((pl) => received(o.id, pl.line_no) < pl.quantity) ? 'partial' : 'received'; o.status = st; }
      return { receipt_id: rid, no: rno, total_minor: total, po_status: st };
    }),
    paySupplier: async (_, op, x) => once(op, ['pay', x], () => {
      sup(x.supplier_id);
      if (!CURS.includes(x.currency)) fail('invalid_currency');
      const amt = nat(x.amount_minor, 1, 100000000000000, 'invalid_amount');
      const bal = balance(x.supplier_id, x.currency);
      if (amt > bal) fail('overpay');
      entries.push({ id: op, supplier_id: x.supplier_id, kind: 'payment', currency: x.currency, amount_minor: -amt, method: x.method || 'cash',
        reference: x.reference || null, note: x.note || null, created_at: now() });
      return { entry_id: op, balance_minor: bal - amt };
    }),
    poDetail: async (_, pid) => {
      const o = po(pid);
      return copy({ ...o, lines: o.lines.map((l) => ({ ...l, received: received(o.id, l.line_no) })),
        receipts: receipts.filter((r) => r.po_id === o.id).map(({ id: rid, no, invoice_no, total_minor, created_at }) => ({ id: rid, no, invoice_no, total_minor, created_at })) });
    },
    receiptDetail: async (_, rid) => {
      const r = receipts.find((v) => v.id === rid) || fail('not_found');
      return copy({ ...r, lines: r.lines.map((l) => ({ ...l, name: product(l.product_id).name })) });
    },
    ledger: async (_, sid) => { sup(sid); return copy(entries.filter((e) => e.supplier_id === sid).slice().reverse().map((e) => ({ ...e, at: e.created_at,
      receipt_no: receipts.find((r) => r.id === e.receipt_id)?.no ?? null, invoice_no: receipts.find((r) => r.id === e.receipt_id)?.invoice_no ?? null }))); },
    costHistory: async (_, pid) => {
      product(pid);
      const rows = receipts.flatMap((r) => r.lines.filter((l) => l.product_id === pid).map((l) => ({ receipt_id: r.id, receipt_no: r.no, at: r.created_at,
        supplier: sup(r.supplier_id).name, currency: r.currency, level: l.level, quantity: l.quantity, unit_cost_minor: l.unit_cost_minor,
        factor: product(pid).units.find((u) => u.level === l.level)?.factor || 1 })));
      const average = {};
      for (const c of CURS) {
        const r = rows.filter((v) => v.currency === c);
        const q = r.reduce((n, v) => n + v.quantity * v.factor, 0);
        if (q) average[c] = Math.round(r.reduce((n, v) => n + v.quantity * v.unit_cost_minor, 0) / q * 100) / 100;
      }
      return copy({ history: rows.reverse().map(({ factor, ...v }) => ({ ...v, per_base_minor: v.unit_cost_minor / factor })), average });
    },
    today,
  };
}
