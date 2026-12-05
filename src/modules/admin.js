import { html, raw } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { formatMoney } from '../core/money.js';
import { formatDate } from './ui.js';

export const PRICES = { basic: { month: 50000, year: 500000 }, plus: { month: 100000, year: 1000000 } };
export const PAGE = 20;
const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
const day = (iso) => (iso ? formatDate(iso.slice(0, 10)) : '');
const note = (a) => html`${a.error ? html`<p class="notice danger" role="alert">${t(a.error)}</p>` : ''}${a.info ? html`<p class="notice good" role="status">${t(a.info)}</p>` : ''}`;
const badge = (v) => html`<span class="tag ${v === 'verified' ? 'ok' : v === 'pending' ? 'low' : 'out'}">${t(`verify.${v}`)}</span>`;
const place = (p) => [p.city || p.locality, p.department].filter(Boolean).join(', ');
const subscription = (p) => (p.plan_code ? `${t(`plan.${p.plan_code}`)}: ${t(`planStatus.${p.status}`)}` : '');
const option = (value, label, current) => html`<option value="${value}" ${raw(value === current ? 'selected' : '')}>${label}</option>`;

const header = (a) => html`<header class="admin-head"><img src="public/icons/icon-64.png" alt="" width="42" height="42">
  <div class="grow"><h1 tabindex="-1">${t('admin.title')}</h1><p class="wrapword">${a.email}</p></div>
  <button class="btn light" data-auth="logout">${t('auth.logout')}</button></header>`;

function list(a) {
  const total = a.rows[0] ? Number(a.rows[0].total) : 0;
  return html`<div class="segment" role="group">${['all', 'pending', 'expiring'].map((f) => html`<button data-admin="filter" data-value="${f}" aria-pressed="${String(a.filter === f)}">${t(`admin.filter.${f}`)}</button>`)}</div>
    <form class="card search" data-form="adminSearch"><span class="sr-only">${t('admin.search')}</span><input name="q" type="search" maxlength="120" placeholder="${t('admin.search')}" aria-label="${t('admin.search')}" value="${a.search}"><button class="btn">${t('admin.find')}</button></form>
    ${a.loading ? html`<p class="card empty">${t('auth.wait')}</p>` : a.rows.length ? html`<p class="meta">${t('admin.total', { n: total })}</p>
      <ul class="list">${a.rows.map((p) => html`<li><button class="card row admin-row" data-admin="open" data-value="${p.id}">
        <span class="grow"><b>${p.name}</b><span class="meta">${place(p)}</span><span class="meta wrapword">${p.owner_email}</span><span class="meta">${subscription(p)}</span></span>${badge(p.verification)}</button></li>`)}</ul>
      <div class="pager"><button class="btn ghost" data-admin="page" data-value="${a.offset - PAGE}" ${raw(a.offset ? '' : 'disabled')}>${t('admin.prev')}</button>
        <button class="btn ghost" data-admin="page" data-value="${a.offset + PAGE}" ${raw(a.offset + PAGE < total ? '' : 'disabled')}>${t('admin.next')}</button></div>`
      : a.error ? '' : html`<p class="card empty">${t('admin.empty')}</p>`}`;
}

function detail(a) {
  const p = a.selected, d = a.draft;
  const states = ['verified', 'rejected', 'suspended'].filter((v) => v !== p.verification);
  return html`<button class="btn ghost back" data-admin="back">${t('admin.back')}</button>
    <section class="card panel"><div class="section-head"><h2 class="h2">${p.name}</h2>${badge(p.verification)}</div>
      <p>${place(p)}</p><p class="meta wrapword">${p.owner_email}</p><p class="meta">${subscription(p)}${p.valid_until ? ` (${t('plan.until', { d: day(p.valid_until) })})` : ''}</p>
      <p class="meta">${t('admin.members', { n: p.active_members })}</p></section>
    <section class="card panel"><h2 class="h2">${t('admin.verification')}</h2><p class="meta">${t('admin.verifyHelp')}</p>
      ${a.confirmState ? html`<p class="notice">${t('admin.confirmState', { s: t(`verify.${a.confirmState}`), n: p.name })}</p>
        <div class="actions"><button class="btn" data-admin="applyState">${t('admin.yes')}</button><button class="btn ghost" data-admin="cancelState">${t('team.cancel')}</button></div>`
        : html`<div class="actions">${states.map((v) => html`<button class="btn ${v === 'verified' ? '' : 'ghost'}" data-admin="askState" data-value="${v}">${t(`admin.action.${v}`)}</button>`)}</div>`}</section>
    <section class="card panel"><h2 class="h2">${t('admin.payment')}</h2>
      ${a.quote ? html`<dl class="quote">
          <dt>${t('admin.plan')}</dt><dd>${t(`plan.${d.plan}`)}, ${t(`admin.cycle.${d.cycle}`)}</dd>
          <dt>${t('admin.amount')}</dt><dd>${formatMoney(Number(a.quote.amount_minor), 'HTG')}</dd>
          <dt>${t('admin.method')}</dt><dd class="wrapword">${t(`method.${d.method}`)}, ${d.reference}</dd>
          <dt>${t('admin.starts')}</dt><dd>${day(a.quote.period_start)}</dd>
          <dt>${t('admin.ends')}</dt><dd>${day(a.quote.period_end)}</dd>
          ${Number(a.quote.credit_minor) ? html`<dt>${t('admin.credit')}</dt><dd>${formatMoney(Number(a.quote.credit_minor), 'HTG')}</dd>` : ''}</dl>
          <p class="notice">${t('admin.irreversible')}</p>
          <div class="actions"><button class="btn" data-admin="confirmPayment" ${raw(a.busy ? 'disabled' : '')}>${t('admin.confirmPayment')}</button><button class="btn ghost" data-admin="editPayment">${t('admin.edit')}</button></div>`
      : html`<form class="stack" data-form="adminQuote">
          <label class="field">${t('admin.plan')}<select name="plan">${Object.entries(PRICES).map(([c, v]) => option(c, `${t(`plan.${c}`)} (${formatMoney(v.month, 'HTG')})`, d.plan))}</select></label>
          <label class="field">${t('admin.duration')}<select name="cycle">${['month', 'year'].map((c) => option(c, t(`admin.cycle.${c}`), d.cycle))}</select></label>
          <label class="field">${t('admin.method')}<select name="method">${['moncash', 'natcash', 'bank', 'cash'].map((c) => option(c, t(`method.${c}`), d.method))}</select></label>
          <label class="field">${t('admin.reference')}<input name="reference" required minlength="3" maxlength="100" autocomplete="off" value="${d.reference}"></label>
          <p class="meta">${t('admin.referenceHelp')}</p><button class="btn">${t('admin.preview')}</button></form>`}</section>
    <section class="card panel"><h2 class="h2">${t('admin.history')}</h2>
      ${a.payments.length ? html`<ul class="modules">${a.payments.map((x) => html`<li><div class="grow"><b>${t(`plan.${x.plan_code}`)}, ${formatMoney(Number(x.amount_minor), 'HTG')}</b>
        <p class="meta wrapword">${t(`method.${x.method}`)}, ${x.reference}</p><p class="meta">${day(x.period_start)} – ${day(x.period_end)}</p></div>
        ${x.converted ? html`<span class="tag low">${t('admin.converted')}</span>` : ''}</li>`)}</ul>` : html`<p class="meta">${t('admin.noPayments')}</p>`}</section>`;
}

export const adminScreen = (a, preview) => html`<div class="admin">${header(a)}
  ${preview ? html`<p class="notice">${t('preview.admin')}</p>` : ''}${note(a)}
  ${a.selected ? detail(a) : list(a)}
  <div class="segment">${LANGS.map(([c, n]) => html`<button type="button" data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</div></div>`;
