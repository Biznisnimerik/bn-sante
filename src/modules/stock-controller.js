// Aksyon ekran stock yo. Sèvè a reverifye tout bagay; sa isit la sèlman prepare demann yo.
import { t } from '../core/i18n.js';
import { parseAmount } from '../core/money.js';
import { findByBarcode, usableQty, sortLots } from '../core/inventory.js';
import { mapImport, TEMPLATE_HEADERS } from '../core/import.js';
import { readSheet } from '../core/spreadsheet.js';
import { createMemoryInventory } from '../data/memory-inventory.js';
import { demoInventory } from '../data/demo.js';
import { saveSnapshot, readSnapshot, clearSnapshot } from '../data/inventory-cache.js';
import { openScanner } from './scanner.js';
import { stockResults, countRows, stockPerms } from './stock-views.js';
import { toCard } from './ui.js';

const fresh = () => ({ data: null, error: '', staleAt: null, readOnly: false, history: null, import: null, expiryFilter: 'all',
  countQuery: '', countReview: false, confirmCancel: false, showArchived: false, prefillCode: '' });
export const formError = (message) => Object.assign(new Error(message), { key: message });
const text = (v) => (v ?? '').trim() || null;
const amount = (v) => {
  if (!text(v)) return null;
  const minor = parseAmount(v);
  if (minor === null) throw formError('inv.err.price');
  return minor;
};

export function createStockController({ state, getBackend, render, toast }) {
  let demo = null, request = 0, countChain = Promise.resolve();
  let note = '';
  const ops = new Map(); // yon op_id pa fòm: re-voye menm fòm nan pa janm konte de fwa
  state.inv = fresh();

  const account = () => state.account;
  const pid = () => account()?.establishment.id || 'demo';
  const repo = () => (account() ? getBackend().inventory : (demo ||= createMemoryInventory({ products: demoInventory() })));
  const operation = (key) => {
    if (!ops.has(key)) ops.set(key, crypto.randomUUID());
    return ops.get(key);
  };
  const writable = () => !account() || (navigator.onLine && !account().offline && account().entitlement.can_write);

  function apply(data) {
    state.inv.data = data;
    state.products = data.products.filter((p) => p.status === 'active').map((p) => toCard(p, usableQty(p, data.today), sortLots(p.lots.filter((l) => l.on_hand > 0))[0]));
    // panye a pa dwe depase stock ki disponib la
    const used = new Map();
    for (const [key, qty] of state.cart) {
      const [id, level] = key.split('|');
      const card = state.products.find((p) => p.id === id);
      const unit = data.products.find((p) => p.id === id)?.units.find((u) => u.level === level);
      const room = card && unit ? Math.floor((card.qty - (used.get(id) || 0)) / unit.factor) : 0;
      const next = Math.min(qty, Math.max(0, room));
      if (next) { state.cart.set(key, next); used.set(id, (used.get(id) || 0) + next * unit.factor); } else state.cart.delete(key);
    }
  }
  // Nou pa re-desine yon fòm moun nan ap ranpli
  const refresh = () => { if (!state.auth && !state.admin && !document.querySelector('#main form[data-dirty]')) render(); };

  async function load() {
    const mine = ++request, a = account(), inv = state.inv;
    inv.readOnly = !writable(); inv.error = '';
    try {
      const data = await repo().snapshot(pid());
      if (mine !== request) return;
      inv.staleAt = null; inv.readOnly = !writable();
      apply(data);
      if (a?.entitlement.features?.offline) saveSnapshot(a.establishment.id, state.user.id, data).catch((e) => console.warn(e));
    } catch (err) {
      if (mine !== request) return;
      const cached = a && err.key === 'error.network' ? await readSnapshot(a.establishment.id, state.user.id).catch(() => null) : null;
      if (mine !== request) return;
      if (cached) { inv.staleAt = cached.savedAt; inv.readOnly = true; apply(cached.data); }
      else if (!inv.data) { inv.error = err.key || 'error.generic'; state.products = []; }
      else inv.readOnly = true;
    }
    refresh();
  }
  /** Apre yon vant san entènèt: stòk lokal la te chanje (state.inv.data); nou re-aplike l epi sove kopi a. */
  function commitLocal() {
    const a = account();
    apply(state.inv.data);
    if (a?.entitlement.features?.offline) saveSnapshot(a.establishment.id, state.user.id, state.inv.data).catch((e) => console.warn(e));
  }
  async function loadHistory(productId, older = false) {
    let h = state.inv.history;
    if (!older) h = state.inv.history = { product: productId, rows: h?.product === productId ? h.rows : [], more: false, loading: true, error: '' };
    try {
      const rows = await repo().history(pid(), productId, older ? h.rows.at(-1)?.id : null);
      if (state.inv.history !== h) return;
      h.rows = older ? [...h.rows, ...rows] : rows;
      h.more = rows.length === 30;
      h.error = '';
    } catch (err) { h.error = err.key || 'error.generic'; }
    h.loading = false;
    refresh();
  }

  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

  const FORMS = {
    async product(d) {
      const [view, id] = state.sub;
      const old = view === 'edit' ? state.inv.data.products.find((p) => p.id === id) : null;
      // fòm senp lan (nouvo pwodwi): kantite ak dat la tcheke ANVAN pwodwi a kreye
      const tracks = old ? Boolean(d.tracks_expiry) : !d.no_expiry, qty = old ? 0 : Number(d.quantity || 0);
      if (qty && tracks && !text(d.expiry)) throw formError('inv.err.needExpiry');
      if (qty && d.is_regulated && !text(d.lot_number)) throw formError('inv.err.needLot');
      const units = [{ level: 'base', factor: 1, price_minor: amount(d.base_price), barcode: text(d.base_barcode) }];
      for (const level of ['blister', 'box']) {
        const factor = text(d[`${level}_factor`]);
        const price = amount(d[`${level}_price`]), code = text(d[`${level}_barcode`]);
        if (!factor) { if (price !== null || code) throw formError('import.e.factor'); continue; }
        units.push({ level, factor: Number(factor), price_minor: price, barcode: code });
      }
      const product = { ...(old ? { id: old.id, updated_at: old.updated_at, status: d.status } : {}),
        name: d.name.trim(), generic_name: text(d.generic_name), brand: text(d.brand), category: d.category,
        description: text(d.description), storage_info: text(d.storage_info), base_unit: d.base_unit.trim(), currency: d.currency,
        min_stock: Number(d.min_stock || 0), tracks_expiry: tracks,
        // kaz dezaktive yo pa voye nan fòm nan: kenbe ansyen valè a
        is_regulated: stockPerms(state).regulated ? Boolean(d.is_regulated) : Boolean(old?.is_regulated), units };
      const saved = await repo().saveProduct(pid(), product);
      state.inv.prefillCode = '';
      if (qty) {
        const op = operation(location.hash), cost = amount(d.cost), entry = `#/stock/in/${saved}`;
        try {
          await repo().stockIn(pid(), op, { product_id: saved, level: 'base', quantity: qty, lot_number: text(d.lot_number) || (tracks ? t('inv.q.noLot') : null), expiry: tracks ? text(d.expiry) : null,
            supplier: null, note: null, ...(cost !== null ? { cost_minor: cost, cost_currency: d.currency } : {}) });
        } catch (err) { console.warn(err); ops.set(entry, op); await load(); note = 'inv.q.qtyFailed'; return entry; }   // pwodwi a la; menm op la anpeche konte de fwa
      }
      await load();
      return `#/stock/p/${saved}`;
    },
    async in(d) {
      const cost = amount(d.cost);
      const entry = { product_id: state.sub[1], level: d.level, quantity: Number(d.quantity), lot_number: text(d.lot_number),
        expiry: text(d.expiry), supplier: text(d.supplier), note: text(d.note), ...(cost !== null ? { cost_minor: cost, cost_currency: d.cost_currency } : {}) };
      await repo().stockIn(pid(), operation(location.hash), entry);
    },
    async out(d) {
      await repo().stockOut(pid(), operation(location.hash), { lot: state.sub[2], level: d.level, quantity: Number(d.quantity), reason: d.reason, note: text(d.note) });
    },
    async adjust(d) {
      await repo().stockAdjust(pid(), operation(location.hash), { lot: state.sub[2], expected: Number(d.expected), next: Number(d.next), note: d.note.trim() });
    },
  };
  async function submit(kind, data) {
    if (!writable()) throw formError('inv.needOnline');
    const key = location.hash;
    let next; note = '';
    try { next = await FORMS[kind](data); }
    catch (err) {
      // si done yo te chanje sou sèvè a, rafrechi yo (fòm nan rete jan li ye)
      if (err.key === 'inv.err.stale') load();
      // istorik la dwe verifye; si moun nan peze ankò apre mesaj la, se yon nouvo demann
      if (err.key === 'inv.err.operation_conflict') { ops.delete(key); load(); }
      throw err;
    }
    ops.delete(key);
    if (!next) { next = `#/stock/p/${state.sub[1]}`; await load(); }
    document.querySelector('#main form[data-dirty]')?.removeAttribute('data-dirty');
    toast(t(note || 'inv.saved'), null, note ? undefined : 'ok');
    go(next);
  }

  async function countWork(work) {
    state.inv.error = '';
    try { await work(); } catch (err) { state.inv.error = err.key || 'error.generic'; }
    await load();
    render();
  }

  function download() {
    const url = URL.createObjectURL(new Blob([`﻿${TEMPLATE_HEADERS.join(';')}\r\n`], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: 'bn-sante-model.csv' });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  const actions = {
    reload: () => { state.inv.error = ''; render(); load(); },
    expiryFilter: (v) => { state.inv.expiryFilter = v; render(); },
    moreHistory: () => loadHistory(state.inv.history.product, true),
    asShelf: () => { state.inv.asList = false; render(); },
    asList: () => { state.inv.asList = true; render(); },
    scanFind: () => openScanner((code) => {
      const found = findByBarcode(state.inv.data.products, code);
      if (found) return go(`#/stock/p/${found.id}`);
      state.query = code; state.category = 'all'; state.onlyLow = false; render();
      if (stockPerms(state).edit) toast(t('scan.notFound', { c: code }), { label: t('inv.newProduct'), run: () => { state.inv.prefillCode = code; document.querySelector('#toast').classList.remove('show'); go('#/stock/new'); } });
      else toast(t('scan.notFound', { c: code }));
    }),
    scanFill: (name) => openScanner((code) => {
      const input = document.querySelector(`#main [name="${name}"]`);
      if (input) { input.value = code; input.closest('form').dataset.dirty = ''; input.focus(); }
    }),
    countStart: () => countWork(() => repo().countStart(pid())),
    countReview: () => countWork(async () => { await countChain; state.inv.countReview = true; }),
    countBack: () => { state.inv.countReview = false; render(); },
    countAskCancel: () => { state.inv.confirmCancel = true; render(); },
    countKeep: () => { state.inv.confirmCancel = false; render(); },
    countCancel: () => countWork(async () => { await repo().countClose(pid(), state.inv.data.count.id, false); state.inv.confirmCancel = false; }),
    countApprove: () => countWork(async () => {
      await repo().countClose(pid(), state.inv.data.count.id, true);
      state.inv.countReview = false; toast(t('count.approved'), null, 'ok');
    }),
    template: download,
    importReset: () => { state.inv.import = null; render(); },
    importConfirm: async () => {
      const imp = state.inv.import;
      if (!imp?.preview || imp.busy || !writable()) return;
      imp.busy = true; imp.error = ''; render();
      try {
        const done = await repo().importProducts(pid(), imp.op, imp.preview.rows.map((r) => r.data));
        state.inv.import = null;
        await load();
        toast(t('import.done', { n: done.products }), null, 'ok');
        go('#/stock');
      } catch (err) {
        Object.assign(imp, { busy: false, error: err.key || 'error.generic', row: err.row ? imp.preview.rows[err.row - 1]?.line : '', inner: err.inner });
        render();
      }
    },
  };

  async function importFile(file) {
    const perms = stockPerms(state);
    try {
      const table = await readSheet(file);
      const { products, today } = state.inv.data;
      const preview = mapImport(table, { today, existingNames: products.map((p) => p.name),
        existingBarcodes: products.flatMap((p) => p.units.map((u) => u.barcode)), canCost: perms.costs, canMove: perms.move, canRegulate: perms.regulated });
      state.inv.import = preview.fatal ? { error: preview.fatal } : { name: file.name, preview, op: crypto.randomUUID(), busy: false, error: '' };
    } catch (err) { state.inv.import = { error: err.key || 'import.badFile' }; }
    render();
  }

  function saveCount(input) {
    const value = input.value.trim();
    const counted = value === '' ? null : Number(value);
    const note = document.querySelector(`[data-saved="${input.dataset.count}"]`);
    if (counted !== null && (!Number.isInteger(counted) || counted < 0)) { note.textContent = t('inv.err.invalid_quantity'); return; }
    const session = state.inv.data.count.id, lot = input.dataset.count;
    note.textContent = t('auth.wait');
    countChain = countChain.then(async () => {
      if (!writable()) throw formError('inv.needOnline');
      await repo().countSet(pid(), session, lot, counted);
      const data = await repo().snapshot(pid());
      apply(data);
      note.textContent = counted === null ? '' : t('count.saved');
    }).catch((err) => { note.textContent = t(err.key || 'error.generic'); input.setAttribute('aria-invalid', 'true'); });
  }

  return {
    load,
    repo,
    submit,
    commitLocal,
    reset() { request++; state.inv = fresh(); state.products = []; ops.clear(); countChain = Promise.resolve(); },
    async forget(establishmentId, userId) { await clearSnapshot(establishmentId, userId).catch(() => {}); },
    entered() {
      if (state.sub[0] === 'p') loadHistory(state.sub[1]);
      state.inv.error = state.inv.data ? '' : state.inv.error;
      state.inv.countReview = false; state.inv.confirmCancel = false;
      if (state.sub[0] !== 'import') state.inv.import = null;
    },
    click: (name, value) => actions[name]?.(value),
    input(el) {
      if (el.id === 'q') { state.query = el.value; document.querySelector('#results').innerHTML = String(stockResults(state)); }
      if (el.id === 'countQuery') { state.inv.countQuery = el.value; document.querySelector('#countRows').innerHTML = String(countRows(state)); }
      if (el.id === 'onlyLow') { state.onlyLow = el.checked; document.querySelector('#results').innerHTML = String(stockResults(state)); }
      if (el.id === 'showArchived') { state.inv.showArchived = el.checked; document.querySelector('#results').innerHTML = String(stockResults(state)); }
    },
    change(el) {
      if (el.id === 'importFile' && el.files[0]) importFile(el.files[0]);
      if (el.dataset.count) saveCount(el);
    },
  };
}
