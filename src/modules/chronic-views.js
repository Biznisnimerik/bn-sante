// Swivi maladi kwonik (0039). Aplikasyon an konpare chif yo ak objektif klinisyen an te mete; li pa bay okenn dyagnostik.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { CONDITIONS, dueState, measures, targetState, latest, plot } from '../core/chronic.js';
import { waNumber } from '../core/reminders.js';
import { icon } from '../design/icons.js';
import { appbar, art3d, statusline, skeleton, formatDate } from './ui.js';
import { sheet, patientFields } from './sheet.js';
import { canClinic } from './clinic-views.js';

export const seesChronic = (s) => (s.account?.establishment.kind || 'clinic') === 'clinic' && canClinic(s, 'clinical.view');
const num = (v) => (v == null ? '' : String(Math.round(v * 10) / 10).replace('.', ','));
const names = (f) => f.conditions.map((k) => (k === 'other' ? f.other : t(`chr.c.${k}`))).join(', ');
const bpOf = (v) => (v.bp_sys ? `${v.bp_sys}/${v.bp_dia}` : '');
const range = (a, b) => (a != null && b != null ? `${a}-${b}` : a != null ? `≥ ${a}` : b != null ? `≤ ${b}` : '');
const goals = (f) => [['bp', f.bp_sys_max && `≤ ${f.bp_sys_max}/${f.bp_dia_max}`, 'mmHg'], ['glucose', range(f.glucose_min, f.glucose_max), 'mg/dL'], ['hba1c', f.hba1c_max != null && `≤ ${num(f.hba1c_max)}`, '%']].filter(([, v]) => v);
const input = (name, label, attrs = '', value = '') => html`<label class="field">${label}<input name="${name}" ${raw(attrs)} value="${value ?? ''}"></label>`;
const number = (name, label, min, max, value, step = '1') => input(name, label, `type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}"`, value);

// Animasyon grafik yo jwe yon sèl fwa: si paj la re-desine nan mitan, li kontinye kote l te ye a
const born = new Map();
const grow = (key) => { if (!born.has(key)) born.set(key, Date.now()); const e = Date.now() - born.get(key); return raw(e < 1200 ? `data-go style="--e:-${e}ms"` : ''); };

// ---------- Grafik ----------
/** series = [[kle koulè, etikèt, valè…]]; goal = valè liy objektif yo */
function chart(key, title, unit, checks, series, goal, goalText) {
  const rows = checks.filter((k) => !k.void_reason && series.some(([, , f]) => f(k) != null)).slice(-12);
  if (!rows.length) return '';
  const p = plot(rows.map((k) => k.seen_on), series.map(([, , f]) => rows.map(f)), goal), last = rows.at(-1);
  return html`<figure class="ch-fig"><figcaption><b>${title}</b> <span class="meta">${unit}</span>${series.length > 1 ? html`<span class="ch-legend">${series.map(([c, l]) => html`<span><i class="${c}"></i>${l}</span>`)}</span>` : ''}</figcaption>
    <div class="ch-plot" role="img" aria-label="${t('chr.chartAria', { n: rows.length, m: title, v: series.map(([, , f]) => num(f(last))).join('/'), d: formatDate(last.seen_on) })}" ${grow(`${key}:${rows.length}`)}>
      <span class="ch-y" style="top:0">${num(p.hi)}</span><span class="ch-y" style="top:100%">${num(p.lo)}</span>
      ${goal.map((v) => html`<i class="ch-goal" style="top:${p.y(v)}%"></i>`)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${p.lines.map((l, i) => html`<polyline class="${series[i][0]}" points="${l.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(' ')}"/>`)}</svg>
      ${p.lines.map((l, i) => l.map((q) => html`<span class="ch-dot ${series[i][0]} ${q.x > 70 ? 'end' : ''}" style="left:${q.x}%;top:${q.y}%" data-tip="${formatDate(rows[q.i].seen_on)}: ${num(q.v)} ${unit}"></span>`))}</div>
    <p class="ch-x meta"><span>${formatDate(rows[0].seen_on)}</span>${rows.length > 1 ? html`<span>${formatDate(last.seen_on)}</span>` : ''}</p>
    ${goal.length ? html`<p class="meta ch-goaltext"><i></i>${t('chr.goalLine', { v: goalText })}</p>` : ''}</figure>`;
}
const charts = (f) => {
  const has = (v) => v != null, two = [f.glucose_min, f.glucose_max].filter(has);
  return html`<div class="ch-charts">${[
    chart(`${f.id}:bp`, t('chr.bp'), 'mmHg', f.checks, [['a', t('chr.sysS'), (k) => k.bp_sys], ['b', t('chr.diaS'), (k) => k.bp_dia]], has(f.bp_sys_max) ? [f.bp_sys_max, f.bp_dia_max] : [], `≤ ${f.bp_sys_max}/${f.bp_dia_max}`),
    chart(`${f.id}:gl`, t('chr.glucoseFast'), 'mg/dL', f.checks, [['a', '', (k) => (k.glucose_when === 'fasting' ? k.glucose : null)]], two, range(f.glucose_min, f.glucose_max)),
    chart(`${f.id}:a1`, t('chr.hba1c'), '%', f.checks, [['a', '', (k) => k.hba1c]], has(f.hba1c_max) ? [Number(f.hba1c_max)] : [], `≤ ${num(f.hba1c_max)}`),
    chart(`${f.id}:kg`, t('chr.weight'), 'kg', f.checks, [['a', '', (k) => k.weight_kg]], [])]}</div>`;
};

// ---------- Fòm ----------
function fileForm(p, f, today) {
  return html`<form class="stack" data-form="cl:chronic"><input type="hidden" name="patient" value="${p.id}"><input type="hidden" name="id" value="${f?.id || ''}">
    <fieldset class="ch-conds"><legend>${t('chr.conditions')}</legend>${CONDITIONS.map((k) => html`<label class="check"><input type="checkbox" name="c_${k}" value="1" ${raw(f?.conditions.includes(k) ? 'checked' : '')}> ${t(`chr.c.${k}`)}</label>`)}</fieldset>
    ${input('other', t('chr.otherName'), 'maxlength="80"', f?.other)}
    <h3 class="h3">${t('chr.goals')}</h3><p class="meta">${t('chr.goalsHelp')}</p>
    <div class="pair">${number('bp_sys_max', t('chr.goalSys'), 80, 220, f?.bp_sys_max)}${number('bp_dia_max', t('chr.goalDia'), 40, 140, f?.bp_dia_max)}</div>
    <div class="pair">${number('glucose_min', t('chr.goalGlMin'), 40, 200, f?.glucose_min)}${number('glucose_max', t('chr.goalGlMax'), 60, 400, f?.glucose_max)}</div>
    <div class="pair">${number('hba1c_max', t('chr.goalA1c'), 4, 15, f?.hba1c_max, '0.1')}${input('next_on', t('chr.next'), `type="date" ${f ? '' : `min="${today}"`}`, f?.next_on)}</div>
    <label class="field">${t('chr.notes')}<textarea name="notes" maxlength="1000" rows="3">${f?.notes || ''}</textarea></label>
    ${f ? html`<label class="field">${t('chr.state')}<select name="closed_reason"><option value="">${t('chr.ongoing')}</option>${['transferred', 'moved', 'died', 'other'].map((k) => html`<option value="${k}">${t(`chr.close.${k}`)}</option>`)}</select></label>` : ''}
    <button class="btn">${t('ctl.save')}</button></form>`;
}
function checkForm(f, x) {
  const v = x.triage || {};
  return html`<form class="stack" data-form="cl:chronicCheck"><input type="hidden" name="file" value="${f.id}">
    ${x.triage ? html`<p class="notice">${t('chr.fromTriage')}</p>` : ''}
    <div class="pair">${input('seen_on', t('chr.date'), `type="date" required max="${x.today}"`, x.today)}${number('weight_kg', t('chr.weightKg'), 0.3, 400, v.weight_kg, 'any')}</div>
    <div class="pair">${number('bp_sys', t('chr.sys'), 40, 300, v.bp_sys)}${number('bp_dia', t('chr.dia'), 20, 200, v.bp_dia)}</div>
    <div class="pair">${number('glucose', t('chr.glucoseMg'), 10, 1500)}<label class="field">${t('chr.when')}<select name="glucose_when"><option value="fasting">${t('chr.when.fasting')}</option><option value="other">${t('chr.when.other')}</option></select></label></div>
    <div class="pair">${number('hba1c', t('chr.hba1cP'), 3, 20, '', '0.1')}<label class="field">${t('chr.meds')}<select name="meds"><option value="">${t('chr.meds.none')}</option>${['yes', 'some', 'no'].map((k) => html`<option value="${k}">${t(`chr.meds.${k}`)}</option>`)}</select></label></div>
    ${input('next_on', t('chr.next'), 'type="date"', f.next_on > x.today ? f.next_on : '')}
    <label class="field">${t('chr.notes')}<textarea name="notes" maxlength="1000" rows="3"></textarea></label><button class="btn">${t('chr.saveCheck')}</button></form>`;
}
function checkTable(f, write) {
  const list = f.checks.filter((k) => write !== null || !k.void_reason).slice().reverse().slice(0, write === null ? 12 : undefined);
  if (!list.length) return html`<p class="meta">${t('chr.noChecks')}</p>`;
  const cell = (k, m, text) => { const ok = measures(f, k)[m]; return html`<td>${text}${ok === false && text ? html` <small class="ch-off">${t('chr.off')}</small>` : ''}</td>`; };
  return html`<div class="table-scroll" tabindex="0"><table class="rep preg"><thead><tr>${['date', 'bp', 'glucoseS', 'hba1c', 'weight', 'medsS'].map((k) => html`<th scope="col">${t(`chr.${k}`)}</th>`)}</tr></thead><tbody>${list.map((k) => html`
    <tr class="${k.void_reason ? 'voided' : ''}"><td>${formatDate(k.seen_on)}</td>${cell(k, 'bp', bpOf(k))}
      ${k.glucose_when === 'other' ? html`<td>${k.glucose} <small>${t('chr.notFasting')}</small></td>` : cell(k, 'glucose', num(k.glucose))}${cell(k, 'hba1c', num(k.hba1c))}<td>${num(k.weight_kg)}</td><td>${k.meds ? t(`chr.meds.${k.meds}`) : ''}</td></tr>
    ${k.notes || k.void_reason || write ? html`<tr class="jot"><td colspan="6">${k.notes || ''}${k.void_reason ? html` <b>${t('preg.voided', { r: k.void_reason })}</b>` : write ? html`<details><summary class="link">${t('chr.void')}</summary>
      <form class="withbtn" data-form="cl:chronicVoid"><input type="hidden" name="id" value="${k.id}"><label class="field grow">${t('preg.voidReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('chr.void')}</button></form></details>` : ''}</td></tr>` : ''}`)}</tbody></table></div>`;
}
const DUE_TAG = { late: 'out', soon: 'low', ok: 'ok', none: '' };
const dueTag = (next, today) => { const d = dueState(next, today); return html`<span class="tag ${DUE_TAG[d]}">${t(`chr.due.${d}`)}</span>`; };

/** Nan dosye pasyan an. */
export function chronicSection(s, c, p) {
  if (!c.file?.clinical_access) return '';
  const title = html`<h2 class="h2">${t('chr.title')}</h2>`, x = c.chronicFor === p.id ? c.chronic : null;
  if (!x) return html`<section class="card panel">${title}${skeleton(1)}</section>`;
  if (!x.items) return x.error ? html`<section class="card panel">${title}<p class="notice" role="alert">${t(x.error)}</p></section>` : '';
  const f = x.items.find((i) => i.status === 'open'), old = x.items.filter((i) => i !== f), write = canClinic(s, 'clinical.write');
  return html`<section class="card panel ch-card ${f ? 'wide' : ''}"><div class="section-head">${title}${f ? html`<button type="button" class="btn ghost" data-cl="printChronic" data-value="${f.id}">${icon('receipt')} ${t('rx.print')}</button>` : ''}</div>
    ${f ? html`<p><b>${names(f)}</b></p>
      <dl class="preg-now">${goals(f).map(([k, v, u]) => html`<div><dt>${t(`chr.goal.${k}`)}</dt><dd>${v} <small>${u}</small></dd></div>`)}
        <div><dt>${t('chr.next')}</dt><dd>${f.next_on ? formatDate(f.next_on) : t('chr.due.none')}${f.next_on ? html` ${dueTag(f.next_on, x.today)}` : ''}</dd></div></dl>
      ${goals(f).length ? '' : html`<p class="notice">${t('chr.noGoals')}</p>`}${f.notes ? html`<p class="pre">${f.notes}</p>` : ''}
      ${charts(f)}${c.chronicOps.some((o) => o.payload.file === f.id) ? html`<p class="notice" role="status">${t('chr.waitingOne', { n: c.chronicOps.filter((o) => o.payload.file === f.id).length })} <a href="#/chronic">${t('chr.title')}</a></p>` : ''}${write ? html`<details class="sheet" ${raw(f.checks.length ? '' : 'open')}><summary><b>${t('chr.addCheck')}</b></summary>${checkForm(f, x)}</details>` : ''}
      <h3 class="h3">${t('chr.checks')}</h3>${checkTable(f, write)}
      ${canClinic(s, 'queue.manage') ? html`<a class="btn ghost block" href="#/appointments/new/${p.id}">${icon('calendar')} ${t('care.book')}</a>` : ''}
      ${write ? html`<details class="sheet"><summary><b>${t('chr.edit')}</b></summary>${fileForm(p, f, x.today)}</details>` : ''}<p class="meta">${t('chr.notice')}</p>`
    : html`<p class="meta">${t('chr.none')}</p>${write ? html`<details class="sheet"><summary><b>${t('chr.open')}</b></summary>${fileForm(p, null, x.today)}</details>` : ''}`}
    ${old.map((o) => html`<details><summary>${names(o)}, ${t(`chr.close.${o.closed_reason}`)}, ${formatDate(o.closed_on)}</summary>${checkTable(o, false)}</details>`)}</section>`;
}

export function chronicPrint(s, c) {
  const f = c.chronic?.items?.find((x) => x.id === c.printChronic), p = c.file?.patient;
  if (!f || !p || c.chronicFor !== p.id) return '';
  return sheet(s, { title: t('chr.paper'), no: p.record_no, date: c.chronic.today, note: t('chr.notice'),
    fields: patientFields(p, [[t('chr.conditions'), names(f)], ...goals(f).map(([k, v, u]) => [t(`chr.goal.${k}`), html`<b>${v}</b> ${u}`]), [t('chr.next'), f.next_on ? html`<b>${formatDate(f.next_on)}</b>` : '____________________']]),
    body: html`<h2>${t('chr.checks')}</h2>${checkTable(f, null)}` });
}

// ---------- Paj swivi a ----------
const FILTERS = ['all', 'late', 'soon', 'none', 'out'];
const match = (f, k, today) => k === 'all' || (k === 'out' ? targetState(f) === 'out' : dueState(f.next_on, today) === k);
function donut(parts, total, center, label) {
  let at = 0;
  return html`<div class="ch-donut" ${grow('donut')}><svg viewBox="0 0 42 42" aria-hidden="true"><circle class="bg" cx="21" cy="21" r="16"/>${parts.filter(([, v]) => v).map(([k, v]) => {
    const w = (v / total) * 100, o = -at; at += w;
    return html`<circle class="${k}" cx="21" cy="21" r="16" pathLength="100" stroke-dasharray="${Math.max(w - (w < 100 ? 1.5 : 0), 0.5)} 100" stroke-dashoffset="${o}"/>`;
  })}</svg><p><b>${center}</b><span>${label}</span></p></div>`;
}
function summary(q) {
  const n = (k) => q.items.filter((f) => match(f, k, q.today)).length, all = q.items.length;
  const ins = q.items.filter((f) => targetState(f) === 'in').length, out = n('out'), parts = [['in', ins], ['out', out], ['none', all - ins - out]];
  const due = [['late', n('late')], ['soon', n('soon')], ['ok', n('ok')], ['none', n('none')]];
  return html`<div class="ch-sum"><section class="card panel"><h2 class="h2">${t('chr.sumGoals')}</h2><div class="ch-goals">${donut(parts, all, ins + out ? `${ins}/${ins + out}` : '0', t('chr.inGoal'))}
      <ul class="plain ch-key">${parts.map(([k, v]) => html`<li><i class="${k}"></i><span class="grow">${t(`chr.t.${k}`)}</span><b>${v}</b></li>`)}</ul></div></section>
    <section class="card panel"><div class="section-head"><h2 class="h2">${t('chr.sumVisits')}</h2>${art3d('pasyan')}</div><ul class="plain ch-bars" ${grow('bars')}>${due.map(([k, v]) => html`<li><span>${t(`chr.due.${k}`)}</span><b>${v}</b><i class="${k}"><u style="--w:${(v / all) * 100}%"></u></i></li>`)}</ul></section></div>`;
}
/** Vizit ki rete sou aparèy la: sa k ap tann, ak sa sèvè a refize. */
function kept(ops, today) {
  if (!ops.length) return '';
  const wait = ops.filter((o) => o.status === 'pending').length, bad = ops.filter((o) => o.status !== 'pending');
  return html`${wait ? html`<p class="notice" role="status">${t('chr.waiting', { n: wait })}</p>` : ''}${bad.map(({ seq, reason, payload: { patient: p, check: k } }) => html`<section class="card panel stack"><p class="row-top"><b class="grow">${p.last_name} ${p.first_name}</b><span class="tag out">${t('off.review')}</span></p>
    <p class="meta">${formatDate(k.seen_on)}${k.bp_sys ? html`, ${t('chr.bp')} ${bpOf(k)}` : ''}${k.glucose ? html`, ${t('chr.glucoseS')} ${k.glucose}` : ''}</p><p class="notice danger" role="alert">${t(reason || 'error.generic')}</p>
    <form class="stack" data-form="cl:chronicFix"><input type="hidden" name="seq" value="${seq}">${input('next_on', t('chr.next'), 'type="date"', k.next_on > today ? k.next_on : '')}<button class="btn">${t('sync.retry')}</button></form>
    <details><summary>${t('chr.drop')}</summary><form class="stack" data-form="cl:chronicDrop"><input type="hidden" name="seq" value="${seq}"><p class="meta">${t('off.discardHelp')}</p>${input('reason', t('inv.f.reason'), 'required minlength="3" maxlength="300"')}<button class="btn danger">${t('sync.discardConfirm')}</button></form></details></section>`)}`;
}
function row(s, q, f) {
  const m = measures(f, f), p = f.patient, wa = waNumber(p.phone), late = dueState(f.next_on, q.today) === 'late';
  const val = (k, text, u) => (text ? html`<span class="${m[k] === false ? 'ch-off' : ''}">${t(`chr.${k}`)} ${text} ${u}${m[k] === false ? html`, ${t('chr.off')}` : ''}</span>` : '');
  // Mesaj la pa janm nonmen maladi a: yon lòt moun ka li telefòn nan
  const text = t('chr.msg', { n: p.first_name, e: s.account?.establishment.name || 'BN Santé' });
  return html`<li class="card panel ch-row"><p class="row-top"><a class="grow" href="#/patients/p/${p.id}"><b>${p.last_name} ${p.first_name}</b><span class="meta block">${p.record_no}, ${names(f)}</span></a>${dueTag(f.next_on, q.today)}</p>
    <p class="ch-vals">${val('bp', bpOf(f), 'mmHg')}${val('glucose', num(f.glucose), 'mg/dL')}${val('hba1c', num(f.hba1c), '%')}</p>
    <p class="meta">${f.last_on ? t('chr.lastOn', { d: formatDate(f.last_on) }) : t('chr.noChecks')}${f.next_on ? ` ${t('chr.nextOn', { d: formatDate(f.next_on) })}` : ''}</p>
    ${f.waiting ? html`<p class="notice">${t('chr.waitingOne', { n: f.waiting })}</p>` : ''}
    ${canClinic(s, 'clinical.write') ? html`<button type="button" class="btn ghost" data-cl="chronicForm" data-value="${f.id}" aria-expanded="${String(s.clinic.chronicForm === f.id)}">${t('chr.addCheck')}</button>${s.clinic.chronicForm === f.id ? checkForm(f, q) : ''}` : ''}
    ${late && p.phone ? html`<div class="actions"><a class="btn ghost" href="tel:${p.phone.replace(/[^\d+]/g, '')}">${icon('phone')} ${t('rem.call')}</a>${wa ? html`<a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/${wa}?text=${encodeURIComponent(text)}">WhatsApp</a>` : ''}</div>` : ''}</li>`;
}
export function chronicScreen(s) {
  const c = s.clinic, q = c.chronicList;
  const top = html`${appbar(s, t('chr.title'), s.account?.establishment.name || t('demo.badge'), '#/more')}`;
  if (!seesChronic(s)) return html`${top}<div class="content"><p class="card panel">${t('error.denied')}</p></div>`;
  const pick = c.chronicPick || 'all', shown = q ? q.items.filter((f) => match(f, pick, q.today)) : [];
  return html`${top}<div class="content stack">${statusline(s)}${c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : ''}
    ${kept(c.chronicOps, q?.today || '')}${q?.savedAt ? html`<p class="notice" role="status">${t('chr.copy', { d: new Date(q.savedAt).toLocaleString('fr-HT', { timeZone: 'America/Port-au-Prince', dateStyle: 'short', timeStyle: 'short' }) })}</p>` : ''}
    ${!q ? (c.error ? '' : skeleton(3)) : !q.items.length ? html`<div class="card empty art">${art3d('pasyan')}<p>${t('chr.empty')}</p><a class="btn" href="#/patients">${icon('search')} ${t('care.findPatient')}</a></div>` : html`${summary(q)}
      <div class="chips" role="group" aria-label="${t('chr.filter')}">${FILTERS.map((k) => html`<button type="button" aria-pressed="${String(k === pick)}" data-cl="chronicPick" data-value="${k}">${t(`chr.f.${k}`)} (${q.items.filter((f) => match(f, k, q.today)).length})</button>`)}</div>
      ${shown.length ? html`<ul class="list ch-list">${shown.slice(0, 100).map((f) => row(s, q, f))}</ul>` : html`<p class="card panel">${t('chr.filterEmpty')}</p>`}
      ${shown.length > 100 ? html`<p class="meta">${t('chr.more', { n: shown.length })}</p>` : ''}${q.total > q.items.length ? html`<p class="notice">${t('chr.cut', { n: q.items.length, a: q.total })}</p>` : ''}
      <p class="meta">${t('chr.notice')}</p>`}</div>`;
}
