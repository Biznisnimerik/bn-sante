// Vizit klinik san entènèt (0038): yon sèl fòm, kenbe sou aparèy la, epi voye bay sèvè a lè rezo a tounen.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { allergyHits } from '../core/meds.js';
import { isClinicLike } from '../core/permissions.js';
import { icon } from '../design/icons.js';
import { scopeOf, queueVisit, listQueue, reopenOp, discardOp } from '../data/offline-sales.js';
import { patientFrom, vitalsFrom, rxLinesFrom } from './clinic-forms.js';
import { canClinic } from './clinic-views.js';
import { vitalsFields } from './care-views.js';
import { rxLineFields, rxPaper } from './meds-views.js';
import { appbar, statusline } from './ui.js';

const bad = (key) => Object.assign(new Error(key), { key });
const when = (iso) => new Date(iso).toLocaleString('fr-HT', { timeZone: 'America/Port-au-Prince', dateStyle: 'short', timeStyle: 'short' });
export const seesOffVisit = (s) => Boolean(s.account && isClinicLike(s.account.establishment.kind) && canClinic(s, 'clinical.write'));
const input = (name, label, attrs) => html`<label class="field">${label}<input name="${name}" ${raw(attrs)}></label>`;
const area = (name, label) => html`<label class="field">${label}<textarea name="${name}" rows="2" maxlength="2000"></textarea></label>`;
const parse = (x) => { try { return JSON.parse(x || '[]'); } catch { return []; } };

/** Fòm nan → chaj pou sèvè a. Voye yon erè si gen yon bagay ki manke. */
export function visitFrom(d, products, at) {
  const { id, ...patient } = patientFrom(d);
  const vitals = vitalsFrom(d);
  if (('bp_sys' in vitals) !== ('bp_dia' in vitals)) throw bad('care.bpBoth');
  const count = Object.keys(d).filter((k) => /^drug_\d+$/.test(k)).length;
  const lines = count ? rxLinesFrom(d, count, products) : [];
  const text = (k) => String(d[k] || '').trim();
  const note = Object.fromEntries(['subjective', 'objective', 'diagnosis', 'plan'].map((k) => [k, text(k)]));
  if (!lines.length && !Object.keys(vitals).length && !Object.values(note).some(Boolean)) throw bad('off.empty');
  const allergies = [...new Set(text('allergies').split(/[,;\n]/).map((x) => x.trim()).filter((x) => x.length > 1))];
  const override = text('override');
  if (override.length < 3 && lines.some((l) => allergyHits(allergies.map((substance) => ({ substance, is_active: true })), l.drug).length)) throw bad('off.allergy');
  return { at, record_no: text('record_no'), patient, allergies, reason: text('reason'), vitals, note, lines, override };
}

function item(s, o) {
  const p = o.payload.patient, twins = o.reason === 'inv.err.offline_duplicate' ? parse(o.details) : [], hits = o.reason === 'inv.err.allergy_conflict' ? parse(o.details) : [];
  return html`<li class="card panel stack"><p class="row-top"><b class="grow">${p.last_name.toUpperCase()} ${p.first_name}</b><span class="tag ${o.status === 'pending' ? 'low' : 'out'}">${t(o.status === 'pending' ? 'sync.waiting' : 'off.review')}</span></p>
    <p class="meta">${when(o.payload.at)}</p>
    ${o.payload.lines.length ? html`<button type="button" class="btn ghost" data-off="print" data-value="${o.seq}">${icon('receipt')} ${t('rx.print')}</button>` : ''}
    ${o.status === 'pending' ? '' : html`<p class="notice danger" role="status">${t(o.reason || 'error.generic')}</p>
      ${twins.length ? html`<ul class="plain">${twins.map((x) => html`<li><b>${x.record_no}</b> ${x.last_name} ${x.first_name}${x.birth_date ? `, ${x.birth_date}` : ''}</li>`)}</ul>` : ''}
      ${hits.length ? html`<ul class="plain">${hits.map((x) => html`<li>${x.drug}: ${x.allergies.join(', ')}</li>`)}</ul>` : ''}
      <form class="stack" data-form="off:fix"><input type="hidden" name="seq" value="${o.seq}">
        <label class="field">${t('off.recordNo')}<input name="record_no" maxlength="20" value="${o.payload.record_no || ''}"></label>
        <label class="check"><input type="checkbox" name="is_new" value="1"> ${t('off.isNew')}</label>
        ${hits.length ? html`<label class="field">${t('rx.overrideReason')}<input name="override" minlength="3" maxlength="300" required></label>` : ''}
        <button class="btn">${t('sync.retry')}</button></form>
      <details><summary>${t('sync.discard')}</summary><form class="stack" data-form="off:discard"><input type="hidden" name="seq" value="${o.seq}"><p class="meta">${t('off.discardHelp')}</p>
        <label class="field">${t('inv.f.reason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn danger">${t('sync.discardConfirm')}</button></form></details>`}</li>`;
}
export function offVisitScreen(s) {
  if (!seesOffVisit(s)) return html`${appbar(s, t('off.title'), '', '#/more')}<div class="content narrow"><p class="notice">${t('error.denied')}</p></div>`;
  const ops = s.off?.ops || [], pr = ops.find((o) => o.seq === s.off.print), products = (s.products || []).filter((p) => p.status !== 'archived');
  return html`${appbar(s, t('off.title'), s.account.establishment.name, '#/more')}<div class="content narrow stack">${statusline(s)}
    ${ops.length ? html`<section class="off-kept"><h2 class="h2">${t('off.kept')}</h2><ul class="list one">${ops.map((o) => item(s, o))}</ul></section>` : ''}
    <form class="card panel stack" data-form="off:visit"><p class="meta">${t('off.help')}</p>
      <h2 class="h2">${t('rx.patient')}</h2>
      ${input('record_no', t('off.recordNo'), 'maxlength="20" autocomplete="off" placeholder="2026-000001"')}
      <div class="two">${input('last_name', t('clinic.lastName'), 'required maxlength="80" autocomplete="off"')}${input('first_name', t('clinic.firstName'), 'required maxlength="80" autocomplete="off"')}</div>
      <fieldset class="radios"><legend>${t('clinic.sexLabel')}</legend><div class="segment" role="radiogroup">${['F', 'M'].map((x) => html`<label class="radio"><input type="radio" name="sex" value="${x}" required> ${t(`clinic.sex.${x}`)}</label>`)}</div></fieldset>
      <div class="two">${input('birth_date', t('clinic.birth'), `type="date" max="${new Date().toISOString().slice(0, 10)}"`)}${input('age', t('clinic.orAge'), 'type="number" inputmode="numeric" min="0" max="120"')}</div>
      ${input('phone', t('clinic.phone'), 'type="tel" inputmode="tel" maxlength="20"')}
      <p class="notice danger" role="note">${icon('alert')} ${t('off.askAllergy')}</p>
      ${input('allergies', t('off.allergies'), 'maxlength="300" autocomplete="off"')}
      <h2 class="h2">${t('care.consult')}</h2>${input('reason', t('care.reason'), 'maxlength="300"')}
      <details class="sheet"><summary><b>${t('care.vitals')}</b></summary>${vitalsFields()}</details>
      ${area('subjective', t('care.n.subjective'))}${area('objective', t('care.n.objective'))}${input('diagnosis', t('care.n.diagnosis'), 'maxlength="300"')}${area('plan', t('care.n.plan'))}
      <h2 class="h2">${t('rx.title')}</h2>${products.length ? html`<datalist id="rx-drugs">${products.map((p) => html`<option value="${p.name}">`)}</datalist>` : ''}<div data-rxlines class="stack"></div>
      <div class="actions"><button type="button" class="btn ghost" data-off="more">${t('rx.addLine')}</button><button type="button" class="btn ghost" data-off="less">${t('rx.removeLine')}</button></div>
      ${input('override', t('off.override'), 'maxlength="300"')}
      <button class="btn block">${t('off.save')}</button><p class="meta">${t('off.privacy')}</p></form></div>
    ${pr ? rxPaper(s, { ...pr.payload.patient, record_no: pr.payload.record_no }, { lines: pr.payload.lines, at: pr.payload.at, prescriber: s.user?.email }, pr.payload.allergies) : ''}`;
}

export function createOffVisitController({ state, render, toast, queued }) {
  const onPage = () => location.hash === '#/offvisit';
  async function load() {
    if (!seesOffVisit(state)) return;
    state.off = { ops: (await listQueue(scopeOf(state)).catch(() => [])).filter((o) => o.type === 'visit') };
    if (onPage() && !document.querySelector('#main form[data-dirty]')) render();
  }
  const settle = async (msg) => { document.querySelector('#main form[data-dirty]')?.removeAttribute('data-dirty'); await load(); if (msg) toast(t(msg), null, 'ok'); await queued(); await load(); };
  window.addEventListener('bn:synced', load);
  return {
    load, entered: load,
    async submit(name, d) {
      if (name === 'visit') {
        if (state.account.entitlement && !state.account.entitlement.can_write) throw bad('inv.err.read_only');
        await queueVisit(scopeOf(state), visitFrom(d, state.products, new Date().toISOString()));
        await settle('off.saved'); return window.scrollTo(0, 0);
      }
      if (name === 'fix') {
        await reopenOp(scopeOf(state), Number(d.seq), { record_no: d.record_no.trim(), is_new: Boolean(d.is_new), ...(d.override ? { override: d.override.trim() } : {}) });
        return settle();
      }
      if (name === 'discard') { await discardOp(scopeOf(state), Number(d.seq), d.reason.trim()); return settle(); }
    },
    action(name, value) {
      const box = document.querySelector('#main [data-rxlines]');
      if (name === 'more' && box.children.length < 20) box.insertAdjacentHTML('beforeend', String(rxLineFields(state, null, box.children.length)));
      if (name === 'less') box.lastElementChild?.remove();
      if (name === 'print') {
        if (document.querySelector('#main form[data-dirty]')) return toast(t('off.finishFirst'));
        state.off.print = Number(value); render(); window.print();
      }
    },
  };
}
