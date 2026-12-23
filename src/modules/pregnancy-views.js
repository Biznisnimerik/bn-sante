// Swivi gwosès (0036). Aplikasyon an montre chif ak dat yo; se klinisyen an ki entèprete yo.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { ageOn, planned } from '../core/pregnancy.js';
import { icon } from '../design/icons.js';
import { formatDate, skeleton } from './ui.js';
import { sheet, patientFields } from './sheet.js';
import { canClinic } from './clinic-views.js';

const num = (v) => (v == null ? '' : String(v).replace('.', ','));
const ga = (due, d) => { const a = ageOn(due, d); return t('preg.age', { w: a.weeks, d: a.days }); };
const field = (name, label, attrs = '', value = '') => html`<label class="field">${label}<input name="${name}" ${raw(attrs)} value="${value ?? ''}"></label>`;
const number = (name, label, min, max, value = '', step = '1', need = '') => field(name, label, `type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" ${need}`, value);
const counts = (g) => `${t('preg.gravida')}: ${g.gravida}, ${t('preg.para')}: ${g.para}, ${t('preg.losses')}: ${g.losses}, ${t('preg.living')}: ${g.living}`;

function detailsForm(p, g, today) {
  return html`<form class="stack" data-form="cl:pregnancy"><input type="hidden" name="patient" value="${p.id}"><input type="hidden" name="id" value="${g?.id || ''}">
    <div class="two">${field('lmp', t('preg.lmp'), `type="date" max="${today}"`, g?.lmp)}${field('due_on', t('preg.dueScan'), 'type="date"', g?.due_source === 'scan' ? g.due_on : '')}</div><p class="meta">${t('preg.dueHelp')}</p>
    <div class="pair">${number('gravida', t('preg.gravidaL'), 1, 30, g?.gravida ?? 1, '1', 'required')}${number('para', t('preg.para'), 0, 29, g?.para ?? 0)}</div>
    <div class="pair">${number('losses', t('preg.losses'), 0, 29, g?.losses ?? 0)}${number('living', t('preg.living'), 0, 40, g?.living ?? 0)}</div>
    <label class="field">${t('preg.history')}<textarea name="history" maxlength="1000" rows="3">${g?.history || ''}</textarea></label>
    ${g ? html`<label class="field">${t('preg.outcome')}<select name="outcome"><option value="">${t('preg.ongoing')}</option>${['birth', 'loss', 'transferred', 'other'].map((k) => html`<option value="${k}">${t(`preg.out.${k}`)}</option>`)}</select></label>
      ${field('closed_on', t('preg.closedOn'), `type="date" max="${today}"`)}` : ''}<button class="btn">${t('ctl.save')}</button></form>`;
}
const visitForm = (g, today) => html`<form class="stack" data-form="cl:prenatal"><input type="hidden" name="pregnancy" value="${g.id}">
  <div class="pair">${field('seen_on', t('preg.date'), `type="date" required max="${today}"`, today)}${number('weight_kg', t('preg.weight'), 25, 300, '', '0.1')}</div>
  <div class="pair">${number('bp_sys', t('preg.sys'), 50, 280)}${number('bp_dia', t('preg.dia'), 20, 180)}</div>
  <div class="pair">${number('fundal_cm', t('preg.fundal'), 1, 60, '', '0.5')}${number('fetal_hr', t('preg.fhr'), 30, 260)}</div>
  <label class="field">${t('preg.notes')}<textarea name="notes" maxlength="1000" rows="3"></textarea></label><button class="btn">${t('preg.saveVisit')}</button></form>`;
function visitTable(g, write) {
  const list = g.visits.filter((v) => write !== null || !v.void_reason);
  if (!list.length) return html`<p class="meta">${t('preg.noVisits')}</p>`;
  return html`<div class="table-scroll" tabindex="0"><table class="rep preg"><thead><tr>${['date', 'week', 'bp', 'weightS', 'fundalS', 'fhrS'].map((k) => html`<th scope="col">${t(`preg.${k}`)}</th>`)}</tr></thead><tbody>${list.map((v) => html`
    <tr class="${v.void_reason ? 'voided' : ''}"><td>${formatDate(v.seen_on)}</td><td>${ageOn(g.due_on, v.seen_on).weeks}</td><td>${v.bp_sys ? `${v.bp_sys}/${v.bp_dia}` : ''}</td><td>${num(v.weight_kg)}</td><td>${num(v.fundal_cm)}</td><td>${v.fetal_hr ?? ''}</td></tr>
    ${v.notes || v.void_reason || write ? html`<tr class="jot"><td colspan="6">${v.notes || ''}${v.void_reason ? html` <b>${t('preg.voided', { r: v.void_reason })}</b>` : write ? html`<details><summary class="link">${t('preg.void')}</summary>
      <form class="withbtn" data-form="cl:prenatalVoid"><input type="hidden" name="id" value="${v.id}"><label class="field grow">${t('preg.voidReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('preg.void')}</button></form></details>` : ''}</td></tr>` : ''}`)}</tbody></table></div>`;
}
function planBlock(c, g, write) {
  const x = c.preg, rows = planned(g.due_on, x.weeks, g.visits, x.today);
  return html`<h3 class="h3">${t('preg.plan')}</h3>${rows.length ? html`<ul class="plain preg-plan">${rows.map((r) => html`<li><span class="grow">${t('preg.weekN', { n: r.week })}, ${formatDate(r.on)}</span><span class="tag ${{ done: 'ok', none: 'low' }[r.state] || ''}">${t(`preg.st.${r.state}`)}</span></li>`)}</ul>` : html`<p class="meta">${t('preg.planNone')}</p>`}
    ${write ? html`<details><summary class="link">${t('preg.planEdit')}</summary><form class="withbtn" data-form="cl:prenatalPlan"><label class="field grow">${t('preg.planWeeks')}<input name="weeks" inputmode="text" maxlength="100" value="${x.weeks.join(', ')}"></label><button class="btn ghost">${t('ctl.save')}</button></form></details>` : ''}`;
}
export function pregnancySection(s, c, p) {
  if (!c.file?.clinical_access || p.sex === 'M') return '';
  const title = html`<h2 class="h2">${t('preg.title')}</h2>`;
  if (!c.preg || c.pregFor !== p.id) return html`<section class="card panel">${title}${skeleton(1)}</section>`;
  if (!c.preg.items) return c.preg.error ? html`<section class="card panel">${title}<p class="notice" role="alert">${t(c.preg.error)}</p></section>` : '';
  const { items, today } = c.preg, g = items.find((x) => x.status === 'open'), old = items.filter((x) => x !== g), write = canClinic(s, 'clinical.write');
  return html`<section class="card panel preg-card"><div class="section-head">${title}${g ? html`<button type="button" class="btn ghost" data-cl="printPreg" data-value="${g.id}">${icon('receipt')} ${t('rx.print')}</button>` : ''}</div>
    ${g ? html`<dl class="preg-now"><div><dt>${t('preg.today')}</dt><dd>${ga(g.due_on, today)}</dd></div><div><dt>${t('preg.due')}</dt><dd>${formatDate(g.due_on)}</dd></div></dl>
      <p class="meta">${t(`preg.src.${g.due_source}`)}. ${counts(g)}</p>${g.history ? html`<p class="pre">${g.history}</p>` : ''}
      ${visitTable(g, write)}${write ? html`<details class="sheet"><summary><b>${t('preg.addVisit')}</b></summary>${visitForm(g, today)}</details>` : ''}
      ${planBlock(c, g, write)}${canClinic(s, 'queue.manage') ? html`<a class="btn ghost block" href="#/appointments/new/${p.id}">${icon('calendar')} ${t('care.book')}</a>` : ''}
      ${write ? html`<details class="sheet"><summary><b>${t('preg.edit')}</b></summary>${detailsForm(p, g, today)}</details>` : ''}<p class="meta">${t('preg.notice')}</p>`
    : html`<p class="meta">${t('preg.none')}</p>${write ? html`<details class="sheet"><summary><b>${t('preg.open')}</b></summary>${detailsForm(p, null, today)}</details>` : ''}`}
    ${old.map((x) => html`<details><summary>${t(`preg.out.${x.outcome}`)}, ${formatDate(x.closed_on)}</summary><p class="meta">${counts(x)}</p>${visitTable(x, false)}</details>`)}</section>`;
}
export function pregPrint(s, c) {
  const g = c.preg?.items?.find((x) => x.id === c.printPreg), p = c.file?.patient;
  if (!g || !p || c.pregFor !== p.id) return '';
  return sheet(s, { title: t('preg.paper'), date: c.preg.today, note: t('preg.notice'),
    fields: patientFields(p, [[t('preg.today'), ga(g.due_on, c.preg.today)], [t('preg.due'), html`<b>${formatDate(g.due_on)}</b> (${t(`preg.src.${g.due_source}`)})`], [t('preg.before'), counts(g)]]),
    body: html`${g.history ? html`<section><h2>${t('preg.history')}</h2><p class="pre">${g.history}</p></section>` : ''}<h2>${t('preg.visits')}</h2>${visitTable(g, null)}` });
}
