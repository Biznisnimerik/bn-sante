// Ekran Faz 5B: founisè, bon lachat, resepsyon machandiz, dèt founisè, istorik pri acha.
import { html, raw } from '../core/html.js';
import { t, curName } from '../core/i18n.js';
import { formatMoney, CURRENCY_ORDER } from '../core/money.js';
import { can } from '../core/permissions.js';
import { icon } from '../design/icons.js';
import { appbar, statusline, skeleton, unitName } from './ui.js';
import { scanPage, scanBanner, scanHint } from './scan-views.js';

export const buyPerms = (s) => {
  const r = s.account?.role || 'owner';
  const see = can(r, 'purchasing.manage') && can(r, 'costs.view');
  return { see, write: see && !s.buy.readOnly };
};
const when = (iso) => new Date(iso).toLocaleString('fr-HT', { timeZone: 'America/Port-au-Prince', dateStyle: 'short', timeStyle: 'short' });
const day = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('fr-HT') : '');
const dis = (flag) => raw(flag ? 'disabled' : '');
const money = 'inputmode="decimal" autocomplete="off"';
const field = (name, label, attrs = '', value = '', help = '') =>
  html`<label class="field">${label}<input name="${name}" ${raw(attrs)} value="${value ?? ''}">${help ? html`<span class="meta">${help}</span>` : ''}</label>`;
const select = (name, label, options, current, attrs = '') =>
  html`<label class="field">${label}<select name="${name}" ${raw(attrs)}>${options.map(([v, text]) => html`<option value="${v}" ${raw(v === current ? 'selected' : '')}>${text}</option>`)}</select></label>`;
const STATUS_TAG = { draft: '', ordered: 'low', partial: 'expiring', received: 'ok', closed: '', cancelled: 'out' };
const tag = (status) => html`<span class="tag ${STATUS_TAG[status] || ''}">${t(`po.status.${status}`)}</span>`;
const balances = (b) => Object.entries(b || {}).filter(([, v]) => v !== 0);
const supplierName = (s, id) => s.buy.data.suppliers.find((x) => x.id === id)?.name || '';
const products = (s) => (s.inv.data?.products || []).filter((p) => p.status === 'active');

const page = (s, title, body, back = '#/buy') => html`${appbar(s, title, s.account?.establishment.name || t('demo.badge'), back)}<div class="content">
  ${statusline(s)}
  ${s.buy.readOnly ? html`<p class="notice">${t(s.online ? 'inv.readOnly' : 'sale.needOnline')}</p>` : ''}
  ${s.buy.error ? html`<p class="notice danger" role="alert">${t(s.buy.error)}</p>` : ''}
  ${body}</div>`;

// ---------- Paj prensipal ----------
function main(s) {
  const d = s.buy.data, tab = s.buy.tab;
  const owed = {};
  for (const sp of d.suppliers) for (const [c, v] of balances(sp.balances)) owed[c] = (owed[c] || 0) + v;
  const open = d.orders.filter((o) => ['ordered', 'partial'].includes(o.status)).length;
  const tabs = [['orders', t('buy.orders')], ['receipts', t('buy.receipts')], ['suppliers', t('buy.suppliers')]];
  return page(s, t('buy.title'), html`
    <section class="card summary"><div class="value"><h2>${t('buy.owed')}</h2>
      ${Object.keys(owed).length ? Object.entries(owed).map(([c, v]) => html`<p class="bignum">${formatMoney(v, c)}</p>`) : html`<p class="bignum">${formatMoney(0, 'HTG')}</p>`}
      <p class="meta">${t('buy.openOrders', { n: open })}</p></div></section>
    <div class="quick">
      <a href="#/buy/po/new">${icon('plus')}<span>${t('buy.newPo')}</span></a>
      <a href="#/buy/receive">${icon('stock')}<span>${t('buy.receiveNow')}</span></a>
      <a href="#/buy/scan">${icon('scan')}<span>${t('scan.title')}</span></a>
      <a href="#/buy/supplier/new">${icon('users')}<span>${t('buy.newSupplier')}</span></a></div>
    <div class="segment" role="tablist">${tabs.map(([k, label]) => html`<button role="tab" data-buy="tab" data-value="${k}" aria-pressed="${String(tab === k)}">${label}</button>`)}</div>
    ${tab === 'orders' ? orders(s) : tab === 'receipts' ? receipts(s) : suppliers(s)}`, '#/more');
}
function orders(s) {
  const list = s.buy.data.orders;
  return list.length ? html`<ul class="list">${list.map((o) => html`<li><a class="card row" href="#/buy/po/${o.id}"><span class="grow block"><b class="name">${t('po.no', { n: o.no })} · ${supplierName(s, o.supplier_id)}</b>
    <span class="meta block">${t('po.lines', { n: o.lines })}${o.expected_date ? ` · ${t('po.expected', { d: day(o.expected_date) })}` : ''}</span></span>
    <span class="side"><span class="price">${formatMoney(o.total_minor, o.currency)}</span>${tag(o.status)}</span></a></li>`)}</ul>` : html`<p class="card empty">${t('buy.noOrders')}</p>`;
}
function receipts(s) {
  const list = s.buy.data.receipts;
  return list.length ? html`<ul class="list">${list.map((r) => html`<li><a class="card row" href="#/buy/receipt/${r.id}"><span class="grow block"><b class="name">${t('rc.no', { n: r.no })} · ${supplierName(s, r.supplier_id)}</b>
    <span class="meta block">${when(r.created_at)}${r.invoice_no ? ` · ${t('rc.invoice', { n: r.invoice_no })}` : ''}</span></span>
    <span class="side"><span class="price">${formatMoney(r.total_minor, r.currency)}</span></span></a></li>`)}</ul>` : html`<p class="card empty">${t('buy.noReceipts')}</p>`;
}
function suppliers(s) {
  const list = s.buy.data.suppliers;
  return list.length ? html`<ul class="list">${list.map((x) => html`<li><a class="card row" href="#/buy/supplier/${x.id}"><span class="grow block"><b class="name">${x.name}</b>
    <span class="meta block">${x.phone || ''}${x.status === 'archived' ? ` · ${t('supplier.archived')}` : ''}</span></span>
    <span class="side">${balances(x.balances).length ? balances(x.balances).map(([c, v]) => html`<span class="price">${formatMoney(v, c)}</span>`) : html`<span class="tag ok">${t('supplier.clear')}</span>`}</span></a></li>`)}</ul>` : html`<p class="card empty">${t('buy.noSuppliers')}</p>`;
}

// ---------- Founisè ----------
function supplierForm(s, x) {
  const perms = buyPerms(s);
  return html`<form class="card panel" data-form="buy:supplier" novalidate>
    <h2 class="h2">${t(x ? 'supplier.edit' : 'supplier.new')}</h2>
    <input type="hidden" name="id" value="${x ? x.id : s.buy.supplierId}">
    ${field('name', t('supplier.name'), 'required minlength="2" maxlength="120" autocomplete="off"', x?.name)}
    ${field('phone', t('supplier.phone'), 'maxlength="40" inputmode="tel" autocomplete="off"', x?.phone)}
    ${field('email', t('supplier.email'), 'maxlength="120" inputmode="email" autocomplete="off"', x?.email)}
    ${field('address', t('supplier.address'), 'maxlength="200" autocomplete="off"', x?.address)}
    ${field('notes', t('supplier.notes'), 'maxlength="500" autocomplete="off"', x?.notes)}
    ${x ? select('status', t('supplier.status'), [['active', t('supplier.active')], ['archived', t('supplier.archived')]], x.status) : ''}
    <button class="btn block" ${dis(!perms.write)}>${t('sale.save')}</button></form>`;
}
function supplierPage(s) {
  const id = s.sub[1];
  if (id === 'new') return page(s, t('supplier.new'), supplierForm(s, null));
  const x = s.buy.data.suppliers.find((v) => v.id === id);
  if (!x) return page(s, t('buy.suppliers'), html`<p class="card empty">${t('inv.err.not_found')}</p>`);
  const perms = buyPerms(s), owed = balances(x.balances), ledger = s.buy.ledger;
  return page(s, x.name, html`
    <section class="card summary"><div class="value"><h2>${t('supplier.balance')}</h2>
      ${owed.length ? owed.map(([c, v]) => html`<p class="bignum">${formatMoney(v, c)}</p>`) : html`<p class="bignum">${formatMoney(0, 'HTG')}</p>`}</div></section>
    <div class="quick"><a href="#/buy/po/new">${icon('plus')}<span>${t('buy.newPo')}</span></a><a href="#/buy/receive">${icon('stock')}<span>${t('buy.receiveNow')}</span></a></div>
    ${owed.length ? html`<form class="card panel" data-form="buy:pay" novalidate><h2 class="h2">${t('supplier.pay')}</h2><input type="hidden" name="supplier" value="${x.id}">
      ${select('currency', t('pay.currency'), owed.map(([c]) => [c, curName(c)]), owed[0][0])}
      ${select('method', t('pay.method'), ['cash', 'moncash', 'natcash', 'bank', 'check', 'other'].map((m) => [m, t(`pay.${m}`)]), 'cash')}
      ${field('amount', t('customer.amount'), `${money} required`)}${field('reference', t('pay.reference'), 'maxlength="80" autocomplete="off"')}
      <p class="meta">${t('supplier.payNote')}</p>
      <button class="btn block" ${dis(!perms.write)}>${t('supplier.payConfirm')}</button></form>` : ''}
    <section class="card panel"><h2 class="h2">${t('supplier.ledger')}</h2>
      ${ledger === null ? skeleton(2) : ledger.length ? html`<ul class="list">${ledger.map((e) => html`<li class="row"><span class="grow block"><b>${t(`supplier.kind.${e.kind}`)}${e.receipt_no ? ` · ${t('rc.no', { n: e.receipt_no })}` : ''}</b>
        <span class="meta block">${when(e.at)}${e.invoice_no ? ` · ${t('rc.invoice', { n: e.invoice_no })}` : ''}${e.method ? ` · ${t(`pay.${e.method}`)}` : ''}</span></span>
        <span class="price">${formatMoney(e.amount_minor, e.currency)}</span></li>`)}</ul>` : html`<p class="meta">${t('supplier.noLedger')}</p>`}</section>
    ${supplierForm(s, x)}`);
}

// ---------- Editè liy (bon lachat ak resepsyon) ----------
function lineEditor(s, form, draft, { receipt, locked }) {
  const prods = products(s), cur = draft.currency;
  return html`<div class="lines">${draft.lines.map((l, i) => {
    const p = prods.find((x) => x.id === l.product_id);
    const key = (k) => `data-bl="${form}:${i}:${k}"`;
    return html`<fieldset class="card panel line ${l.scan?.check ? 'needs-check' : ''}"><legend class="sr-only">${t('buy.line', { n: i + 1 })}</legend>
      ${scanHint(l)}
      <label class="field">${t('buy.product')}<select ${raw(key('product'))} ${dis(locked)} required><option value="">—</option>
        ${prods.map((x) => html`<option value="${x.id}" ${raw(x.id === l.product_id ? 'selected' : '')}>${x.name}${x.is_regulated ? ` (${t('inv.regulated')})` : ''}</option>`)}</select></label>
      <div class="formgrid">
        <label class="field">${t('buy.unit')}<select ${raw(key('level'))} ${dis(locked)}>${(p ? p.units : [{ level: 'base' }]).map((u) => html`<option value="${u.level}" ${raw(u.level === l.level ? 'selected' : '')}>${p ? unitName(p, u.level) : '—'}</option>`)}</select></label>
        <label class="field">${t('buy.qty')}<input ${raw(key('qty'))} inputmode="numeric" autocomplete="off" required value="${l.quantity}"></label>
        <label class="field">${t('buy.unitCost', { c: curName(cur) })}<input ${raw(key('cost'))} ${raw(money)} required value="${l.cost}"></label></div>
      ${receipt ? html`<div class="formgrid">
        <label class="field">${t('rc.lot')}<input ${raw(key('lot'))} maxlength="60" autocomplete="off" ${raw(p?.tracks_expiry ? 'required' : '')} value="${l.lot}"></label>
        <label class="field">${t('rc.expiry')}<input type="date" ${raw(key('expiry'))} ${raw(p?.tracks_expiry ? 'required' : '')} value="${l.expiry}"></label></div>` : ''}
      ${locked ? '' : html`<button type="button" class="btn ghost" data-buy="${receipt ? 'dropRcLine' : 'dropPoLine'}" data-value="${i}" ${dis(draft.lines.length < 2)}>${t('buy.removeLine')}</button>`}
    </fieldset>`;
  })}</div>`;
}
const draftTotal = (d) => d.lines.reduce((n, l) => {
  const q = Number(l.quantity), c = Number(String(l.cost).replace(',', '.'));
  return n + (Number.isInteger(q) && q > 0 && Number.isFinite(c) && c >= 0 ? q * Math.round(c * 100) : 0);
}, 0);

// ---------- Bon lachat ----------
function poEditor(s) {
  const d = s.buy.poDraft, perms = buyPerms(s);
  const sups = s.buy.data.suppliers.filter((x) => x.status === 'active');
  return page(s, t('buy.newPo'), html`<form class="card panel" data-form="buy:po" novalidate>
    ${select('supplier_id', t('buy.supplier'), [['', '—'], ...sups.map((x) => [x.id, x.name])], d.supplier_id, 'data-bd="supplier_id" required')}
    ${!sups.length ? html`<a class="link" href="#/buy/supplier/new">${t('buy.newSupplier')}</a>` : ''}
    ${select('currency', t('buy.currency'), CURRENCY_ORDER.map((c) => [c, curName(c)]), d.currency, 'data-bd="currency"')}
    <label class="field">${t('buy.expected')}<input type="date" data-bd="expected_date" value="${d.expected_date}"></label>
    <label class="field">${t('buy.note')}<input maxlength="500" data-bd="note" autocomplete="off" value="${d.note}"></label>
    ${lineEditor(s, 'po', d, { receipt: false })}
    <button type="button" class="btn ghost" data-buy="addPoLine">${icon('plus')} ${t('buy.addLine')}</button>
    <p class="meta">${t('buy.total')}: <b>${formatMoney(draftTotal(d), d.currency)}</b></p>
    <div class="submitbar"><button class="btn block" ${dis(!perms.write)}>${t('buy.saveDraft')}</button></div></form>`, '#/buy');
}
function poPage(s) {
  const id = s.sub[1], perms = buyPerms(s);
  if (id === 'new' || (s.buy.poDraft && s.buy.poDraft.id === id)) return s.buy.poDraft ? poEditor(s) : page(s, t('buy.newPo'), skeleton(3));
  const o = s.buy.po;
  if (!o) return page(s, t('buy.orders'), s.buy.detailError ? html`<p class="notice danger" role="alert">${t(s.buy.detailError)}</p>` : skeleton(3));
  const total = o.lines.reduce((n, l) => n + l.quantity * l.unit_cost_minor, 0);
  const prods = s.inv.data?.products || [];
  return page(s, t('po.no', { n: o.no }), html`
    <section class="card summary"><div class="value"><h2>${supplierName(s, o.supplier_id)}</h2><p class="bignum">${formatMoney(total, o.currency)}</p>
      <p class="meta">${tag(o.status)}${o.expected_date ? ` · ${t('po.expected', { d: day(o.expected_date) })}` : ''}</p></div></section>
    <section class="card panel"><h2 class="h2">${t('buy.lines')}</h2><ul class="list">${o.lines.map((l) => {
      const p = prods.find((x) => x.id === l.product_id);
      return html`<li class="row"><span class="grow block"><b>${p?.name || '—'}</b><span class="meta block">${l.quantity} ${p ? unitName(p, l.level) : l.level} × ${formatMoney(l.unit_cost_minor, o.currency)}</span></span>
        <span class="side"><span class="tag ${l.received >= l.quantity ? 'ok' : l.received ? 'expiring' : ''}">${t('po.received', { a: l.received, b: l.quantity })}</span></span></li>`;
    })}</ul>${o.note ? html`<p class="meta">${o.note}</p>` : ''}</section>
    ${o.receipts.length ? html`<section class="card panel"><h2 class="h2">${t('buy.receipts')}</h2><ul class="list">${o.receipts.map((r) => html`<li><a class="row" href="#/buy/receipt/${r.id}"><span class="grow block"><b>${t('rc.no', { n: r.no })}</b><span class="meta block">${when(r.created_at)}</span></span><span class="price">${formatMoney(r.total_minor, o.currency)}</span></a></li>`)}</ul></section>` : ''}
    <div class="card panel">
      ${o.status === 'draft' ? html`<button class="btn block" data-buy="order" ${dis(!perms.write)}>${t('po.order')}</button><button class="btn ghost block" data-buy="editDraft" ${dis(!perms.write)}>${t('po.edit')}</button>` : ''}
      ${['ordered', 'partial'].includes(o.status) ? html`<a class="btn block ${perms.write ? '' : 'disabled'}" href="#/buy/receive/${o.id}">${t('po.receive')}</a>` : ''}
      ${['draft', 'ordered'].includes(o.status) && !o.receipts.length ? html`<button class="btn ghost block" data-buy="cancel" ${dis(!perms.write)}>${t('po.cancel')}</button>` : ''}
      ${o.status === 'partial' ? html`<button class="btn ghost block" data-buy="close" ${dis(!perms.write)}>${t('po.close')}</button><p class="meta">${t('po.closeHelp')}</p>` : ''}
    </div>`);
}

// ---------- Resepsyon ----------
function receivePage(s) {
  const perms = buyPerms(s), d = s.buy.rcDraft, poId = s.sub[1];
  if (poId && !s.buy.po) return page(s, t('buy.receiveNow'), s.buy.detailError ? html`<p class="notice danger" role="alert">${t(s.buy.detailError)}</p>` : skeleton(3));
  if (!d) return page(s, t('buy.receiveNow'), skeleton(3));
  const sups = s.buy.data.suppliers.filter((x) => x.status === 'active' || x.id === d.supplier_id);
  const fromPo = Boolean(d.po_id);
  return page(s, t('buy.receiveNow'), html`${scanBanner(d)}<form class="card panel" data-form="buy:receive" novalidate>
    ${fromPo ? html`<p class="meta">${t('po.no', { n: s.buy.po.no })} · <b>${supplierName(s, d.supplier_id)}</b></p>`
      : select('supplier_id', t('buy.supplier'), [['', '—'], ...sups.map((x) => [x.id, x.name])], d.supplier_id, 'data-bd="supplier_id" required')}
    ${fromPo ? '' : select('currency', t('buy.currency'), CURRENCY_ORDER.map((c) => [c, curName(c)]), d.currency, 'data-bd="currency"')}
    <label class="field">${t('rc.invoiceNo')}<input maxlength="60" data-bd="invoice_no" autocomplete="off" value="${d.invoice_no}"><span class="meta">${t('rc.invoiceHelp')}</span></label>
    <label class="field">${t('buy.note')}<input maxlength="500" data-bd="note" autocomplete="off" value="${d.note}"></label>
    ${lineEditor(s, 'rc', d, { receipt: true, locked: fromPo })}
    ${fromPo ? '' : html`<button type="button" class="btn ghost" data-buy="addRcLine">${icon('plus')} ${t('buy.addLine')}</button>`}
    <p class="meta">${t('buy.total')}: <b>${formatMoney(draftTotal(d), d.currency)}</b></p>
    <p class="meta">${t('rc.confirmHelp')}</p>
    <div class="submitbar"><button class="btn block" ${dis(!perms.write)}>${t('rc.confirm')}</button></div></form>`, fromPo ? `#/buy/po/${d.po_id}` : '#/buy');
}
function receiptPage(s) {
  const r = s.buy.rcDetail;
  if (!r) return page(s, t('buy.receipts'), s.buy.detailError ? html`<p class="notice danger" role="alert">${t(s.buy.detailError)}</p>` : skeleton(3));
  return page(s, t('rc.no', { n: r.no }), html`
    <section class="card summary"><div class="value"><h2>${supplierName(s, r.supplier_id)}</h2><p class="bignum">${formatMoney(r.total_minor, r.currency)}</p>
      <p class="meta">${when(r.created_at)}${r.invoice_no ? ` · ${t('rc.invoice', { n: r.invoice_no })}` : ''}</p></div></section>
    <section class="card panel"><h2 class="h2">${t('buy.lines')}</h2><ul class="list">${r.lines.map((l) => {
      const p = (s.inv.data?.products || []).find((x) => x.id === l.product_id);
      return html`<li class="row"><span class="grow block"><b>${l.name}</b><span class="meta block">${l.quantity} ${p ? unitName(p, l.level) : l.level} × ${formatMoney(l.unit_cost_minor, r.currency)}
        ${l.lot_number ? ` · ${t('rc.lot')} ${l.lot_number}` : ''}${l.expiry ? ` · ${day(l.expiry)}` : ''}</span></span><span class="price">${formatMoney(l.quantity * l.unit_cost_minor, r.currency)}</span></li>`;
    })}</ul></section>
    ${r.po_id ? html`<a class="btn ghost block" href="#/buy/po/${r.po_id}">${t('rc.viewPo')}</a>` : ''}`);
}

const SUB = { supplier: supplierPage, po: poPage, receive: receivePage, receipt: receiptPage, scan: scanPage };
export function buyScreen(s) {
  const perms = buyPerms(s);
  if (!perms.see) return page(s, t('buy.title'), html`<p class="card empty">${t('buy.noRight')}</p>`, null);
  if (!s.buy.data || !s.inv.data) {
    const error = s.buy.loadError || s.inv.error;
    return page(s, t('buy.title'), error ? html`<section class="card panel"><p class="notice danger" role="alert">${t(error)}</p><button class="btn" data-buy="reload">${t('auth.retry')}</button></section>` : skeleton(4), null);
  }
  return (SUB[s.sub[0]] || main)(s);
}
