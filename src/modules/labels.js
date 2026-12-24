// Etikèt pwodwi: non, pri, lo, dat ak kòd ba. Enprime sou fèy Letter oswa sou woulo 50 × 30 mm.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { formatMoney } from '../core/money.js';
import { sortLots } from '../core/inventory.js';
import { code128, modules } from '../core/code128.js';
import { formatDate } from './ui.js';

// Sou 46 mm, plis pase 200 modil bay ba ki twò fen pou yon eskanè
const MAX_MODULES = 200;
// Tib oswa bokal yon demann lab: 2 idantifyan pasyan (non ak dat nesans), nimewo demann nan se kòd ba a
export const sampleFace = (o) => html`<div class="lbl"><b class="lbl-name">${o.patient.last_name.toUpperCase()} ${o.patient.first_name}</b>
  <span class="lbl-row"><span>${!o.patient.birth_date ? '' : o.patient.birth_year_estimated ? o.patient.birth_date.slice(0, 4) : formatDate(o.patient.birth_date)} ${o.patient.sex ? t(`clinic.sex.${o.patient.sex}`) : ''}</span><span>${o.patient.record_no}</span></span>
  <span class="lbl-tests">${o.urgent ? html`<b>${t('lab.urgent')}</b> ` : ''}${o.items.map((i) => i.name).join(', ')}</span>
  ${barsSvg(code128(o.order_no))}<span class="lbl-code">${o.order_no}</span></div>`;
export const labelOf = (p, d = {}) => {
  const unit = p.units.find((u) => u.level === d.level) || p.units[0], bars = unit.barcode ? code128(unit.barcode) : null;
  return { unit, bars: bars && modules(bars) <= MAX_MODULES ? bars : null, tooLong: Boolean(bars) && modules(bars) > MAX_MODULES,
    lot: p.lots.find((l) => l.id === d.lot) || null, price: d.price !== 'no', format: d.format === 'roll' ? 'roll' : 'letter', copies: Math.min(100, Math.max(1, Math.trunc(Number(d.copies)) || 1)) };
};
export function barsSvg(widths) {
  let x = 10, path = '';   // 10 modil blan chak bò
  widths.forEach((w, i) => { if (i % 2 === 0) path += `M${x} 0h${w}v40h-${w}z`; x += w; });
  return html`<svg viewBox="0 0 ${x + 10} 40" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}"/></svg>`;
}
const unitName = (p, u) => (u.level === 'base' ? p.base_unit : t(`inv.level.${u.level}`));
const face = (p, L) => html`<div class="lbl"><b class="lbl-name">${p.name}</b>
  <span class="lbl-row"><span>${unitName(p, L.unit)}</span>${L.price ? html`<b>${formatMoney(L.unit.price_minor, p.currency)}</b>` : ''}</span>
  ${L.lot ? html`<span class="lbl-lot">${L.lot.lot_number ? t('stock.lot', { l: L.lot.lot_number }) : ''} ${L.lot.expiry ? t('stock.expiry', { d: formatDate(L.lot.expiry) }) : ''}</span>` : ''}
  ${L.bars ? html`${barsSvg(L.bars)}<span class="lbl-code">${L.unit.barcode}</span>` : ''}</div>`;
const preview = (p, L) => html`${face(p, L)}${L.tooLong ? html`<p class="notice">${t('lbl.tooLong')}</p>` : L.unit.barcode ? '' : html`<p class="notice">${t('lbl.noCode')}</p>`}`;

export function labelBody(s, p) {
  const d = s.label?.product === p.id ? s.label : {}, L = labelOf(p, d);
  const sel = (yes) => raw(yes ? 'selected' : ''), lots = sortLots(p.lots).filter((l) => l.on_hand > 0 && !(l.expiry && l.expiry < s.inv.data.today));
  return html`<div class="two"><form class="card panel stack" data-form="lbl:print"><input type="hidden" name="product" value="${p.id}">
      <label class="field">${t('lbl.unit')}<select name="level">${p.units.map((u) => html`<option value="${u.level}" ${sel(u === L.unit)}>${unitName(p, u)}</option>`)}</select></label>
      <label class="field">${t('lbl.lot')}<select name="lot"><option value="">${t('lbl.noLot')}</option>${lots.map((l) => html`<option value="${l.id}" ${sel(l === L.lot)}>${l.lot_number || t('inv.noLot')}${l.expiry ? `, ${formatDate(l.expiry)}` : ''}</option>`)}</select></label>
      <label class="field">${t('lbl.price')}<select name="price"><option value="yes">${t('lbl.yes')}</option><option value="no" ${sel(!L.price)}>${t('lbl.no')}</option></select></label>
      <label class="field">${t('lbl.format')}<select name="format"><option value="letter">${t('lbl.letter')}</option><option value="roll" ${sel(L.format === 'roll')}>${t('lbl.roll')}</option></select></label>
      <label class="field">${t('lbl.copies')}<input name="copies" type="number" inputmode="numeric" min="1" max="100" step="1" required value="${L.copies}"></label>
      <button class="btn">${t('lbl.print')}</button></form>
    <section class="card panel"><h2 class="h2">${t('lbl.preview')}</h2><div id="lblPreview" class="stack">${preview(p, L)}</div></section></div>
    <div id="rxprint" class="lblprint ${L.format}" aria-hidden="true">${Array.from({ length: L.copies }, () => face(p, L))}</div>`;
}
export function updateLabel(state, el) {
  const form = el.closest?.('[data-form="lbl:print"]');
  if (!form) return;
  state.label = Object.fromEntries(new FormData(form));
  const p = state.inv.data?.products.find((x) => x.id === state.label.product);
  if (p) document.querySelector('#lblPreview').innerHTML = String(preview(p, labelOf(p, state.label)));
}
export function printLabel(state, data, render) { state.label = data; render(); window.print(); }
