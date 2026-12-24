// Ekran BN Klinik (S3): pasyan (idantite sèlman) ak konfigirasyon sèvis. Kontni medikal la vini nan S4.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { formatMoney } from '../core/money.js';
import { icon } from '../design/icons.js';
import { appbar, art3d, statusline, skeleton, formatDate } from './ui.js';
import { patientCareActions, patientHistory } from './care-views.js';
import { allergySection, rxPrint } from './meds-views.js';
import { labHistory, labWalkIn, labPrint } from './lab-views.js';
import { recordsSection, refPrint } from './records-views.js';
import { pregnancySection, pregPrint } from './pregnancy-views.js';
import { linkSection } from './patient-link.js';
import { chronicSection, chronicPrint } from './chronic-views.js';
import { vaccineSection, vaxPrint } from './vax-views.js';

const role = (s) => s.account?.role || 'owner';
export const canClinic = (s, perm) => can(role(s), perm, Boolean(s.account?.clinician), s.account?.establishment.kind);
const sub = (s) => s.sub || [];
const err = (c) => (c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : '');
const field = (name, label, attrs = '', value = '') => html`<label class="field">${label}<input name="${name}" ${raw(attrs)} value="${value ?? ''}"></label>`;

function age(p) {
  if (!p.birth_date) return '';
  const b = new Date(p.birth_date), n = new Date();
  let y = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) y -= 1;
  return p.birth_year_estimated ? t('clinic.ageApprox', { n: y }) : t('clinic.age', { n: y });
}
const who = (p) => html`<b>${p.last_name.toUpperCase()} ${p.first_name}</b>`;
const line = (p) => [t(`clinic.sex.${p.sex}`), age(p), p.phone].filter(Boolean).join(' · ');

const row = (p) => html`<li><a class="card row" href="#/patients/p/${p.id}"><span class="grow block">${who(p)}
  <span class="meta block">${p.record_no} · ${line(p)}</span></span>${icon('chevron')}</a></li>`;

function list(s, c) {
  return html`<form class="card search" data-form="cl:search"><span class="sr-only">${t('clinic.search')}</span>
      <input name="q" type="search" maxlength="80" placeholder="${t('clinic.search')}" aria-label="${t('clinic.search')}" value="${c.query}"><button class="btn">${icon('search')}<span class="sr-only">${t('clinic.find')}</span></button></form>
    ${canClinic(s, 'patient.edit') ? html`<a class="btn block" href="#/patients/new">${icon('plus')} ${t('clinic.new')}</a>` : ''}
    ${err(c)}
    ${c.results === null ? skeleton(3) : c.results.length ? html`<ul class="list">${c.results.map(row)}</ul>`
      : html`<p class="card empty art">${art3d('pasyan')}${t(c.query ? 'clinic.noMatch' : 'clinic.empty')}</p>`}
    <p class="meta">${t('clinic.privacy')}</p>`;
}

function form(s, c, p = {}) {
  if (c.dupes) {
    return html`<section class="card panel stack"><h2 class="h2">${t('clinic.dupTitle')}</h2><p class="meta">${t('clinic.dupLead')}</p>
      <ul class="list">${c.dupes.map(row)}</ul>
      <button class="btn" data-cl="keepNew">${t('clinic.dupKeep')}</button><button class="btn ghost" data-cl="cancelDupes">${t('clinic.dupBack')}</button></section>`;
  }
  const v = c.draft || p;
  return html`<form class="card panel stack" data-form="cl:patient">${err(c)}
    ${v.id ? html`<input type="hidden" name="id" value="${v.id}">` : ''}
    ${field('last_name', t('clinic.lastName'), 'required maxlength="80" autocomplete="off"', v.last_name)}
    ${field('first_name', t('clinic.firstName'), 'required maxlength="80" autocomplete="off"', v.first_name)}
    <fieldset class="radios"><legend>${t('clinic.sexLabel')}</legend><div class="segment" role="radiogroup">
      ${['F', 'M'].map((x) => html`<label class="radio"><input type="radio" name="sex" value="${x}" required ${raw(v.sex === x ? 'checked' : '')}> ${t(`clinic.sex.${x}`)}</label>`)}</div></fieldset>
    <div class="two">${field('birth_date', t('clinic.birth'), `type="date" max="${new Date().toISOString().slice(0, 10)}"`, v.birth_year_estimated ? '' : v.birth_date)}
      ${field('age', t('clinic.orAge'), 'type="number" inputmode="numeric" min="0" max="120"')}</div>
    ${field('phone', t('clinic.phone'), 'type="tel" inputmode="tel" maxlength="20"', v.phone)}
    <details ${raw(v.nif || v.cin || v.address || v.emergency_name || v.guardian_name ? 'open' : '')}><summary>${t('clinic.more')}</summary><div class="stack">
      <div class="two">${field('nif', t('clinic.nif'), 'maxlength="20"', v.nif)}${field('cin', t('clinic.cin'), 'maxlength="20"', v.cin)}</div>
      ${field('address', t('clinic.address'), 'maxlength="200"', v.address)}
      <div class="two">${field('emergency_name', t('clinic.emergencyName'), 'maxlength="120"', v.emergency_name)}${field('emergency_phone', t('clinic.emergencyPhone'), 'type="tel" maxlength="20"', v.emergency_phone)}</div>
      ${field('guardian_name', t('clinic.guardian'), 'maxlength="120"', v.guardian_name)}</div></details>
    <p class="meta">${t('clinic.optional')}</p>
    <button class="btn block">${t(v.id ? 'clinic.saveChanges' : 'clinic.create')}</button></form>`;
}

function file(s, c) {
  if (!c.file) return c.error ? err(c) : skeleton(2);
  const p = c.file.patient;
  const info = [[t('clinic.recordNo'), p.record_no], [t('clinic.birth'), p.birth_date ? `${p.birth_year_estimated ? '≈ ' + p.birth_date.slice(0, 4) : formatDate(p.birth_date)} (${age(p)})` : ''],
    [t('clinic.phone'), p.phone], [t('clinic.nif'), p.nif], [t('clinic.cin'), p.cin], [t('clinic.address'), p.address],
    [t('clinic.emergencyName'), [p.emergency_name, p.emergency_phone].filter(Boolean).join(', ')], [t('clinic.guardian'), p.guardian_name]].filter(([, x]) => x);
  return html`<section class="card panel"><h2 class="h2">${who(p)}</h2><p class="meta">${t(`clinic.sex.${p.sex}`)}</p>
      <dl class="facts">${info.map(([k, x]) => html`<div><dt>${k}</dt><dd class="wrapword">${x}</dd></div>`)}</dl>
      ${canClinic(s, 'patient.edit') ? html`<a class="btn ghost" href="#/patients/edit/${p.id}">${t('clinic.edit')}</a>` : ''}</section>
    ${canClinic(s, 'invoice.view') ? html`<a class="card row bill-strip ${c.balance > 0 ? 'owes' : ''}" href="#/billing/p/${p.id}">${icon(c.balance > 0 ? 'alert' : 'wallet')}
      <span class="grow block"><b>${c.balance > 0 ? t('bill.balanceWarn', { a: formatMoney(c.balance, 'HTG') }) : t('bill.patientAccount')}</b>
      <span class="meta block">${t('bill.stripHelp')}</span></span>${icon('chevron')}</a>` : ''}
    ${s.account?.establishment.kind === 'laboratory' ? [labWalkIn(s, c, p), labHistory(s, c), labPrint(s, c)] : html`${c.file.clinical_access ? allergySection(s, c, p.id) : ''}
    ${patientCareActions(s, c, p)}
    <section class="card panel"><h2 class="h2">${t('clinic.medical')}</h2>
      ${c.file.clinical_access ? patientHistory(c) : html`<p class="meta">${t('clinic.medicalHidden')}</p>`}</section>${chronicSection(s, c, p)}${pregnancySection(s, c, p)}${vaccineSection(s, c, p)}${c.file.clinical_access ? [labHistory(s, c), recordsSection(s, c, p.id)] : ''}${linkSection(s, c, p)}${rxPrint(s, c)}${refPrint(s, c)}${labPrint(s, c)}${vaxPrint(s, c)}${pregPrint(s, c)}${chronicPrint(s, c)}`}`;
}

export function patientsScreen(s) {
  const c = s.clinic, [kind, id] = sub(s);
  if (!canClinic(s, 'patient.view')) return html`${appbar(s, t('clinic.title'), '')}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  const name = s.account?.establishment.name || t('demo.badge');
  if (kind === 'new') return html`${appbar(s, t('clinic.new'), name, '#/patients')}<div class="content">${form(s, c)}</div>`;
  if (kind === 'edit') return html`${appbar(s, t('clinic.edit'), name, `#/patients/p/${id}`)}<div class="content">${c.file ? form(s, c, c.file.patient) : skeleton(2)}</div>`;
  if (kind === 'p') return html`${appbar(s, t('clinic.file'), name, '#/patients')}<div class="content file-cols">${file(s, c)}</div>`;
  return html`${appbar(s, t('clinic.title'), name)}<div class="content">${statusline(s)}${list(s, c)}</div>`;
}

export function servicesScreen(s) {
  const c = s.clinic, setup = c.setup;
  const name = s.account?.establishment.name || t('demo.badge');
  if (!canClinic(s, 'services.manage')) return html`${appbar(s, t('clinic.services'), name, '#/more')}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  if (!setup) return html`${appbar(s, t('clinic.services'), name, '#/more')}<div class="content">${err(c)}${skeleton(2)}</div>`;
  const dep = (id) => setup.departments.find((d) => d.id === id)?.name || t('clinic.noDepartment');
  return html`${appbar(s, t('clinic.services'), name, '#/more')}<div class="content"><div class="two">
    <section class="card panel"><h2 class="h2">${t('clinic.servicesList')}</h2>
      ${setup.services.length ? html`<ul class="modules">${setup.services.map((x) => html`<li><div class="grow"><b>${x.name}</b><p class="meta">${dep(x.department_id)}</p></div><b>${formatMoney(x.price_minor, x.currency)}</b></li>`)}</ul>` : html`<p class="meta">${t('clinic.noServices')}</p>`}
      <form class="stack" data-form="cl:service"><h3>${t('clinic.addService')}</h3>
        ${field('name', t('clinic.serviceName'), 'required minlength="2" maxlength="120"')}
        <div class="two">${field('price', t('clinic.price'), 'type="number" inputmode="decimal" min="0" step="0.01" required')}
          <label class="field">${t('clinic.currency')}<select name="currency"><option value="HTG">HTG</option><option value="USD">USD</option></select></label></div>
        <label class="field">${t('clinic.department')}<select name="department"><option value="">${t('clinic.noDepartment')}</option>${setup.departments.filter((d) => d.is_active).map((d) => html`<option value="${d.id}">${d.name}</option>`)}</select></label>
        <button class="btn">${t('clinic.add')}</button></form></section>
    <section class="card panel"><h2 class="h2">${t('clinic.departments')}</h2>
      ${setup.departments.length ? html`<ul class="modules">${setup.departments.map((d) => html`<li><b class="grow">${d.name}</b></li>`)}</ul>` : html`<p class="meta">${t('clinic.noDepartments')}</p>`}
      <form class="stack" data-form="cl:department">${field('name', t('clinic.departmentName'), 'required minlength="2" maxlength="80"')}<button class="btn">${t('clinic.add')}</button></form></section>
  </div></div>`;
}
