import { html, raw } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { convert, formatMoney } from '../core/money.js';
import { stockState } from '../core/stock-status.js';
import { bucket } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { ecgPath } from '../design/art.js';
import { theme } from '../design/theme.js';

export const cartCount = (s) => [...s.cart.values()].reduce((a, b) => a + b, 0);
// Panye a: kle "pwodwi|inite" -> kantite
export const cartKey = (productId, level = 'base') => `${productId}|${level}`;
export function cartLines(s) {
  const out = [];
  for (const [key, qty] of s.cart) {
    const [productId, level] = key.split('|');
    const p = s.inv.data?.products.find((x) => x.id === productId);
    const unit = p?.units.find((u) => u.level === level);
    if (unit && qty > 0) out.push({ key, p, unit, qty });
  }
  return out;
}
/** Konbyen inite baz yon pwodwi ki nan panye a deja, tout fòm ansanm. */
export const cartBase = (s, productId) => cartLines(s).reduce((n, l) => n + (l.p.id === productId ? l.qty * l.unit.factor : 0), 0);
export function cartSubtotal(s, lines = cartLines(s)) {
  let total = 0;
  for (const l of lines) {
    const unit = l.unit.price_minor === null || l.unit.price_minor === undefined ? null : convert(l.unit.price_minor, l.p.currency, 'HTG', s.rates);
    if (unit === null) return null;
    total += unit * l.qty;
  }
  return total;
}
export const unitName = (p, level) => (level === 'base' ? p.base_unit : t(`inv.level.${level}`));
export const syncPill = (s) => {
  const label = !s.online ? t('sync.offline') : t('sync.online');
  return html`<span class="pill ${s.online ? '' : 'is-offline'}"><span class="dot"></span>${label}</span>
    ${s.queue.pending ? html`<a class="pill" href="#/sell/sync">${t('sync.pending', { n: s.queue.pending })}</a>` : ''}
    ${s.queue.review ? html`<a class="pill demo" href="#/sell/sync">${t('sync.conflict', { n: s.queue.review })}</a>` : ''}`;
};
export const themeButton = () => html`<button type="button" class="iconbtn themebtn" data-darkmode aria-pressed="${String(theme() === 'dark')}" aria-label="${t('theme.toggle')}" title="${t('theme.toggle')}">${icon(theme() === 'dark' ? 'sun' : 'moon')}</button>`;
// Objè 3D: imaj ki deja rann (scripts/art3d), dekorasyon sèlman.
export const art3d = (name, cls = '') => html`<img class="art3d ${cls}" src="public/art/${name}.webp" alt="" width="480" height="480" decoding="async">`;
export const appbar = (s, title, sub, back) => html`<header class="appbar">
  <svg class="ecg" viewBox="0 0 230 50" preserveAspectRatio="none" aria-hidden="true"><path d="${raw(ecgPath)}" vector-effect="non-scaling-stroke"/></svg>
  <div class="appbar-row">${back ? html`<a class="iconbtn" href="${back}" aria-label="${t('inv.back')}">${icon('back')}</a>` : html`<img src="public/icons/icon-64.png" alt="BN Santé" width="42" height="42">`}
    <div class="grow"><h1 tabindex="-1">${title}</h1><p class="sub">${sub}</p></div>
    ${themeButton()}
    ${s.account ? html`<button type="button" class="iconbtn logout" data-auth="logout" aria-label="${t('auth.logout')}" title="${t('auth.logout')}">${icon('logout')}</button>` : ''}
    ${['clinic', 'laboratory'].includes(s.account?.establishment.kind) ? '' : html`<a class="cartlink" href="#/sell" aria-label="${t('sell.cart')} (${cartCount(s)})">${icon('cart')}${cartCount(s) ? html`<span class="badge">${cartCount(s)}</span>` : ''}</a>`}</div></header>
  <div class="minibar">${back ? html`<a href="${back}" aria-label="${t('inv.back')}">${icon('back')}</a>` : ''}<b aria-hidden="true">${title}</b></div>`;
/** Plas rezève pandan done yo ap chaje, pou paj la pa sote. */
export const skeleton = (rows = 3) => html`<div class="skeleton" aria-busy="true" role="status"><span class="sr-only">${t('auth.wait')}</span>
  ${Array.from({ length: rows }, () => html`<div class="card row" aria-hidden="true"><span class="bone thumb"></span><span class="grow"><span class="bone line"></span><span class="bone line short"></span></span></div>`)}</div>`;
export const statusline = (s) => html`<div class="statusline"><span id="sync">${syncPill(s)}</span>${s.account ? '' : html`<span class="pill demo">${t('demo.badge')}</span>`}${s.account ? html`<a class="pill" href="#/plans">${t(`plan.${String(s.account.entitlement.plan_code).replace(/^[a-z_]+-/, '')}`)}: ${t(`planStatus.${s.account.entitlement.status}`)}</a>` : ''}</div>
  ${s.bn?.banner ? html`<p class="notice bn-banner" role="status">${icon('flag')}<span><b>BN Santé:</b> ${s.bn.banner}</span></p>` : ''}`;

/** Pri nan deviz ki chwazi a; si to a poko mete, nou kenbe deviz pwodwi a. */
export function price(s, minor, from = 'HTG') {
  if (minor === null || minor === undefined) return t('inv.noPrice');
  const v = convert(minor, from, s.currency, s.rates);
  return v === null ? formatMoney(minor, from) : formatMoney(v, s.currency);
}
export const displayCurrency = (s) => (convert(100, 'HTG', s.currency, s.rates) === null ? 'HTG' : s.currency);
export const formatDate = (iso) => {
  const [y, m, d] = iso.split('-');
  return getLang() === 'en' ? iso : `${d}/${m}/${y}`;
};
// Ki anbalaj pou montre sou etajè a: inite a ak non an di plis pase kategori a.
const PACKS = [['siro', /siwo|siro|syrup|bout[ei]|flak|flac|bottle|\bml\b|sispansyon|suspension/], ['tib', /\btib|tube|pomad|pommade|krem|creme|cream|\bgel\b|ongan|onguent|ointment/], ['anpoul', /anpoul|ampoul|vyal|vial|piki|injec|insulin|vaksen|vaccin|sewom|serum/]];
const OTHER_PACK = { cosmetic: 'tib', hygiene: 'flakon', baby: 'poud', food: 'bwat-other', equipment: 'bwat-care' };
export function packOf(p) {
  const text = `${p.base_unit} ${p.name}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const hit = PACKS.find(([, re]) => re.test(text));
  // Alkòl, dezenfektan, chanpou: yon flakon, pa yon siwo ak gode pou bwè
  if (hit?.[0] === 'siro' && ['care', 'hygiene', 'cosmetic', 'equipment', 'reagent'].includes(p.category)) return 'flakon';
  if (hit) return hit[0];
  if (OTHER_PACK[p.category]) return OTHER_PACK[p.category];
  return p.category === 'vitamin' && !p.units.some((u) => u.level === 'blister') ? 'poud' : `bwat-${p.category === 'reagent' ? 'care' : p.category}`;
}
/** Menm anbalaj 3D a toupatou: akèy, vant, stock. */
export const packArt = (p) => html`<img src="public/art/et-${p.pack || packOf(p)}.webp" alt="" width="320" height="320" loading="lazy" decoding="async">`;
// Fòm senp yon pwodwi pou paj akèy la ak paj vant lan
export const toCard = (p, usable, soonest) => ({ id: p.id, name: p.name, form: p.base_unit, category: p.category, currency: p.currency,
  priceMinor: p.units.find((u) => u.level === 'base')?.price_minor ?? null, qty: usable, min: p.min_stock,
  expiry: soonest?.expiry || null, lot: soonest?.lot_number || '', pack: packOf(p) });
/** Pri a an santim HTG, oswa null si pa gen pri oswa pa gen to. */
export const htgPrice = (s, p) => (p.priceMinor === null ? null : convert(p.priceMinor, p.currency, 'HTG', s.rates));
export const sellable = (p, s) => htgPrice(s, p) !== null && cartBase(s, p.id) < p.qty;
const tag = (kind) => html`<span class="tag ${kind}">${t(`stock.${kind}`)}</span>`;
export const productCard = (s, p) => html`<article class="card product">
  <div class="art">${packArt(p)}${stockState(p) === 'ok' ? '' : tag(stockState(p))}</div><h3>${p.name}</h3>
  <p class="meta">${p.qty} ${p.form}</p><p class="price">${price(s, p.priceMinor, p.currency)}</p>
  <button class="btn" data-add="${p.id}" ${raw(sellable(p, s) ? '' : 'disabled')} aria-label="${t('sell.addName', { name: p.name })}">${t('sell.add')}</button></article>`;
export const stockRow = (s, p) => {
  const st = stockState(p), when = bucket(p.expiry, s.inv.data?.today || new Date().toISOString().slice(0, 10));
  const ex = when === 'expired' ? 'expired' : ['d30', 'd60', 'd90'].includes(when) ? 'expiring' : null;
  return html`<li><a class="card row" href="#/stock/p/${p.id}"><span class="thumb">${packArt(p)}</span>
    <span class="grow block"><b class="name">${p.name}</b><span class="meta block">${p.qty} ${p.form}</span>
      ${p.expiry ? html`<span class="meta block">${t('stock.expiry', { d: formatDate(p.expiry) })}</span>` : ''}${p.lot ? html`<span class="meta block">${t('stock.lot', { l: p.lot })}</span>` : ''}</span>
    <span class="side">${tag(st)}${ex ? tag(ex) : ''}<span class="price">${price(s, p.priceMinor, p.currency)}</span></span></a></li>`;
};
// "2026-12-22" → "Madi 22 Desanm 2026". Navigatè yo pa konn Kreyòl: yo ta mete Fransè.
export function longDate(iso, year = true) {
  const d = new Date(`${iso}T12:00:00Z`);
  if (getLang() === 'ht') return `${t('cal.days').split(',')[d.getUTCDay()]} ${d.getUTCDate()} ${t('cal.months').split(',')[d.getUTCMonth()]}${year ? ` ${d.getUTCFullYear()}` : ''}`;
  return d.toLocaleDateString(getLang() === 'fr' ? 'fr-FR' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
}
