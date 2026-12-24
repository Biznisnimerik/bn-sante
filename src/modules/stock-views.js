import { html, raw } from '../core/html.js';
import { t, curName } from '../core/i18n.js';
import { CURRENCY_ORDER, formatMoney } from '../core/money.js';
import { CATEGORIES, OUT_REASONS, breakdown, bucket, expiryAlerts, matches, statusOf, usableQty, totalQty, valuation, sortLots } from '../core/inventory.js';
import { can, isCare } from '../core/permissions.js';
import { TEMPLATE_HEADERS, MAX_IMPORT } from '../core/import.js';
import { icon } from '../design/icons.js';
import { labelBody } from './labels.js';
import { appbar, statusline, formatDate, packArt, packOf, skeleton } from './ui.js';

export const MAX_ROWS = 100;
const role = (s) => s.account?.role || 'owner';
export const stockPerms = (s) => {
  const r = role(s);
  const open = !s.inv.readOnly;
  return {
    costs: can(r, 'costs.view'),
    edit: open && can(r, 'catalog.edit'),
    move: open && can(r, 'stock.move'),
    use: open && (can(r, 'stock.move') || can(r, 'stock.use', false, s.account?.establishment.kind)),
    adjust: open && can(r, 'stock.adjust.approve'),
    regulated: can(r, 'stock.regulated'),
  };
};
const canOut = (perms, p) => perms.move || (perms.use && p.category === 'reagent');   // menm règ ak stock_out (0042)
const touchable = (perms, product) => !product.is_regulated || perms.regulated;
const unitName = (p, level) => (level === 'base' ? p.base_unit : t(`inv.level.${level}`));
export const qtyText = (p, qty) => `${qty} ${p.base_unit}`;
const detailQty = (p, qty) => {
  const parts = breakdown(qty, p.units);
  return parts.length && !(parts.length === 1 && parts[0].level === 'base') ? parts.map((x) => `${x.n} ${unitName(p, x.level)}`).join(' + ') : '';
};
const STATUS_TAG = { ok: 'ok', low: 'low', out: 'out' };
const statusTag = (p, today) => { const s = statusOf(p, today); return html`<span class="tag ${STATUS_TAG[s]}">${t(`stock.${s}`)}</span>`; };
const expiryTag = (when) => (when === 'ok' || when === 'none' ? '' : html`<span class="tag ${when === 'expired' ? 'expired' : 'expiring'}">${t(`inv.when.${when}`)}</span>`);
const money = (minor, currency) => (minor === null || minor === undefined ? t('inv.noPrice') : formatMoney(minor, currency));
const field = (name, label, attrs = '', value = '', help = '') =>
  html`<label class="field">${label}<input name="${name}" ${raw(attrs)} value="${value ?? ''}">${help ? html`<span class="meta">${help}</span>` : ''}</label>`;
const select = (name, label, options, current, attrs = '') =>
  html`<label class="field">${label}<select name="${name}" ${raw(attrs)}>${options.map(([v, text]) => html`<option value="${v}" ${raw(v === current ? 'selected' : '')}>${text}</option>`)}</select></label>`;
const check = (name, label, on, disabled = false) =>
  html`<label class="check"><input type="checkbox" name="${name}" value="1" ${raw(`${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}`)}>${label}</label>`;
const page = (s, title, body, back) => html`${appbar(s, title, s.account?.establishment.name || t('demo.badge'), back)}<div class="content">
  ${statusline(s)}
  ${s.inv.staleAt ? html`<p class="notice">${t('inv.stale', { d: new Date(s.inv.staleAt).toLocaleString() })}</p>` : ''}
  ${s.inv.readOnly && !s.inv.staleAt ? html`<p class="notice">${t(s.online ? 'inv.readOnly' : 'inv.needOnline')}</p>` : ''}
  ${body}</div>`;
const missing = (s) => page(s, t('stock.title'), html`<p class="card empty">${t('inv.err.not_found')}</p>`, '#/stock');

// ---------- Lis ----------
export function filtered(s) {
  const { products, today } = s.inv.data;
  return products.filter((p) => (s.inv.showArchived ? p.status === 'archived' : p.status === 'active')
    && (s.category === 'all' || p.category === s.category)
    && (!s.onlyLow || statusOf(p, today) !== 'ok')
    && matches(p, s.query));
}
// Yon pwodwi sou etajè a: 3 anbalaj = stock bon, 1 = stock ba, plas vid = fini.
function onShelf(p, today) {
  const state = statusOf(p, today), soon = sortLots(p.lots.filter((l) => l.on_hand > 0))[0], when = soon ? bucket(soon.expiry, today) : 'none';
  return html`<li><a href="#/stock/p/${p.id}"><span class="packs" aria-hidden="true">${Array.from({ length: state === 'out' ? 0 : state === 'low' ? 1 : 3 }, () => html`<img src="public/art/et-${packOf(p)}.webp" alt="" width="280" height="280" loading="lazy" decoding="async">`)}</span>
    <span class="shelf-tags">${state === 'ok' ? '' : statusTag(p, today)}${expiryTag(when)}</span>
    <span class="shelf-label"><b>${p.name}</b><span>${qtyText(p, usableQty(p, today))}</span></span></a></li>`;
}
function shelves(rows, today) {
  return html`<div class="shelves">${CATEGORIES.map((k) => [k, rows.filter((p) => p.category === k)]).filter(([, l]) => l.length).map(([k, l]) => html`<section style="--n:${l.length}"><h2>${t(`cat.${k}`)} <span class="meta">${l.length}</span></h2><ul class="shelf">${l.map((p) => onShelf(p, today))}</ul></section>`)}</div>`;
}
export function stockResults(s) {
  const found = filtered(s);
  const { today, products } = s.inv.data;
  if (!found.length) return products.length ? html`<p class="card empty">${t('stock.empty')}</p>` : html`<div class="shelf bare"><p>${t('inv.emptyCatalog')}</p></div>`;
  if (!s.inv.asList) return html`${shelves(found.slice(0, MAX_ROWS), today)}${found.length > MAX_ROWS ? html`<p class="meta">${t('inv.more', { shown: MAX_ROWS, n: found.length })}</p>` : ''}`;
  return html`<ul class="list">${found.slice(0, MAX_ROWS).map((p) => {
    const soonest = sortLots(p.lots.filter((l) => l.on_hand > 0))[0];
    return html`<li><a class="card row" href="#/stock/p/${p.id}"><span class="thumb">${packArt(p)}</span>
      <span class="grow block"><b class="name">${p.name}</b><span class="meta block">${qtyText(p, usableQty(p, today))}</span>
        ${soonest?.expiry ? html`<span class="meta block">${t('stock.expiry', { d: formatDate(soonest.expiry) })}</span>` : ''}</span>
      <span class="side">${statusTag(p, today)}${soonest ? expiryTag(bucket(soonest.expiry, today)) : ''}${p.is_regulated ? html`<span class="tag reg">${t('inv.regulated')}</span>` : ''}
        <span class="price">${money(p.units.find((u) => u.level === 'base')?.price_minor, p.currency)}</span></span></a></li>`;
  })}</ul>${found.length > MAX_ROWS ? html`<p class="meta">${t('inv.more', { shown: MAX_ROWS, n: found.length })}</p>` : ''}`;
}
function list(s) {
  const perms = stockPerms(s);
  const { products, today, count } = s.inv.data;
  const alerts = expiryAlerts(products, today);
  const value = valuation(products);
  const values = Object.entries(value.totals);
  const tile = (href, name, label) => html`<a class="card tile" href="${href}"><span class="tile-ico">${icon(name)}</span><span>${label}</span></a>`;
  return page(s, t('stock.title'), html`
    <section class="card summary">
      ${perms.costs ? html`<div class="value"><h2>${t('inv.value')}</h2>
        ${values.length ? values.map(([c, v]) => html`<p class="bignum">${formatMoney(v, c)}</p>`) : html`<p class="meta">${t('inv.noCostYet')}</p>`}
        ${value.uncosted ? html`<p class="meta">${t('inv.uncosted', { n: value.uncosted })}</p>` : ''}</div>` : ''}
      <a class="alertcard ${alerts.length ? 'warn' : ''}" href="#/stock/expiry">${icon('alert')}<b>${alerts.length}</b><span>${t('inv.alertCard')}</span>${icon('chevron')}</a></section>
    ${perms.edit || perms.move || count ? html`<nav class="tiles" aria-label="${t('stock.title')}">
      ${perms.edit ? html`${tile('#/stock/new', 'plus', t('inv.newProduct'))}${tile('#/stock/import', 'upload', t('import.title'))}` : ''}
      ${perms.move || count ? tile('#/stock/count', 'count', t(count ? 'count.resume' : 'count.title')) : ''}</nav>` : ''}
    <div class="searchline"><label class="card search">${icon('search')}<span class="sr-only">${t('stock.search')}</span><input id="q" type="search" autocomplete="off" placeholder="${t('stock.search')}" value="${s.query}"></label>
      <button type="button" class="btn scanbtn" data-stk="scanFind">${icon('scan')}<span>${t('scan.short')}</span></button></div>
    <div><div class="chips" role="group" aria-label="${t('inv.f.category')}">${['all', ...CATEGORIES.filter((c) => products.some((p) => p.category === c))].map((c) => html`<button class="chip" data-cat="${c}" aria-pressed="${String(s.category === c)}">${t(`cat.${c}`)}</button>`)}</div>
      <label class="check"><input type="checkbox" id="onlyLow" ${raw(s.onlyLow ? 'checked' : '')}>${t('stock.onlyLow')}</label>
      ${products.some((p) => p.status === 'archived') ? html`<label class="check"><input type="checkbox" id="showArchived" ${raw(s.inv.showArchived ? 'checked' : '')}>${t('inv.showArchived')}</label>` : ''}</div>
    ${products.length ? html`<div class="segment view-pick" role="group" aria-label="${t('stock.view')}"><button type="button" data-stk="asShelf" aria-pressed="${String(!s.inv.asList)}">${t('stock.shelf')}</button><button type="button" data-stk="asList" aria-pressed="${String(Boolean(s.inv.asList))}">${t('stock.list')}</button></div>` : ''}
    <div id="results" aria-live="polite">${stockResults(s)}</div>`);
}

// ---------- Fich pwodwi ----------
// Ba nivo stock la: mak la montre minimòm nan. Echèl la se 3 fwa minimòm nan (oswa stock la si li pi gwo).
export function meter(quantity, min) {
  const top = Math.max(quantity, min * 3, 1);
  return { fill: (quantity / top).toFixed(3), mark: (min / top).toFixed(3) };
}
function history(s, p) {
  const h = s.inv.history;
  if (h?.product !== p.id || h.loading && !h.rows.length) return skeleton(2);
  if (h.error) return html`<p class="notice danger">${t(h.error)}</p>`;
  if (!h.rows.length) return html`<p class="meta">${t('inv.noMoves')}</p>`;
  return html`<ul class="modules">${h.rows.map((m) => html`<li><span class="grow block"><b>${t(`inv.kind.${m.kind}`)}${m.reason ? `: ${t(`inv.reason.${m.reason}`)}` : ''}</b>
      <span class="meta block">${new Date(m.created_at).toLocaleString()}${m.lot_number ? `, ${t('stock.lot', { l: m.lot_number })}` : ''}</span>
      ${m.supplier_name || m.note ? html`<span class="meta block wrapword">${[m.supplier_name, m.note].filter(Boolean).join(': ')}</span>` : ''}
      ${m.actor_email ? html`<span class="meta block wrapword">${m.actor_email}</span>` : ''}</span>
    <b class="delta ${m.delta > 0 ? 'plus' : 'minus'}">${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta)} ${p.base_unit}</b></li>`)}</ul>
    ${h.more ? html`<button class="btn ghost" data-stk="moreHistory">${t('inv.older')}</button>` : ''}`;
}
function detail(s, p) {
  const perms = stockPerms(s), { today } = s.inv.data;
  const allowed = touchable(perms, p);
  const facts = [['inv.f.generic', p.generic_name], ['inv.f.brand', p.brand], ['inv.f.category', t(`cat.${p.category}`)], ['inv.f.storage', p.storage_info], ['inv.f.description', p.description]].filter((f) => f[1]);
  const quantity = usableQty(p, today), expired = totalQty(p) - quantity;
  const level = meter(quantity, p.min_stock);
  return page(s, p.name, html`
    <section class="card panel"><div class="section-head"><h2 class="h2">${t('inv.available')}</h2><span>${statusTag(p, today)}</span></div>
      <p class="bignum">${qtyText(p, quantity)}</p>
      <div class="meter ${statusOf(p, today)}" aria-hidden="true"><span class="fill" style="--v:${level.fill}"></span>${p.min_stock ? html`<span class="mark" style="--m:${level.mark}"></span>` : ''}</div>${detailQty(p, quantity) ? html`<p class="meta">${detailQty(p, quantity)}</p>` : ''}
      ${expired ? html`<p class="notice danger">${t('inv.expiredQty', { q: qtyText(p, expired) })}</p>` : ''}
      <p class="meta">${t('inv.minimum', { q: qtyText(p, p.min_stock) })}</p>
      ${p.is_regulated ? html`<p class="notice">${t('inv.regulatedNote')}</p>` : ''}${p.status === 'archived' ? html`<p class="notice">${t('inv.archived')}</p>` : ''}
      <div class="actions">${perms.move && allowed && p.status === 'active' ? html`<a class="btn" href="#/stock/in/${p.id}">${t('inv.stockIn')}</a>` : ''}
        ${perms.edit && allowed ? html`<a class="btn ghost" href="#/stock/edit/${p.id}">${t('inv.edit')}</a>` : ''}<a class="btn ghost" href="#/stock/label/${p.id}">${t('lbl.title')}</a>${perms.edit ? html`<a class="btn ghost" href="#/stock/new">${icon('plus')} ${t('inv.q.another')}</a>` : ''}</div></section>
    <section class="card panel"><h2 class="h2">${t('inv.prices')}</h2><ul class="modules">${p.units.map((u) => html`<li><span class="grow block"><b>${unitName(p, u.level)}</b>
      <span class="meta block">${u.level === 'base' ? t('inv.baseUnit') : t('inv.contains', { n: u.factor, u: p.base_unit })}${u.barcode ? `, ${u.barcode}` : ''}</span></span><b class="price">${money(u.price_minor, p.currency)}</b></li>`)}</ul>
      ${facts.length ? html`<dl class="quote">${facts.map(([k, v]) => html`<dt>${t(k)}</dt><dd class="wrapword">${v}</dd>`)}</dl>` : ''}</section>
    <section><div class="section-head"><h2>${t('inv.lots')}</h2></div>
      ${p.lots.some((l) => l.on_hand > 0) ? html`<ul class="list">${sortLots(p.lots).filter((l) => l.on_hand > 0).map((l) => html`<li class="card panel">
        <div class="section-head"><b>${l.lot_number ? t('stock.lot', { l: l.lot_number }) : t('inv.noLot')}</b>${expiryTag(bucket(l.expiry, today))}</div>
        <p>${qtyText(p, l.on_hand)}</p><p class="meta">${l.expiry ? t('stock.expiry', { d: formatDate(l.expiry) }) : t('inv.noExpiry')}</p>
        ${l.cost && perms.costs ? html`<p class="meta">${t('inv.lotValue', { v: formatMoney(Math.round((l.on_hand * l.cost.cost_minor) / l.cost.quantity), l.cost.currency) })}</p>` : ''}
        ${allowed && (canOut(perms, p) || perms.adjust) ? html`<div class="actions">${canOut(perms, p) ? html`<a class="btn ghost" href="#/stock/out/${p.id}/${l.id}">${t('inv.stockOut')}</a>` : ''}
          ${perms.adjust ? html`<a class="btn ghost" href="#/stock/adjust/${p.id}/${l.id}">${t('inv.adjust')}</a>` : ''}</div>` : ''}</li>`)}</ul>`
        : html`<p class="card empty">${t('inv.noLots')}</p>`}</section>
    <section class="card panel"><h2 class="h2">${t('inv.history')}</h2>${history(s, p)}</section>`, '#/stock');
}

// ---------- Fòm ----------
const formShell = (s, title, kind, body, submitLabel, backHref) => page(s, title, html`
  <form class="card panel" data-form="stk:${kind}">${body}<div class="submitbar"><button class="btn block">${submitLabel}</button></div></form>`, backHref);

const UNITS = ['tablèt', 'gelil', 'flakon', 'boutèy', 'anpoul', 'sachè', 'tib', 'pake', 'bwat', 'twous', 'inite'];
function productForm(s, p) {
  const perms = stockPerms(s);
  if (!perms.edit || (p && !touchable(perms, p))) return missing(s);
  const unit = (level) => p?.units.find((u) => u.level === level);
  const price = (u) => (u?.price_minor === null || u?.price_minor === undefined ? '' : (u.price_minor / 100).toFixed(2));
  const barcode = (name, value) => html`<div class="withbtn">${field(name, t('inv.f.barcode'), 'maxlength="64" autocomplete="off" pattern="[A-Za-z0-9._\\-]{3,64}"', value)}
    <button type="button" class="btn ghost" data-stk="scanFill" data-value="${name}" aria-label="${t('scan.title')}">${icon('scan')}</button></div>`;
  const pack = (level) => html`<fieldset><legend>${t(`inv.pack.${level}`)}</legend>
    ${field(`${level}_factor`, t(`inv.f.factor.${level}`), 'type="number" inputmode="numeric" min="2" max="100000" step="1"', unit(level)?.factor)}
    ${field(`${level}_price`, t('inv.f.packPrice'), 'inputmode="decimal" autocomplete="off"', price(unit(level)))}${barcode(`${level}_barcode`, unit(level)?.barcode)}</fieldset>`;
  const prefill = !p && s.inv.prefillCode ? s.inv.prefillCode : '';
  // Nouvo pwodwi: sa ki nesesè pou vann li, ansanm ak premye kantite a. Tout rès la nan « Plis detay ».
  if (!p) {
    const kind = s.account?.establishment.kind, pick = [['', t('inv.choose')]];
    return formShell(s, t('inv.newProduct'), 'product', html`${field('name', t('inv.f.name'), 'required minlength="2" maxlength="160" autocomplete="off" autofocus')}
      <div class="np-two">${select('category', t('inv.f.category'), [...pick, ...CATEGORIES.map((c) => [c, t(`cat.${c}`)])], kind === 'laboratory' ? 'reagent' : '', 'required')}
        ${select('base_unit', t('inv.q.unit'), [...pick, ...UNITS.map((u) => [u, u])], '', 'required')}</div>
      ${field('base_price', t('inv.q.price'), `inputmode="decimal" autocomplete="off" ${!kind || kind === 'pharmacy' ? 'required' : ''}`)}
      ${perms.move ? html`<div class="np-two">${field('quantity', t('inv.q.qty'), 'type="number" inputmode="numeric" min="1" max="1000000" step="1"', '', t('inv.q.qtyHelp'))}
        ${field('expiry', t('inv.f.expiry'), `type="date" min="${s.inv.data.today}"`, '', t('inv.f.expiryHelp'))}</div>
      ${check('no_expiry', t('inv.q.noExpiry'), false)}` : ''}
      <details class="np-more" ${raw(prefill ? 'open' : '')}><summary>${t('inv.q.more')}</summary><div>
        ${perms.move ? field('lot_number', t('inv.f.lot'), 'maxlength="60" autocomplete="off"', '', t('inv.q.lotHelp')) : ''}
        ${barcode('base_barcode', prefill)}
        ${field('min_stock', t('inv.f.minStock'), 'type="number" inputmode="numeric" min="0" max="1000000000" step="1"', 0, t('inv.f.minStockHelp'))}
        ${perms.move && perms.costs ? field('cost', t('inv.f.cost'), 'inputmode="decimal" autocomplete="off"', '', t('inv.f.costHelp')) : ''}
        ${field('generic_name', t('inv.f.generic'), 'maxlength="160" autocomplete="off"')}${field('brand', t('inv.f.brand'), 'maxlength="120" autocomplete="off"')}
        ${select('currency', t('inv.f.currency'), CURRENCY_ORDER.map((c) => [c, curName(c)]), 'HTG')}${pack('blister')}${pack('box')}
        ${check('is_regulated', t('inv.f.regulated'), false, !perms.regulated)}${field('storage_info', t('inv.f.storage'), 'maxlength="300"')}
        <label class="field">${t('inv.f.description')}<textarea name="description" maxlength="1000" rows="3"></textarea></label></div></details>`, t('inv.saveProduct'), '#/stock');
  }
  return formShell(s, t('inv.editProduct'), 'product', html`
    ${field('name', t('inv.f.name'), 'required minlength="2" maxlength="160" autocomplete="off"', p?.name)}
    ${field('generic_name', t('inv.f.generic'), 'maxlength="160" autocomplete="off"', p?.generic_name)}
    ${field('brand', t('inv.f.brand'), 'maxlength="120" autocomplete="off"', p?.brand)}
    ${select('category', t('inv.f.category'), CATEGORIES.map((c) => [c, t(`cat.${c}`)]), p.category)}
    <fieldset><legend>${t('inv.pack.base')}</legend>
      ${field('base_unit', t('inv.f.baseUnit'), 'required maxlength="30" autocomplete="off" list="units"', p?.base_unit, t('inv.f.baseUnitHelp'))}
      <datalist id="units">${UNITS.map((u) => html`<option value="${u}"></option>`)}</datalist>
      ${select('currency', t('inv.f.currency'), CURRENCY_ORDER.map((c) => [c, curName(c)]), p?.currency || 'HTG')}
      ${field('base_price', t('inv.f.price'), 'inputmode="decimal" autocomplete="off"', price(unit('base')), t('inv.f.priceHelp'))}
      ${barcode('base_barcode', unit('base')?.barcode)}</fieldset>
    ${pack('blister')}${pack('box')}
    ${field('min_stock', t('inv.f.minStock'), 'type="number" inputmode="numeric" min="0" max="1000000000" step="1" required', p?.min_stock ?? 0, t('inv.f.minStockHelp'))}
    ${check('tracks_expiry', t('inv.f.tracksExpiry'), p ? p.tracks_expiry : true)}
    ${check('is_regulated', t('inv.f.regulated'), p?.is_regulated, !perms.regulated)}
    ${field('storage_info', t('inv.f.storage'), 'maxlength="300"', p?.storage_info)}
    <label class="field">${t('inv.f.description')}<textarea name="description" maxlength="1000" rows="3">${p?.description || ''}</textarea></label>
    ${p ? select('status', t('inv.f.status'), [['active', t('inv.active')], ['archived', t('inv.archived')]], p.status) : ''}`,
  t('inv.saveProduct'), p ? `#/stock/p/${p.id}` : '#/stock');
}
const levelSelect = (p) => select('level', t('inv.f.level'), p.units.map((u) => [u.level, u.level === 'base' ? p.base_unit : `${unitName(p, u.level)} (${u.factor} ${p.base_unit})`]), p.units.at(-1).level);
const quantityField = field('quantity', t('inv.f.quantity'), 'type="number" inputmode="numeric" min="1" max="1000000" step="1" required');
const heading = (p, extra) => html`<div><h2 class="h2">${p.name}</h2>${extra ? html`<p class="meta">${extra}</p>` : ''}</div>`;

function entryForm(s, p) {
  const perms = stockPerms(s);
  if (!perms.move || !touchable(perms, p) || p.status !== 'active') return missing(s);
  return formShell(s, t('inv.stockIn'), 'in', html`${heading(p)}${levelSelect(p)}${quantityField}
    ${p.tracks_expiry ? html`${field('lot_number', t('inv.f.lot'), 'required maxlength="60" autocomplete="off"')}
      ${field('expiry', t('inv.f.expiry'), `type="date" required min="${s.inv.data.today}"`, '', t('inv.f.expiryHelp'))}`
      : field('lot_number', t('inv.f.lotOptional'), 'maxlength="60" autocomplete="off"')}
    ${perms.costs ? html`${field('cost', t('inv.f.cost'), 'inputmode="decimal" autocomplete="off"', '', t('inv.f.costHelp'))}${select('cost_currency', t('inv.f.costCurrency'), CURRENCY_ORDER.map((c) => [c, curName(c)]), p.currency)}` : ''}
    ${field('supplier', t('inv.f.supplier'), 'maxlength="160"')}${field('note', t('inv.f.note'), 'maxlength="500"')}`,
  t('inv.saveEntry'), `#/stock/p/${p.id}`);
}
function outForm(s, p, lot) {
  const perms = stockPerms(s);
  if (!canOut(perms, p) || !touchable(perms, p)) return missing(s);
  const expired = bucket(lot.expiry, s.inv.data.today) === 'expired', work = ['reagent', 'care'].includes(p.category);
  return formShell(s, t('inv.stockOut'), 'out', html`${heading(p, `${lot.lot_number ? t('stock.lot', { l: lot.lot_number }) : t('inv.noLot')}: ${qtyText(p, lot.on_hand)}`)}
    <p class="notice">${t('inv.notSale')}</p>${select('level', t('inv.f.level'), p.units.map((u) => [u.level, unitName(p, u.level)]), 'base')}${quantityField}
    ${select('reason', t('inv.f.reason'), [['', t('inv.chooseReason')], ...OUT_REASONS.filter((r) => r !== 'used' || work).map((r) => [r, t(`inv.reason.${r}`)])], expired ? 'expired' : p.category === 'reagent' ? 'used' : '', 'required')}
    ${field('note', t('inv.f.note'), 'maxlength="500"', '', t('inv.f.noteHelp'))}`, t('inv.saveOut'), `#/stock/p/${p.id}`);
}
function adjustForm(s, p, lot) {
  const perms = stockPerms(s);
  if (!perms.adjust || !touchable(perms, p)) return missing(s);
  return formShell(s, t('inv.adjust'), 'adjust', html`${heading(p, `${lot.lot_number ? t('stock.lot', { l: lot.lot_number }) : t('inv.noLot')}: ${qtyText(p, lot.on_hand)}`)}
    <input type="hidden" name="expected" value="${lot.on_hand}">
    ${field('next', t('inv.f.newQty', { u: p.base_unit }), 'type="number" inputmode="numeric" min="0" max="1000000000" step="1" required')}
    ${field('note', t('inv.f.adjustNote'), 'required maxlength="500"')}`, t('inv.saveAdjust'), `#/stock/p/${p.id}`);
}

// ---------- Alèt ekspirasyon ----------
const FILTERS = ['all', 'expired', 'd30', 'd60', 'd90'];
function expiry(s) {
  const alerts = expiryAlerts(s.inv.data.products, s.inv.data.today);
  const current = s.inv.expiryFilter || 'all';
  const shown = alerts.filter((a) => current === 'all' || a.when === current);
  return page(s, t('inv.expiryTitle'), html`<p class="meta">${t('inv.expiryHelp')}</p>
    <div class="chips" role="group">${FILTERS.map((f) => html`<button class="chip" data-stk="expiryFilter" data-value="${f}" aria-pressed="${String(current === f)}">${t(`inv.when.${f}`)} (${f === 'all' ? alerts.length : alerts.filter((a) => a.when === f).length})</button>`)}</div>
    ${shown.length ? html`<ul class="list">${shown.slice(0, MAX_ROWS).map((a) => html`<li><a class="card row" href="#/stock/p/${a.product.id}"><span class="grow block"><b class="name">${a.product.name}</b>
      <span class="meta block">${a.lot.lot_number ? t('stock.lot', { l: a.lot.lot_number }) : ''}, ${qtyText(a.product, a.lot.on_hand)}</span><span class="meta block">${t('stock.expiry', { d: formatDate(a.lot.expiry) })}</span></span>${expiryTag(a.when)}</a></li>`)}</ul>
      ${shown.length > MAX_ROWS ? html`<p class="meta">${t('inv.more', { shown: MAX_ROWS, n: shown.length })}</p>` : ''}` : html`<p class="card empty">${t('inv.noAlerts')}</p>`}`, '#/stock');
}

// ---------- Envantè fizik ----------
export function countRows(s) {
  const perms = stockPerms(s), { products, count } = s.inv.data;
  const lines = new Map(count.lines.map((l) => [l.lot_id, l]));
  const q = s.inv.countQuery || '';
  const rows = products.filter((p) => matches(p, q)).flatMap((p) => sortLots(p.lots)
    .filter((l) => l.on_hand > 0 || lines.has(l.id)).map((lot) => ({ p, lot, line: lines.get(lot.id) })));
  if (!rows.length) return html`<p class="card empty">${t('count.nothing')}</p>`;
  return html`<ul class="list">${rows.slice(0, MAX_ROWS).map(({ p, lot, line }) => {
    const allowed = perms.move && touchable(perms, p);
    return html`<li class="card row countrow"><span class="grow block"><b class="name">${p.name}</b><span class="meta block">${lot.lot_number ? t('stock.lot', { l: lot.lot_number }) : t('inv.noLot')}${lot.expiry ? `, ${formatDate(lot.expiry)}` : ''}</span>
      <span class="meta block" data-saved="${lot.id}">${line ? t('count.saved') : allowed ? '' : t('inv.regulated')}</span></span>
      <label class="field countfield"><span>${p.base_unit}</span><input type="number" inputmode="numeric" min="0" step="1" data-count="${lot.id}" value="${line ? line.counted : ''}" ${raw(allowed ? '' : 'disabled')} aria-label="${p.name} ${lot.lot_number || ''}"></label></li>`;
  })}</ul>${rows.length > MAX_ROWS ? html`<p class="meta">${t('inv.more', { shown: MAX_ROWS, n: rows.length })}</p>` : ''}`;
}
function countScreen(s) {
  const perms = stockPerms(s), { count, products } = s.inv.data;
  const error = s.inv.error ? html`<p class="notice danger" role="alert">${t(s.inv.error)}</p>` : '';
  if (!count) return page(s, t('count.title'), html`${error}<section class="card panel"><p>${t('count.lead')}</p><p class="meta">${t('count.rule')}</p>
    ${perms.move ? html`<button class="btn block" data-stk="countStart">${t('count.start')}</button>` : ''}</section>`, '#/stock');
  const canCancel = !s.inv.readOnly && (perms.adjust || (count.mine && perms.move));
  if (s.inv.countReview && perms.adjust) {
    const lots = new Map(products.flatMap((p) => p.lots.map((l) => [l.id, { p, l }])));
    const diffs = count.lines.filter((l) => l.counted !== l.expected);
    return page(s, t('count.review'), html`${error}<p class="meta">${t('count.reviewLead', { n: count.lines.length, d: diffs.length })}</p>
      ${diffs.length ? html`<ul class="list">${diffs.map((line) => { const { p, l } = lots.get(line.lot_id); const d = line.counted - line.expected; return html`<li class="card row"><span class="grow block"><b class="name">${p.name}</b>
        <span class="meta block">${l.lot_number || t('inv.noLot')}</span><span class="meta block">${t('count.compare', { a: line.expected, b: line.counted })}</span>${line.conflict ? html`<span class="meta block delta minus wrap">${t('count.conflict')}</span>` : ''}</span><b class="delta ${d > 0 ? 'plus' : 'minus'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</b></li>`; })}</ul>` : html`<p class="card empty">${t('count.noDiff')}</p>`}
      <p class="notice">${t('count.untouched')}</p>
      <div class="actions"><button class="btn" data-stk="countApprove" ${raw(diffs.some((l) => l.conflict) ? 'disabled' : '')}>${t('count.approve')}</button><button class="btn ghost" data-stk="countBack">${t('admin.edit')}</button></div>`, '#/stock');
  }
  return page(s, t('count.title'), html`${error}<p class="meta">${t('count.rule')}</p>
    <label class="card search">${icon('search')}<span class="sr-only">${t('stock.search')}</span><input id="countQuery" type="search" autocomplete="off" placeholder="${t('stock.search')}" value="${s.inv.countQuery || ''}"></label>
    <p class="meta">${t('count.progress', { n: count.lines.length })}</p><div id="countRows">${countRows(s)}</div>
    ${s.inv.confirmCancel ? html`<p class="notice danger">${t('count.cancelAsk')}</p><div class="actions"><button class="btn" data-stk="countCancel">${t('admin.yes')}</button><button class="btn ghost" data-stk="countKeep">${t('count.keep')}</button></div>`
      : html`<div class="actions">${perms.adjust ? html`<button class="btn" data-stk="countReview">${t('count.review')}</button>` : html`<p class="notice">${t('count.waitApproval')}</p>`}
        ${canCancel ? html`<button class="btn ghost" data-stk="countAskCancel">${t('count.cancel')}</button>` : ''}</div>`}`, '#/stock');
}

// ---------- Enpòtasyon ----------
function importScreen(s) {
  if (!stockPerms(s).edit) return missing(s);
  const imp = s.inv.import;
  const error = imp?.error ? html`<p class="notice danger" role="alert">${t(imp.error, { row: imp.row, reason: imp.inner ? t(imp.inner) : '' })}</p>` : '';
  if (!imp?.preview) return page(s, t('import.title'), html`${error}
    <section class="card panel"><p>${t('import.lead', { n: MAX_IMPORT })}</p>
      <label class="field">${t('import.file')}<input type="file" id="importFile" accept=".csv,.xlsx,.txt,.tsv"></label>
      <button class="btn ghost" data-stk="template">${t('import.template')}</button>
      <p class="meta">${t('import.columns')}</p><p class="meta wrapword code">${TEMPLATE_HEADERS.join('; ')}</p>
      <p class="meta">${t('import.help')}</p></section>`, '#/stock');
  const { rows, ignored } = imp.preview;
  const bad = rows.filter((r) => r.errors.length);
  const entries = rows.filter((r) => r.data.entry).length;
  return page(s, t('import.review'), html`${error}
    <section class="card panel"><p><b>${imp.name}</b></p><p>${t('import.summary', { n: rows.length, e: entries, b: bad.length })}</p>
      ${ignored.length ? html`<p class="notice">${t('import.ignored', { c: ignored.join(', ') })}</p>` : ''}
      ${bad.length ? html`<p class="notice danger">${t('import.fix')}</p>` : ''}</section>
    <ul class="list">${(bad.length ? bad : rows).slice(0, 50).map((r) => html`<li class="card panel"><div class="section-head"><b class="wrapword">${r.name || '?'}</b><span class="meta">${t('import.line', { n: r.line })}</span></div>
      ${r.errors.length ? html`<ul class="errors">${r.errors.map((k) => html`<li>${t(k)}</li>`)}</ul>`
        : html`<p class="meta">${r.data.product.base_unit}: ${money(r.data.product.units[0].price_minor, r.data.product.currency)}${r.data.entry ? `, +${r.data.entry.quantity}, ${r.data.entry.lot_number || t('inv.noExpiry')}${r.data.entry.expiry ? ` (${formatDate(r.data.entry.expiry)})` : ''}` : ''}</p>`}</li>`)}</ul>
    ${(bad.length || rows.length) > 50 ? html`<p class="meta">${t('inv.more', { shown: 50, n: bad.length || rows.length })}</p>` : ''}
    <div class="actions">${bad.length ? '' : html`<button class="btn" data-stk="importConfirm" ${raw(imp.busy ? 'disabled' : '')}>${imp.busy ? t('auth.wait') : t('import.confirm', { n: rows.length })}</button>`}
      <button class="btn ghost" data-stk="importReset">${t('import.other')}</button></div>`, '#/stock');
}

export function stockScreen(s) {
  const [view = '', pid, lid] = s.sub;
  if (!s.inv.data) return page(s, t('stock.title'), s.inv.error
    ? html`<p class="notice danger" role="alert">${t(s.inv.error)}</p><button class="btn" data-stk="reload">${t('auth.retry')}</button>`
    : skeleton(5));
  if (view === 'new') return productForm(s, null);
  if (view === 'expiry') return expiry(s);
  if (view === 'count') return countScreen(s);
  if (view === 'import') return importScreen(s);
  if (!view) return list(s);
  const p = s.inv.data.products.find((x) => x.id === pid);
  if (!p) return missing(s);
  if (view === 'p') return detail(s, p);
  if (view === 'label') return page(s, t('lbl.title'), html`<p><b>${p.name}</b></p>${labelBody(s, p)}`, `#/stock/p/${p.id}`);
  if (view === 'edit') return productForm(s, p);
  if (view === 'in') return entryForm(s, p);
  const lot = p.lots.find((l) => l.id === lid);
  if (lot && view === 'out') return outForm(s, p, lot);
  if (lot && view === 'adjust') return adjustForm(s, p, lot);
  return missing(s);
}
export { packOf };
