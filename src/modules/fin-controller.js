// Aksyon ekran finans yo. Sèvè a verifye wòl la ankò; rapò a se yon ESTIMASYON.
import { t } from '../core/i18n.js';
import { parseAmount } from '../core/money.js';
import { haitiToday } from '../core/inventory.js';
import { PERIODS, periodRange, validRange } from '../core/finance.js';
import { createMemoryFinance } from '../data/memory-finance.js';
import { formError } from './stock-controller.js';

const fresh = () => ({ period: 'week', from: null, to: null, group: 'day', data: null, week: null, expenses: null, loadError: '', error: '', readOnly: false, voiding: null });

export function createFinController({ state, getBackend, stock, sales, render, toast }) {
  let demo = null, request = 0;
  const ops = new Map();
  state.fin = fresh();
  const account = () => state.account;
  const pid = () => account()?.establishment.id || 'demo';
  const repo = () => (account() ? getBackend().finance : (demo ||= createMemoryFinance(sales.repo(), stock.repo())));
  const operation = (key) => { if (!ops.has(key)) ops.set(key, crypto.randomUUID()); return ops.get(key); };
  const writable = () => !account() || (navigator.onLine && !account().offline && account().entitlement.can_write);
  const onFin = () => !state.auth && !state.admin && location.hash.startsWith('#/fin');
  const dirty = () => document.querySelector('#main form[data-dirty]');
  const range = () => {
    const f = state.fin;
    if (f.period === 'custom' && f.from && f.to) return { from: f.from, to: f.to };
    return periodRange(PERIODS.includes(f.period) ? f.period : 'week', haitiToday());
  };

  async function load() {
    const mine = ++request, f = state.fin, { from, to } = range();
    f.readOnly = !writable();
    try {
      const [data, expenses] = await Promise.all([repo().report(pid(), from, to), repo().listExpenses(pid(), from, to)]);
      if (mine !== request) return;
      f.data = data; f.expenses = expenses; f.loadError = ''; f.from = from; f.to = to;
    } catch (err) {
      if (mine !== request) return;
      if (!f.data) f.loadError = err.key || 'error.generic';
      else f.error = err.key || 'error.generic';
    }
    if (onFin() && !dirty()) render();
  }
  const FORMS = {
    async expense(d) {
      const minor = parseAmount(d.amount);
      if (minor === null || minor < 1) throw formError('inv.err.invalid_amount');
      await repo().addExpense(pid(), operation('expense'), { category: d.category, amount_minor: minor, currency: d.currency, spent_on: d.spent_on,
        method: d.method || null, note: d.note?.trim() || null });
      ops.delete('expense');
      await load();
    },
    async void(d) {
      await repo().voidExpense(pid(), operation(`void:${d.id}`), d.id, d.reason);
      ops.delete(`void:${d.id}`); state.fin.voiding = null;
      await load();
    },
    async range(d) {
      if (!validRange(d.from, d.to)) throw formError('inv.err.invalid_range');
      Object.assign(state.fin, { period: 'custom', from: d.from, to: d.to });
      await load();
    },
  };
  async function submit(kind, data) {
    if (kind !== 'range' && !writable()) throw formError('sale.needOnline');
    try { await FORMS[kind](data); }
    catch (err) { if (err.key === 'inv.err.operation_conflict') ops.clear(); throw err; }
    document.querySelector('#main form[data-dirty]')?.removeAttribute('data-dirty');
    if (kind !== 'range') toast(t('inv.saved'), null, 'ok');
    render();
  }
  const actions = {
    reload: () => { state.fin.loadError = ''; render(); load(); },
    period: (v) => { Object.assign(state.fin, { period: v, data: null, expenses: null }); render(); load(); },
    group: (v) => { state.fin.group = v; render(); },
    askVoid: (v) => { state.fin.voiding = v; render(); },
    cancelVoid: () => { state.fin.voiding = null; render(); },
  };
  // Tablo bò famasi a: vant 7 dènye jou yo. Si l pa chaje, akèy la rete itil san li.
  async function home() {
    const f = state.fin, { from, to } = periodRange('week', haitiToday());
    try { const r = await repo().report(pid(), from, to); if (f !== state.fin) return; f.week = r; } catch (err) { console.warn(err); return; }
    if (!state.auth && !state.admin && /^(#\/?(home)?)?$/.test(location.hash)) render();
  }
  return {
    load, submit, home,
    reset() { request++; ops.clear(); state.fin = fresh(); },
    entered() { state.fin.error = ''; state.fin.voiding = null; load(); },
    click: (name, value) => actions[name]?.(value),
  };
}
