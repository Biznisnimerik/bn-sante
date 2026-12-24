// Kòd sou òdonans (0040_rx_code.sql): famasi a tape oswa eskane kòd la, li wè medikaman yo, li make sa li bay.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { code128 } from '../core/code128.js';
import { icon } from '../design/icons.js';
import { barsSvg } from './labels.js';
import { appbar, statusline, price, cartBase } from './ui.js';
import { stockFor } from '../core/meds.js';
import { usableQty } from '../core/inventory.js';
import { day, lineText } from './meds-views.js';

export const seesRxCode = (s) => (s.account?.establishment.kind || 'pharmacy') === 'pharmacy' && can(s.account?.role || 'owner', 'stock.regulated');
export const showCode = (c) => `${c.slice(0, 5)}-${c.slice(5)}`;
export const codeOnPaper = (c) => html`<div class="sh-code">${barsSvg(code128(c))}<p><b>${showCode(c)}</b><span>${t('rxc.paper')}</span></p></div>`;

const given = (r, l) => html`<span class="tag ok">${t(l.given.here ? 'rxc.givenHere' : 'rxc.givenElsewhere', { d: day(l.given.at) })}</span>`;
const text = (l) => html`<b>${l.drug}</b>${l.high_alert ? html` <span class="tag out">${t('rx.highAlert')}</span>` : ''}<span class="block">${lineText(l)}</span>${l.instructions ? html`<span class="meta block">${l.instructions}</span>` : ''}`;

const stock = (s) => (s.inv.data?.products || []).filter((p) => p.status === 'active');
const linked = (s, r) => s.cart.size > 0 && s.rxSale?.code === r.code;
// Pwodui yo se pwopozisyon: famasyen an peze sa li chwazi a. App la pa janm ranplase yon medikaman poukont li.
function choose(s, r, l) {
  const mine = linked(s, r) && s.rxSale.lines[l.id], put = mine && cartBase(s, mine) > 0 && stock(s).find((p) => p.id === mine);
  if (put) return html`<p class="notice okbox">${icon('cart')} ${t('rxc.inCart', { n: put.name })}</p>`;
  const found = stockFor(stock(s), l.drug).slice(0, 4);
  return html`${found.length ? html`<p class="meta">${t('rxc.inStock')}</p><ul class="plain rxc-stock">${found.map((p) => { const n = usableQty(p, s.inv.data.today), u = p.units.find((x) => x.level === 'base');
      return html`<li><span class="grow"><b>${p.name}</b><span class="meta block">${price(s, u?.price_minor ?? null, p.currency)}, ${n} ${p.base_unit}</span></span><button type="button" class="btn ghost" data-cl="rxPick" data-value="${l.id}|${p.id}" ${raw(n ? '' : 'disabled')}>${t(n ? 'rxc.put' : 'rxc.out')}</button></li>`; })}</ul>` : html`<p class="meta">${t('rxc.noMatch')}</p>`}
    <details><summary class="link">${t('rxc.other')}</summary><form class="withbtn" data-form="cl:rxFind"><input type="hidden" name="line" value="${l.id}"><label class="field grow">${t('rxc.product')}<input name="product" list="rxc-products" required maxlength="160" autocomplete="off"></label><button class="btn ghost">${t('rxc.put')}</button></form></details>`;
}
function result(s, r) {
  if (r.status === 'not_found') return html`<p class="notice danger" role="alert">${t('rxc.notFound')}</p>`;
  const open = r.status === 'active' ? r.lines.filter((l) => !l.given) : [];
  return html`<section class="card panel rxc"><p class="row-top"><span class="grow"><b>${r.patient.last_name.toUpperCase()} ${r.patient.first_name}</b>
      <span class="meta block">${r.clinic.name}${r.clinic.phone ? `, ${r.clinic.phone}` : ''}</span></span><span class="meta">${t('rx.no', { n: r.rx_no })}<span class="block">${day(r.at)}</span></span></p>
    ${r.status === 'cancelled' ? html`<p class="notice danger" role="alert">${icon('alert')} ${t('rxc.cancelled')}</p>`
      : r.status === 'dispensed' ? html`<p class="notice">${t('rxc.clinicGave')}</p>` : !open.length ? html`<p class="notice">${t('rxc.allGiven')}</p>` : ''}
    <ul class="plain rxc-lines">${r.lines.map((l) => html`<li>${text(l)}${l.given ? given(r, l) : open.includes(l) ? choose(s, r, l) : ''}</li>`)}</ul>
    ${open.length ? html`<datalist id="rxc-products">${stock(s).map((p) => html`<option value="${p.name}">`)}</datalist>
      ${linked(s, r) ? html`<a class="btn block" href="#/sell">${icon('cart')} ${t('rx.toSell')}</a><p class="meta">${t('rxc.afterSale')}</p>` : ''}
      <details><summary class="link">${t('rxc.noSale')}</summary><form data-form="cl:rxGive" class="stack"><p class="meta">${t('rxc.giveHelp')}</p>
        ${open.map((l) => html`<label class="check"><input type="checkbox" name="line_${l.id}" value="${l.id}"> ${l.drug}</label>`)}<button class="btn ghost">${t('rxc.give')}</button></form></details>` : ''}
    ${r.status === 'active' ? r.lines.filter((l) => l.given?.here).map((l) => html`<details><summary class="link">${t('rxc.undo', { d: l.drug })}</summary><form class="withbtn" data-form="cl:rxUndo"><input type="hidden" name="line" value="${l.id}">
      <label class="field grow">${t('rxc.undoReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('rxc.undoSave')}</button></form></details>`) : ''}</section>`;
}

export function rxCodeScreen(s) {
  const c = s.clinic, off = raw(s.account && (!s.online || s.account.offline) ? 'disabled' : '');
  return html`${appbar(s, t('rxc.title'), s.account?.establishment.name || t('demo.badge'), '#/more')}<div class="content narrow stack">${statusline(s)}
    ${!seesRxCode(s) ? html`<p class="card panel">${t('error.denied')}</p>` : html`${c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : ''}
    <section class="card panel stack"><p class="meta">${t('rxc.help')}</p>
      <form class="stack" data-form="cl:rxCode"><label class="field">${t('rxc.code')}<input name="code" class="rxc-code" required minlength="10" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="7K2QF-9M4XT" value="${c.rxCode?.code ? showCode(c.rxCode.code) : ''}"></label>
        <div class="actions"><button class="btn" ${off}>${icon('search')} ${t('rxc.open')}</button><button type="button" class="btn ghost" data-cl="rxScan" ${off}>${icon('scan')} ${t('rxc.scan')}</button></div></form></section>
    ${c.rxCode?.data ? result(s, c.rxCode.data) : ''}`}</div>`;
}
