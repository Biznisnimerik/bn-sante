// Ekran Faz 5A: vant, peman, resi, kès, kliyan, retou, apwobasyon, reglaj.
import { html, raw } from '../core/html.js';
import { t, curName } from '../core/i18n.js';
import { formatMoney, rateToString } from '../core/money.js';
import { can } from '../core/permissions.js';
import { usableQty, matches, CATEGORIES } from '../core/inventory.js';
import { receiptLines } from '../core/receipt.js';
import { PAY_METHODS, ratesOf, tender } from '../core/sales.js';
import { sheet } from './sheet.js';
import { icon } from '../design/icons.js';
import { appbar, statusline, skeleton, art3d, packArt, price, cartLines, cartBase, cartSubtotal, unitName } from './ui.js';
import { syncPage } from './sync-views.js';

export const salePerms = (s) => {
  const r = s.account?.role || 'owner';
  const open = !s.sales.readOnly && !s.sales.offline;   // sa ki pa vant mande entènèt
  return {
    payNow: !s.sales.readOnly,
    sell: can(r, 'sales.create'),
    cash: open && can(r, 'cash.own'),
    approve: can(r, 'sales.approve'),
    decide: open && can(r, 'returns.decide'),
    settings: open && can(r, 'establishment.manage'),
    rates: open && can(r, 'establishment.manage'),
    write: open,
    see: can(r, 'sales.create') || can(r, 'returns.decide'),
  };
};
const htg = (v) => formatMoney(v, 'HTG');
const when = (iso) => new Date(iso).toLocaleString('fr-HT', { timeZone: 'America/Port-au-Prince', dateStyle: 'short', timeStyle: 'short' });
const field = (name, label, attrs = '', value = '', help = '') =>
  html`<label class="field">${label}<input name="${name}" ${raw(attrs)} value="${value ?? ''}">${help ? html`<span class="meta">${help}</span>` : ''}</label>`;
const select = (name, label, options, current, attrs = '') =>
  html`<label class="field">${label}<select name="${name}" ${raw(attrs)}>${options.map(([v, text]) => html`<option value="${v}" ${raw(v === current ? 'selected' : '')}>${text}</option>`)}</select></label>`;
const dis = (flag) => raw(flag ? 'disabled' : '');
const money = 'inputmode="decimal" autocomplete="off"';
const amountText = (minor) => (minor ? (minor / 100).toString() : '');

const page = (s, title, body, back = '#/sell') => html`${appbar(s, title, s.account?.establishment.name || t('demo.badge'), back)}<div class="content">
  ${statusline(s)}
  ${s.sales.readOnly ? html`<p class="notice">${t(s.online ? 'inv.readOnly' : 'sale.needOnline')}</p>` : s.sales.offline ? html`<p class="notice">${t('sale.offlineMode')}</p>` : ''}
  ${s.sales.error ? html`<p class="notice danger" role="alert">${t(s.sales.error)}</p>` : ''}
  ${body}</div>`;

// Kès dirèk: sèvè a louvri l poukont li, san lajan ouvèti; pèsonn pa konte l ni fèmen l.
const isDirect = (x) => Boolean(x && (x.is_direct || (x.opening && !Object.keys(x.opening).length)));
const direct = (s) => (s.sales.data.settings.cash_mode || 'direct') === 'direct';

// ---------- Panye ----------
export function sellProducts(s) {
  const { products, today } = s.inv.data;
  const found = products.filter((p) => p.status === 'active' && (s.sales.category === 'all' || p.category === s.sales.category) && matches(p, s.sales.query));
  if (!found.length) return html`<p class="card empty">${t(products.length ? 'stock.empty' : 'inv.emptyCatalog')}</p>`;
  return html`<ul class="pgrid">${found.slice(0, 60).map((p) => {
    const qty = usableQty(p, today);
    const unit = p.units.find((u) => u.level === 'base');
    const full = cartBase(s, p.id) >= qty;
    return html`<li class="card pcard"><span class="pic">${packArt(p)}</span>
      <span class="block"><b class="name">${p.name}</b><span class="price block">${price(s, unit?.price_minor ?? null, p.currency)}</span>
        <span class="meta block">${qty} ${p.base_unit}</span>${p.is_regulated ? html`<span class="tag reg">${t('inv.regulated')}</span>` : ''}</span>
      <button class="btn" data-add="${p.id}" ${dis(full || !p.units.some((u) => u.price_minor !== null && u.price_minor !== undefined))} aria-label="${t('sell.addName', { name: p.name })}">${t('sell.add')}</button></li>`;
  })}</ul>${found.length > 60 ? html`<p class="meta">${t('inv.more', { shown: 60, n: found.length })}</p>` : ''}`;
}
function cartBox(s) {
  const lines = cartLines(s);
  const subtotal = cartSubtotal(s, lines);
  const perms = salePerms(s);
  const session = s.sales.data.session;
  return html`<section class="card panel cartbox" id="cart" aria-labelledby="h-cart"><h2 class="h2" id="h-cart">${t('sell.cart')}</h2>
    ${lines.length && s.rxSale ? html`<p class="meta">${icon('rx')} ${t('rxc.cartNote', { n: s.rxSale.name || s.rxSale.code })}</p>` : ''}
    ${lines.length ? html`<ul class="cartlines">${lines.map((l) => html`<li><div class="grow"><h3>${l.p.name}</h3>
        ${l.p.units.length > 1 ? html`<select class="unitpick" data-unit="${l.key}" aria-label="${t('sale.unit')}: ${l.p.name}">${l.p.units.filter((u) => u.price_minor !== null).map((u) =>
          html`<option value="${u.level}" ${raw(u.level === l.unit.level ? 'selected' : '')}>${unitName(l.p, u.level)} (${price(s, u.price_minor, l.p.currency)})</option>`)}</select>`
          : html`<p class="meta">${price(s, l.unit.price_minor, l.p.currency)} / ${l.p.base_unit}</p>`}</div>
        <div class="qty"><button data-dec="${l.key}" aria-label="${t('sell.less')}: ${l.p.name}">−</button>
          <input class="qtyinput" data-qty="${l.key}" inputmode="numeric" value="${l.qty}" aria-label="${t('inv.f.quantity')}: ${l.p.name}">
          <button data-add="${l.key}" ${dis(cartBase(s, l.p.id) + l.unit.factor > usableQty(l.p, s.inv.data.today))} aria-label="${t('sell.more')}: ${l.p.name}">+</button></div></li>`)}</ul>
      <p class="total"><span>${t('receipt.subtotal')}</span><span id="total">${subtotal === null ? t('sale.rateMissing') : htg(subtotal)}</span></p>
      ${session || (s.sales.data.settings.cash_mode === 'direct' && perms.cash) ? html`<a class="btn block pay" href="#/sell/pay">${t('sale.checkout')}</a>`
        : perms.cash ? html`<a class="btn block pay" href="#/sell/cash">${t('cash.openFirst')}</a>` : html`<p class="notice">${t(perms.write ? 'cash.noRight' : 'inv.readOnly')}</p>`}
      <div class="btnrow"><button class="btn ghost" data-sale="hold">${t('sale.hold')}</button><button class="btn ghost" data-clear>${t('sell.clear')}</button></div>`
      : html`<div class="cartnone">${art3d('medikaman')}<p class="meta">${t('sell.cartEmpty')}</p></div>`}
    ${s.sales.held.length ? html`<h3 class="h3">${t('sale.held', { n: s.sales.held.length })}</h3><ul class="plain">${s.sales.held.map((h, i) =>
      html`<li><span class="grow">${h.label}</span><button class="btn ghost" data-sale="resume" data-value="${i}">${t('sale.resume')}</button>
        <button class="btn ghost" data-sale="dropHeld" data-value="${i}" aria-label="${t('sale.delete')}: ${h.label}">${t('sale.delete')}</button></li>`)}</ul>` : ''}
  </section>`;
}
// Sou telefòn panye a anba lis la: ba sa a rete vizib pandan moun nan ap chwazi pwodwi
function cartBar(s) {
  const lines = cartLines(s);
  if (!lines.length) return '';
  const subtotal = cartSubtotal(s, lines);
  return html`<button class="cartbar" data-sale="toCart"><span>${t('sale.items', { n: lines.length })}${subtotal === null ? '' : html`: <b>${htg(subtotal)}</b>`}</span><span class="go">${icon('cart')}${t('sale.viewCart')}</span></button>`;
}
function main(s) {
  const d = s.sales.data, perms = salePerms(s);
  const waiting = d.approvals.filter((a) => a.can_decide && a.status === 'pending');
  const tile = (href, name, label, n) => html`<a href="${href}">${icon(name)}<span>${label}</span>${n ? html`<span class="badge static">${n}</span>` : ''}</a>`;
  return page(s, t('sell.title'), html`
    <section class="card summary"><div class="value"><h2>${t('sale.today')}</h2><p class="bignum">${htg(d.today.total_minor)}</p>
      <p class="meta">${t('sale.todayMeta', { n: d.today.count })}${d.today.credit_minor ? html` · ${t('sale.onCredit', { v: htg(d.today.credit_minor) })}` : ''}${d.today.refunds_minor ? html` · ${t('sale.refunded', { v: htg(d.today.refunds_minor) })}` : ''}</p>
      <p><span class="tag ${d.session || direct(s) ? 'ok' : 'low'}">${t(d.session && !isDirect(d.session) ? 'cash.isOpen' : direct(s) ? 'mode.direct' : 'cash.isClosed')}</span></p></div></section>
    ${waiting.length ? html`<a class="notice linknotice" href="#/sell/approvals">${t('approval.waiting', { n: waiting.length })}</a>` : ''}
    <nav class="quick" aria-label="${t('sell.title')}">${tile('#/sell/cash', 'wallet', t('cash.title'))}${tile('#/sell/history', 'receipt', t('sale.history'))}
      ${tile('#/sell/customers', 'users', t('customer.title'))}
      ${perms.decide || perms.approve ? tile('#/sell/returns', 'alert', t('return.quarantine'), d.quarantine.length) : ''}
      ${perms.rates ? tile('#/sell/settings', 'other', t('sale.settings')) : ''}</nav>
    <div class="sell-layout"><section><label class="card search">${icon('search')}<span class="sr-only">${t('stock.search')}</span><input id="saleQuery" type="search" value="${s.sales.query}" placeholder="${t('stock.search')}"></label>
      <div class="chips">${['all', ...CATEGORIES.filter((c) => c !== 'reagent' && s.inv.data.products.some((p) => p.status === 'active' && p.category === c))].map((c) => html`<button data-sale="category" data-value="${c}" aria-pressed="${String(s.sales.category === c)}">${t(`cat.${c}`)}</button>`)}
        <button data-sale="scan">${icon('scan')}${t('scan.short')}</button></div>
      <div id="saleResults">${sellProducts(s)}</div>${cartBar(s)}</section>${cartBox(s)}</div>`, null);
}

// ---------- Peman ----------
export function readPayments(draft) {
  const out = [];
  for (const [key, method, currency] of [['cashHTG', 'cash', 'HTG'], ['cashUSD', 'cash', 'USD'], ['cashDOP', 'cash', 'DOP'], ['moncash', 'moncash', 'HTG'], ['natcash', 'natcash', 'HTG']]) {
    if (draft[key] > 0) out.push({ method, currency, amount_minor: draft[key], ...(method === 'cash' ? {} : { reference: (draft[`${key}Ref`] || '').trim() }) });
  }
  return out;
}
export function payStatus(s) {
  const q = s.sales.quote;
  const due = q.total_minor - q.credit_minor;
  const result = tender(readPayments(s.sales.draft), due, ratesOf(s.sales.data.settings));
  return { due, ...result };
}
export function payBalance(s) {
  const st = payStatus(s);
  return html`<p class="total"><span>${t(st.short ? 'pay.remaining' : 'pay.change')}</span><span>${htg(st.short || st.change)}</span></p>
    ${st.error && st.error !== 'payment_short' ? html`<p class="notice">${t(`inv.err.${st.error}`)}</p>` : ''}`;
}
function approvalBox(s) {
  const q = s.sales.quote, a = s.sales.data.approvals.find((x) => x.id === s.sales.draft.approvalId);
  const needs = q.needs.map((n) => t(`approval.need.${n}`)).join(', ');
  if (a?.status === 'approved') return html`<p class="notice okbox" role="status">${t('approval.granted')}</p>`;
  if (a?.status === 'pending') return html`<div class="notice" role="status"><p>${t('approval.sent', { needs })}</p><button type="button" class="btn ghost" data-sale="checkApproval">${t('approval.check')}</button>
    <button type="button" class="btn ghost" data-sale="cancelApproval">${t('approval.cancel')}</button></div>`;
  return html`<div class="notice"><p>${t('approval.required', { needs })}</p>${a?.status === 'rejected' ? html`<p><b>${t('approval.rejected')}</b></p>` : ''}
    <button type="button" class="btn" data-sale="requestApproval">${t('approval.request')}</button></div>`;
}
function pay(s) {
  const { sales } = s, q = sales.quote, d = sales.draft;
  if (sales.quoteError) return page(s, t('pay.title'), html`<p class="notice danger" role="alert">${t(sales.quoteError)}</p><a class="btn" href="#/sell">${t('inv.back')}</a>
    ${d.discount ? html`<button class="btn ghost" data-sale="resetDiscount">${t('pay.removeDiscount')}</button>` : ''}`);
  if (!q) return page(s, t('pay.title'), cartLines(s).length ? skeleton(2) : html`<p class="card empty">${t('sell.cartEmpty')}</p>`);
  const rates = ratesOf(sales.data.settings);
  const customer = sales.data.customers.find((c) => c.id === d.customer);
  const needsApproval = q.needs.length > 0;
  const approved = sales.data.approvals.find((x) => x.id === d.approvalId)?.status === 'approved';
  const cashInput = (c) => field(`cash${c}`, t('pay.cashIn', { c: curName(c) }), `${money} data-draft="cash${c}"`, amountText(d[`cash${c}`]));
  const mobile = (m) => html`<div class="grid2">${field(m, t(`pay.${m}`), `${money} data-draft="${m}"`, amountText(d[m]))}
    ${field(`${m}Ref`, t('pay.reference'), `maxlength="80" autocomplete="off" data-draft="${m}Ref"`, d[`${m}Ref`])}</div>`;
  return page(s, t('pay.title'), html`<form class="formgrid" data-form="sale:pay" novalidate>
    ${q.offlineBlock ? html`<p class="notice danger" role="alert">${t(`sale.off.${q.offlineBlock}`)}</p>` : ''}
    <section class="card panel"><h2 class="h2">${t('pay.summary')}</h2>
      <ul class="plain">${q.lines.map((l) => html`<li><span class="grow">${l.quantity} ${l.level === 'base' ? l.base_unit : t(`inv.level.${l.level}`)}, ${l.name}</span><b>${htg(l.gross_minor)}</b></li>`)}</ul>
      ${field('discount', t('pay.discount'), `${money} data-requote="discount"`, d.discount, t('pay.discountHelp', { n: sales.data.settings.max_discount_bp / 100 }))}
      <dl class="amounts"><dt>${t('receipt.subtotal')}</dt><dd>${htg(q.subtotal_minor)}</dd>
        ${q.discount_minor ? html`<dt>${t('receipt.discount')}</dt><dd>−${htg(q.discount_minor)}</dd>` : ''}
        ${q.tax_rate_bp !== null ? html`<dt>TCA ${q.tax_rate_bp / 100}% ${q.tax_included ? t('pay.included') : ''}</dt><dd>${htg(q.tax_minor)}</dd>` : ''}</dl>
      <p class="total"><span>${t('sell.total')}</span><span id="payTotal">${htg(q.total_minor)}</span></p></section>
    <section class="card panel"><h2 class="h2">${t('pay.credit')}</h2>
      ${select('customer', t('receipt.customer'), [['', t('pay.noCustomer')], ...sales.data.customers.map((c) => [c.id, `${c.name}${c.balance_minor ? ` (${t('customer.owes', { v: htg(c.balance_minor) })})` : ''}`])], d.customer, 'data-requote="customer"')}
      <a class="link" href="#/sell/customers">${t('customer.add')}</a>
      ${customer ? html`${field('credit', t('pay.creditAmount'), `${money} data-requote="credit"`, amountText(d.credit))}
        <p class="meta">${t('customer.limitLine', { balance: htg(customer.balance_minor), limit: htg(customer.credit_limit_minor) })}</p>
        <button type="button" class="btn ghost" data-sale="allCredit">${t('pay.allCredit')}</button>` : ''}</section>
    <section class="card panel"><h2 class="h2">${t('pay.received')}</h2>
      ${q.total_minor - q.credit_minor > 0 ? html`${cashInput('HTG')}
        <button type="button" class="btn ghost" data-sale="exact">${t('pay.exact')}</button>
        ${rates.USD ? cashInput('USD') : ''}${rates.DOP ? cashInput('DOP') : ''}${mobile('moncash')}${mobile('natcash')}` : html`<p class="meta">${t('pay.fullCredit')}</p>`}
      <div id="paybalance" aria-live="polite">${payBalance(s)}</div></section>
    ${needsApproval ? approvalBox(s) : ''}
    <div class="submitbar"><button class="btn block" ${dis(!salePerms(s).payNow || Boolean(q.offlineBlock) || (needsApproval && !approved))}>${t('pay.confirm')}</button></div></form>`);
}

// ---------- Resi ----------
export const receiptText = (s) => receiptLines(s.sales.detail, t, s.sales.paper === 'letter' ? 80 : s.sales.paper);
function saleSheet(s, d) {
  const row = (k, v) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`, taxed = d.tax_rate_bp !== null && d.tax_rate_bp !== undefined;
  return sheet(s, { est: d.establishment, title: t('sheet.invoice'), no: d.receipt_no, date: d.created_at, note: d.footer || t('receipt.thanks'),
    fields: [[t('receipt.customer'), html`<b>${d.customer_name || t('sheet.walkIn')}</b>`], [t('receipt.cashier'), d.cashier], d.tax_number && ['NIF', d.tax_number]].filter(Boolean),
    body: html`${d.void ? html`<p class="sh-alert"><b>${t('receipt.voided')}</b></p>` : ''}<table class="sh-money"><thead><tr><th>${t('sheet.item')}</th><th>${t('sheet.qty')}</th><th>${t('sheet.unitPrice')}</th><th>${t('bill.amount')}</th></tr></thead>
      <tbody>${d.lines.map((l) => html`<tr><td>${l.name}</td><td>${l.quantity} ${l.level === 'base' ? l.base_unit : t(`inv.level.${l.level}`)}</td><td>${htg(l.unit_price_minor)}</td><td>${htg(l.gross_minor)}</td></tr>`)}</tbody></table>
      <dl class="bill-totals">${d.discount_minor || (taxed && !d.tax_included) ? row(t('receipt.subtotal'), htg(d.subtotal_minor)) : ''}${d.discount_minor ? row(t('receipt.discount'), htg(-d.discount_minor)) : ''}
        ${taxed ? row(`${d.tax_included ? `${t('receipt.ofWhich')} ` : ''}TCA ${d.tax_rate_bp / 100}%`, htg(d.tax_minor)) : ''}<div class="due"><dt>${t('sell.total')}</dt><dd>${htg(d.total_minor)}</dd></div>
        ${d.payments.map((x) => row(`${t(`pay.${x.method}`)}${x.reference ? ` (${x.reference})` : ''}`, formatMoney(x.amount_minor, x.currency)))}${d.credit_minor ? row(t('pay.credit'), htg(d.credit_minor)) : ''}${d.change_minor ? row(t('pay.change'), htg(d.change_minor)) : ''}
        ${(d.returns || []).map((r) => row(t('receipt.refund'), htg(r.refund_minor)))}</dl>` });
}
function receipt(s) {
  const d = s.sales.detail, perms = salePerms(s);
  if (!d || d.id !== s.sub[1]) return page(s, t('receipt.title'), s.sales.detailError ? html`<p class="card empty">${t(s.sales.detailError)}</p>` : skeleton(2), '#/sell/history');
  const returnable = !d.offline && !d.void && d.lines.some((l) => l.returned < l.quantity);
  const voidable = !d.offline && perms.approve && perms.write && !d.void && d.session_open && !d.returns.length;
  return page(s, t('receipt.no', { n: d.receipt_no }), html`
    ${s.sales.rxNote?.sale === d.id ? html`<p class="notice ${s.sales.rxNote.ok ? 'okbox' : 'danger'}" role="status">${t(s.sales.rxNote.ok ? 'rxc.sold' : s.sales.rxNote.inside ? 'rx.soldOpen' : 'rxc.soldNotMarked')}</p>` : ''}
    ${s.sales.justSold === d.id ? html`<section class="card panel success" role="status"><span class="successmark">${icon('check')}</span><h2 class="h2">${t('sale.done')}</h2>
      ${d.change_minor ? html`<p class="bignum">${htg(d.change_minor)}</p><p class="meta">${t('pay.giveChange')}</p>` : ''}<a class="btn" href="#/sell">${t('sale.next')}</a></section>` : ''}
    ${d.void ? html`<p class="notice danger">${t('receipt.voidedBecause', { r: d.void.reason })}</p>` : ''}
    <div class="segment paperpick">${[58, 80, 'letter'].map((w) => html`<button data-sale="paper" data-value="${w}" aria-pressed="${String(s.sales.paper === w)}">${w === 'letter' ? 'Letter' : `${w} mm`}</button>`)}</div>
    ${s.sales.paper === 'letter' ? html`<p class="notice">${t('sheet.letterHelp')}</p>${saleSheet(s, d)}` : ''}
    <pre class="receipt receipt-${s.sales.paper === 'letter' ? 80 : s.sales.paper}" id="receipt" tabindex="0">${receiptText(s).join('\n')}</pre>
    <div class="actions3"><button class="btn" data-sale="print">${t('receipt.print')}</button><button class="btn ghost" data-sale="pdf">PDF</button>
      <button class="btn ghost" data-sale="whatsapp">WhatsApp</button></div>
    <p class="meta">${t('receipt.printHelp')}</p>
    ${perms.approve && perms.write && returnable ? html`<details class="card panel"><summary>${t('return.start')}</summary>
      <form class="formgrid" data-form="sale:return" novalidate><p class="meta">${t('return.help')}</p>
        ${d.lines.filter((l) => l.returned < l.quantity).map((l) => field(`r${l.line_no}`, `${l.name} (${t('return.max', { n: l.quantity - l.returned })})`, `type="number" inputmode="numeric" min="0" max="${l.quantity - l.returned}" data-return="${l.line_no}"`, ''))}
        ${field('reason', t('inv.f.reason'), 'maxlength="300" required minlength="3"')}
        ${select('method', t('return.method'), PAY_METHODS.map((m) => [m, t(`pay.${m}`)]), 'cash')}
        <button class="btn block">${t('return.confirm')}</button></form></details>` : ''}
    ${voidable ? html`<details class="card panel"><summary>${t('void.start')}</summary><form class="formgrid" data-form="sale:void" novalidate>
      <p class="meta">${t('void.help')}</p>${field('reason', t('inv.f.reason'), 'maxlength="300" required minlength="3"')}<button class="btn danger block">${t('void.confirm')}</button></form></details>` : ''}`, '#/sell/history');
}

// ---------- Kès ----------
const amounts = (o) => ['HTG', 'USD', 'DOP'].filter((c) => c === 'HTG' || o?.[c]).map((c) => formatMoney(o?.[c] || 0, c)).join(' · ');
function sessionCard(x) {
  const diff = x.closed_at ? ['HTG', 'USD', 'DOP'].map((c) => [c, (x.counted[c] || 0) - (x.expected[c] || 0)]).filter(([, v]) => v) : [];
  return html`<li class="card panel session"><p><b>${x.mine ? t('cash.mine') : x.email}</b> <span class="tag ${x.closed_at ? (diff.length ? 'low' : 'ok') : 'reg'}">${t(!x.closed_at ? 'cash.isOpen' : diff.length ? 'cash.hasDiff' : 'cash.balanced')}</span></p>
    <p class="meta">${when(x.opened_at)}${x.closed_at ? html` → ${when(x.closed_at)}` : ''}</p>
    <p class="meta">${t('cash.salesLine', { n: x.sales_count, v: htg(x.sales_total_minor) })}</p>
    ${x.closed_at ? html`<p class="meta">${t('cash.counted')}: ${amounts(x.counted)}</p><p class="meta">${t('cash.expected')}: ${amounts(x.expected)}</p>
      ${diff.map(([c, v]) => html`<p class="diff">${t(v > 0 ? 'cash.over' : 'cash.short', { v: formatMoney(Math.abs(v), c) })}</p>`)}` : x.expected && !x.mine ? html`<p class="meta">${t('cash.expected')}: ${amounts(x.expected)}</p>` : ''}
    ${x.note ? html`<p class="meta">${x.note}</p>` : ''}</li>`;
}
const cashFields = (start = {}) => ['HTG', 'USD', 'DOP'].map((c) => field(c, t('pay.cashIn', { c: curName(c) }), money, start[c] ? String(start[c] / 100) : ''));
function cash(s) {
  const d = s.sales.data, perms = salePerms(s);
  const others = d.sessions.filter((x) => !x.mine && !x.closed_at && !isDirect(x));
  return page(s, t('cash.title'), html`
    ${direct(s) && (!d.session || isDirect(d.session)) ? html`<p class="notice">${t('cash.optional')}</p>` : ''}
    ${d.session && !isDirect(d.session) ? html`<form class="card panel" data-form="sale:closeCash" novalidate><h2 class="h2">${t('cash.close')}</h2>
        <p class="meta">${t('cash.since', { d: when(d.session.opened_at) })} · ${t('cash.count', { n: d.session.sales_count })}</p>
        ${d.session.expected ? html`<p class="meta">${t('cash.expected')}: ${amounts(d.session.expected)}</p>` : html`<p class="notice">${t('cash.blind')}</p>`}
        <input type="hidden" name="session" value="${d.session.id}">${cashFields()}${field('note', t('inv.f.note'), 'maxlength="500"')}
        <button class="btn block" ${dis(!perms.cash)}>${t('cash.closeConfirm')}</button></form>`
      : can(s.account?.role || 'owner', 'cash.own') ? html`<form class="card panel" data-form="sale:openCash" novalidate><h2 class="h2">${t('cash.open')}</h2>
        <p class="meta">${t(d.last_counted ? 'cash.openFromLast' : 'cash.openHelp')}</p>${cashFields(d.last_counted || {})}<button class="btn block" ${dis(!perms.cash)}>${t('cash.open')}</button></form>`
      : html`<p class="notice">${t('cash.noRight')}</p>`}
    ${perms.approve ? others.map((x) => html`<details class="card panel"><summary>${t('cash.closeOther', { who: x.email })}</summary>
      <form class="formgrid" data-form="sale:closeCash" novalidate><input type="hidden" name="session" value="${x.id}">${cashFields()}${field('note', t('inv.f.note'), 'maxlength="500" required')}
      <button class="btn block">${t('cash.closeConfirm')}</button></form></details>`) : ''}
    <section><h2 class="h2">${t('cash.history')}</h2>${d.sessions.length ? html`<ul class="list">${d.sessions.map(sessionCard)}</ul>` : html`<p class="card empty">${t('cash.none')}</p>`}</section>`);
}

// ---------- Istorik ----------
function history(s) {
  const l = s.sales.list;
  return page(s, t('sale.history'), html`
    <form class="card search" data-form="sale:find" novalidate>${icon('search')}<label class="sr-only" for="receiptNo">${t('sale.findReceipt')}</label>
      <input id="receiptNo" name="receipt" inputmode="numeric" placeholder="${t('sale.findReceipt')}" value="${s.sales.findNo || ''}"><button class="btn">${t('sale.find')}</button></form>
    ${!l ? skeleton(3) : l.error ? html`<p class="card empty">${t(l.error)}</p>` : l.rows.length ? html`<ul class="list">${l.rows.map((r) => html`<li><a class="card row" href="#/sell/receipt/${r.id}">
        <span class="grow block"><b class="name">${t('receipt.no', { n: r.receipt_no })}</b><span class="meta block">${when(r.created_at)}${r.customer_name ? html` · ${r.customer_name}` : ''}</span></span>
        <span class="side">${r.voided ? html`<span class="tag out">${t('receipt.voided')}</span>` : r.returned_minor ? html`<span class="tag low">${t('return.tag')}</span>` : ''}${r.credit_minor ? html`<span class="tag reg">${t('pay.credit')}</span>` : ''}
          <span class="price">${htg(r.total_minor)}</span></span></a></li>`)}</ul>` : html`<p class="card empty">${t('sale.noSales')}</p>`}
    ${l?.more ? html`<button class="btn ghost" data-sale="moreSales">${t('sale.older')}</button>` : ''}`);
}

// ---------- Kliyan ----------
function customerForm(s, c) {
  const perms = salePerms(s);
  return html`<form class="card panel" data-form="sale:customer" novalidate><h2 class="h2">${t(c ? 'customer.edit' : 'customer.add')}</h2>
    <input type="hidden" name="id" value="${c?.id || ''}">${field('name', t('customer.name'), 'required minlength="2" maxlength="120" autocomplete="off"', c?.name)}
    ${field('phone', t('customer.phone'), 'type="tel" maxlength="40" autocomplete="off"', c?.phone)}
    ${perms.approve ? field('limit', t('customer.limit'), money, amountText(c?.credit_limit_minor), t('customer.limitHelp')) : ''}
    <p class="meta">${t('customer.noHealth')}</p><button class="btn block" ${dis(!perms.write || !perms.sell)}>${t('sale.save')}</button></form>`;
}
function customers(s) {
  const list = s.sales.data.customers;
  const total = list.reduce((n, c) => n + Math.max(0, c.balance_minor), 0);
  return page(s, t('customer.title'), html`${total ? html`<section class="card summary"><div class="value"><h2>${t('customer.totalDebt')}</h2><p class="bignum">${htg(total)}</p></div></section>` : ''}
    ${list.length ? html`<ul class="list">${list.map((c) => html`<li><a class="card row" href="#/sell/customer/${c.id}"><span class="grow block"><b class="name">${c.name}</b><span class="meta block">${c.phone || ''}</span></span>
      <span class="side">${c.balance_minor ? html`<span class="price">${htg(c.balance_minor)}</span>` : html`<span class="tag ok">${t('customer.clear')}</span>`}</span></a></li>`)}</ul>` : html`<p class="card empty">${t('customer.none')}</p>`}
    ${salePerms(s).sell ? customerForm(s, null) : ''}`);
}
function customerPage(s) {
  const c = s.sales.data.customers.find((x) => x.id === s.sub[1]);
  if (!c) return page(s, t('customer.title'), html`<p class="card empty">${t('inv.err.not_found')}</p>`, '#/sell/customers');
  const rates = ratesOf(s.sales.data.settings);
  const session = s.sales.data.session;
  return page(s, c.name, html`<section class="card summary"><div class="value"><h2>${t('customer.balance')}</h2><p class="bignum">${htg(c.balance_minor)}</p></div></section>
    ${c.balance_minor > 0 ? session ? html`<form class="card panel" data-form="sale:debt" novalidate><h2 class="h2">${t('customer.pay')}</h2>
      ${select('method', t('pay.method'), PAY_METHODS.map((m) => [m, t(`pay.${m}`)]), 'cash')}
      ${select('currency', t('pay.currency'), [['HTG', 'HTG'], ...Object.keys(rates).map((x) => [x, x])], 'HTG')}
      ${field('amount', t('customer.amount'), `${money} required`)}${field('reference', t('pay.reference'), 'maxlength="80" autocomplete="off"', '', t('pay.refMobileOnly'))}
      <button class="btn block" ${dis(!salePerms(s).write)}>${t('customer.payConfirm')}</button></form>` : html`<a class="btn" href="#/sell/cash">${t('cash.openFirst')}</a>` : ''}
    ${customerForm(s, c)}`, '#/sell/customers');
}

// ---------- Karantèn ak apwobasyon ----------
function returns(s) {
  const list = s.sales.data.quarantine, perms = salePerms(s);
  return page(s, t('return.quarantine'), html`<p class="meta">${t('return.quarantineHelp')}</p>
    ${list.length ? list.map((r) => html`<form class="card panel" data-form="sale:decide" novalidate><input type="hidden" name="line" value="${r.id}">
      <p><b>${r.quantity} ${r.level === 'base' ? r.base_unit : t(`inv.level.${r.level}`)}, ${r.name}</b>${r.regulated ? html` <span class="tag reg">${t('inv.regulated')}</span>` : ''}</p>
      <p class="meta">${t('receipt.no', { n: r.receipt_no })} · ${when(r.created_at)} · ${r.reason}</p>
      ${perms.decide ? html`${field('note', t('inv.f.note'), 'maxlength="300"', '', t('return.noteHelp'))}
        <div class="btnrow"><button class="btn" name="decision" value="restock">${t('return.restock')}</button><button class="btn danger" name="decision" value="discard">${t('return.discard')}</button></div>`
        : html`<p class="notice">${t('return.noRight')}</p>`}</form>`) : html`<p class="card empty">${t('return.none')}</p>`}`);
}
function approvals(s) {
  const list = s.sales.data.approvals.filter((a) => a.can_decide && a.status === 'pending');
  return page(s, t('approval.title'), html`${list.length ? list.map((a) => html`<section class="card panel">
      <p><b>${a.summary.requester}</b></p><p class="meta">${a.needs.map((n) => t(`approval.need.${n}`)).join(', ')}</p>
      <ul class="plain">${a.summary.lines.map((l) => html`<li><span class="grow">${l.quantity} ${l.level === 'base' ? l.base_unit : t(`inv.level.${l.level}`)}, ${l.name}</span>${l.regulated ? html`<span class="tag reg">${t('inv.regulated')}</span>` : ''}</li>`)}</ul>
      <dl class="amounts"><dt>${t('sell.total')}</dt><dd>${htg(a.summary.total_minor)}</dd>
        ${a.summary.discount_bp ? html`<dt>${t('receipt.discount')}</dt><dd>${a.summary.discount_bp / 100}%</dd>` : ''}
        ${a.summary.credit_minor ? html`<dt>${t('pay.credit')}</dt><dd>${htg(a.summary.credit_minor)} (${a.summary.customer_name})</dd>` : ''}</dl>
      <div class="btnrow"><button class="btn" data-sale="approve" data-value="${a.id}">${t('approval.approve')}</button><button class="btn danger" data-sale="reject" data-value="${a.id}">${t('approval.reject')}</button></div></section>`)
    : html`<p class="card empty">${t('approval.none')}</p>`}<button class="btn ghost" data-sale="reload">${t('auth.retry')}</button>`);
}

// ---------- Reglaj ----------
function settings(s) {
  const c = s.sales.data.settings, perms = salePerms(s);
  if (!perms.approve) return page(s, t('sale.settings'), html`<p class="notice">${t('error.denied')}</p>`);
  const products = s.inv.data.products.filter((p) => p.status === 'active');
  const exempt = new Set(s.sales.data.exempt);
  const mode = c.cash_mode || 'direct';
  const modeForm = can(s.account?.role || 'owner', 'establishment.manage') ? html`<form class="card panel stack" data-form="sale:cashMode"><h2 class="h2">${t('mode.title')}</h2>
    ${['direct', 'register'].map((m) => html`<label class="kind"><input type="radio" name="mode" value="${m}" ${raw(mode === m ? 'checked' : '')}><span class="grow"><b>${t(`mode.${m}`)}</b><span class="meta block">${t(`mode.${m}Help`)}</span></span></label>`)}
    <button class="btn">${t('mode.save')}</button></form>` : '';
  return page(s, t('sale.settings'), html`${modeForm}<form class="formgrid" data-form="sale:settings" novalidate>
    <section class="card panel"><h2 class="h2">${t('more.rates')}</h2><p class="meta">${t('more.rateHelp')}</p>
      ${['usd', 'dop'].map((k) => field(`${k}_rate`, t('more.rateLabel', { c: curName(k.toUpperCase()) }), `${money} ${perms.rates ? '' : 'disabled'}`, c[`${k}_rate`] ? rateToString(c[`${k}_rate`]) : ''))}</section>
    ${perms.settings ? html`<section class="card panel"><h2 class="h2">${t('settings.discount')}</h2>${field('max_discount', t('settings.maxDiscount'), money, c.max_discount_bp / 100)}</section>
    <section class="card panel"><h2 class="h2">TCA</h2><p class="notice">${t('settings.taxWarning')}</p>
      <label class="check"><input type="checkbox" name="tax_enabled" value="1" ${raw(c.tax_enabled ? 'checked' : '')}>${t('settings.taxEnabled')}</label>
      ${field('tax_rate', t('settings.taxRate'), money, c.tax_rate_bp / 100)}
      <label class="check"><input type="checkbox" name="tax_included" value="1" ${raw(c.tax_included ? 'checked' : '')}>${t('settings.taxIncluded')}</label>
      ${field('tax_number', t('settings.taxNumber'), 'maxlength="40"', c.tax_number)}</section>
    <section class="card panel"><h2 class="h2">${t('receipt.title')}</h2>${field('receipt_footer', t('settings.footer'), 'maxlength="200"', c.receipt_footer)}</section>` : html`<p class="meta">${t('settings.ownerOnly')}</p>`}
    <div class="submitbar"><button class="btn block" ${dis(!perms.rates)}>${t('sale.save')}</button></div></form>
    ${perms.settings && c.tax_enabled ? html`<details class="card panel"><summary>${t('settings.exempt', { n: exempt.size })}</summary><p class="meta">${t('settings.exemptHelp')}</p>
      <ul class="plain">${products.slice(0, 200).map((p) => html`<li><label class="check grow"><input type="checkbox" data-exempt="${p.id}" ${raw(exempt.has(p.id) ? 'checked' : '')}>${p.name}</label></li>`)}</ul></details>` : ''}`);
}

const SUB = { sync: (s) => syncPage(s, { page, perms: salePerms(s) }), pay, receipt, cash, history, customers, customer: customerPage, returns, approvals, settings };
export function salesScreen(s) {
  const perms = salePerms(s);
  if (!perms.see) return page(s, t('sell.title'), html`<p class="card empty">${t('sale.noRight')}</p>`, null);
  if (!s.sales.data || !s.inv.data) {
    const error = s.sales.loadError || s.inv.error;
    return page(s, t('sell.title'), error ? html`<section class="card panel"><p class="notice danger" role="alert">${t(error)}</p><button class="btn" data-sale="reload">${t('auth.retry')}</button></section>` : skeleton(3), s.sub[0] ? '#/sell' : null);
  }
  return (SUB[s.sub[0]] || main)(s);
}

