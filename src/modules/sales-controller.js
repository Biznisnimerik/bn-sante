// Aksyon ekran vant yo. Sèvè a rekalkile epi reverifye tout bagay.
import { t } from '../core/i18n.js';
import { parseAmount, parseRate } from '../core/money.js';
import { findByBarcode, usableQty } from '../core/inventory.js';
import { percentToBp, ratesOf, toHtg } from '../core/sales.js';
import { receiptPdf } from '../core/receipt.js';
import { createMemorySales } from '../data/memory-sales.js';
import { openScanner } from './scanner.js';
import { salePerms, sellProducts, payBalance, payStatus, readPayments, receiptText } from './sales-views.js';
import { cartLines, cartBase, cartKey } from './ui.js';
import { formError } from './stock-controller.js';
import { localQuote, offlineBlock, consumeLocal, buildOfflineSale, refOf, OfflineError } from '../core/offline-sale.js';
import { saveSalesCache, readSalesCache, queueSale, listQueue, queueSummary, reopenOp, discardOp, syncNow, scopeOf } from '../data/offline-sales.js';
import { syncPill } from './ui.js';

const freshDraft = () => ({ discount: '', customer: '', credit: 0, approvalId: null });
const fresh = () => ({ offline: false, sync: { ops: [], conflicts: [], conflictsError: '', busy: false }, data: null, loadError: '', error: '', readOnly: false, query: '', category: 'all', held: [], draft: freshDraft(), quote: null, quoteError: '',
  detail: null, detailError: '', justSold: null, list: null, findNo: '', paper: 80 });
const amount = (v, key = 'invalid_amount') => {
  if (!String(v ?? '').trim()) return 0;
  const minor = parseAmount(v);
  if (minor === null) throw formError(`inv.err.${key}`);
  return minor;
};
// Panye "an atant" yo rete sou aparèy sa a sèlman; pa gen stock ki rezève
const store = {
  read(key) { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } },
  write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* memwa sèlman */ } },
};

export function createSalesController({ state, getBackend, stock, render, toast }) {
  let demo = null, request = 0, quoteRequest = 0, timer = null;
  const ops = new Map();
  state.sales = fresh();

  const account = () => state.account;
  const pid = () => account()?.establishment.id || 'demo';
  const repo = () => (account() ? getBackend().sales : (demo ||= createMemorySales(stock.repo())));
  const operation = (key) => { if (!ops.has(key)) ops.set(key, crypto.randomUUID()); return ops.get(key); };
  // Vant san entènèt ap vini nan Faz 8: pou kounye a, fòk gen koneksyon
  // Vant san entènèt: sèlman si plan an gen "offline", kès la te ouvè ak entènèt, epi aparèy la te senkwonize (kontwòl nan session.js)
  const isOffline = () => Boolean(account()) && (!navigator.onLine || account().offline);
  const onlineWritable = () => !account() || (navigator.onLine && !account().offline && account().entitlement.can_write);
  const canOfflineSell = () => account()?.entitlement.features?.offline === true && account().entitlement.can_write && Boolean(state.sales.data?.session);
  const writable = () => onlineWritable() || (isOffline() && canOfflineSell());
  const scope = () => scopeOf(state);   // baz lokal pa famasi + kesye
  const EMPTY = { customers: [], sessions: [], approvals: [], quarantine: [], last_counted: null, today: { count: 0, total_minor: 0, credit_minor: 0, refunds_minor: 0 } };
  const heldKey = () => `bnpharma:held:${pid()}:${state.user?.id || 'demo'}`;
  const onSell = () => !state.auth && !state.admin && location.hash.startsWith('#/sell');
  const dirty = () => document.querySelector('#main form[data-dirty]');
  const refresh = () => { if (onSell() && !dirty()) render(); };

  async function load() {
    const mine = ++request, sales = state.sales;
    sales.readOnly = !writable(); sales.held = store.read(heldKey());
    try {
      const data = await repo().snapshot(pid());
      if (mine !== request) return;
      sales.data = data; sales.loadError = ''; sales.offline = false; sales.readOnly = !writable();
      if (account()?.entitlement.features?.offline) saveSalesCache(scope(), state.user.id, data).catch((e) => console.warn(e));
      // to chanj yo soti sou sèvè a: tout app la sèvi ak menm yo
      state.rates = ratesOf(data.settings);
    } catch (err) {
      if (mine !== request) return;
      // Pa gen rezo: nou sèvi ak kopi lokal la (sèlman rejiy, kès ouvè a ak pri yo; pa gen kliyan)
      const cached = account() && err.key === 'error.network' && account().entitlement.features?.offline ? await readSalesCache(scope(), state.user.id).catch(() => null) : null;
      if (mine !== request) return;
      if (cached) { sales.data = { ...EMPTY, ...cached.data }; sales.loadError = ''; sales.offline = true; sales.readOnly = !writable(); }
      else { if (!sales.data) sales.loadError = err.key || 'error.generic'; sales.readOnly = true; }
    }
    sales.offline = isOffline();
    if (!state.auth && !state.admin && (onSell() || !location.hash.startsWith('#/stock'))) { if (!dirty()) render(); }
  }

  const payload = () => {
    const d = state.sales.draft;
    return {
      lines: cartLines(state).map((l) => ({ product_id: l.p.id, level: l.unit.level, quantity: l.qty })),
      discount_bp: percentToBp(d.discount) ?? -1,
      customer_id: d.customer || null,
      credit_minor: d.customer ? d.credit : 0,
    };
  };
  async function quote() {
    const mine = ++quoteRequest, sales = state.sales;
    if (!cartLines(state).length) { sales.quote = null; return refresh(); }
    sales.quoteError = '';
    try {
      let q;
      if (isOffline()) {
        const inv = state.inv.data, input = { products: inv.products, settings: sales.data.settings, exempt: sales.data.exempt, payload: payload() };
        q = localQuote(input);
        q.offlineBlock = offlineBlock({ quote: q, payload: payload(), settings: sales.data.settings, session: sales.data.session, products: inv.products, today: inv.today });
      } else q = await repo().quote(pid(), payload());
      if (mine !== quoteRequest) return;
      sales.quote = q;
    } catch (err) {
      if (mine !== quoteRequest) return;
      sales.quote = null; sales.quoteError = err instanceof OfflineError ? `inv.err.${err.code}` : err.key || 'error.generic';
    }
    if (location.hash === '#/sell/pay') render();
  }
  async function loadDetail(saleId) {
    const sales = state.sales;
    sales.detailError = '';
    try {
      const detail = String(saleId).startsWith('off-') ? await offlineDetail(saleId) : await repo().detail(pid(), saleId);
      if (state.sales !== sales) return;
      sales.detail = detail;
    } catch (err) { sales.detailError = err.key || 'error.generic'; }
    refresh();
  }
  async function loadList(older = false) {
    const sales = state.sales;
    const previous = older ? sales.list.rows : [];
    if (!older) sales.list = null;
    try {
      const rows = await repo().list(pid(), older ? previous.at(-1)?.receipt_no : null, sales.findNo ? Number(sales.findNo) : null);
      if (state.sales !== sales) return;
      sales.list = { rows: [...previous, ...rows], more: rows.length === 30 };
    } catch (err) { sales.list = { rows: previous, more: false, error: err.key || 'error.generic' }; }
    refresh();
  }
  // Pandan n ap tann apwobasyon, nou verifye chak 8 segonn
  function watch() {
    clearTimeout(timer);
    const waiting = () => state.sales.data?.approvals.some((a) => a.id === state.sales.draft.approvalId && a.status === 'pending');
    if (location.hash !== '#/sell/pay' || !waiting()) return;
    timer = setTimeout(async () => { await load(); if (location.hash === '#/sell/pay') render(); watch(); }, 8000);
  }
  async function reloadAll() { await Promise.all([stock.load(), load()]); }

  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
  const clearDirty = () => document.querySelector('#main form[data-dirty]')?.removeAttribute('data-dirty');

  // ---------- Vant san entènèt + sinkwonizasyon ----------
  async function offlineDetail(saleId) {
    const op = (await listQueue(scope())).find((o) => o.payload?.local?.id === saleId);
    if (!op) throw formError('inv.err.not_found');
    return op.payload.local;
  }
  // Medikaman òdonans lan ki toujou nan panyen an
  function rxInCart() {
    const x = state.rxSale; if (!x) return null;
    const lines = Object.keys(x.lines).filter((id) => cartBase(state, x.lines[id]) > 0).map(Number);
    const full = lines.length === x.total && Object.entries(x.need || {}).every(([p, n]) => cartBase(state, p) >= n);
    return lines.length ? { code: x.code, id: x.id, full, lines } : null;
  }
  async function paidOffline(q) {
    const sales = state.sales, inv = state.inv.data;
    if (!canOfflineSell()) throw formError('sale.needOnline');
    if (q.offlineBlock) throw formError(`sale.off.${q.offlineBlock}`);
    let built;
    try {
      built = buildOfflineSale({ quote: q, payload: payload(), payments: readPayments(sales.draft), settings: sales.data.settings, ref: refOf(),
        establishment: { name: account().establishment.name }, cashier: state.user.email });
    } catch (err) { if (err instanceof OfflineError) throw formError(`inv.err.${err.code}`); throw err; }
    // 1) sove nan fil la (dire sou disk) 2) SÈLMAN APRE bese stòk lokal la
    await queueSale(scope(), { ...built, userId: state.user.id });
    consumeLocal(inv.products, q, inv.today);
    stock.commitLocal();
    sales.data.session = { ...sales.data.session, sales_count: (sales.data.session.sales_count || 0) + 1 };
    saveSalesCache(scope(), state.user.id, sales.data).catch((e) => console.warn(e));
    ops.delete('sale'); state.cart.clear();
    sales.draft = freshDraft(); sales.quote = null; sales.justSold = built.local.id; sales.list = null;
    await refreshQueue();
    return `#/sell/receipt/${built.local.id}`;
  }
  async function refreshQueue() {
    if (!account()) return;
    try { state.queue = await queueSummary(scope()); } catch { return; }
    const el = document.querySelector('#sync'); if (el) el.innerHTML = String(syncPill(state));
  }
  let syncing = false;
  async function sync() {
    if (!account() || !navigator.onLine || account().offline || syncing) return;
    syncing = true;
    let applied = 0;
    try {
      await refreshQueue();
      if (!state.queue.pending) return;
      const b = getBackend();
      await syncNow({ syncOffline: (...a) => b.sales.syncOffline(...a), readTemp: (...a) => b.controls.read(...a), syncVisit: (...a) => b.clinic.syncVisit(...a), addCheck: (...a) => b.clinic.addChronicCheck(...a) }, scope(), () => { applied++; }, pid());
    } catch (err) { console.warn('sync', err); }
    finally { syncing = false; }
    await refreshQueue();
    window.dispatchEvent(new Event('bn:synced'));   // menm si sèvè a refize: paj yo dwe montre sa ki pou korije
    if (applied) { await reloadAll(); toast(t('sync.done', { n: applied }), null, 'ok'); }
    if (state.sub[0] === 'sync' && onSell()) loadSyncPage();
  }
  async function loadSyncPage() {
    const sy = state.sales.sync;
    sy.ops = (await listQueue(scope()).catch(() => [])).map((o) => ({ seq: o.seq, status: o.status, reason: o.reason, attempts: o.attempts, createdAt: o.createdAt, ref: o.type === 'chronic' ? `${t('chr.title')}: ${o.payload.patient.last_name} ${o.payload.patient.first_name}` : o.type === 'visit' ? `${t('off.title')}: ${o.payload.patient.last_name} ${o.payload.patient.first_name}` : o.type === 'temp' ? `${o.payload.reading.name}: ${String(o.payload.reading.temp).replace('.', ',')} °C` : o.payload?.sale?.offline_ref, total_minor: o.payload?.local?.total_minor }));
    sy.conflictsError = '';
    if (navigator.onLine && !account()?.offline && salePerms(state).approve) {
      try { sy.conflicts = await repo().conflicts(pid(), true); } catch (err) { sy.conflicts = []; sy.conflictsError = err.key || 'error.generic'; }
    } else sy.conflicts = [];
    refresh();
  }
  setInterval(() => { if (state.queue?.pending) sync(); }, 30000);

  const FORMS = {
    async resolve(d) {
      await repo().resolveConflict(pid(), operation(`resolve:${d.conflict}`), d.conflict, d.note.trim());
      ops.delete(`resolve:${d.conflict}`);
      await loadSyncPage();
    },
    async discard(d) {
      await discardOp(scope(), Number(d.seq), d.reason.trim());
      await refreshQueue(); await loadSyncPage();
    },
    async pay() {
      const sales = state.sales, q = sales.quote;
      if (!q) throw formError('inv.err.empty_cart');
      if (percentToBp(sales.draft.discount) === null) throw formError('inv.err.invalid_discount');
      const status = payStatus(state);
      if (status.error) throw formError(`inv.err.${status.error}`);
      const rx = rxInCart();
      if (isOffline()) { const to = await paidOffline(q); if (rx) sales.rxNote = { sale: sales.justSold, inside: Boolean(rx.id), ok: false }; return to; }
      if (rx) {
        const now = rx.id ? null : await getBackend().clinic.rxCodeOpen(pid(), rx.code).catch(() => null), wait = rx.id && await getBackend().clinic.rxQueue(pid()).catch(() => null);
        if (wait && !wait.some((r) => r.id === rx.id)) throw formError('inv.err.rx_given');
        if (now && (now.status !== 'active' || now.lines.some((l) => rx.lines.includes(l.id) && l.given))) throw formError('inv.err.rx_given');
      }
      const done = await repo().create(pid(), operation('sale'), { ...payload(), expected_total_minor: q.total_minor,
        payments: readPayments(sales.draft), approval_id: q.needs.length ? sales.draft.approvalId : null });
      ops.delete('sale');
      state.cart.clear();
      sales.draft = freshDraft(); sales.quote = null; sales.justSold = done.sale_id; sales.list = null;
      if (rx) {
        const marked = rx.id ? rx.full && await getBackend().clinic.dispense(pid(), rx.id).catch(() => null) : await getBackend().clinic.rxCodeGive(pid(), rx.code, rx.lines).catch(() => null);
        sales.rxNote = { sale: done.sale_id, inside: Boolean(rx.id), ok: rx.id ? marked?.status === 'dispensed' : marked?.status === 'active' }; state.rxSale = null;
      }
      await reloadAll();
      return `#/sell/receipt/${done.sale_id}`;
    },
    async openCash(d) {
      await repo().openCash(pid(), operation('open'), { HTG: amount(d.HTG), USD: amount(d.USD), DOP: amount(d.DOP) });
      ops.delete('open');
      await load();
      return cartLines(state).length ? '#/sell/pay' : '#/sell';
    },
    async closeCash(d) {
      if (![d.HTG, d.USD, d.DOP].some((v) => String(v).trim())) throw formError('inv.err.count_required');
      await repo().closeCash(pid(), operation(`close:${d.session}`), d.session, { HTG: amount(d.HTG), USD: amount(d.USD), DOP: amount(d.DOP) }, d.note?.trim() || null);
      ops.delete(`close:${d.session}`);
      await load();
    },
    async void(d) {
      const saleId = state.sub[1];
      await repo().voidSale(pid(), operation(`void:${saleId}`), saleId, d.reason.trim());
      ops.delete(`void:${saleId}`);
      await reloadAll(); await loadDetail(saleId);
    },
    async return(d) {
      const saleId = state.sub[1];
      const lines = state.sales.detail.lines.map((l) => ({ line_no: l.line_no, quantity: Number(d[`r${l.line_no}`] || 0) })).filter((l) => l.quantity > 0);
      if (!lines.length) throw formError('inv.err.invalid_quantity');
      await repo().returnSale(pid(), operation(`return:${saleId}`), { sale: saleId, lines, reason: d.reason.trim(), method: d.method });
      ops.delete(`return:${saleId}`);
      await reloadAll(); await loadDetail(saleId);
    },
    async decide(d) {
      await repo().decideReturn(pid(), operation(`decide:${d.line}:${d.decision}`), d.line, d.decision, d.note?.trim() || null);
      await reloadAll();
    },
    async customer(d) {
      const old = state.sales.data.customers.find((c) => c.id === d.id);
      const id = d.id || operation('customer');
      const customer = { id, name: d.name.trim(), phone: d.phone.trim() || null };
      if ('limit' in d) customer.credit_limit_minor = amount(d.limit);
      await repo().saveCustomer(pid(), customer);
      ops.delete('customer');
      await load();
      // si n ap fè yon vant, nou tounen sou li ak nouvo kliyan an deja chwazi
      if (!old && cartLines(state).length) { state.sales.draft.customer = id; return '#/sell/pay'; }
      return `#/sell/customer/${id}`;
    },
    async debt(d) {
      const customer = state.sub[1];
      const payment = { method: d.method, currency: d.method === 'cash' ? d.currency : 'HTG', amount_minor: amount(d.amount), reference: d.reference.trim() || null };
      if (!payment.amount_minor) throw formError('inv.err.invalid_amount');
      if (toHtg(payment.amount_minor, payment.currency, ratesOf(state.sales.data.settings)) === null) throw formError('inv.err.rate_missing');
      const key = `debt:${customer}:${JSON.stringify(payment)}`;
      await repo().debtPayment(pid(), operation(key), customer, payment);
      ops.delete(key);
      await load();
    },
    async cashMode(d) {
      await repo().setCashMode(pid(), d.mode === 'direct' ? 'direct' : 'register');
      await load();
      toast(t(d.mode === 'direct' ? 'mode.directOn' : 'mode.registerOn'), null, 'ok');
    },
    async settings(d) {
      const rate = (v) => {
        if (!String(v ?? '').trim()) return null;
        const r = parseRate(v);
        if (!r) throw formError('inv.err.invalid_rate');
        return r;
      };
      const next = {};
      if ('usd_rate' in d) Object.assign(next, { usd_rate: rate(d.usd_rate), dop_rate: rate(d.dop_rate) });
      if ('max_discount' in d) {
        const max = percentToBp(d.max_discount), tax = percentToBp(d.tax_rate);
        if (max === null) throw formError('inv.err.invalid_discount');
        if (tax === null || tax > 5000) throw formError('inv.err.invalid_tax');
        Object.assign(next, { max_discount_bp: max, tax_rate_bp: tax, tax_enabled: Boolean(d.tax_enabled), tax_included: Boolean(d.tax_included),
          tax_number: d.tax_number.trim() || null, receipt_footer: d.receipt_footer.trim() || null });
      }
      await repo().saveSettings(pid(), next);
      await load();
    },
    async find(d) {
      const value = d.receipt.trim();
      if (value && !/^\d{1,9}$/.test(value)) throw formError('inv.err.invalid_quantity');
      state.sales.findNo = value;
      loadList();
    },
  };
  async function submit(kind, data) {
    if (kind !== 'find' && kind !== 'discard' && !(kind === 'pay' ? writable() : onlineWritable())) throw formError('sale.needOnline');
    let next;
    try { next = await FORMS[kind](data); }
    catch (err) {
      if (['inv.err.price_changed', 'inv.err.stock_insufficient', 'inv.err.approval_invalid', 'inv.err.cash_closed', 'inv.err.stale'].includes(err.key)) {
        if (err.key === 'inv.err.approval_invalid') state.sales.draft.approvalId = null;
        await reloadAll();
        if (kind === 'pay') { clearDirty(); await quote(); }
      }
      // yon demann ak menm id deja pase ak lòt done: montre moun nan istorik la anvan li eseye ankò
      if (err.key === 'inv.err.operation_conflict') { ops.clear(); await reloadAll(); }
      throw err;
    }
    clearDirty();
    if (kind !== 'find' && kind !== 'pay') toast(t('inv.saved'), null, 'ok');
    if (next) go(next); else render();
  }

  const act = async (work) => {
    state.sales.error = '';
    try { await work(); } catch (err) { state.sales.error = err.key || 'error.generic'; }
    render();
  };
  function download(bytes, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function addUnit(key) {
    const [productId, level = 'base'] = key.split('|');
    const p = state.inv.data?.products.find((x) => x.id === productId);
    if (!p) return false;
    let unit = p.units.find((u) => u.level === level && u.price_minor !== null && u.price_minor !== undefined) || p.units.find((u) => u.price_minor !== null && u.price_minor !== undefined);
    if (!unit || cartBase(state, p.id) + unit.factor > usableQty(p, state.inv.data.today)) return false;
    if (!state.cart.size) state.rxSale = null; // nouvo panyen = nouvo kliyan: li pa gen anyen pou wè ak ansyen òdonans lan
    const k = cartKey(p.id, unit.level);
    state.cart.set(k, (state.cart.get(k) || 0) + 1);
    return p.name;
  }
  function setQty(key, value) {
    const line = cartLines(state).find((l) => l.key === key);
    if (!line) return;
    const others = cartBase(state, line.p.id) - line.qty * line.unit.factor;
    const max = Math.floor((usableQty(line.p, state.inv.data.today) - others) / line.unit.factor);
    const next = Math.max(0, Math.min(Number.isInteger(value) ? value : line.qty, max));
    if (next) state.cart.set(key, next); else state.cart.delete(key);
    if (Number.isInteger(value) && value > max) toast(t('inv.err.stock_insufficient'));
  }
  function changeUnit(key, level) {
    const line = cartLines(state).find((l) => l.key === key);
    if (!line || level === line.unit.level) return;
    const target = cartKey(line.p.id, level);
    state.cart.delete(key);
    const before = state.cart.get(target) || 0;
    if (!addUnit(target)) { state.cart.set(key, line.qty); toast(t('inv.err.stock_insufficient')); return; }
    state.cart.set(target, before + 1);
  }

  const actions = {
    syncNow: () => { sync(); },
    reopen: (v) => act(async () => { await reopenOp(scope(), Number(v)); await refreshQueue(); await loadSyncPage(); sync(); }),
    reload: () => { state.sales.loadError = ''; render(); reloadAll(); },
    toCart: () => document.querySelector('#cart')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }),
    category: (v) => { state.sales.category = v; render(); },
    scan: () => openScanner((code) => {
      const found = findByBarcode(state.inv.data.products, code);
      if (!found) return toast(t('scan.notFound', { c: code }));
      const unit = found.units.find((u) => u.barcode === code);
      const added = found.status === 'active' && addUnit(cartKey(found.id, unit.level));
      render(); toast(added ? t('sell.added', { name: added }) : t('inv.err.stock_insufficient'), null, added ? 'ok' : undefined);
    }),
    hold: () => {
      const lines = cartLines(state);
      if (!lines.length) return;
      state.sales.held.push({ label: `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${lines[0].p.name}${lines.length > 1 ? ` +${lines.length - 1}` : ''}`, cart: [...state.cart], rx: state.rxSale && { code: state.rxSale.code, lines: state.rxSale.lines } });
      state.sales.held = state.sales.held.slice(-10);
      store.write(heldKey(), state.sales.held);
      state.cart.clear(); state.sales.draft = freshDraft(); render();
    },
    resume: (v) => {
      if (state.cart.size) return toast(t('sale.finishFirst'));
      const [held] = state.sales.held.splice(Number(v), 1);
      store.write(heldKey(), state.sales.held);
      state.rxSale = held?.rx || null;
      // mete kantite a anvan, apre sa limite li sou stock ki rete
      for (const [key, qty] of held?.cart || []) { state.cart.set(key, qty); setQty(key, qty); }
      render();
    },
    dropHeld: (v) => { state.sales.held.splice(Number(v), 1); store.write(heldKey(), state.sales.held); render(); },
    exact: () => {
      const d = state.sales.draft;
      d.cashHTG = 0;
      const rest = payStatus(state).short;
      d.cashHTG = rest;
      clearDirty(); render();
    },
    allCredit: () => { Object.assign(state.sales.draft, { credit: state.sales.quote.total_minor, cashHTG: 0, cashUSD: 0, cashDOP: 0, moncash: 0, natcash: 0 }); clearDirty(); quote(); },
    resetDiscount: () => { state.sales.draft.discount = ''; quote(); },
    requestApproval: () => act(async () => {
      if (!writable()) throw formError('sale.needOnline');
      const id = crypto.randomUUID();
      await repo().requestApproval(pid(), id, payload());
      state.sales.draft.approvalId = id;
      await load(); clearDirty(); watch();
    }),
    checkApproval: () => act(async () => { await load(); clearDirty(); watch(); }),
    cancelApproval: () => act(async () => { await repo().decideApproval(pid(), state.sales.draft.approvalId, false); state.sales.draft.approvalId = null; await load(); clearDirty(); }),
    approve: (id) => act(async () => { await repo().decideApproval(pid(), id, true); await load(); toast(t('approval.done'), null, 'ok'); }),
    reject: (id) => act(async () => { await repo().decideApproval(pid(), id, false); await load(); }),
    moreSales: () => loadList(true),
    paper: (v) => { state.sales.paper = v === 'letter' ? v : Number(v); try { localStorage.setItem('bnpharma:paper', v); } catch { /* pa grav */ } render(); },
    print: () => window.print(),
    pdf: async () => {
      if (state.sales.paper === 'letter') return window.print();   // "Sove kòm PDF" nan fenèt enpresyon an
      const name = `resi-${state.sales.detail.receipt_no}.pdf`;
      const bytes = receiptPdf(receiptText(state), state.sales.paper === 'letter' ? 80 : state.sales.paper);
      const file = typeof File === 'function' ? new File([bytes], name, { type: 'application/pdf' }) : null;
      if (file && navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ files: [file], title: name }); return; } catch (err) { if (err.name === 'AbortError') return; }
      }
      download(bytes, name);
    },
    // Moun nan chwazi kontak la nan WhatsApp; nou pa voye anyen pou kont nou
    whatsapp: () => window.open(`https://wa.me/?text=${encodeURIComponent(`\`\`\`\n${receiptText({ sales: { ...state.sales, paper: 58 } }).join('\n')}\n\`\`\``)}`, '_blank', 'noopener,noreferrer'),
  };

  return {
    repo,
    load,
    submit,
    addUnit,
    reset() {
      request++; quoteRequest++; clearTimeout(timer); ops.clear();
      state.sales = fresh(); state.queue = { pending: 0, review: 0 };
      try { const v = localStorage.getItem('bnpharma:paper'), p = v === 'letter' ? v : Number(v); if (p === 'letter' || p === 58 || p === 80) state.sales.paper = p; } catch { /* pa grav */ }
    },
    resetDemo() { demo = null; },
    sync, refreshQueue,
    forget() { try { localStorage.removeItem(heldKey()); } catch { /* pa grav */ } },
    entered() {
      state.sales.error = '';
      const [view, id] = state.sub;
      if (view !== 'receipt') state.sales.justSold = null;
      if (view === 'pay') { state.sales.quote = null; load().then(() => quote().then(watch)); } else clearTimeout(timer);
      if (view === 'receipt') loadDetail(id);
      if (view === 'history') loadList();
      if (view === 'sync') loadSyncPage();
      sync();
      if (['cash', 'approvals', 'returns', 'customers', 'customer', undefined].includes(view) && state.sales.data) load();
    },
    click: (name, value) => actions[name]?.(value),
    input(el) {
      if (el.id === 'saleQuery') { state.sales.query = el.value; document.querySelector('#saleResults').innerHTML = String(sellProducts(state)); }
      if (el.dataset.draft) {
        const key = el.dataset.draft;
        state.sales.draft[key] = key.endsWith('Ref') ? el.value : parseAmount(el.value) ?? 0;
        el.setAttribute('aria-invalid', String(!key.endsWith('Ref') && Boolean(el.value.trim()) && parseAmount(el.value) === null));
        if (state.sales.quote) document.querySelector('#paybalance').innerHTML = String(payBalance(state));
      }
    },
    change(el) {
      if (el.dataset.qty) { setQty(el.dataset.qty, el.value.trim() === '' ? NaN : Number(el.value)); render(); }
      if (el.dataset.unit) { changeUnit(el.dataset.unit, el.value); render(); }
      if (el.dataset.requote) {
        const key = el.dataset.requote, d = state.sales.draft;
        if (key === 'discount') {
          if (percentToBp(el.value) === null) { el.setAttribute('aria-invalid', 'true'); return toast(t('inv.err.invalid_discount')); }
          d.discount = el.value.trim();
        }
        if (key === 'customer') { d.customer = el.value; if (!el.value) d.credit = 0; }
        if (key === 'credit') d.credit = parseAmount(el.value) ?? 0;
        clearDirty(); quote();
      }
      if (el.dataset.exempt) {
        if (!salePerms(state).settings || !writable()) return;
        act(async () => { await repo().setProductTax(pid(), el.dataset.exempt, el.checked); await load(); });
      }
    },
  };
}
