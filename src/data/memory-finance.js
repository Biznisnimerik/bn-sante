// Finans nan memwa: demo ak apèsi SÈLMAN. Li imite rapò 0009 la; vrè kalkil la se sou sèvè a.
import { BackendError } from './backend.js';
import { toHtg } from '../core/sales.js';
import { createMemoryAccounting } from './memory-accounting.js';

const fail = (code) => { throw new BackendError(`inv.err.${code}`); };
const copy = (v) => JSON.parse(JSON.stringify(v));
const CATS = ['rent', 'salaries', 'utilities', 'transport', 'supplies', 'taxes', 'maintenance', 'other'];
const CURS = ['HTG', 'USD', 'DOP'];
export const haitiDay = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' });
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const span = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 864e5);

export function createMemoryFinance(sales, inventory) {
  const { once } = inventory.internal;
  const expenses = [];
  let no = 0;
  const today = () => haitiDay(new Date().toISOString());
  const range = (from, to) => { if (!from || !to || from > to || span(from, to) > 400) fail('invalid_range'); };

  return {
    accounting: createMemoryAccounting(sales, inventory, () => expenses),
    addExpense: async (_, op, x) => once(op, ['expense', x], () => {
      if (!CATS.includes(x.category)) fail('invalid_category');
      if (!Number.isInteger(x.amount_minor) || x.amount_minor < 1 || x.amount_minor > 1e12) fail('invalid_amount');
      if (!CURS.includes(x.currency)) fail('invalid_currency');
      if (!x.spent_on || x.spent_on > today() || span(x.spent_on, today()) > 400) fail('invalid_date');
      expenses.push({ id: op, no: ++no, category: x.category, amount_minor: x.amount_minor, currency: x.currency, spent_on: x.spent_on, method: x.method || null,
        note: x.note || null, created_at: new Date().toISOString(), voided: false, void_reason: null });
      return { id: op, no };
    }),
    voidExpense: async (_, op, id, reason) => once(op, ['expense_void', id, reason], () => {
      if (!reason || reason.trim().length < 3) fail('invalid_reason');
      const e = expenses.find((v) => v.id === id) || fail('not_found');
      if (e.voided) fail('already_voided');
      Object.assign(e, { voided: true, void_reason: reason.trim() });
      return { id };
    }),
    listExpenses: async (_, from, to) => {
      range(from, to);
      return copy(expenses.filter((e) => e.spent_on >= from && e.spent_on <= to).sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.no - a.no));
    },
    report: async (_, from, to) => {
      range(from, to);
      const facts = await sales.financeFacts();
      const conv = (minor, cur) => toHtg(minor, cur, facts.rates);
      const days = {};
      for (let d = from; d <= to; d = addDays(d, 1)) days[d] = { day: d, count: 0, sales_minor: 0, refunds_minor: 0, cogs_minor: 0, expenses_minor: 0 };
      const unconverted = { cogs: {}, expenses: {} };
      const byCategory = {};
      let discount = 0, tax = 0, credit = 0, unknown = 0;
      const addCost = (day, cost, sign) => {
        for (const [cur, minor] of Object.entries(cost)) {
          const v = conv(minor, cur);
          if (v === null) { if (sign > 0) unconverted.cogs[cur] = (unconverted.cogs[cur] || 0) + minor; continue; }
          days[day].cogs_minor += sign * v;
        }
      };
      const lineOf = (id, n) => facts.sales.find((s) => s.id === id)?.lines.find((l) => l.line_no === n);
      for (const s of facts.sales) {
        if (s.void) continue;
        const d = haitiDay(s.at);
        if (days[d]) {
          days[d].count++; days[d].sales_minor += s.total_minor - s.tax_minor;
          discount += s.discount_minor; tax += s.tax_minor; credit += s.credit_minor;
          for (const l of s.lines) { addCost(d, l.cost, 1); unknown += l.unknown; }
        }
        for (const r of s.returns) {
          const rd = haitiDay(r.at);
          if (days[rd] && s.total_minor) days[rd].refunds_minor += Math.round(r.refund_minor * (s.total_minor - s.tax_minor) / s.total_minor);
        }
      }
      for (const q of facts.restocks) {
        const d = haitiDay(q.at), l = lineOf(q.sale, q.line_no);
        if (!days[d] || !l) continue;
        const cost = Object.fromEntries(Object.entries(l.cost).map(([c, m]) => [c, Math.round(m * q.quantity / l.quantity)]));
        addCost(d, cost, -1);
      }
      for (const e of expenses) {
        if (e.voided || !days[e.spent_on]) continue;
        const v = conv(e.amount_minor, e.currency);
        if (v === null) { unconverted.expenses[e.currency] = (unconverted.expenses[e.currency] || 0) + e.amount_minor; continue; }
        days[e.spent_on].expenses_minor += v; byCategory[e.category] = (byCategory[e.category] || 0) + v;
      }
      const daily = Object.values(days);
      const sum = (k) => daily.reduce((n, d) => n + d[k], 0);
      const gross = sum('sales_minor') - sum('refunds_minor') - sum('cogs_minor');
      return copy({ from, to, estimate: true, sales_count: sum('count'), sales_minor: sum('sales_minor'), refunds_minor: sum('refunds_minor'), cogs_minor: sum('cogs_minor'),
        expenses_minor: sum('expenses_minor'), gross_profit_minor: gross, net_minor: gross - sum('expenses_minor'), discount_minor: discount, tax_minor: tax, credit_minor: credit,
        unknown_cost_lines: unknown, unconverted, expenses_by_category: byCategory, collected: {}, daily });
    },
  };
}
