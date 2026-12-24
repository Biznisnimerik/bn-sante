// Kontablite nan memwa: demo ak apèsi SÈLMAN. Li imite 0045; vrè jounal la se sou sèvè a.
import { BackendError } from './backend.js';
import { toHtg } from '../core/sales.js';
import { haitiDay } from './memory-finance.js';

const fail = (code) => { throw new BackendError(`inv.err.${code}`); };
const CHART = [['capital', '101', 'equity'], ['owner', '108', 'equity'], ['retained', '120', 'equity'], ['loan', '164', 'liability'], ['equipment', '215', 'asset'], ['depreciation', '281', 'asset'],
  ['stock', '310', 'asset'], ['suppliers', '401', 'liability'], ['customers', '411', 'asset'], ['patients', '412', 'asset'], ['payroll', '421', 'liability'], ['tax_sales', '445', 'liability'],
  ['bank', '512', 'asset'], ['cash', '530', 'asset'], ['moncash', '531', 'asset'], ['natcash', '532', 'asset'], ['used', '602', 'expense'], ['utilities', '605', 'expense'], ['supplies', '606', 'expense'],
  ['cogs', '607', 'expense'], ['stock_loss', '609', 'expense'], ['rent', '613', 'expense'], ['maintenance', '615', 'expense'], ['transport', '624', 'expense'], ['taxes', '630', 'expense'], ['salaries', '641', 'expense'],
  ['cash_diff', '657', 'expense'], ['other', '658', 'expense'], ['interest', '661', 'expense'], ['amortization', '681', 'expense'],
  ['services', '706', 'income'], ['sales', '707', 'income'], ['discounts', '708', 'income'], ['returns', '709', 'income'], ['other_income', '758', 'income']];
const pay = (m) => ({ moncash: 'moncash', natcash: 'natcash', bank: 'bank', check: 'bank', other: 'owner' })[m] || 'cash';

export function createMemoryAccounting(sales, inventory, expenses) {
  const { once } = inventory.internal, chart = CHART.map(([key, code, type]) => ({ key, code, type, name: null, custom: false }));
  const manual = [], closings = [];
  let no = 0, month = 10;
  const today = () => haitiDay(new Date().toISOString());
  const closed = () => closings.filter((c) => !c.reopened).map((c) => c.to).sort().at(-1) || '';
  const range = (a, b) => { if (!a || !b || a > b) fail('invalid_range'); };
  const fy = (d) => { const y = Number(d.slice(0, 4)), s = (n) => `${n}-${String(month).padStart(2, '0')}-01`; return s(y) <= d ? s(y) : s(y - 1); };

  function book(to) {
    const { settings, list, debts } = sales.accountingFacts(), rates = { USD: settings.usd_rate, DOP: settings.dop_rate }, out = [];
    const htg = (v, c) => toHtg(v, c, rates);
    const add = (at, src, sid, ref, memo, lines) => { const day = at.length === 10 ? at : haitiDay(at); for (const [k, v] of lines) if (day <= to && v !== 0) out.push({ day, src, sid, ref, memo, k, v }); };
    for (const s of list) {
      const tax = s.tax_minor || 0, got = {};
      for (const p of s.payments || []) got[pay(p.method)] = (got[pay(p.method)] || 0) + htg(p.amount_minor, p.currency);
      if (s.change_minor) got.cash = (got.cash || 0) - s.change_minor;
      const lines = [...Object.entries(got), ['customers', s.credit_minor || 0], ['sales', tax - s.total_minor], ['tax_sales', -tax]];
      add(s.created_at, 'sale', s.id, String(s.receipt_no), null, lines);
      if (s.void) add(s.void.at || s.created_at, 'sale_void', s.id, String(s.receipt_no), s.void.reason || null, lines.map(([k, v]) => [k, -v]));
      for (const r of s.returns || []) {
        const rt = s.total_minor ? Math.round((r.refund_minor * tax) / s.total_minor) : 0, debt = r.debt_part_minor || 0;
        add(r.at, 'return', `${s.id}:${r.at}`, String(s.receipt_no), r.reason || null, [['returns', r.refund_minor - rt], ['tax_sales', rt], ['customers', -debt], [pay(r.method), debt - r.refund_minor]]);
      }
    }
    for (const d of debts) add(d.at, 'debt', d.id, d.reference, d.name, [[pay(d.method), d.amount], ['customers', -d.amount]]);
    for (const p of inventory.internal.items) for (const l of p.lots) {
      if (!l.cost) continue;
      const unit = htg(l.cost.cost_minor, l.cost.currency) / l.cost.quantity, moves = inventory.internal.moves.filter((m) => m.lot_id === l.id);
      const before = l.on_hand - moves.reduce((n, m) => n + m.delta, 0);
      if (before) add(moves.at(-1)?.created_at || new Date().toISOString(), 'stock_in', `${l.id}:0`, null, null, [['stock', Math.round(before * unit)], ['owner', -Math.round(before * unit)]]);
      for (const m of moves) {
        const v = Math.round(m.delta * unit), other = ['sale', 'void', 'return'].includes(m.kind) ? 'cogs' : m.kind === 'in' ? (/^Resepsyon #/.test(m.note || '') ? 'suppliers' : 'owner') : m.kind === 'out' && m.reason === 'used' ? 'used' : 'stock_loss';
        add(m.created_at, `stock_${m.kind}`, String(m.id), null, m.note, [['stock', v], [other, -v]]);
      }
    }
    for (const e of inventory.internal.supplierEntries || []) if (e.kind === 'payment') { const v = htg(-e.amount_minor, e.currency); add(e.created_at, 'supplier_pay', e.id, e.reference, null, [['suppliers', v], [pay(e.method), -v]]); }
    for (const e of expenses()) {
      const v = htg(e.amount_minor, e.currency); if (v === null) continue;
      add(e.spent_on, 'expense', e.id, String(e.no), e.note, [[e.category, v], [pay(e.method), -v]]);
      if (e.voided) add(e.spent_on, 'expense_void', e.id, String(e.no), e.note, [[e.category, -v], [pay(e.method), v]]);
    }
    for (const e of manual) add(e.day, 'manual', e.id, e.ref || String(e.no), e.memo, e.lines.map((l) => [l.account, l.amount]));
    return out;
  }
  const insert = (x) => { manual.push({ ...x, no: ++no }); return { id: x.id, no }; };

  return {
    overview: async (_, from, to) => {
      range(from, to);
      const b = book(to), fa = fy(from), fb = fy(to), s = (k, f) => b.filter((x) => x.k === k && f(x)).reduce((n, x) => n + x.v, 0), inside = (x) => x.day >= from, c = closings.filter((x) => !x.reopened).at(-1);
      return { from, to, fy_from: fb, fy_month: month, no_cost: 0, no_rate: 0, closing: c ? { id: c.id, to: c.to, at: c.at, drift: false } : null,
        accounts: [...chart].sort((x, y) => x.code.localeCompare(y.code)).map((a) => ({ ...a, open: s(a.key, (x) => x.day < from), debit: s(a.key, (x) => inside(x) && x.v > 0), credit: -s(a.key, (x) => inside(x) && x.v < 0),
          fy_open: s(a.key, (x) => x.day < fa), fy_to: s(a.key, (x) => x.day < fb) })) };
    },
    journal: async (_, from, to, account = null, offset = 0, limit = 100) => {
      range(from, to);
      const map = new Map();
      for (const x of book(to)) {
        if (x.day < from) continue;
        const id = `${x.day}|${x.src}|${x.sid}`, e = map.get(id) || { day: x.day, src: x.src, sid: x.sid, ref: x.ref, memo: x.memo, lines: [], own: 0 };
        const l = e.lines.find((v) => v.k === x.k); if (l) l.v += x.v; else e.lines.push({ k: x.k, v: x.v });
        if (x.k === account) e.own += x.v;
        map.set(id, e);
      }
      const rows = [...map.values()].filter((e) => !account || e.lines.some((l) => l.k === account)).sort((a, b) => b.day.localeCompare(a.day) || a.src.localeCompare(b.src));
      return { total: rows.length, rows: rows.slice(offset, offset + limit).map((e) => { const m = e.src === 'manual' && manual.find((v) => v.id === e.sid);
        return { ...e, lines: e.lines.sort((a, b) => b.v - a.v), no: m?.no, reverses: m?.reverses || null, reversed: Boolean(m && manual.some((v) => v.reverses === m.id)) }; }) };
    },
    addEntry: async (_, op, x) => once(op, ['acc_entry', x], () => {
      if (!x.day || x.day > today()) fail('invalid_date'); if (x.day <= closed()) fail('period_closed');
      if (!x.memo || x.memo.trim().length < 3 || !(x.lines?.length > 1) || x.lines.some((l) => !l.amount || l.account === 'retained' || !chart.some((a) => a.key === l.account))) fail('invalid_entry');
      if (x.lines.reduce((n, l) => n + l.amount, 0)) fail('entry_unbalanced');
      return insert({ id: op, ...x });
    }),
    reverseEntry: async (_, op, id, reason) => once(op, ['acc_reverse', id, reason], () => {
      if (!reason || reason.trim().length < 3) fail('invalid_reason');
      const e = manual.find((v) => v.id === id) || fail('not_found'); if (e.reverses || manual.some((v) => v.reverses === id)) fail('already_voided');
      return insert({ id: op, day: e.day <= closed() ? today() : e.day, memo: `↺ ${e.no}: ${reason.trim()}`, ref: e.ref, reverses: id, lines: e.lines.map((l) => ({ ...l, amount: -l.amount })) });
    }),
    saveAccount: async (_, x) => {
      if (!/^[0-9]{1,8}$/.test(x.code || '') || (!x.key && (!x.type || !(x.name?.trim().length > 1)))) fail('invalid_account');
      if (chart.some((a) => a.code === x.code && a.key !== x.key)) fail('account_code_used');
      const a = x.key ? chart.find((v) => v.key === x.key) || fail('not_found') : { key: `c_${crypto.randomUUID().replaceAll('-', '')}`, type: x.type, custom: true };
      Object.assign(a, { code: x.code, name: x.name?.trim() || null }); if (!x.key) chart.push(a);
      return a.key;
    },
    saveYear: async (_, m) => { month = m; },
    close: async (_, id, to) => { if (!to || to >= today() || to <= closed()) fail('invalid_date'); closings.push({ id, to, at: new Date().toISOString() }); },
    reopen: async (_, id, reason) => { if (!reason || reason.trim().length < 3) fail('invalid_reason'); (closings.find((c) => c.id === id) || fail('not_found')).reopened = true; },
  };
}
