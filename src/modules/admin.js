import { html, raw } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { formatMoney } from '../core/money.js';
import { formatDate, themeButton } from './ui.js';
import { CYCLES, planAmount, monthPrice, tierOf, plansFor, KINDS } from '../core/plans.js';

export const PAGE = 20;
const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
const day = (iso) => (iso ? formatDate(iso.slice(0, 10)) : '');
const note = (a) => html`${a.error ? html`<p class="notice danger" role="alert">${t(a.error)}</p>` : ''}${a.info ? html`<p class="notice good" role="status">${t(a.info)}</p>` : ''}`;
const badge = (v) => html`<span class="tag ${v === 'verified' ? 'ok' : v === 'pending' ? 'low' : 'out'}">${t(`verify.${v}`)}</span>`;
const place = (p) => [p.city || p.locality, p.department].filter(Boolean).join(', ');
const planName = (code) => t(`plan.${tierOf(code)}`);
const subscription = (p) => (p.plan_code ? `${planName(p.plan_code)}: ${t(`planStatus.${p.status}`)}` : '');
const option = (value, label, current) => html`<option value="${value}" ${raw(value === current ? 'selected' : '')}>${label}</option>`;

// Plan peyan pou kalite etablisman ki chwazi a (Free ak Antrepriz pa nan lis la).
export const paid = (a) => plansFor(a.plans, a.selected?.kind || 'pharmacy').filter((p) => monthPrice(p));

function planEditor(a) {
  return html`${KINDS.filter((k) => a.plans.some((p) => p.kind === k.code)).map((k) => html`<section class="card panel"><h2 class="h2">${t(`kind.${k.code}`)}</h2><div class="plan-grid">
    ${plansFor(a.plans.map((p) => ({ ...p, is_active: true })), k.code).map((pl) => {
      const real = a.plans.find((p) => p.code === pl.code), m = monthPrice(real);
      return html`<form class="plan-edit" data-form="adminPlan:${pl.code}"><h3>${planName(pl.code)}</h3>
        <label class="field">${t('admin.planName')}<input name="name" required minlength="2" maxlength="40" value="${real.name}"></label>
        ${['free', 'custom'].includes(real.tier) ? '' : html`<label class="field">${t('admin.planPrice')}<input name="month" type="number" inputmode="numeric" required min="1" max="1000000" step="1" value="${m ? m / 100 : ''}"></label>
          ${m ? html`<p class="meta">${CYCLES.slice(1).map((c) => `${t(`admin.cycle.${c}`)}: ${formatMoney(planAmount(m, c), 'HTG')}`).join(' · ')}</p>` : ''}`}
        ${real.tier === 'custom' ? '' : html`<label class="field">${t('admin.planUsers')}<input name="max" type="number" inputmode="numeric" required min="1" max="100000" step="1" value="${real.max_members ?? ''}"></label>`}
        ${real.tier === 'free' ? '' : html`<label class="check"><input type="checkbox" name="active" ${raw(real.is_active ? 'checked' : '')}> ${t('admin.planActive')}</label>`}
        <button class="btn" ${raw(a.busy ? 'disabled' : '')}>${t('admin.save')}</button></form>`;
    })}</div></section>`)}<p class="meta">${t('admin.planHelp')}</p>`;
}

const header = (a) => html`<header class="admin-head"><img src="public/icons/icon-64.png" alt="" width="42" height="42">
  <div class="grow"><h1 tabindex="-1">${t('admin.title')}</h1><p class="wrapword">${a.email}</p></div>
  ${themeButton()}<button class="btn light" data-auth="logout">${t('auth.logout')}</button></header>`;

function list(a) {
  const total = a.rows[0] ? Number(a.rows[0].total) : 0;
  const tabs = html`<div class="segment" role="group">${['all', 'pending', 'expiring', 'plans', 'security'].map((f) => html`<button data-admin="filter" data-value="${f}" aria-pressed="${String(a.filter === f)}">${t(`admin.filter.${f}`)}</button>`)}</div>`;
  if (a.filter === 'plans') return html`${tabs}${planEditor(a)}`;
  if (a.filter === 'security') return html`${tabs}<form class="card panel stack" data-form="adminMfaReset"><h2 class="h2">${t('admin.mfaReset')}</h2>
    <p class="meta">${t('admin.mfaResetHelp')}</p><label class="field">${t('auth.email')}<input name="email" type="email" required maxlength="254" autocomplete="off"></label>
    <button class="btn" ${raw(a.busy ? 'disabled' : '')}>${t('admin.mfaResetGo')}</button></form>`;
  return html`${tabs}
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
      <p><span class="tag">${t(`kind.${p.kind || 'pharmacy'}`)}</span> ${place(p)}</p><p class="meta wrapword">${p.owner_email}</p><p class="meta">${subscription(p)}${p.valid_until ? ` (${t('plan.until', { d: day(p.valid_until) })})` : ''}</p>
      <p class="meta">${t('admin.members', { n: p.active_members })}</p></section>
    <section class="card panel"><h2 class="h2">${t('admin.verification')}</h2><p class="meta">${t('admin.verifyHelp')}</p>
      ${a.confirmState ? html`<p class="notice">${t('admin.confirmState', { s: t(`verify.${a.confirmState}`), n: p.name })}</p>
        <div class="actions"><button class="btn" data-admin="applyState">${t('admin.yes')}</button><button class="btn ghost" data-admin="cancelState">${t('team.cancel')}</button></div>`
        : html`<div class="actions">${states.map((v) => html`<button class="btn ${v === 'verified' ? '' : 'ghost'}" data-admin="askState" data-value="${v}">${t(`admin.action.${v}`)}</button>`)}</div>`}</section>
    <section class="card panel"><h2 class="h2">${t('admin.payment')}</h2>
      ${a.quote ? html`<dl class="quote">
          <dt>${t('admin.plan')}</dt><dd>${planName(d.plan)}, ${t(`admin.cycle.${d.cycle}`)}</dd>
          <dt>${t('admin.amount')}</dt><dd>${formatMoney(Number(a.quote.amount_minor), 'HTG')}</dd>
          <dt>${t('admin.method')}</dt><dd class="wrapword">${t(`method.${d.method}`)}, ${d.reference}</dd>
          <dt>${t('admin.starts')}</dt><dd>${day(a.quote.period_start)}</dd>
          <dt>${t('admin.ends')}</dt><dd>${day(a.quote.period_end)}</dd>
          ${Number(a.quote.credit_minor) ? html`<dt>${t('admin.credit')}</dt><dd>${formatMoney(Number(a.quote.credit_minor), 'HTG')}</dd>` : ''}</dl>
          <p class="notice">${t('admin.irreversible')}</p>
          <div class="actions"><button class="btn" data-admin="confirmPayment" ${raw(a.busy ? 'disabled' : '')}>${t('admin.confirmPayment')}</button><button class="btn ghost" data-admin="editPayment">${t('admin.edit')}</button></div>`
      : html`<form class="stack" data-form="adminQuote">
          <label class="field">${t('admin.plan')}<select name="plan">${paid(a).map((pl) => option(pl.code, `${planName(pl.code)} (${formatMoney(monthPrice(pl), 'HTG')})`, d.plan))}</select></label>
          <label class="field">${t('admin.duration')}<select name="cycle">${CYCLES.map((c) => option(c, t(`admin.cycle.${c}`), d.cycle))}</select></label>
          <label class="field">${t('admin.method')}<select name="method">${['moncash', 'natcash', 'bank', 'cash'].map((c) => option(c, t(`method.${c}`), d.method))}</select></label>
          <label class="field">${t('admin.reference')}<input name="reference" required minlength="3" maxlength="100" autocomplete="off" value="${d.reference}"></label>
          <p class="meta">${t('admin.referenceHelp')}</p><button class="btn">${t('admin.preview')}</button></form>`}</section>
    <section class="card panel"><h2 class="h2">${t('admin.history')}</h2>
      ${a.payments.length ? html`<ul class="modules">${a.payments.map((x) => html`<li><div class="grow"><b>${planName(x.plan_code)}, ${formatMoney(Number(x.amount_minor), 'HTG')}</b>
        <p class="meta wrapword">${t(`method.${x.method}`)}, ${x.reference}</p><p class="meta">${day(x.period_start)} – ${day(x.period_end)}</p></div>
        ${x.converted ? html`<span class="tag low">${t('admin.converted')}</span>` : ''}</li>`)}</ul>` : html`<p class="meta">${t('admin.noPayments')}</p>`}</section>`;
}

export const adminScreen = (a, preview) => html`<div class="admin">${header(a)}
  ${preview ? html`<p class="notice">${t('preview.admin')}</p>` : ''}${note(a)}
  ${a.selected ? detail(a) : list(a)}
  <div class="segment">${LANGS.map(([c, n]) => html`<button type="button" data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</div></div>`;
