// BN Klinik S6b: laboratwa (0022_clinic_lab.sql). Sèvè a kalkile drapo yo epi verifye dwa yo; isit nou montre yo klè.
import { guideCard } from './guide.js';
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { expiryAlerts, statusOf } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { appbar, art3d, statusline, skeleton, formatDate } from './ui.js';
import { sheet, patientFields } from './sheet.js';
import { sampleFace } from './labels.js';
import { canClinic } from './clinic-views.js';

const when = (iso) => {
  const d = new Date(iso);
  return `${formatDate(d.toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10))} ${d.toLocaleTimeString('fr-HT', { timeZone: 'America/Port-au-Prince', hour: '2-digit', minute: '2-digit' })}`;
};
const num = (x) => String(x).replace('.', ',');
const FLAG_CLASS = { normal: 'ok', low: 'low', high: 'low', abnormal: 'low', critical_low: 'out crit', critical_high: 'out crit' };
export const flagTag = (f) => (FLAG_CLASS[f] ? html`<span class="tag ${FLAG_CLASS[f]}">${t(`lab.flag.${f}`)}</span>` : '');
const value = (i) => (i.result.value_num != null ? `${num(i.result.value_num)}${i.unit ? ` ${i.unit}` : ''}` : i.result.value_text);
function refText(i) {
  if (i.kind === 'text') return i.normal_text ? t('lab.expected', { v: i.normal_text }) : '';
  const u = i.unit ? ` ${i.unit}` : '';
  if (i.ref_low != null && i.ref_high != null) return `${num(i.ref_low)} - ${num(i.ref_high)}${u}`;
  if (i.ref_high != null) return `< ${num(i.ref_high)}${u}`;
  if (i.ref_low != null) return `> ${num(i.ref_low)}${u}`;
  return i.unit || '';
}
const critical = (o) => o.items.some((i) => /^critical/.test(i.result?.flag || ''));
const statusTag = (o) => html`<span class="tag ${o.status === 'done' ? 'ok' : o.status === 'cancelled' ? '' : 'low'}">${t(`lab.st.${o.status}`)}</span>`;
const who = (p) => html`<b>${p.last_name.toUpperCase()} ${p.first_name}</b>`;

function resultRows(o) {
  return html`<ul class="plain lab-items">${o.items.map((i) => html`<li class="${/^critical/.test(i.result?.flag || '') ? 'is-crit' : ''}">
    <span class="grow"><b>${i.name}</b><span class="meta block">${refText(i)}</span></span>
    ${i.result ? html`<span class="lab-val"><b>${value(i)}</b> ${flagTag(i.result.flag)}${i.result.corrected ? html`<span class="meta block">${t('lab.corrected')}: ${i.result.reason}</span>` : ''}</span>`
      : html`<span class="meta">${t('lab.pending')}</span>`}</li>`)}</ul>`;
}

function orderCard(s, o, cancel) {
  const open = ['ordered', 'in_progress'].includes(o.status) && !o.items.some((i) => i.result);
  return html`<article class="lab-order ${o.status} ${critical(o) ? 'has-crit' : ''}"><p class="row-top"><b class="grow">${o.order_no}</b>
    ${o.urgent ? html`<span class="tag out">${t('lab.urgent')}</span>` : ''}${statusTag(o)}</p>
    ${critical(o) ? html`<p class="notice danger" role="alert">${icon('alert')} ${t('lab.criticalHelp')}</p>` : ''}
    ${resultRows(o)}
    <p class="meta">${when(o.at)} · ${o.prescriber_name ? `${t('lab.prescriber')}: ${o.prescriber_name}` : o.by || ''}${o.note ? html` · ${o.note}` : ''}${o.cancel_reason ? html` · ${o.cancel_reason}` : ''}</p>
    ${o.items.some((i) => i.result) ? html`<button type="button" class="btn ghost" data-cl="printLab" data-value="${o.id}">${icon('receipt')} ${t('lab.printReport')}</button>` : ''}
    ${cancel && open && canClinic(s, 'clinical.write') ? html`<details><summary class="link">${t('lab.cancel')}</summary><form class="withbtn" data-form="cl:labCancel"><input type="hidden" name="id" value="${o.id}">
      <label class="field grow">${t('lab.cancelReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('lab.cancel')}</button></form></details>` : ''}</article>`;
}

// Ekran vizit la: demann + rezilta (doktè/enfimyè)
export function labSection(s, c, v) {
  if (!c.labs) return html`<section class="card panel"><h2 class="h2">${t('lab.title')}</h2>${skeleton(1)}</section>`;
  const mine = c.labs.filter((o) => o.visit_id === v.id);
  const tests = (c.labCat || []).filter((x) => x.is_active);
  const write = canClinic(s, 'clinical.write') && v.status !== 'cancelled';
  return html`<section class="card panel"><h2 class="h2">${icon('flask')} ${t('lab.title')}</h2>
    ${mine.length ? mine.map((o) => orderCard(s, o, true)) : html`<p class="meta">${t('lab.none')}</p>`}
    ${write ? html`<details class="sheet"><summary><b>${t('lab.new')}</b></summary>
      ${!c.labCat ? skeleton(1) : tests.length ? html`<form class="stack" data-form="cl:labOrder"><input type="hidden" name="visit" value="${v.id}">
        <fieldset class="lab-pick"><legend>${t('lab.pick')}</legend>${tests.length > 6 ? html`<input class="lab-find" type="search" data-filter aria-label="${t('lab.search')}" placeholder="${t('lab.search')}" enterkeyhint="search">` : ''}${tests.map((x) => html`<label class="check"><input type="checkbox" name="test" value="${x.id}"> ${x.name}</label>`)}</fieldset>
        <label class="check"><input type="checkbox" name="urgent" value="1"> ${t('lab.urgentAsk')}</label>
        <label class="field">${t('lab.note')}<input name="note" maxlength="300" placeholder="${t('lab.noteHint')}"></label>
        <button class="btn block">${t('lab.send')}</button></form>`
        : html`<p class="meta">${t('lab.catalogEmpty')}</p>`}</details>` : ''}</section>`;
}

// Dosye pasyan an: tout rezilta lab yo
export function labHistory(s, c) {
  if (!c.labs) return html`<section class="card panel"><h2 class="h2">${t('lab.title')}</h2>${skeleton(1)}</section>`;
  return html`<section class="card panel"><h2 class="h2">${icon('flask')} ${t('lab.title')}</h2>
    ${c.labs.length ? c.labs.map((o) => orderCard(s, o, false)) : html`<p class="meta">${t('lab.none')}</p>`}</section>`;
}

function itemForm(i) {
  const text = i.kind === 'text';
  return html`<form class="lab-entry ${/^critical/.test(i.result?.flag || '') ? 'is-crit' : ''}" data-form="cl:labResult"><input type="hidden" name="item" value="${i.id}">
    <p class="row-top"><span class="grow"><b>${i.name}</b><span class="meta block">${refText(i)}</span></span>
      ${i.result ? html`<span class="lab-val"><b>${value(i)}</b> ${flagTag(i.result.flag)}</span>` : ''}</p>
    <div class="withbtn"><label class="field grow">${i.result ? t('lab.newValue') : t('lab.value')}<input name="value" required maxlength="200" autocomplete="off"
      ${raw(text ? '' : 'inputmode="decimal"')} placeholder="${text ? '' : i.unit || ''}"></label><button class="btn ${i.result ? 'ghost' : ''}">${i.result ? t('lab.correct') : t('lab.save')}</button></div>
    ${i.result ? html`<label class="field">${t('lab.correctReason')}<input name="reason" required minlength="3" maxlength="300"></label>` : ''}</form>`;
}

function worklist(s, c) {
  const q = c.labList;
  if (!q) return skeleton(2);
  if (!q.length) return html`<p class="card empty art">${art3d('laboratwa')}${t(c.labTab === 'done' ? 'lab.doneEmpty' : 'lab.todoEmpty')}</p>`;
  const one = q.find((o) => o.id === c.labFocus);
  return html`${one ? html`<p class="notice" role="status">${t('lab.sampleFound', { no: one.order_no })} <button type="button" class="link" data-cl="labAll">${t('lab.showAll')}</button></p>` : ''}<ul class="list one">${(one ? [one] : q).map((o) => html`<li class="card panel lab-work ${critical(o) ? 'has-crit' : ''}">
    <p class="row-top"><span class="grow">${who(o.patient)}<span class="meta block">${o.patient.record_no}${o.patient.sex ? ` · ${t(`clinic.sex.${o.patient.sex}`)}` : ''} · ${o.order_no} · ${when(o.at)}</span></span>
      ${o.urgent ? html`<span class="tag out">${t('lab.urgent')}</span>` : ''}${statusTag(o)}</p>
    ${o.prescriber_name ? html`<p class="meta">${t('lab.prescriber')}: ${o.prescriber_name}</p>` : ''}
    ${o.note ? html`<p class="notice">${o.note}</p>` : ''}
    ${critical(o) ? html`<p class="notice danger" role="alert">${icon('alert')} ${t('lab.criticalCall')}</p>` : ''}
    ${o.items.map(itemForm)}<div class="actions">${o.items.some((i) => i.result) ? html`<button type="button" class="btn ghost" data-cl="printLab" data-value="${o.id}">${icon('receipt')} ${t('lab.printReport')}</button>` : ''}</div>
    <details><summary class="link">${t('lab.label')}</summary><form class="stack" data-form="cl:labLabel"><input type="hidden" name="id" value="${o.id}">
      <div class="lab-label"><label class="field">${t('lab.labelCopies')}<input name="copies" type="number" inputmode="numeric" min="1" max="20" step="1" required value="1"></label>
      <label class="field">${t('lbl.format')}<select name="format"><option value="roll">${t('lbl.roll')}</option><option value="letter" ${raw(c.printSample?.format === 'letter' ? 'selected' : '')}>${t('lbl.letter')}</option></select></label></div>
      <p class="meta">${t('lab.labelHelp')}</p><button class="btn">${t('lbl.print')}</button></form></details></li>`)}</ul>`;
}

function testForm(x) {
  const v = (k) => x?.[k] ?? '';
  const n = (k, label) => html`<label class="field">${t(label)}<input name="${k}" inputmode="decimal" value="${v(k) === '' ? '' : num(v(k))}" maxlength="12"></label>`;
  return html`<form class="stack" data-form="cl:labTest">${x ? html`<input type="hidden" name="id" value="${x.id}"><input type="hidden" name="currency" value="${x.currency}">` : ''}
    <div class="two"><label class="field">${t('lab.testName')}<input name="name" required minlength="2" maxlength="120" value="${v('name')}"></label>
      <label class="field">${t('lab.kind')}<select name="kind">${['numeric', 'text'].map((k) => html`<option value="${k}" ${raw(k === (x?.kind || 'numeric') ? 'selected' : '')}>${t(`lab.kind.${k}`)}</option>`)}</select></label></div>
    <div class="pair"><label class="field">${t('lab.unit')}<input name="unit" maxlength="30" value="${v('unit')}"></label>
      <label class="field">${t('lab.price')}<input name="price" inputmode="decimal" value="${x ? num(x.price_minor / 100) : ''}" placeholder="0"></label></div>
    <p class="meta">${t('lab.rangeHelp')}</p>
    <div class="pair">${n('ref_low', 'lab.refLow')}${n('ref_high', 'lab.refHigh')}</div>
    <div class="pair">${n('ref_low_f', 'lab.refLowF')}${n('ref_high_f', 'lab.refHighF')}</div>
    <div class="pair">${n('crit_low', 'lab.critLow')}${n('crit_high', 'lab.critHigh')}</div>
    <label class="field">${t('lab.normalText')}<input name="normal_text" maxlength="60" value="${v('normal_text')}" placeholder="Négatif"></label>
    ${x ? html`<label class="check"><input type="checkbox" name="is_active" value="1" ${raw(x.is_active ? 'checked' : '')}> ${t('lab.active')}</label>` : ''}
    <button class="btn">${t('lab.saveTest')}</button></form>`;
}

function catalog(s, c) {
  const list = c.labCat;
  if (!list) return skeleton(2);
  return html`<section class="card panel"><h2 class="h2">${t('lab.catalog')}</h2><p class="meta">${t('lab.catalogHelp')}</p>
    <button type="button" class="btn ghost" data-cl="labSeed">${t('lab.seed')}</button>
    ${list.length ? html`<ul class="plain lab-cat">${list.map((x) => html`<li class="${x.is_active ? '' : 'removed'}"><details><summary><b>${x.name}</b>
      <span class="meta"> · ${refText(x) || t(`lab.kind.${x.kind}`)}${x.price_minor ? ` · ${num(x.price_minor / 100)} ${x.currency}` : ''}${x.is_active ? '' : ` · ${t('lab.inactive')}`}</span></summary>
      ${testForm(x)}</details></li>`)}</ul>` : html`<p class="meta">${t('lab.catalogEmptyAdmin')}</p>`}
    <details class="sheet"><summary><b>${t('lab.addTest')}</b></summary>${testForm(null)}</details></section>`;
}

// Paj laboratwa: teknisyen (lis travay) ak responsab (katalòg)
// Reyaktif ki prèt pou fini oswa ekspire (menm règ ak paj Stock la)
function stockAlert(s) {
  const inv = s.inv?.data, list = (inv?.products || []).filter((p) => p.status === 'active' && p.category === 'reagent');
  const soon = new Set(expiryAlerts(list, inv?.today).map((a) => a.product.id)), n = list.filter((p) => soon.has(p.id) || statusOf(p, inv.today) !== 'ok').length;
  return n ? html`<p class="notice">${t('lab.stockAlert', { n })} <a class="link" href="#/stock" data-cat="reagent">${t('lab.stockSee')}</a></p>` : '';
}
export function labScreen(s) {
  const c = s.clinic, work = canClinic(s, 'lab.write'), manage = canClinic(s, 'lab.manage');
  if (!work && !manage) return html`${appbar(s, t('lab.screen'), '')}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  const tab = work ? c.labTab || 'todo' : 'catalog';
  const tabs = [...(work ? ['todo', 'done'] : []), ...(manage ? ['catalog'] : [])];
  return html`${appbar(s, t('lab.screen'), s.account?.establishment.name || t('demo.badge'), /^#\/lab/.test(location.hash) ? '#/more' : '')}<div class="content narrow">${statusline(s)}${/^#\/lab/.test(location.hash) ? '' : guideCard(s)}
    ${c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : ''}
    ${stockAlert(s)}
    ${tabs.length > 1 ? html`<div class="segment" role="group">${tabs.map((k) => html`<button type="button" aria-pressed="${String(k === tab)}" data-cl="labTab" data-value="${k}">${t(`lab.tab.${k}`)}</button>`)}</div>` : ''}
    ${tab === 'catalog' ? catalog(s, c) : html`<p class="meta">${t(tab === 'done' ? 'lab.doneHelp' : 'lab.todoHelp')}</p><button type="button" class="btn ghost block" data-cl="labScan">${icon('scan')} ${t('lab.scan')}</button>${worklist(s, c)}`}</div>${labPrint(s, c)}`;
}

// Lab endepandan: pasyan ki vini ak yon papye doktè (lab_walk_in)
export function labWalkIn(s, c, p) {
  if (!(canClinic(s, 'lab.order') || canClinic(s, 'lab.manage'))) return '';
  const tests = (c.labCat || []).filter((x) => x.is_active);
  return html`<section class="card panel"><h2 class="h2">${icon('flask')} ${t('lab.new')}</h2>
    ${!c.labCat ? skeleton(1) : tests.length ? html`<form class="stack" data-form="cl:labWalkIn"><input type="hidden" name="patient" value="${p.id}">
      <label class="field">${t('lab.prescriber')}<input name="prescriber" maxlength="120" placeholder="${t('lab.prescriberHint')}"></label>
      <fieldset class="lab-pick"><legend>${t('lab.pick')}</legend>${tests.length > 6 ? html`<input class="lab-find" type="search" data-filter aria-label="${t('lab.search')}" placeholder="${t('lab.search')}" enterkeyhint="search">` : ''}${tests.map((x) => html`<label class="check"><input type="checkbox" name="test" value="${x.id}"> ${x.name}${x.price_minor ? html` <span class="meta">${num(x.price_minor / 100)} ${x.currency}</span>` : ''}</label>`)}</fieldset>
      <label class="check"><input type="checkbox" name="urgent" value="1"> ${t('lab.urgentAsk')}</label>
      <label class="field">${t('lab.note')}<input name="note" maxlength="300" placeholder="${t('lab.noteHint')}"></label>
      <p class="meta">${t('lab.walkInHelp')}</p><button class="btn block">${t('lab.send')}</button></form>`
      : html`<p class="meta">${t('lab.catalogEmpty')}</p>`}</section>`;
}

// Rapò rezilta pou enprime (menm izolasyon enpresyon ak òdonans lan: #rxprint)
export function labPrint(s, c) {
  const sample = !c.printLab && c.printSample && c.labList?.find((x) => x.id === c.printSample.id);
  if (sample) return html`<div id="rxprint" class="lblprint ${c.printSample.format}" aria-hidden="true">${Array.from({ length: c.printSample.copies }, () => sampleFace(sample))}</div>`;
  const o = [...(c.labList || []), ...(c.labs || [])]   /* lis travay la pi fre */.find((x) => x.id === c.printLab);
  if (!o) return '';
  const p = o.patient || (c.file?.patient?.id === o.patient_id ? c.file.patient : c.visit?.patient);
  if (!p) return '';
  return sheet(s, { title: t('lab.report'), no: o.order_no, date: o.at, signLabel: t('lab.validatedBy').replace(/\s*:$/, ''),
    fields: patientFields(p, o.prescriber_name ? [[t('lab.prescriber'), o.prescriber_name]] : []),
    body: html`<table><thead><tr><th>${t('lab.test')}</th><th>${t('lab.value')}</th><th>${t('lab.reference')}</th><th>${t('sheet.flag')}</th></tr></thead>
      <tbody>${o.items.map((i) => html`<tr class="${/^critical/.test(i.result?.flag || '') ? 'crit' : ''}"><td>${i.name}</td><td><b>${i.result ? value(i) : t('lab.pending')}</b></td>
        <td>${refText(i)}</td><td>${i.result && i.result.flag !== 'normal' && i.result.flag !== 'none' ? t(`lab.flag.${i.result.flag}`) : ''}</td></tr>`)}</tbody></table>
      ${o.items.some((i) => i.result?.corrected) ? html`<p>${t('lab.correctedNote')}</p>` : ''}` });
}
