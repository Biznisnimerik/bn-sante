// Finans: rezime, depans, epi kontablite a (acc.js).
import { html, raw } from '../core/html.js';
import { t, curName } from '../core/i18n.js';
import { formatMoney } from '../core/money.js';
import { can } from '../core/permissions.js';
import { valuation } from '../core/inventory.js';
import { PERIODS, groupDaily, marginPct } from '../core/finance.js';
import { icon } from '../design/icons.js';
import { TABS, tabBar, accBody } from './acc.js';
import { appbar, longDate, statusline, skeleton } from './ui.js';

export const finPerms = (s) => {
  const r = s.account?.role || 'owner';
  const see = can(r, 'reports.finance') && can(r, 'costs.view');
  return { see, write: see && !s.fin.readOnly };
};
const CATS = ['rent', 'salaries', 'utilities', 'transport', 'supplies', 'taxes', 'maintenance', 'other'];
const METHODS = ['cash', 'moncash', 'natcash', 'bank', 'check', 'other'];
const day = (iso) => longDate(String(iso).slice(0, 10), false).split(' ').slice(1).join(' ');
const dis = (flag) => raw(flag ? 'disabled' : '');
const G = (m) => formatMoney(m, 'HTG');
const select = (name, label, options, current = '') =>
  html`<label class="field">${label}<select name="${name}">${options.map(([v, text]) => html`<option value="${v}" ${raw(v === current ? 'selected' : '')}>${text}</option>`)}</select></label>`;

const page = (s, title, body, back = '#/more') => html`${appbar(s, title, s.account?.establishment.name || t('demo.badge'), back)}<div class="content">
  ${statusline(s)}
  ${finPerms(s).see ? tabBar(s) : ''}
  ${s.fin.readOnly ? html`<p class="notice">${t(s.online ? 'inv.readOnly' : 'sale.needOnline')}</p>` : ''}
  ${s.fin.error ? html`<p class="notice danger" role="alert">${t(s.fin.error)}</p>` : ''}
  ${body}</div>`;

const periodBar = (s) => html`<div class="segment periods" role="tablist">${PERIODS.map((p) => html`<button role="tab" data-fin="period" data-value="${p}" aria-pressed="${String(s.fin.period === p)}">${t(`fin.period.${p}`)}</button>`)}</div>`;

// Yon ba pa jou; chif egzak la nan tit la ak nan tèks pou lektè ekran. Non jou yo sèlman lè gen plas.
function bars(daily) {
  const max = Math.max(1, ...daily.map((d) => d.sales_minor)), named = daily.length <= 7;
  return html`<ol class="weekbars ${named ? '' : 'many'}" aria-label="${t('fin.chart')}">${daily.map((d) => html`<li title="${day(d.day)}: ${G(d.sales_minor)}"><i style="--h:${Math.round((Math.max(0, d.sales_minor) / max) * 100)}%"></i>${named ? html`<span aria-hidden="true">${longDate(d.day).slice(0, 3)}</span>` : ''}<span class="sr-only">${day(d.day)}: ${G(d.sales_minor)}</span></li>`)}</ol>`;
}
// Tablo bò famasi a
export function weekChart(s) {
  const w = s.fin.week;
  return html`<section class="card panel"><div class="section-head"><h2>${t('home.week')}</h2><a class="link" href="#/fin">${t('nav.fin')}</a></div>
    ${!w ? skeleton(2) : html`<p class="bignum">${G(w.sales_minor)}</p><p class="meta">${t('fin.salesCount', { n: w.sales_count })}</p>
    ${bars(w.daily)}`}</section>`;
}
const row = (label, value, cls = '') => html`<li class="row ${cls}"><span class="grow">${label}</span><b class="price">${value}</b></li>`;

const rangeForm = (r) => html`<form class="card panel formgrid" data-form="fin:range" novalidate>
      <label class="field">${t('fin.from')}<input type="date" name="from" value="${r.from || ''}" required></label>
      <label class="field">${t('fin.to')}<input type="date" name="to" value="${r.to || ''}" required></label>
      <button class="btn ghost">${t('fin.show')}</button></form>`;

function report(s) {
  const f = s.fin, r = f.data, margin = marginPct(r);
  const val = s.inv.data ? valuation(s.inv.data.products) : null;
  const unconv = [...Object.entries(r.unconverted.cogs), ...Object.entries(r.unconverted.expenses)];
  const groups = groupDaily(r.daily, f.group).reverse();
  const collected = Object.entries(r.collected || {});
  return page(s, t('fin.title'), html`
    ${periodBar(s)}
    ${rangeForm(r)}
    <section class="card summary"><div class="value"><h2>${t('fin.net')}</h2><p class="bignum ${r.net_minor < 0 ? 'neg' : ''}">${G(r.net_minor)}</p>
      <p class="meta">${day(r.from)} – ${day(r.to)} · ${t('fin.salesCount', { n: r.sales_count })}</p></div></section>
    ${r.unknown_cost_lines ? html`<p class="notice" role="status">${t('fin.unknownCost', { n: r.unknown_cost_lines })}</p>` : ''}
    ${unconv.length ? html`<p class="notice" role="status">${t('fin.unconverted', { list: unconv.map(([c, v]) => formatMoney(v, c)).join(', ') })}</p>` : ''}
    <section class="card panel"><h2 class="h2">${t('fin.summary')}</h2><ul class="list">
      ${row(t('fin.sales'), G(r.sales_minor))}${row(t('fin.refunds'), `− ${G(r.refunds_minor)}`)}${row(t('fin.cogs'), `− ${G(r.cogs_minor)}`)}
      ${row(t('fin.gross'), G(r.gross_profit_minor), 'strong')}${margin !== null ? row(t('fin.margin'), `${margin} %`) : ''}
      ${row(t('fin.expenses'), `− ${G(r.expenses_minor)}`)}${row(t('fin.net'), G(r.net_minor), 'strong')}</ul>
      <p class="meta">${t('fin.notes', { d: G(r.discount_minor), c: G(r.credit_minor) })}</p></section>
    <section class="card panel"><h2 class="h2">${t('fin.trend')}</h2>${bars(r.daily)}
      <div class="segment small" role="tablist">${['day', 'week', 'month'].map((g) => html`<button role="tab" data-fin="group" data-value="${g}" aria-pressed="${String(f.group === g)}">${t(`fin.group.${g}`)}</button>`)}</div>
      <ul class="list">${groups.map((g) => html`<li class="row"><span class="grow block"><b>${f.group === 'month' ? g.key : day(g.key)}</b><span class="meta block">${t('fin.salesCount', { n: g.count })}</span></span>
        <span class="side"><span class="price">${G(g.sales_minor)}</span><span class="meta ${g.net_minor < 0 ? 'neg' : ''}">${t('fin.netShort')} ${G(g.net_minor)}</span></span></li>`)}</ul></section>
    ${Object.keys(r.expenses_by_category).length ? html`<section class="card panel"><h2 class="h2">${t('fin.byCategory')}</h2><ul class="list">
      ${Object.entries(r.expenses_by_category).sort((a, b) => b[1] - a[1]).map(([c, v]) => row(t(`expense.cat.${c}`), G(v)))}</ul></section>` : ''}
    ${collected.length ? html`<section class="card panel"><h2 class="h2">${t('fin.collected')}</h2><ul class="list">${collected.map(([m, v]) => row(t(`pay.${m}`), G(v)))}</ul><p class="meta">${t('fin.collectedHelp')}</p></section>` : ''}
    <section class="card panel"><h2 class="h2">${t('fin.stockValue')}</h2>
      ${val && Object.keys(val.totals).length ? html`<ul class="list">${Object.entries(val.totals).map(([c, v]) => row(curName(c), formatMoney(v, c)))}</ul>` : html`<p class="meta">${t('fin.noStockValue')}</p>`}
      ${val?.uncosted ? html`<p class="meta">${t('fin.uncosted', { n: val.uncosted })}</p>` : ''}</section>
`);
}

function expenses(s) {
  const f = s.fin, perms = finPerms(s), today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' });
  const list = f.expenses || [];
  return page(s, t('fin.expensesLink'), html`
    <form class="card panel" data-form="fin:expense" novalidate>
      <h2 class="h2">${t('expense.new')}</h2>
      ${select('category', t('expense.category'), CATS.map((c) => [c, t(`expense.cat.${c}`)]))}
      <label class="field">${t('customer.amount')}<input name="amount" inputmode="decimal" autocomplete="off" required></label>
      ${select('currency', t('buy.currency'), ['HTG', 'USD', 'DOP'].map((c) => [c, curName(c)]))}
      <label class="field">${t('expense.date')}<input type="date" name="spent_on" value="${today}" max="${today}" required></label>
      ${select('method', t('pay.method'), [['', '—'], ...METHODS.map((m) => [m, t(`pay.${m}`)])])}
      <label class="field">${t('buy.note')}<input name="note" maxlength="300" autocomplete="off"></label>
      <p class="meta">${t('expense.help')}</p>
      <button class="btn block" ${dis(!perms.write)}>${t('sale.save')}</button></form>
    <section class="card panel"><h2 class="h2">${t('expense.list')} · ${day(f.from)} – ${day(f.to)}</h2>
      ${list.length ? html`<ul class="list">${list.map((e) => html`<li class="row ${e.voided ? 'voided' : ''}"><span class="grow block"><b>${t(`expense.cat.${e.category}`)}</b>
        <span class="meta block">${day(e.spent_on)}${e.method ? ` · ${t(`pay.${e.method}`)}` : ''}${e.note ? ` · ${e.note}` : ''}${e.voided ? ` · ${t('expense.voided')}: ${e.void_reason}` : ''}</span></span>
        <span class="side"><span class="price">${formatMoney(e.amount_minor, e.currency)}</span>
        ${e.voided ? '' : html`<button class="btn ghost small" data-fin="askVoid" data-value="${e.id}" ${dis(!perms.write)}>${t('expense.void')}</button>`}</span></li>
        ${f.voiding === e.id ? html`<li><form class="card panel" data-form="fin:void" novalidate><input type="hidden" name="id" value="${e.id}">
          <label class="field">${t('expense.reason')}<input name="reason" minlength="3" maxlength="300" required autocomplete="off"></label>
          <button class="btn block">${t('expense.voidConfirm')}</button><button type="button" class="btn ghost block" data-fin="cancelVoid">${t('fin.cancel')}</button></form></li>` : ''}`)}</ul>`
        : html`<p class="meta">${t('expense.none')}</p>`}</section>`, '#/fin');
}

export function finScreen(s) {
  const perms = finPerms(s);
  if (!perms.see) return page(s, t('fin.title'), html`<p class="card empty">${t('fin.noRight')}</p>`);
  const f = s.fin;
  if (TABS.includes(s.sub[0])) return page(s, t('fin.title'), html`${s.sub[0] === 'books' ? '' : html`${periodBar(s)}${rangeForm(f.acc.over || f)}`}${accBody(s, perms)}`);
  if (!f.data) return page(s, t('fin.title'), f.loadError ? html`<section class="card panel"><p class="notice danger" role="alert">${t(f.loadError)}</p><button class="btn" data-fin="reload">${t('auth.retry')}</button></section>` : skeleton(4));
  return s.sub[0] === 'expenses' ? expenses(s) : report(s);
}
