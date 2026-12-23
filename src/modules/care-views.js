// BN Klinik S4: fil datant, vizit (triyaj, siy vital, ijans, konsiltasyon) ak randevou.
// Sèvè a (0017_clinic_visits.sql) verifye tout dwa yo; isit nou kache sa moun nan pa ka fè sèlman.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { icon } from '../design/icons.js';
import { appbar, art3d, longDate, statusline, skeleton, formatDate } from './ui.js';
import { canClinic } from './clinic-views.js';
import { triageMix } from './clinic-home.js';
import { waNumber } from '../core/reminders.js';
import { allergyBanner, rxSection, rxPrint } from './meds-views.js';
import { labSection, labPrint } from './lab-views.js';
import { referralSection, refPrint } from './records-views.js';

const COLORS = ['red', 'orange', 'yellow', 'green'];
const OPEN = ['waiting', 'triaged', 'in_consult'];
const VITALS = [['bp', 'mmHg'], ['temp_c', '°C'], ['pulse', 'bpm'], ['resp_rate', '/min'], ['spo2', '%'], ['weight_kg', 'kg'], ['height_cm', 'cm'], ['pain', '/10']];
const err = (c) => (c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : '');
const name = (p) => html`<b>${p.last_name.toUpperCase()} ${p.first_name}</b>`;
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('fr-HT', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Port-au-Prince' }) : '');
const when = (iso) => (iso ? `${formatDate(new Date(iso).toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10))} ${hhmm(iso)}` : '');
const est = (s) => s.account?.establishment.name || t('demo.badge');
const prio = (v) => (v.priority ? html`<span class="tri ${v.priority}">${t(`care.tri.${v.priority}`)}</span>` : '');
const emerg = (v) => (v.is_emergency ? html`<span class="tag out">${icon('siren')} ${t('care.emergency')}</span>` : '');
const status = (v) => html`<span class="tag ${v.status === 'in_consult' ? 'ok' : v.status === 'waiting' ? 'low' : ''}">${t(`care.st.${v.status}`)}</span>`;

const vitalText = (x, k) => (k === 'bp' ? (x.bp_sys ? `${x.bp_sys}/${x.bp_dia}` : '') : (x[k] ?? ''));
export const vitalsTable = (list) => (list.length ? html`<div class="vitals">${list.map((x) => html`<div class="vrow"><span class="meta">${when(x.at)}${x.by ? ` · ${x.by}` : ''}</span>
  <dl>${VITALS.filter(([k]) => vitalText(x, k) !== '').map(([k, u]) => html`<div><dt>${t(`care.v.${k}`)}</dt><dd>${vitalText(x, k)} <small>${u}</small></dd></div>`)}</dl></div>`)}</div>`
  : html`<p class="meta">${t('care.noVitals')}</p>`);

// Chak siy vital ak inite li (pou pa gen erè: mmHg, °C...)
const vf = (n, attrs, unit) => html`<label class="field">${t(`care.v.${n}`)}<span class="unit-in"><input name="${n}" type="number" ${raw(attrs)}><small aria-hidden="true">${unit}</small></span></label>`;
export const vitalsFields = () => html`<fieldset class="radios"><legend>${t('care.vitals')}</legend><div class="vgrid">
  ${vf('bp_sys', 'inputmode="numeric" min="40" max="300"', 'mmHg')}${vf('bp_dia', 'inputmode="numeric" min="20" max="200"', 'mmHg')}
  ${vf('temp_c', 'inputmode="decimal" step="0.1" min="25" max="45"', '°C')}${vf('pulse', 'inputmode="numeric" min="20" max="250"', 'bpm')}
  ${vf('resp_rate', 'inputmode="numeric" min="4" max="80"', '/min')}${vf('spo2', 'inputmode="numeric" min="40" max="100"', '%')}
  ${vf('weight_kg', 'inputmode="decimal" step="0.1" min="0.3" max="400"', 'kg')}${vf('height_cm', 'inputmode="decimal" step="0.5" min="20" max="250"', 'cm')}
  ${vf('pain', 'inputmode="numeric" min="0" max="10"', '/10')}</div></fieldset>`;

const ticket = (v) => html`<li><a class="card row qrow ${v.is_emergency ? 'is-emergency' : ''} ${v.priority ? `p-${v.priority}` : ''}" href="#/queue/v/${v.id}">
  <span class="ticket">${v.ticket_no}</span><span class="grow block">${name(v.patient)}
  <span class="meta block">${v.patient.record_no} · ${t('care.arrived', { t: hhmm(v.arrived_at) })}${v.clinician ? ` · ${v.clinician}` : ''}</span>
  <span class="vchips">${emerg(v)}${prio(v)}${status(v)}</span></span>${icon('chevron')}</a></li>`;

function board(s, c) {
  const q = c.queue;
  if (!q) return html`${err(c)}${skeleton(3)}`;
  const open = q.visits.filter((v) => OPEN.includes(v.status)), closed = q.visits.filter((v) => !OPEN.includes(v.status));
  const count = (st) => open.filter((v) => v.status === st).length;
  return html`${err(c)}<div class="card stats"><div class="stat"><b>${count('waiting')}</b><span>${t('care.st.waiting')}</span></div>
      <div class="stat"><b>${count('triaged')}</b><span>${t('care.st.triaged')}</span></div>
      <div class="stat"><b>${open.filter((v) => v.is_emergency).length}</b><span>${t('care.emergencies')}</span></div></div>
    <div class="side-cols"><div class="side-main">${open.length ? html`<ul class="list one">${open.map(ticket)}</ul>` : html`<p class="card empty art">${art3d('klinik')}${t('care.emptyQueue')}</p>`}
    ${closed.length ? html`<details class="card panel"><summary>${t('care.closedToday', { n: closed.length })}</summary><ul class="list one">${closed.map(ticket)}</ul></details>` : ''}</div>
    <aside class="side-col">${triageMix(open, false)}${canClinic(s, 'queue.manage') ? html`<section class="card panel"><h2 class="h2">${t('care.checkIn')}</h2>
      <div class="actions"><a class="btn" href="#/patients">${icon('search')} ${t('care.findPatient')}</a>${canClinic(s, 'patient.edit') ? html`<a class="btn ghost" href="#/patients/new">${icon('plus')} ${t('clinic.new')}</a>` : ''}</div></section>` : ''}
      <p class="meta">${t('care.howTo')} ${t('care.refresh')}</p></aside></div>`;
}

function noteView(n) {
  const part = (k) => (n[k] ? html`<div><dt>${t(`care.n.${k}`)}</dt><dd class="wrapword pre">${n[k]}</dd></div>` : '');
  return html`<article class="note ${n.amends ? 'amend' : ''}"><p class="meta">${n.amends ? html`<b>${t('care.amendment')}</b> · ${n.amend_reason} · ` : ''}${when(n.at)} · ${n.author || ''}</p>
    <dl class="facts">${['subjective', 'objective', 'assessment', 'plan'].map(part)}${n.diagnosis || n.icd10 ? html`<div><dt>${t('care.n.diagnosis')}</dt><dd>${n.diagnosis || ''}${n.icd10 ? html` <span class="tag">${n.icd10}</span>` : ''}</dd></div>` : ''}</dl>
    <button type="button" class="link" data-cl="amend" data-value="${n.id}">${t('care.amend')}</button></article>`;
}

function noteForm(c, amend) {
  const ta = (k, rows = 3) => html`<label class="field">${t(`care.n.${k}`)}<textarea name="${k}" rows="${rows}" maxlength="4000"></textarea></label>`;
  return html`<form class="stack" data-form="cl:note">${amend ? html`<input type="hidden" name="amends" value="${amend}"><p class="notice">${t('care.amendHelp')}</p>
      <label class="field">${t('care.amendReason')}<input name="amend_reason" required minlength="3" maxlength="300"></label>` : ''}
    ${ta('subjective')}${ta('objective')}${ta('assessment', 2)}${ta('plan')}
    <div class="two"><label class="field">${t('care.n.diagnosis')}<input name="diagnosis" maxlength="300"></label>
      <label class="field">${t('care.icd10')}<input name="icd10" maxlength="8" pattern="[A-Za-z][0-9]{2}(\\.[0-9A-Za-z]{1,4})?" placeholder="B54" autocapitalize="characters"></label></div>
    <p class="meta">${t('care.noteHelp')}</p><button class="btn block">${t(amend ? 'care.saveAmend' : 'care.saveNote')}</button>
    ${amend ? html`<button type="button" class="btn ghost block" data-cl="amend" data-value="">${t('care.cancel')}</button>` : ''}</form>`;
}

function visitScreen(s, c, id) {
  const v = c.queue?.visits.find((x) => x.id === id) || c.visit;
  if (!v) return html`${err(c)}${skeleton(2)}`;
  const clinical = canClinic(s, 'clinical.view'), open = OPEN.includes(v.status);
  const h = c.history?.find((x) => x.id === v.id);
  // Sou telefòn: yon onglè alafwa olye yon paj 4000px; sou òdinatè tout rete vizib (CSS)
  const tab = c.visitTab?.id === v.id ? c.visitTab.tab : v.status === 'waiting' ? 'triage' : 'notes';
  const tabs = ['triage', 'notes', 'rx', 'lab', 'ref'];
  const act = (name, label, kind = 'ghost') => html`<button type="button" class="btn ${kind}" data-cl="${name}" data-value="${v.id}">${label}</button>`;
  return html`${err(c)}${clinical ? allergyBanner(c) : ''}<section class="card panel visit-head ${v.is_emergency ? 'is-emergency' : ''}">
      <div class="row-top"><span class="ticket big">${v.ticket_no}</span><div class="grow"><h2 class="h2">${name(v.patient)}</h2>
        <p class="meta">${v.patient.record_no} · ${t('care.arrived', { t: hhmm(v.arrived_at) })}${v.service ? ` · ${v.service}` : ''}</p></div></div>
      <p class="vchips">${emerg(v)}${prio(v)}${status(v)}</p>
      ${clinical && v.reason ? html`<p><b>${t('care.reason')}:</b> ${v.reason}</p>` : ''}
      ${open ? html`<div class="actions">
        ${!v.is_emergency && canClinic(s, 'emergency.flag') ? act('flag', html`${icon('siren')} ${t('care.flag')}`, 'danger') : ''}
        ${['waiting', 'triaged'].includes(v.status) && canClinic(s, 'clinical.write') ? act('start', t('care.start'), '') : ''}
        ${canClinic(s, 'clinical.write') ? act('done', t('care.finish')) : ''}
        ${['waiting', 'triaged'].includes(v.status) && canClinic(s, 'queue.manage') && (!v.is_emergency || canClinic(s, 'emergency.downgrade')) ? html`${act('left', t('care.left'))}${act('cancel', t('care.cancelVisit'))}` : ''}
        ` : html`<div class="actions">`}<a class="btn ghost" href="#/patients/p/${v.patient.id}">${t('clinic.file')}</a>
        ${canClinic(s, 'invoice.view') ? html`<a class="btn ghost" href="#/billing/v/${v.id}">${icon('receipt')} ${t('bill.visitInvoice')}</a>` : ''}</div>
      ${open && canClinic(s, 'queue.manage') && c.clinicians?.length ? html`<form class="withbtn" data-form="cl:assign"><input type="hidden" name="visit" value="${v.id}">
        <label class="field grow">${t('care.assign')}<select name="user"><option value="">${t('care.nobody')}</option>${c.clinicians.map((u) => html`<option value="${u.user_id}" ${raw(u.user_id === v.clinician_id ? 'selected' : '')}>${u.email}</option>`)}</select></label>
        <button class="btn">${t('care.save')}</button></form>` : ''}
      ${v.is_emergency && open && canClinic(s, 'emergency.downgrade') ? html`<details><summary>${t('care.downgrade')}</summary><form class="stack" data-form="cl:downgrade"><input type="hidden" name="visit" value="${v.id}">
        <label class="field">${t('care.downgradeReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('care.downgrade')}</button></form></details>` : ''}
    </section>
    ${clinical ? html`<nav class="vtabbar" aria-label="${t('care.tabs')}">${tabs.map((k) => html`<button type="button" data-cl="visitTab" data-value="${k}" aria-pressed="${String(k === tab)}">${t(`care.tab.${k}`)}</button>`)}</nav>` : ''}
    <div class="vtabs" data-on="${tab}"><div class="vcol"><div data-tab="triage">
    ${open && canClinic(s, 'vitals.write') ? html`<details class="card panel" ${raw(v.status === 'waiting' ? 'open' : '')}><summary><b>${t(v.priority ? 'care.retriage' : 'care.triage')}</b></summary>
      <form class="stack" data-form="cl:triage"><input type="hidden" name="visit" value="${v.id}">
        <fieldset class="radios"><legend>${t('care.priority')}</legend><div class="tri-pick">${COLORS.map((k) => html`<label class="tri ${k}"><input type="radio" name="priority" value="${k}" required ${raw(v.priority === k ? 'checked' : '')}><span><b>${t(`care.tri.${k}`)}</b><small>${t(`care.triHelp.${k}`)}</small></span></label>`)}</div></fieldset>
        <label class="field">${t('care.reason')}<input name="reason" maxlength="300" value="${v.reason || ''}"></label>
        ${vitalsFields()}<button class="btn block">${t('care.saveTriage')}</button></form></details>` : ''}
    ${clinical ? html`<section class="card panel"><h2 class="h2">${icon('pulse')} ${t('care.vitals')}</h2>${h ? vitalsTable(h.vitals) : skeleton(1)}
      ${h && canClinic(s, 'vitals.write') && v.status !== 'cancelled' ? html`<details class="sheet"><summary><b>${t('care.addVitals')}</b></summary><form class="stack" data-form="cl:vitals"><input type="hidden" name="visit" value="${v.id}">${vitalsFields()}<button class="btn">${t('care.save')}</button></form></details>` : ''}</section>
    ${h?.emergency.length ? html`<section class="card panel"><h2 class="h2">${t('care.emergencyLog')}</h2><ul class="plain">${h.emergency.map((e) => html`<li>${when(e.at)} · ${t(`care.ev.${e.action}`)}${e.reason ? ` · ${e.reason}` : ''} · ${e.by || ''}</li>`)}</ul></section>` : ''}</div>
    <div data-tab="lab">${labSection(s, c, v)}</div><div data-tab="ref">${referralSection(s, c, v)}</div></div><div class="vcol">
    <section class="card panel" data-tab="notes"><h2 class="h2">${t('care.consult')}</h2>
      ${h ? (h.notes.length ? h.notes.map(noteView) : html`<p class="meta">${t('care.noNotes')}</p>`) : skeleton(1)}
      ${h && canClinic(s, 'clinical.write') && v.status !== 'cancelled' ? noteForm(c, c.amend) : ''}</section>
    <div data-tab="rx">${rxSection(s, c, v)}</div></div></div>
    ${rxPrint(s, c)}${refPrint(s, c)}${labPrint(s, c)}`
    : html`<p class="card panel meta">${t('clinic.medicalHidden')}</p>`}`;
}

export function queueScreen(s) {
  const c = s.clinic, [kind, id] = s.sub || [];
  if (!canClinic(s, 'patient.view')) return html`${appbar(s, t('care.queue'), '')}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  if (kind === 'v') return html`${appbar(s, t('care.visit'), est(s), '#/queue')}<div class="content narrow">${visitScreen(s, c, id)}</div>`;
  return html`${appbar(s, t('care.queue'), est(s))}<div class="content narrow">${statusline(s)}<section>${board(s, c)}</section></div>`;
}

// Bouton sou dosye pasyan an: fè l antre nan fil la, ijans, randevou
export function patientCareActions(s, c, p) {
  const services = (c.setup?.services || []).filter((x) => x.is_active);
  return html`<section class="card panel"><h2 class="h2">${t('care.queue')}</h2>
    ${canClinic(s, 'queue.manage') ? html`<form class="withbtn" data-form="cl:checkin"><input type="hidden" name="patient" value="${p.id}">
      ${services.length ? html`<label class="field grow">${t('care.service')}<select name="service"><option value="">${t('care.noService')}</option>${services.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select></label>` : ''}
      <button class="btn">${icon('clock')} ${t('care.checkIn')}</button></form>` : ''}
    ${canClinic(s, 'emergency.flag') ? html`<button type="button" class="btn danger" data-cl="emergencyIn" data-value="${p.id}">${icon('siren')} ${t('care.emergencyIn')}</button>` : ''}
    ${canClinic(s, 'queue.manage') ? html`<a class="btn ghost" href="#/appointments/new/${p.id}">${icon('calendar')} ${t('care.book')}</a>` : ''}</section>`;
}

// Istwa medikal la sou dosye pasyan an
export function patientHistory(c) {
  if (!c.history) return skeleton(1);
  if (!c.history.length) return html`<p class="meta">${t('care.noVisits')}</p>`;
  return html`<ul class="list one">${c.history.map((v) => html`<li><a class="card row" href="#/queue/v/${v.id}"><span class="grow block"><b>${when(v.arrived_at)}</b>
    <span class="meta block">${[v.service, v.reason, v.notes.at(-1)?.diagnosis].filter(Boolean).join(' · ')}</span><span class="vchips">${emerg(v)}${prio(v)}${status(v)}</span></span>${icon('chevron')}</a></li>`)}</ul>`;
}

// ---------- Randevou ----------
const dayLabel = (d) => longDate(d, false);
function apptForm(s, c, pid) {
  const p = c.file?.patient?.id === pid ? c.file.patient : null;
  const services = (c.setup?.services || []).filter((x) => x.is_active);
  return html`<form class="card panel stack" data-form="cl:appt"><input type="hidden" name="patient_id" value="${pid}">
    ${p ? html`<p>${name(p)} <span class="meta">${p.record_no}</span></p>` : skeleton(1)}
    <div class="two"><label class="field">${t('care.date')}<input name="date" type="date" required min="${c.appts?.today || ''}" value="${c.appts?.day || ''}"></label>
      <label class="field">${t('care.time')}<input name="time" type="time" required step="300" value="08:00"></label></div>
    <div class="two">${services.length ? html`<label class="field">${t('care.service')}<select name="service_id"><option value="">${t('care.noService')}</option>${services.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select></label>` : ''}
      ${c.clinicians?.length ? html`<label class="field">${t('care.clinician')}<select name="clinician_id"><option value="">${t('care.nobody')}</option>${c.clinicians.map((u) => html`<option value="${u.user_id}">${u.email}</option>`)}</select></label>` : ''}</div>
    <label class="field">${t('care.apptNote')}<input name="note" maxlength="200"></label><p class="meta">${t('care.apptNoteHelp')}</p>
    <button class="btn block">${t('care.book')}</button></form>`;
}
// Mesaj la pa di ni sèvis la ni rezon vizit la: yon lòt moun ka li telefòn nan.
function remindRow(s, c, x, kind) {
  const wa = waNumber(x.patient.phone), day = x.starts_at && new Date(x.starts_at).toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' });
  const text = t(`rem.msg.${kind}`, { n: x.patient.first_name, e: s.account?.establishment.name || 'BN Santé', d: formatDate(day), h: hhmm(x.starts_at) });
  return html`<li><div class="grow">${name(x.patient)}<p class="meta">${kind === 'next' ? hhmm(x.starts_at) : formatDate(day)}, ${x.patient.phone || t('rem.noPhone')}</p>
      ${c.remind.sent.includes(x.id) ? html`<span class="tag ok">${t('rem.opened')}</span>` : ''}</div>
    <div class="actions">${x.patient.phone ? html`<a class="btn ghost" href="tel:${x.patient.phone.replace(/[^\d+]/g, '')}">${t('rem.call')}</a>` : ''}
      ${wa ? html`<a class="btn" target="_blank" rel="noopener noreferrer" data-cl="reminded" data-value="${x.id}" href="https://wa.me/${wa}?text=${encodeURIComponent(text)}">WhatsApp</a>` : ''}
      ${kind === 'missed' ? html`<a class="btn ghost" href="#/appointments/new/${x.patient.id}">${t('care.book')}</a>` : ''}</div></li>`;
}
function remindScreen(s, c) {
  const r = c.remind, list = (kind) => html`<section class="card panel"><h2 class="h2">${t(`rem.${kind}`)}${r?.lists?.[kind].length ? ` (${r.lists[kind].length})` : ''}</h2>
    ${!r?.lists ? (c.error ? '' : skeleton(1)) : r.lists[kind].length ? html`<ul class="plain remind">${r.lists[kind].map((x) => remindRow(s, c, x, kind))}</ul>` : html`<p class="meta">${t(`rem.${kind}None`)}</p>`}</section>`;
  return html`${appbar(s, t('rem.title'), est(s), '#/appointments')}<div class="content narrow stack">${statusline(s)}${err(c)}${list('next')}${list('missed')}<p class="meta">${t('rem.help')}</p></div>`;
}
export function appointmentsScreen(s) {
  const c = s.clinic, [kind, pid] = s.sub || [];
  if (!canClinic(s, 'patient.view')) return html`${appbar(s, t('care.appointments'), '')}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  if (kind === 'new') return html`${appbar(s, t('care.book'), est(s), `#/patients/p/${pid}`)}<div class="content narrow">${err(c)}${apptForm(s, c, pid)}</div>`;
  if (kind === 'remind' && canClinic(s, 'queue.manage')) return remindScreen(s, c);
  const a = c.appts;
  return html`${appbar(s, t('care.appointments'), est(s))}<div class="content narrow">${statusline(s)}<section class="stack">
    ${a ? html`<div class="daynav card"><button type="button" class="iconbtn" data-cl="day" data-value="-1" aria-label="${t('care.prevDay')}">${icon('back')}</button>
      <b class="grow">${dayLabel(a.day)}</b>${a.day !== a.today ? html`<button type="button" class="link" data-cl="day" data-value="0">${t('care.today')}</button>` : ''}
      <button type="button" class="iconbtn flip" data-cl="day" data-value="1" aria-label="${t('care.nextDay')}">${icon('back')}</button></div>` : ''}
    ${err(c)}<div class="side-cols"><div class="side-main">${!a?.list ? skeleton(2) : a.list.length ? html`<ul class="list one">${a.list.map((x) => html`<li class="card panel appt ${x.status}">
      <div class="row-top"><span class="time">${hhmm(x.starts_at)}</span><div class="grow">${name(x.patient)}<p class="meta">${[x.patient.record_no, x.service, x.clinician, x.note].filter(Boolean).join(' · ')}</p></div>
      <span class="tag ${x.status === 'arrived' ? 'ok' : x.status === 'booked' ? 'low' : ''}">${t(`care.ap.${x.status}`)}</span></div>
      ${x.status === 'booked' && canClinic(s, 'queue.manage') ? html`<div class="actions"><button type="button" class="btn" data-cl="arrive" data-value="${x.id}">${t('care.arrive')}</button>
        <button type="button" class="btn ghost" data-cl="noShow" data-value="${x.id}">${t('care.noShow')}</button><button type="button" class="btn ghost" data-cl="apptCancel" data-value="${x.id}">${t('care.cancelAppt')}</button></div>` : ''}</li>`)}</ul>`
      : html`<p class="card empty art">${art3d('pasyan')}${t('care.noAppts')}</p>`}
    </div><aside class="side-col">${canClinic(s, 'queue.manage') ? html`<section class="card panel"><h2 class="h2">${t('care.book')}</h2><p class="meta">${t('care.bookHow')}</p>
      <div class="actions"><a class="btn" href="#/patients">${icon('search')} ${t('care.findPatient')}</a><a class="btn ghost" href="#/appointments/remind">${icon('clock')} ${t('rem.title')}</a></div></section>` : ''}</aside></div></section></div>`;
}
