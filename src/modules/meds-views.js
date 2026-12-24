// BN Klinik S6a: alèji ak preskripsyon (0021_clinic_prescriptions.sql).
// Sèvè a verifye dwa yo ak alèji yo; isit nou avèti davans epi nou kache sa moun nan pa ka fè.
import { usableQty } from '../core/inventory.js';
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { DOSE_UNITS, ROUTES } from '../core/meds.js';
import { icon } from '../design/icons.js';
import { appbar, statusline, skeleton, formatDate } from './ui.js';
import { TIMES, readTimes } from '../core/dose-times.js';
import { waNumber } from '../core/reminders.js';
import { sheet, patientFields, signerName, signerRole } from './sheet.js';
import { canClinic } from './clinic-views.js';
import { codeOnPaper, showCode } from './rx-code.js';

export const day = (iso) => formatDate(new Date(iso).toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10));
const who = (p) => html`<b>${p.last_name.toUpperCase()} ${p.first_name}</b>`;
const active = (c) => (c.meds?.allergies || []).filter((a) => a.is_active);
const doseText = (l) => `${String(l.dose).replace(/\.0+$|(\.\d*?)0+$/, '$1')} ${t(`rx.unit.${l.dose_unit}`)}`;
export const lineText = (l) => [doseText(l), t(`rx.route.${l.route}`), l.frequency, l.duration_days ? t('rx.days', { n: l.duration_days }) : '', l.quantity ? t('rx.qty', { n: l.quantity }) : ''].filter(Boolean).join(' · ');

// Tablo jounen an sou papye a: pasyan an wè kilè pou l pran l, menm si l pa li byen
const dayBoxes = (l) => { const at = readTimes(l.frequency); return at.length ? html`<div class="sh-day">${TIMES.map((k) => html`<div class="${at.includes(k) ? 'on' : ''}">${icon({ morning: 'sun', noon: 'sun', evening: 'moon', bedtime: 'moon' }[k])}<b>${t(`rx.time.${k}`)}</b><span>${at.includes(k) ? doseText(l) : ''}</span></div>`)}</div>` : ''; };
// Tèks pou telefòn pasyan an
function rxMessage(s, r) {
  const lines = r.lines.map((l, i) => [`${i + 1}. *${l.drug}*`, lineText(l).split(' · ').join(', '), l.instructions].filter(Boolean).join('\n'));
  return [s.account?.establishment.name || 'BN Santé', `${t('rx.no', { n: r.rx_no })}, ${day(r.at)}`, [signerName(s, r.prescriber), signerName(s, r.prescriber) && signerRole(s, r.prescriber)].filter(Boolean).join(', '), '', lines.join('\n\n'), '', ...(r.code ? [`${t('rxc.code')}: *${showCode(r.code)}*`] : []), t('sheet.rxNote')].filter((x, i) => x || i > 2).join('\n');
}

// Bann wouj anlè vizit la ak dosye a: alèji yo dwe toujou vizib
export function allergyBanner(c) {
  if (!c.meds) return '';
  const list = active(c);
  return list.length
    ? html`<p class="notice danger allergy-banner" role="note">${icon('alert')} <b>${t('rx.allergies')}:</b> ${list.map((a) => a.substance + (a.severity === 'severe' ? ` (${t('rx.sev.severe')})` : '')).join(', ')}</p>`
    : html`<p class="notice allergy-none">${t('rx.noKnownAllergy')}</p>`;
}

export function allergySection(s, c, patientId) {
  if (!c.meds) return html`<section class="card panel"><h2 class="h2">${t('rx.allergies')}</h2>${skeleton(1)}</section>`;
  const all = c.meds.allergies, write = canClinic(s, 'clinical.write');
  return html`<section class="card panel"><h2 class="h2">${icon('alert')} ${t('rx.allergies')}</h2>
    ${all.length ? html`<ul class="plain allergy-list">${all.map((a) => html`<li class="${a.is_active ? '' : 'removed'}"><b>${a.substance}</b>
      <span class="tag ${a.severity === 'severe' ? 'out' : a.severity === 'moderate' ? 'low' : ''}">${t(`rx.sev.${a.severity}`)}</span>
      ${a.reaction ? html`<span class="meta"> · ${a.reaction}</span>` : ''}
      ${a.is_active ? (write ? html`<details><summary class="link">${t('rx.removeAllergy')}</summary><form class="withbtn" data-form="cl:allergyRemove"><input type="hidden" name="id" value="${a.id}">
        <label class="field grow">${t('rx.removeReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('rx.remove')}</button></form></details>` : '')
        : html`<span class="meta block">${t('rx.removed')}: ${a.removed_reason}</span>`}</li>`)}</ul>`
      : html`<p class="meta">${t('rx.noKnownAllergy')}</p>`}
    ${write ? html`<details class="sheet"><summary><b>${t('rx.addAllergy')}</b></summary><form class="stack" data-form="cl:allergy"><input type="hidden" name="patient" value="${patientId}">
      <div class="two"><label class="field">${t('rx.substance')}<input name="substance" required minlength="2" maxlength="120" placeholder="${t('rx.substanceHint')}"></label>
        <label class="field">${t('rx.severity')}<select name="severity">${['unknown', 'mild', 'moderate', 'severe'].map((k) => html`<option value="${k}">${t(`rx.sev.${k}`)}</option>`)}</select></label></div>
      <label class="field">${t('rx.reaction')}<input name="reaction" maxlength="200" placeholder="${t('rx.reactionHint')}"></label>
      <button class="btn">${t('rx.saveAllergy')}</button></form></details>` : ''}</section>`;
}

const outside = (r) => r.status === 'active' && r.lines.every((l) => l.given);
const rxStatus = (raw) => { const r = outside(raw) ? { status: 'dispensed' } : raw; return html`<span class="tag ${r.status === 'active' ? 'low' : r.status === 'dispensed' ? 'ok' : ''}">${t(`rx.st.${r.status}`)}</span>`; };
function rxCard(s, r) {
  const c = s.clinic, p = c.file?.patient?.id === r.patient_id ? c.file.patient : c.visit?.patient;
  return html`<article class="rx ${r.status}"><p class="row-top"><b class="grow">${t('rx.no', { n: r.rx_no })}</b>${rxStatus(r)}</p>
    <ol class="rx-lines">${r.lines.map((l) => html`<li><b>${l.drug}</b>${l.high_alert ? html` <span class="tag out">${t('rx.highAlert')}</span>` : ''}
      <span class="block">${lineText(l)}</span>${l.instructions ? html`<span class="meta block">${l.instructions}</span>` : ''}${l.given ? html`<span class="tag ok">${t('rxc.givenBy', { n: l.given.by, d: day(l.given.at) })}</span>` : ''}</li>`)}</ol>
    ${r.code && r.status === 'active' && !outside(r) ? html`<p class="meta">${t('rxc.code')}: <b class="rxc-code">${showCode(r.code)}</b></p>` : ''}<p class="meta">${day(r.at)} · ${r.prescriber || ''}${r.allergy_override ? html` · <b>${t('rx.overrideWas')}</b> ${r.allergy_override}` : ''}${r.cancel_reason ? html` · ${r.cancel_reason}` : ''}</p>
    <div class="actions"><button type="button" class="btn ghost" data-cl="printRx" data-value="${r.id}">${icon('receipt')} ${t('rx.print')}</button>
      ${r.status !== 'cancelled' && p ? html`<a class="btn ghost" target="_blank" rel="noopener noreferrer" href="https://wa.me/${waNumber(p.phone) || ''}?text=${encodeURIComponent(rxMessage(s, r))}">${icon('send')} ${t('rx.send')}</a>` : ''}
      ${r.status === 'active' && canClinic(s, 'clinical.write') ? html`<details><summary class="link">${t('rx.cancel')}</summary><form class="withbtn" data-form="cl:rxCancel"><input type="hidden" name="id" value="${r.id}">
        <label class="field grow">${t('rx.cancelReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('rx.cancel')}</button></form></details>` : ''}</div></article>`;
}

export function rxLineFields(s, c, i) {
  const opts = (list, key, pick) => list.map((k) => html`<option value="${k}" ${raw(k === pick ? 'selected' : '')}>${t(`${key}.${k}`)}</option>`).join('');
  return html`<fieldset class="rx-line"><legend>${t('rx.drugN', { n: i + 1 })}</legend>
    <label class="field">${t('rx.drug')}<input name="drug_${i}" required minlength="2" maxlength="160" list="rx-drugs" autocomplete="off" data-rxdrug></label>
    <div class="pair"><label class="field">${t('rx.dose')}<input name="dose_${i}" type="number" inputmode="decimal" step="any" min="0.001" max="100000" required></label>
      <label class="field">${t('rx.unit')}<select name="unit_${i}">${raw(opts(DOSE_UNITS, 'rx.unit', 'mg'))}</select></label></div>
    <label class="field">${t('rx.routeL')}<select name="route_${i}">${raw(opts(ROUTES, 'rx.route', 'po'))}</select></label>
    <fieldset class="rx-times"><legend>${t('rx.times')}</legend>${TIMES.map((k) => html`<label class="check"><input type="checkbox" name="time_${k}_${i}" value="1"> ${t(`rx.time.${k}`)}</label>`)}</fieldset>
    <label class="field">${t('rx.frequency')}<input name="freq_${i}" maxlength="60" placeholder="${t('rx.frequencyHint')}"></label>
    <div class="pair"><label class="field">${t('rx.duration')}<input name="days_${i}" type="number" inputmode="numeric" min="1" max="365"></label>
      <label class="field">${t('rx.quantity')}<input name="qty_${i}" type="number" inputmode="decimal" step="any" min="0.01" max="100000"></label></div>
    <label class="field">${t('rx.instructions')}<input name="note_${i}" maxlength="300" placeholder="${t('rx.instructionsHint')}"></label></fieldset>`;
}

// Preskripsyon pou yon vizit: lis + fòm (doktè/enfimyè)
export function rxSection(s, c, v) {
  if (!c.meds) return html`<section class="card panel"><h2 class="h2">${t('rx.title')}</h2>${skeleton(1)}</section>`;
  const mine = c.meds.prescriptions.filter((r) => r.visit_id === v.id);
  const n = c.rxLines || 1, conflict = c.rxConflict;
  const products = (s.products || []).filter((p) => p.status !== 'archived');
  return html`<section class="card panel"><h2 class="h2">${icon('rx')} ${t('rx.title')}</h2>
    ${mine.length ? mine.map((r) => rxCard(s, r)) : html`<p class="meta">${t('rx.none')}</p>`}
    ${canClinic(s, 'clinical.write') && v.status !== 'cancelled' ? html`<details class="sheet" ${raw(conflict || c.rxOpen ? 'open' : '')}><summary><b>${t('rx.new')}</b></summary>
      <form class="stack" data-form="cl:rx"><input type="hidden" name="visit" value="${v.id}">
        ${products.length ? html`<datalist id="rx-drugs">${products.map((p) => html`<option value="${p.name}">`)}</datalist>` : ''}
        ${Array.from({ length: n }, (_, i) => rxLineFields(s, c, i))}
        <div class="actions"><button type="button" class="btn ghost" data-cl="rxMore" ${raw(n >= 20 ? 'disabled' : '')}>${t('rx.addLine')}</button>
          ${n > 1 ? html`<button type="button" class="btn ghost" data-cl="rxLess">${t('rx.removeLine')}</button>` : ''}</div>
        ${conflict ? html`<div class="notice danger" role="alert"><b>${t('rx.conflictTitle')}</b><ul class="plain">${conflict.map((h) => html`<li>${h.drug}: ${h.allergies.join(', ')}</li>`)}</ul>
          <p>${t('rx.conflictHelp')}</p><label class="field">${t('rx.overrideReason')}<input name="override" minlength="3" maxlength="300" required></label></div>` : ''}
        <p class="meta">${t('rx.help')} ${t('rx.sendHelp')}</p><button class="btn block">${t('rx.save')}</button></form></details>` : ''}</section>`;
}

// Fèy òdonans pou enprime (A4/A5). Li parèt sèlman nan enpresyon an.
export const rxPaper = (s, p, r, allergies) => {
  return sheet(s, { title: t('rx.paper'), no: r.rx_no, date: r.at, signer: r.prescriber, note: t('sheet.rxNote'),
    fields: patientFields(p, [[t('rx.allergies'), allergies.length ? html`<b class="sh-alert">${allergies.join(', ')}</b>` : t('rx.noKnownAllergy')]]),
    body: html`<p class="sh-rx" aria-hidden="true">Rx</p><ol class="sh-meds">${r.lines.map((l) => html`<li><b>${l.drug}</b><span>${lineText(l).split(' · ').join(', ')}</span>${l.instructions ? html`<em>${l.instructions}</em>` : ''}${dayBoxes(l)}</li>`)}</ol>${r.code ? codeOnPaper(r.code) : ''}` });
};
export function rxPrint(s, c) {
  const r = c.meds?.prescriptions.find((x) => x.id === c.printRx);
  if (!r) return '';
  const p = c.file?.patient?.id === r.patient_id ? c.file.patient : c.visit?.patient;
  if (!p) return '';
  return rxPaper(s, p, r, active(c).map((a) => a.substance));
}

// Yon liy òdonans devan stock famasi entèn lan: konbyen ki mande, konbyen ki ka soti kounye a
export function rxNeed(s, l) {
  const p = l.product_id && s.inv.data?.products.find((x) => x.id === l.product_id && x.status === 'active');
  const ask = Math.max(1, Math.ceil(Number(l.quantity) || 1)), have = p ? usableQty(p, s.inv.data.today) : 0;
  const priced = p && p.units.some((u) => u.price_minor !== null && u.price_minor !== undefined);
  return { p, ask, have, take: priced ? Math.min(ask, have) : 0, priced };
}
const inStock = (s, l) => { if (!s.inv.data) return ''; const n = rxNeed(s, l);
  return !n.p ? html`<span class="tag">${t('rx.notOurs')}</span>` : html`<span class="tag ${n.have >= n.ask ? 'ok' : n.have ? 'low' : 'out'}">${n.have ? t('rx.haveStock', { n: n.have, u: n.p.base_unit }) : t('stock.out')}</span>${n.priced ? '' : html` <span class="tag low">${t('v360.unpriced')}</span>`}`; };
/** Mèt klinik la poko ouvri famasi entèn nan pou tèt li: li ka fè l isit la. */
export const canOpenPharmacy = (s) => s.account?.establishment.kind === 'clinic' && !canClinic(s, 'rx.dispense') && canClinic(s, 'members.manage');
export const openPharmacyCard = (s) => html`<section class="card panel gd-card"><div class="gd-next"><span class="tile-ico">${icon('rx')}</span><p class="grow"><b class="block">${t('menu.inside')}</b><span class="meta">${t('inside.openHelp')}</span></p></div>
  <button type="button" class="btn" data-cl="openPharmacy" ${raw(s.online && !s.account.offline ? '' : 'disabled')}>${t('inside.open')}</button></section>`;
// Famasyen: preskripsyon pou bay
export function rxScreen(s) {
  const c = s.clinic, q = c.rxq?.filter((r) => !outside(r));
  if (canOpenPharmacy(s)) return html`${appbar(s, t('rx.queue'), s.account.establishment.name, '#/more')}<div class="content narrow">${openPharmacyCard(s)}</div>`;
  if (!canClinic(s, 'rx.dispense')) return html`${appbar(s, t('rx.queue'), '')}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  return html`${appbar(s, t('rx.queue'), s.account?.establishment.name || t('demo.badge'), '#/more')}<div class="content narrow">${statusline(s)}
    ${c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : ''}<p class="meta">${t('rx.queueHelp')}</p>
    ${!q ? skeleton(2) : q.length ? html`<ul class="list one">${q.map((r) => html`<li class="card panel"><p class="row-top"><span class="grow">${who(r.patient)}
      <span class="meta block">${r.patient.record_no} · ${t('rx.no', { n: r.rx_no })} · ${day(r.at)} · ${r.prescriber || ''}</span></span></p>
      ${r.allergies.length ? html`<p class="notice danger">${icon('alert')} <b>${t('rx.allergies')}:</b> ${r.allergies.join(', ')}</p>` : ''}
      <ol class="rx-lines">${r.lines.map((l) => html`<li><b>${l.drug}</b>${l.high_alert ? html` <span class="tag out">${t('rx.highAlert')}</span>` : ''}${l.given ? html` <span class="tag ok">${t('rxc.givenBy', { n: l.given.by, d: day(l.given.at) })}</span>` : ''}<span class="block">${lineText(l)}</span>${l.instructions ? html`<span class="meta block">${l.instructions}</span>` : ''}${inStock(s, l)}</li>`)}</ol>
      <div class="actions"><button type="button" class="btn ghost" data-cl="dispense" data-value="${r.id}">${t('rx.dispensed')}</button>${r.lines.some((l) => rxNeed(s, l).take > 0) ? html`<button type="button" class="btn" data-cl="rxToCart" data-value="${r.id}">${icon('cart')} ${t('rx.toCart')}</button>` : ''}</div></li>`)}</ul>`
      : html`<p class="card empty">${t('rx.queueEmpty')}</p>`}</div>`;
}
