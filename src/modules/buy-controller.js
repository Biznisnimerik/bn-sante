// Aksyon ekran acha yo. Sèvè a verifye tout bagay ankò (wòl, famasi, lo, kantite, dèt).
import { t } from '../core/i18n.js';
import { parseAmount } from '../core/money.js';
import { createMemoryPurchasing } from '../data/memory-purchasing.js';
import { formError } from './stock-controller.js';

export const blankLine = () => ({ product_id: '', level: 'base', quantity: '', cost: '', lot: '', expiry: '', po_line_no: null });
const fresh = () => ({ data: null, loadError: '', error: '', readOnly: false, tab: 'orders', supplierId: crypto.randomUUID(),
  po: null, poDraft: null, rcDraft: null, rcDetail: null, ledger: null, history: null, detailError: '' });
const qtyOf = (v) => {
  const s = String(v ?? '').trim();
  if (!/^\d{1,7}$/.test(s) || Number(s) < 1) throw formError('inv.err.invalid_quantity');
  return Number(s);
};
const costOf = (v) => {
  if (!String(v ?? '').trim()) throw formError('inv.err.invalid_cost');
  const minor = parseAmount(v);
  if (minor === null || minor < 0) throw formError('inv.err.invalid_cost');
  return minor;
};
const text = (v) => (v ?? '').trim() || null;

export function createBuyController({ state, getBackend, stock, render, toast }) {
  let demo = null, request = 0;
  const ops = new Map();
  state.buy = fresh();

  const account = () => state.account;
  const pid = () => account()?.establishment.id || 'demo';
  const repo = () => (account() ? getBackend().purchasing : (demo ||= createMemoryPurchasing(stock.repo())));
  const operation = (key) => { if (!ops.has(key)) ops.set(key, crypto.randomUUID()); return ops.get(key); };
  const writable = () => !account() || (navigator.onLine && !account().offline && account().entitlement.can_write);
  const onBuy = () => !state.auth && !state.admin && location.hash.startsWith('#/buy');
  const dirty = () => document.querySelector('#main form[data-dirty]');
  const clearDirty = () => document.querySelector('#main form[data-dirty]')?.removeAttribute('data-dirty');
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
  const reloadAll = () => Promise.all([stock.load(), load()]);

  async function load() {
    const mine = ++request, buy = state.buy;
    buy.readOnly = !writable();
    try {
      const data = await repo().snapshot(pid());
      if (mine !== request) return;
      buy.data = data; buy.loadError = '';
    } catch (err) {
      if (mine !== request) return;
      if (!buy.data) buy.loadError = err.key || 'error.generic';
      buy.readOnly = true;
    }
    if (onBuy() && !dirty()) render();
  }
  async function loadPo(id) {
    const buy = state.buy; buy.po = null; buy.detailError = '';
    try { buy.po = await repo().poDetail(pid(), id); } catch (err) { buy.detailError = err.key || 'error.generic'; }
    if (state.sub[0] === 'receive') startReceipt(id);
    if (onBuy() && !dirty()) render();
  }
  async function loadReceipt(id) {
    const buy = state.buy; buy.rcDetail = null; buy.detailError = '';
    try { buy.rcDetail = await repo().receiptDetail(pid(), id); } catch (err) { buy.detailError = err.key || 'error.generic'; }
    if (onBuy()) render();
  }
  async function loadLedger(id) {
    const buy = state.buy; buy.ledger = null;
    try { buy.ledger = await repo().ledger(pid(), id); } catch (err) { buy.detailError = err.key || 'error.generic'; }
    if (onBuy() && !dirty()) render();
  }

  function startPo(existing) {
    state.buy.poDraft = existing
      ? { id: existing.id, supplier_id: existing.supplier_id, currency: existing.currency, expected_date: existing.expected_date || '', note: existing.note || '',
        lines: existing.lines.map((l) => ({ ...blankLine(), product_id: l.product_id, level: l.level, quantity: String(l.quantity), cost: String(l.unit_cost_minor / 100) })) }
      : { id: crypto.randomUUID(), supplier_id: '', currency: 'HTG', expected_date: '', note: '', lines: [blankLine()] };
  }
  function startReceipt(poId) {
    const buy = state.buy;
    if (buy.rcDraft && (buy.rcDraft.po_id || '') === (poId || '')) return;
    if (poId) {
      const po = buy.po;
      if (!po || po.id !== poId) return;
      buy.rcDraft = { op: crypto.randomUUID(), supplier_id: po.supplier_id, po_id: po.id, currency: po.currency, invoice_no: '', note: '',
        lines: po.lines.filter((l) => l.quantity > l.received).map((l) => ({ ...blankLine(), product_id: l.product_id, level: l.level,
          quantity: String(l.quantity - l.received), cost: String(l.unit_cost_minor / 100), po_line_no: l.line_no })) };
    } else {
      buy.rcDraft = { op: crypto.randomUUID(), supplier_id: '', po_id: '', currency: 'HTG', invoice_no: '', note: '', lines: [blankLine()] };
    }
  }

  const FORMS = {
    async supplier(d) {
      await repo().saveSupplier(pid(), { id: d.id, name: d.name.trim(), phone: text(d.phone), email: text(d.email), address: text(d.address), notes: text(d.notes),
        status: d.status === 'archived' ? 'archived' : 'active' });
      state.buy.supplierId = crypto.randomUUID();
      await load();
      return `#/buy/supplier/${d.id}`;
    },
    async po() {
      const d = state.buy.poDraft;
      if (!d.supplier_id) throw formError('inv.err.not_found');
      const lines = d.lines.map((l) => {
        if (!l.product_id) throw formError('inv.err.not_found');
        return { product_id: l.product_id, level: l.level, quantity: qtyOf(l.quantity), unit_cost_minor: costOf(l.cost) };
      });
      await repo().savePo(pid(), { id: d.id, supplier_id: d.supplier_id, currency: d.currency, expected_date: d.expected_date || null, note: text(d.note), lines });
      state.buy.poDraft = null;
      await load();
      return `#/buy/po/${d.id}`;
    },
    async receive() {
      const d = state.buy.rcDraft;
      if (!d.supplier_id) throw formError('inv.err.not_found');
      const lines = d.lines.map((l) => {
        if (!l.product_id) throw formError('inv.err.not_found');
        return { product_id: l.product_id, level: l.level, quantity: qtyOf(l.quantity), unit_cost_minor: costOf(l.cost), lot_number: text(l.lot), expiry: l.expiry || null,
          ...(d.po_id ? { po_line_no: l.po_line_no } : {}) };
      });
      const out = await repo().receive(pid(), d.op, { supplier_id: d.supplier_id, po_id: d.po_id || null, currency: d.currency, invoice_no: text(d.invoice_no), note: text(d.note), lines });
      state.buy.rcDraft = null; state.buy.po = null;
      await reloadAll();
      return `#/buy/receipt/${out.receipt_id}`;
    },
    async pay(d) {
      const amount = costOf(d.amount);
      await repo().paySupplier(pid(), operation(`pay:${d.supplier}`), { supplier_id: d.supplier, currency: d.currency, amount_minor: amount, method: d.method, reference: text(d.reference) });
      ops.delete(`pay:${d.supplier}`);
      await load(); await loadLedger(d.supplier);
    },
  };
  async function submit(kind, data) {
    if (!writable()) throw formError('sale.needOnline');
    let next;
    try { next = await FORMS[kind](data); }
    catch (err) {
      if (err.key === 'inv.err.operation_conflict') { ops.clear(); await reloadAll(); }
      throw err;
    }
    clearDirty();
    toast(t('inv.saved'), null, 'ok');
    if (next) go(next); else render();
  }
  const act = async (work) => {
    state.buy.error = '';
    try { await work(); } catch (err) { state.buy.error = err.key || 'error.generic'; }
    render();
  };
  const po = () => state.buy.po;
  const actions = {
    reload: () => { state.buy.loadError = ''; render(); reloadAll(); },
    tab: (v) => { state.buy.tab = v; render(); },
    addPoLine: () => { state.buy.poDraft.lines.push(blankLine()); render(); },
    dropPoLine: (v) => { const l = state.buy.poDraft.lines; if (l.length > 1) l.splice(Number(v), 1); render(); },
    addRcLine: () => { state.buy.rcDraft.lines.push(blankLine()); render(); },
    dropRcLine: (v) => { const l = state.buy.rcDraft.lines; if (l.length > 1) l.splice(Number(v), 1); render(); },
    order: () => act(async () => { await repo().orderPo(pid(), po().id); await load(); await loadPo(po().id); }),
    cancel: () => act(async () => { await repo().cancelPo(pid(), po().id); await load(); await loadPo(po().id); }),
    close: () => act(async () => { await repo().closePo(pid(), po().id); await load(); await loadPo(po().id); }),
    editDraft: () => { startPo(po()); render(); },
  };
  const lineField = { product: 'product_id', level: 'level', qty: 'quantity', cost: 'cost', lot: 'lot', expiry: 'expiry' };
  return {
    load, submit, repo,
    reset() { request++; ops.clear(); state.buy = fresh(); },
    resetDemo() { demo = null; },
    entered() {
      const buy = state.buy; buy.error = '';
      const [view, id] = state.sub;
      if (!['po', 'receive'].includes(view)) buy.po = null;
      if (view !== 'receive' && view !== 'po' && view !== 'scan') buy.rcDraft = null;
      if (view !== 'po') buy.poDraft = null;
      buy.detailError = '';
      if (view === 'po' && id === 'new') startPo(null);
      else if (view === 'po' && id) loadPo(id);
      else if (view === 'receive') { if (id) loadPo(id); else startReceipt(null); }
      else if (view === 'receipt') loadReceipt(id);
      else if (view === 'supplier') { loadLedger(id); }
      load();
    },
    click: (name, value) => actions[name]?.(value),
    input(el) {
      const d = state.buy;
      if (el.dataset.bd) { const draft = d.poDraft && el.closest('[data-form="buy:po"]') ? d.poDraft : d.rcDraft; if (draft) draft[el.dataset.bd] = el.value; }
      if (el.dataset.bl) {
        const [form, index, key] = el.dataset.bl.split(':');
        const draft = form === 'po' ? d.poDraft : d.rcDraft;
        if (draft?.lines[Number(index)]) draft.lines[Number(index)][lineField[key]] = el.value;
      }
    },
    change(el) {
      const d = state.buy;
      if (el.dataset.bd === 'supplier_id' || el.dataset.bd === 'currency') { clearDirty(); render(); }
      if (el.dataset.bl && /:(product|level)$/.test(el.dataset.bl)) {
        const [form, index, key] = el.dataset.bl.split(':');
        const draft = form === 'po' ? d.poDraft : d.rcDraft;
        if (key === 'product' && draft?.lines[Number(index)]) draft.lines[Number(index)].level = 'base';
        clearDirty(); render();
      }
    },
  };
}
