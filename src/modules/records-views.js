// BN Klinik S6c: referans (fiche de référence / contre-référence), vizit swivi ak dokiman medikal (0023_clinic_referrals_docs.sql).
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { icon } from '../design/icons.js';
import { skeleton, formatDate } from './ui.js';
import { canClinic } from './clinic-views.js';

const day = (iso) => formatDate(new Date(iso).toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10));
const who = (p) => html`<b>${p.last_name.toUpperCase()} ${p.first_name}</b>`;
const URGENCY = { routine: '', urgent: 'low', emergency: 'out' };
const urgencyTag = (r) => html`<span class="tag ${URGENCY[r.urgency]}">${t(`ref.urg.${r.urgency}`)}</span>`;
const statusTag = (r) => html`<span class="tag ${r.status === 'completed' ? 'ok' : r.status === 'open' ? 'low' : ''}">${t(`ref.st.${r.status}`)}</span>`;
export const MAX_DOC = 10 * 1024 * 1024;
export const DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

function refCard(s, r) {
  return html`<article class="rx ref ${r.status}"><p class="row-top"><b class="grow">${t('ref.no', { n: r.ref_no })}</b>${urgencyTag(r)}${statusTag(r)}</p>
    <p><b>${r.to_facility}</b>${r.to_service ? html` · ${r.to_service}` : ''}</p>
    <p>${t('ref.reason')}: ${r.reason}</p>
    ${r.summary ? html`<p class="meta pre">${r.summary}</p>` : ''}
    ${r.outcome ? html`<p class="notice ${r.status === 'completed' ? '' : 'muted'}"><b>${t(r.status === 'completed' ? 'ref.feedback' : 'ref.cancelled')}:</b> ${r.outcome}</p>` : ''}
    <p class="meta">${day(r.at)} · ${r.by || ''}</p>
    <div class="actions"><button type="button" class="btn ghost" data-cl="printRef" data-value="${r.id}">${icon('receipt')} ${t('ref.print')}</button>
      ${r.status === 'open' && canClinic(s, 'clinical.write') ? html`<details><summary class="link">${t('ref.close')}</summary><form class="stack" data-form="cl:refClose"><input type="hidden" name="id" value="${r.id}">
        <label class="field">${t('ref.closeAs')}<select name="status"><option value="completed">${t('ref.st.completed')}</option><option value="cancelled">${t('ref.st.cancelled')}</option></select></label>
        <label class="field">${t('ref.outcome')}<textarea name="outcome" rows="2" required minlength="3" maxlength="1000" placeholder="${t('ref.outcomeHint')}"></textarea></label>
        <button class="btn ghost">${t('ref.closeSave')}</button></form></details>` : ''}</div></article>`;
}

// Ekran vizit la: referans + vizit swivi
export function referralSection(s, c, v) {
  if (!c.records) return html`<section class="card panel"><h2 class="h2">${t('ref.title')}</h2>${skeleton(1)}</section>`;
  const mine = c.records.referrals.filter((r) => r.visit_id === v.id);
  const write = canClinic(s, 'clinical.write') && v.status !== 'cancelled';
  return html`<section class="card panel"><h2 class="h2">${icon('send')} ${t('ref.title')}</h2>
    ${mine.length ? mine.map((r) => refCard(s, r)) : html`<p class="meta">${t('ref.none')}</p>`}
    ${write ? html`<details class="sheet"><summary><b>${t('ref.new')}</b></summary><form class="stack" data-form="cl:ref"><input type="hidden" name="visit" value="${v.id}">
      <div class="two"><label class="field">${t('ref.facility')}<input name="to_facility" required minlength="2" maxlength="160" placeholder="${t('ref.facilityHint')}"></label>
        <label class="field">${t('ref.service')}<input name="to_service" maxlength="120" placeholder="${t('ref.serviceHint')}"></label></div>
      <label class="field">${t('ref.urgency')}<select name="urgency">${['routine', 'urgent', 'emergency'].map((k) => html`<option value="${k}">${t(`ref.urg.${k}`)}</option>`)}</select></label>
      <label class="field">${t('ref.reason')}<input name="reason" required minlength="3" maxlength="500" placeholder="${t('ref.reasonHint')}"></label>
      <label class="field">${t('ref.summary')}<textarea name="summary" rows="4" maxlength="2000" placeholder="${t('ref.summaryHint')}"></textarea></label>
      <p class="meta">${t('ref.help')}</p><button class="btn block">${t('ref.save')}</button></form></details>` : ''}
    ${canClinic(s, 'queue.manage') ? html`<a class="btn ghost block follow" href="#/appointments/new/${v.patient.id}">${icon('calendar')} ${t('ref.followUp')}</a>` : ''}</section>`;
}

// Dosye pasyan an: referans yo + dokiman yo
export function recordsSection(s, c, patientId) {
  if (!c.records) return html`<section class="card panel"><h2 class="h2">${t('doc.title')}</h2>${skeleton(1)}</section>`;
  const { referrals, documents } = c.records, write = canClinic(s, 'clinical.write');
  return html`${referrals.length ? html`<section class="card panel"><h2 class="h2">${icon('send')} ${t('ref.title')}</h2>${referrals.map((r) => refCard(s, r))}</section>` : ''}
    <section class="card panel"><h2 class="h2">${icon('records')} ${t('doc.title')}</h2>
    ${documents.length ? html`<ul class="plain doc-list">${documents.map((d) => html`<li class="${d.is_active ? '' : 'removed'}">
      <span class="grow"><b>${d.title}</b><span class="meta block">${t(`doc.kind.${d.kind}`)} · ${d.mime === 'application/pdf' ? 'PDF' : t('doc.photo')} · ${kb(d.size)} · ${day(d.at)}</span>
        ${d.is_active ? '' : html`<span class="meta block">${t('doc.removed')}: ${d.removed_reason}</span>`}</span>
      ${d.is_active ? html`<span class="actions"><button type="button" class="btn ghost" data-cl="openDoc" data-value="${d.id}">${icon('eye')} ${t('doc.open')}</button>
        ${write ? html`<details><summary class="link">${t('doc.remove')}</summary><form class="withbtn" data-form="cl:docRemove"><input type="hidden" name="id" value="${d.id}">
          <label class="field grow">${t('doc.removeReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('doc.remove')}</button></form></details>` : ''}</span>` : ''}</li>`)}</ul>`
      : html`<p class="meta">${t('doc.none')}</p>`}
    ${write ? html`<details class="sheet"><summary><b>${t('doc.add')}</b></summary><form class="stack" data-form="cl:doc"><input type="hidden" name="patient" value="${patientId}">
      <label class="field">${t('doc.file')}<input name="file" type="file" required accept="${DOC_TYPES.join(',')}"></label>
      <div class="two"><label class="field">${t('doc.name')}<input name="title" required minlength="2" maxlength="120" placeholder="${t('doc.nameHint')}"></label>
        <label class="field">${t('doc.kind')}<select name="kind">${['lab_report', 'imaging', 'letter', 'consent', 'other'].map((k) => html`<option value="${k}">${t(`doc.kind.${k}`)}</option>`)}</select></label></div>
      <p class="meta">${t('doc.help')}</p><button class="btn block">${t('doc.save')}</button></form></details>` : ''}</section>`;
}

// Fiche de référence pou enprime: menm izolasyon enpresyon ak òdonans lan (#rxprint)
export function refPrint(s, c) {
  const r = c.records?.referrals.find((x) => x.id === c.printRef);
  if (!r) return '';
  const p = c.file?.patient?.id === r.patient_id ? c.file.patient : c.visit?.patient;
  if (!p) return '';
  const allergies = (c.meds?.allergies || []).filter((a) => a.is_active).map((a) => a.substance);
  const meds = (c.meds?.prescriptions || []).filter((x) => x.visit_id === r.visit_id && x.status !== 'cancelled').flatMap((x) => x.lines.map((l) => `${l.drug} (${l.frequency})`));
  return html`<div id="rxprint" class="refprint" aria-hidden="true"><header><b>${s.account?.establishment.name || 'BN Santé'}</b><span>${t('ref.paper')}</span></header>
    <p>${t('rx.patient')}: ${who(p)} · ${p.record_no}${p.birth_date ? ` · ${formatDate(p.birth_date)}` : ''}${p.sex ? ` · ${t(`clinic.sex.${p.sex}`)}` : ''}</p>
    <p>${t('rx.date')}: ${day(r.at)} · ${t('ref.no', { n: r.ref_no })} · <b>${t(`ref.urg.${r.urgency}`)}</b></p>
    <p>${t('ref.to')}: <b>${r.to_facility}</b>${r.to_service ? ` · ${r.to_service}` : ''}</p>
    <p><b>${t('ref.reason')}:</b> ${r.reason}</p>
    ${r.summary ? html`<p><b>${t('ref.summary')}:</b></p><p class="pre">${r.summary}</p>` : ''}
    <p><b>${t('rx.allergies')}:</b> ${allergies.length ? allergies.join(', ') : t('rx.noKnownAllergy')}</p>
    ${meds.length ? html`<p><b>${t('ref.given')}:</b> ${meds.join(', ')}</p>` : ''}
    <footer><p>${t('ref.from')}: ${r.by || ''}</p><p class="sign">${t('rx.signature')}</p>
      <div class="counter"><b>${t('ref.counter')}</b><p>${t('ref.counterHelp')}</p></div></footer></div>`;
}
