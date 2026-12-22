// BN Klinik S8: vaksinasyon (kat pasyan, katalòg, lis pou verifye) ak rapò chak mwa (0025, 0026).
// Kalandriye a se klinik la ki antre l dapre dokiman MSPP; aplikasyon an pa janm devine laj yo.
// Eta "an reta" a baze sèlman sou doz ki anrejistre isit la: se yon rapèl, se pa yon dyagnostik.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { icon } from '../design/icons.js';
import { appbar, art3d, statusline, skeleton, formatDate } from './ui.js';
import { canClinic } from './clinic-views.js';

export const SITES = ['left_arm', 'right_arm', 'left_thigh', 'right_thigh', 'oral', 'other'];
export const AGE_GROUPS = ['a0', 'a1_4', 'a5_14', 'a15_49', 'a50', 'unknown'];
export const DOSE_GROUPS = ['m0_11', 'm12_23', 'y2', 'unknown'];
const STATUS_CLASS = { given: 'ok', due: 'low', overdue: 'out', upcoming: '', manual: '', unknown: '', missed: '' };
const who = (p) => html`<b>${p.last_name.toUpperCase()} ${p.first_name}</b>`;
const haitiToday = () => new Date().toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10);

export const doseName = (v) => (v.dose_no === 0 ? t('vax.birthDose', { s: v.series }) : `${v.series} ${v.dose_no}`);
// Jou → tèks moun konprann: nesans, semèn, mwa (sèlman si konvèsyon an egzak a 1 jou pre)
export function ageText(d) {
  if (d == null) return '';
  if (d === 0) return t('vax.atBirth');
  if (d % 7 === 0 && d <= 182) return t('vax.weeks', { n: d / 7 });
  const m = Math.round(d / 30.4375);
  if (m >= 1 && Math.abs(m * 30.4375 - d) <= 1.5) return t('vax.months', { n: m });
  return t('vax.days', { n: d });
}
// 'BCG nesans' deja di laj la: pa repete 'nan nesans'
const ageOf = (v) => (v.dose_no === 0 && v.age_days === 0 ? '' : ageText(v.age_days));
const statusTag = (e) => html`<span class="tag ${STATUS_CLASS[e.status]}">${t(`vax.st.${e.status}`)}</span>`;

function doseRow(s, e) {
  const v = e.vaccine, d = e.dose, give = canClinic(s, 'vaccine.give');
  const when = d ? `${formatDate(d.given_on)}${d.elsewhere ? ` · ${t('vax.elsewhere')}` : ''}`
    : e.due_on ? t(e.status === 'upcoming' ? 'vax.dueOn' : 'vax.wasDue', { d: formatDate(e.due_on) })
      : v.target === 'child' ? t('vax.noBirth') : t(`vax.target.${v.target}`);
  return html`<li class="vax-row ${e.status}"><span class="grow"><b>${doseName(v)}</b>${ageOf(v) ? html` <span class="meta">${ageOf(v)}</span>` : ''}
      <span class="meta block">${when}${d && !d.elsewhere ? ` · ${t('vax.lot')} ${d.lot} · ${t(`vax.site.${d.site}`)}` : ''}</span>
      ${d?.early_reason ? html`<span class="meta block">${t('vax.earlyGiven')}: ${d.early_reason}</span>` : ''}</span>
    ${statusTag(e)}
    ${d && give ? html`<details class="vax-void"><summary class="link">${t('vax.void')}</summary><form class="withbtn" data-form="cl:vaxVoid"><input type="hidden" name="id" value="${d.id}">
      <label class="field grow">${t('vax.voidReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('vax.void')}</button></form></details>` : ''}</li>`;
}

function giveForm(s, c, p) {
  const open = c.vax.plan.filter((e) => !e.dose && e.vaccine.is_active);
  if (!open.length) return '';
  const first = open.find((e) => ['overdue', 'due'].includes(e.status)) || open[0];
  const early = c.vaxEarly;
  return html`<details class="sheet" ${raw(early ? 'open' : '')}><summary><b>${t('vax.give')}</b></summary>
    <form class="stack vax-give" data-form="cl:vaxGive"><input type="hidden" name="patient" value="${p.id}">
      <label class="field">${t('vax.vaccine')}<select name="vaccine_id" required>${open.map((e) => html`<option value="${e.vaccine.id}" ${raw(e.vaccine.id === (early?.vaccine_id || first.vaccine.id) ? 'selected' : '')}>${doseName(e.vaccine)} · ${t(`vax.st.${e.status}`)}</option>`)}</select></label>
      <label class="check"><input type="checkbox" name="elsewhere" value="1"> ${t('vax.elsewhereAsk')}</label>
      <label class="field">${t('vax.date')}<input name="given_on" type="date" required max="${haitiToday()}" min="${p.birth_date || ''}" value="${haitiToday()}"></label>
      <div class="here-only stack"><div class="two"><label class="field">${t('vax.lot')}<input name="lot" maxlength="40" autocomplete="off"></label>
        <label class="field">${t('vax.expires')}<input name="expires_on" type="date"></label></div>
        <label class="field">${t('vax.site')}<select name="site"><option value="">${t('vax.pickSite')}</option>${SITES.map((k) => html`<option value="${k}">${t(`vax.site.${k}`)}</option>`)}</select></label></div>
      ${early ? html`<p class="notice danger" role="alert">${icon('alert')} ${t('vax.earlyWarn', { d: formatDate(early.min_on) })}</p>
        <label class="field">${t('vax.earlyReason')}<input name="override" required minlength="3" maxlength="300"></label>` : ''}
      <p class="meta">${t('vax.giveHelp')}</p><button class="btn block">${t('vax.save')}</button></form></details>`;
}

// Dosye pasyan an: kat vaksinasyon
export function vaccineSection(s, c, p) {
  if (!canClinic(s, 'vaccine.view')) return '';
  if (!c.vax || c.vaxFor !== p.id) return html`<section class="card panel"><h2 class="h2">${icon('syringe')} ${t('vax.title')}</h2>${skeleton(1)}</section>`;
  const plan = c.vax.plan;
  const kids = plan.filter((e) => e.vaccine.target === 'child'), other = plan.filter((e) => e.vaccine.target !== 'child');
  return html`<section class="card panel vax-card"><div class="section-head"><h2 class="h2">${icon('syringe')} ${t('vax.title')}</h2>
      ${plan.some((e) => e.dose) ? html`<button type="button" class="btn ghost" data-cl="printVax" data-value="${p.id}">${icon('receipt')} ${t('vax.print')}</button>` : ''}</div>
    ${!plan.length ? html`<p class="meta">${t('vax.catalogEmpty')}</p>${canClinic(s, 'vaccine.manage') ? html`<a class="btn ghost" href="#/vax">${t('vax.openCatalog')}</a>` : ''}` : html`
      <p class="meta">${t('vax.reminderNote')}</p>
      ${!p.birth_date && kids.length ? html`<p class="notice">${t('vax.needBirth')}</p>` : ''}
      ${kids.length ? html`<ul class="plain vax-list">${kids.map((e) => doseRow(s, e))}</ul>` : ''}
      ${other.length ? html`<h3 class="h3">${t('vax.otherTitle')}</h3><ul class="plain vax-list">${other.map((e) => doseRow(s, e))}</ul>` : ''}
      ${c.vax.voided.length ? html`<details><summary class="link">${t('vax.voided', { n: c.vax.voided.length })}</summary><ul class="plain vax-list">${c.vax.voided.map((x) => {
        const v = plan.find((e) => e.vaccine.id === x.vaccine_id)?.vaccine;
        return html`<li class="vax-row removed"><span class="grow"><b>${v ? doseName(v) : ''}</b><span class="meta block">${formatDate(x.given_on)} · ${x.reason}</span></span></li>`;
      })}</ul></details>` : ''}
      ${canClinic(s, 'vaccine.give') ? giveForm(s, c, p) : ''}`}</section>`;
}

// Kat pou enprime (menm izolasyon ak òdonans lan: #rxprint)
export function vaxPrint(s, c) {
  const p = c.file?.patient;
  if (!c.printVax || !p || p.id !== c.printVax || c.vaxFor !== p.id || !c.vax) return '';
  const given = c.vax.plan.filter((e) => e.dose);
  return html`<div id="rxprint" class="labprint" aria-hidden="true"><header><b>${s.account?.establishment.name || 'BN Santé'}</b><span>${t('vax.paper')}</span></header>
    <p>${t('rx.patient')}: ${who(p)} · ${p.record_no}${p.birth_date ? ` · ${formatDate(p.birth_date)}` : ''}${p.guardian_name ? ` · ${t('clinic.guardian')}: ${p.guardian_name}` : ''}</p>
    <table><thead><tr><th>${t('vax.vaccine')}</th><th>${t('vax.date')}</th><th>${t('vax.lot')}</th><th></th></tr></thead>
      <tbody>${given.map((e) => html`<tr><td>${doseName(e.vaccine)}</td><td>${formatDate(e.dose.given_on)}</td><td>${e.dose.lot || ''}</td><td>${e.dose.elsewhere ? t('vax.elsewhere') : ''}</td></tr>`)}</tbody></table>
    <p>${t('vax.printNote', { d: formatDate(c.vax.today) })}</p>
    <footer><p class="sign">${t('rx.signature')}</p></footer></div>`;
}

function dueList(s, c) {
  const q = c.vaxDue;
  if (!q) return skeleton(2);
  if (!q.length) return html`<p class="card empty art">${art3d('vaksen')}${t('vax.dueEmpty')}</p>`;
  return html`<ul class="list one">${q.map((x) => html`<li class="card panel vax-due"><p class="row-top"><a class="grow" href="#/patients/p/${x.patient.id}">${who(x.patient)}
      <span class="meta block">${x.patient.record_no}${x.patient.birth_date ? ` · ${formatDate(x.patient.birth_date)}` : ''}${x.patient.guardian_name ? ` · ${x.patient.guardian_name}` : ''}</span></a>
      ${x.patient.phone ? html`<a class="btn ghost" href="tel:${x.patient.phone.replace(/[^\d+]/g, '')}">${icon('phone')} ${x.patient.phone}</a>` : ''}</p>
    <p class="meta">${x.overdue.map(doseName).join(', ')} · ${t('vax.since', { d: formatDate(x.oldest) })}</p></li>`)}</ul>`;
}

const days = (v, unit) => (v == null ? '' : unit === 'week' ? v / 7 : v);
function vaccineForm(x) {
  const keys = ['age_days', 'min_age_days', 'min_interval_days', 'max_age_days'];
  const unit = !x || keys.every((k) => x[k] == null || x[k] % 7 === 0) ? 'week' : 'day';
  const n = (k) => html`<label class="field">${t(`vax.f.${k}`)}<input name="${k}" type="number" inputmode="numeric" min="0" step="1" value="${x ? days(x[k], k === 'min_interval_days' ? 'day' : unit) : ''}"></label>`;
  return html`<form class="stack" data-form="cl:vaccine">${x ? html`<input type="hidden" name="id" value="${x.id}">` : ''}
    ${x ? '' : html`<div class="pair"><label class="field">${t('vax.f.series')}<input name="series" required minlength="2" maxlength="40" placeholder="${t('vax.f.seriesHint')}"></label>
      <label class="field">${t('vax.f.dose_no')}<input name="dose_no" type="number" inputmode="numeric" required min="0" max="10" value="1"></label></div><p class="meta">${t('vax.f.doseHelp')}</p>`}
    <label class="field">${t('vax.f.target')}<select name="target">${['child', 'pregnant', 'other'].map((k) => html`<option value="${k}" ${raw(k === (x?.target || 'child') ? 'selected' : '')}>${t(`vax.target.${k}`)}</option>`)}</select></label>
    <label class="field">${t('vax.f.unit')}<select name="unit">${['week', 'day', 'month'].map((k) => html`<option value="${k}" ${raw(k === unit ? 'selected' : '')}>${t(`vax.unit.${k}`)}</option>`)}</select></label>
    <div class="pair">${n('age_days')}${n('min_age_days')}</div>
    <div class="pair">${n('max_age_days')}${n('min_interval_days')}</div>
    <p class="meta">${t('vax.f.ageHelp')}</p>
    <div class="two"><label class="field">${t('vax.f.source')}<input name="source" maxlength="200" value="${x?.source || ''}" placeholder="${t('vax.f.sourceHint')}"></label>
      <label class="field">${t('vax.f.verified')}<input name="verified_on" type="date" max="${haitiToday()}" value="${x?.verified_on || ''}"></label></div>
    ${x ? html`<label class="check"><input type="checkbox" name="is_active" value="1" ${raw(x.is_active ? 'checked' : '')}> ${t('lab.active')}</label>` : ''}
    <button class="btn">${t('vax.f.save')}</button></form>`;
}

function catalog(s, c) {
  const list = c.vaxCat;
  if (!list) return skeleton(2);
  return html`<section class="card panel"><h2 class="h2">${t('vax.catalog')}</h2><p class="meta">${t('vax.catalogHelp')}</p>
    ${list.length ? html`<ul class="plain lab-cat">${list.map((x) => html`<li class="${x.is_active ? '' : 'removed'}"><details><summary><b>${doseName(x)}</b>
      <span class="meta"> · ${[x.target === 'child' ? ageOf(x) : t(`vax.target.${x.target}`), x.source, x.verified_on ? t('vax.verifiedOn', { d: formatDate(x.verified_on) }) : t('vax.notVerified'), x.is_active ? '' : t('lab.inactive')].filter(Boolean).join(' · ')}</span></summary>
      ${vaccineForm(x)}</details></li>`)}</ul>` : html`<p class="notice">${t('vax.catalogEmptyAdmin')}</p>`}
    <details class="sheet"><summary><b>${t('vax.add')}</b></summary>${vaccineForm(null)}</details></section>`;
}

// Paj vaksinasyon: lis pou verifye (resepsyon, enfimyè, doktè) ak katalòg (pwopriyetè, manadjè)
export function vaxScreen(s) {
  const c = s.clinic, view = canClinic(s, 'vaccine.view'), manage = canClinic(s, 'vaccine.manage');
  if (!view && !manage) return html`${appbar(s, t('vax.screen'), '', '#/more')}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  const tab = view ? c.vaxTab || 'due' : 'catalog';
  const tabs = [...(view ? ['due'] : []), ...(manage ? ['catalog'] : [])];
  return html`${appbar(s, t('vax.screen'), s.account?.establishment.name || t('demo.badge'), '#/more')}<div class="content narrow">${statusline(s)}
    ${c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : ''}
    ${tabs.length > 1 ? html`<div class="segment" role="group">${tabs.map((k) => html`<button type="button" aria-pressed="${String(k === tab)}" data-cl="vaxTab" data-value="${k}">${t(`vax.tab.${k}`)}</button>`)}</div>` : ''}
    ${tab === 'catalog' ? catalog(s, c) : html`<p class="meta">${t('vax.dueHelp')}</p>${dueList(s, c)}`}</div>`;
}

// ---------- Rapò chak mwa ----------
const sum = (o, keys) => keys.reduce((a, k) => a + (o?.[k] || 0), 0);
const ageSum = (groups, g) => sum(groups, ['F', 'M', 'unknown'].map((x) => `${g}_${x}`));

export function reportCsv(r) {
  const cols = AGE_GROUPS.flatMap((g) => ['F', 'M', 'unknown'].map((x) => `${g}_${x}`));
  const q = (v) => (/[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const lines = [[t('rep.csvSection'), t('rep.csvCode'), ...cols, t('rep.total')].map(q).join(';'),
    [t('rep.visits'), '', ...cols.map((k) => r.by_group[k] || 0), r.visits].map(q).join(';'),
    ...r.diagnoses.map((d) => ['ICD-10', d.icd10, ...cols.map((k) => d.groups[k] || 0), d.total].map(q).join(';')),
    '', [t('rep.csvSection'), t('vax.vaccine'), ...DOSE_GROUPS.map((g) => t(`rep.dg.${g}`)), t('rep.total')].map(q).join(';'),
    ...r.doses.map((d) => [t('rep.doses'), doseName(d), ...DOSE_GROUPS.map((g) => d.groups[g] || 0), d.total].map(q).join(';'))];
  return `﻿${lines.join('\r\n')}\r\n`;
}

function tables(r) {
  return html`<h3 class="h3">${t('rep.byAge')}</h3><div class="table-scroll"><table class="rep"><thead><tr><th>${t('rep.age')}</th><th>${t('clinic.sex.F')}</th><th>${t('clinic.sex.M')}</th><th>${t('rep.total')}</th></tr></thead>
      <tbody>${AGE_GROUPS.map((g) => html`<tr><td>${t(`rep.ag.${g}`)}</td><td>${r.by_group[`${g}_F`] || 0}</td><td>${r.by_group[`${g}_M`] || 0}</td><td><b>${ageSum(r.by_group, g)}</b></td></tr>`)}</tbody></table></div>
    <h3 class="h3">${t('rep.diagnoses')}</h3>${r.diagnoses.length ? html`<div class="table-scroll"><table class="rep"><thead><tr><th>ICD-10</th>${AGE_GROUPS.map((g) => html`<th>${t(`rep.ag.${g}`)}</th>`)}<th>${t('rep.total')}</th></tr></thead>
      <tbody>${r.diagnoses.map((d) => html`<tr><td><b>${d.icd10}</b></td>${AGE_GROUPS.map((g) => html`<td>${ageSum(d.groups, g)}</td>`)}<td><b>${d.total}</b></td></tr>`)}</tbody></table></div>` : html`<p class="meta">${t('rep.noDx')}</p>`}
    <h3 class="h3">${t('rep.doses')}</h3>${r.doses.length ? html`<div class="table-scroll"><table class="rep"><thead><tr><th>${t('vax.vaccine')}</th>${DOSE_GROUPS.map((g) => html`<th>${t(`rep.dg.${g}`)}</th>`)}<th>${t('rep.total')}</th></tr></thead>
      <tbody>${r.doses.map((d) => html`<tr><td><b>${doseName(d)}</b></td>${DOSE_GROUPS.map((g) => html`<td>${d.groups[g] || 0}</td>`)}<td><b>${d.total}</b></td></tr>`)}</tbody></table></div>` : html`<p class="meta">${t('rep.noDoses')}</p>`}`;
}

export function reportScreen(s) {
  const c = s.clinic, name = s.account?.establishment.name || t('demo.badge');
  if (!canClinic(s, 'report.health')) return html`${appbar(s, t('rep.title'), '', '#/more')}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  const r = c.report, month = c.reportMonth || haitiToday().slice(0, 7);
  return html`${appbar(s, t('rep.title'), name, '#/more')}<div class="content narrow">${statusline(s)}
    ${c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : ''}
    <form class="card search" data-form="cl:report"><label class="field grow">${t('rep.month')}<input name="month" type="month" required max="${haitiToday().slice(0, 7)}" value="${month}"></label><button class="btn">${t('rep.show')}</button></form>
    ${!r ? skeleton(2) : html`<section class="card panel rep-card">
      <div class="card stats"><div class="stat"><b>${r.visits}</b><span>${t('rep.visits')}</span></div><div class="stat"><b>${r.emergencies}</b><span>${t('rep.emergencies')}</span></div>
        <div class="stat"><b>${r.no_code}</b><span>${t('rep.noCode')}</span></div></div>
      ${r.no_code ? html`<p class="notice">${t('rep.noCodeHelp', { n: r.no_code })}</p>` : ''}
      ${tables(r)}
      <div class="actions"><button type="button" class="btn ghost" data-cl="printReport">${icon('receipt')} ${t('rep.print')}</button>
        <button type="button" class="btn ghost" data-cl="csvReport">${icon('share')} ${t('rep.csv')}</button></div>
      <p class="meta">${t('rep.help')}</p></section>
      <div id="rxprint" class="labprint" aria-hidden="true"><header><b>${name}</b><span>${t('rep.paper', { m: r.month })}</span></header>
        <p>${t('rep.visits')}: <b>${r.visits}</b> · ${t('rep.emergencies')}: <b>${r.emergencies}</b> · ${t('rep.noCode')}: <b>${r.no_code}</b></p>${tables(r)}
        <p>${t('rep.printNote')}</p></div>`}</div>`;
}
