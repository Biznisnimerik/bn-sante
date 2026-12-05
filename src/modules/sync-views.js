// Ekran senkwonizasyon: vant ki ap tann, vant ki bezwen revizyon, konfli sèvè a.
import { html } from '../core/html.js';
import { t } from '../core/i18n.js';
import { formatMoney } from '../core/money.js';

const when = (iso) => new Date(iso).toLocaleString('fr-HT', { timeZone: 'America/Port-au-Prince', dateStyle: 'short', timeStyle: 'short' });
const htg = (v) => formatMoney(v, 'HTG');
const detail = (c) => {
  const d = c.detail || {};
  if (c.kind === 'stock_short') return t('sync.c.stock_short', { name: d.product_name || '', n: d.missing_base_qty });
  if (c.kind === 'price_changed') return t('sync.c.price_changed', { phone: htg(d.phone_total_minor), server: htg(d.server_total_minor) });
  return t('sync.c.payment_short', { due: htg(d.due_minor), got: htg(d.received_minor) });
};
export function syncPage(s, { page, perms }) {
  const sy = s.sales.sync, online = s.online && !s.account?.offline;
  return page(s, t('sync.title'), html`
    <section class="card panel"><h2 class="h2">${t('sync.queue')}</h2>
      <p class="meta">${t('sync.help')}</p>
      ${sy.ops.length ? html`<ul class="list">${sy.ops.map((o) => html`<li class="card panel syncop">
        <p class="row"><b class="grow">${o.ref || '—'}</b>${o.total_minor !== undefined ? html`<span class="side">${htg(o.total_minor)}</span>` : ''}</p>
        <p class="meta">${when(o.createdAt)}${o.attempts ? ` · ${t('sync.attempts', { n: o.attempts })}` : ''}</p>
        ${o.status === 'pending' ? html`<span class="tag low">${t('sync.waiting')}</span>`
          : html`<p class="notice danger" role="status">${t('sync.rejected')}: ${t(o.reason || 'error.generic')}</p>
            <div class="actions3"><button class="btn ghost" data-sale="reopen" data-value="${o.seq}">${t('sync.retry')}</button></div>
            <details><summary>${t('sync.discard')}</summary><form class="formgrid" data-form="sale:discard" novalidate>
              <input type="hidden" name="seq" value="${o.seq}"><p class="meta">${t('sync.discardHelp')}</p>
              <label class="field">${t('inv.f.reason')}<input name="reason" maxlength="300" minlength="3" required></label>
              <button class="btn danger block">${t('sync.discardConfirm')}</button></form></details>`}</li>`)}</ul>`
        : html`<p class="card empty">${t('sync.none')}</p>`}
      <button class="btn block" data-sale="syncNow" ${online ? '' : 'disabled'}>${t('sync.now')}</button>
      ${online ? '' : html`<p class="meta">${t('sale.needOnline')}</p>`}</section>
    ${perms.approve ? html`<section class="card panel"><h2 class="h2">${t('sync.conflicts')}</h2><p class="meta">${t('sync.conflictsHelp')}</p>
      ${sy.conflictsError ? html`<p class="notice danger" role="alert">${t(sy.conflictsError)}</p>` : ''}
      ${sy.conflicts.length ? html`<ul class="list">${sy.conflicts.map((c) => html`<li class="card panel">
        <p class="row"><b class="grow">${t('receipt.no', { n: c.receipt_no })}</b><span class="tag ${c.kind === 'stock_short' ? 'out' : 'low'}">${t(`sync.kind.${c.kind}`)}</span></p>
        <p class="meta">${detail(c)}</p>
        <form class="formgrid" data-form="sale:resolve" novalidate><input type="hidden" name="conflict" value="${c.id}">
          <label class="field">${t('sync.note')}<input name="note" maxlength="300" minlength="3" required></label>
          <button class="btn block">${t('sync.resolve')}</button></form></li>`)}</ul>`
        : html`<p class="card empty">${t('sync.noConflicts')}</p>`}</section>` : ''}`, '#/sell');
}
