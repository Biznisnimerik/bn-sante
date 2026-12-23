// Kontwòl: tanperati frijidè ak dat lisans (0033_controls.sql). Limit ak rapèl yo se responsab la ki mete yo.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { icon } from '../design/icons.js';
import { appbar, formatDate, skeleton } from './ui.js';

const role = (s) => s.account?.role || 'owner';
export const seesControls = (s) => Boolean(s.account && can(role(s), 'stock.view'));
const manages = (s) => can(role(s), 'stock.adjust.approve');
const when = (iso) => new Date(iso).toLocaleString('fr-HT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Port-au-Prince' });
const deg = (n) => `${String(Number(n)).replace('.', ',')} °C`;
/** "4,5" oswa "-20" → nonm; sinon null. */
export const parseTemp = (v) => (/^-?\d{1,2}([.,]\d)?$/.test(String(v).trim()) ? Number(String(v).trim().replace(',', '.')) : null);
export const outOfRange = (r) => Number(r.temp_c) < Number(r.min_c) || Number(r.temp_c) > Number(r.max_c);
/** Jou ki rete anvan yon dat (0 = jodi a, negatif = pase). */
export const daysLeft = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / 864e5);
export const licenceState = (l, today) => { const n = daysLeft(l.expires_on, today); return n < 0 ? 'expired' : n <= l.remind_days ? 'soon' : 'ok'; };
export const lastReading = (x, id) => x.readings.find((r) => r.point_id === id);
/** Sa ki merite atansyon sou akèy la: lisans pou renouvle, dènye tanperati andeyò limit. */
export const controlAlerts = (x) => (x?.ready ? [...x.licences.filter((l) => licenceState(l, x.today) !== 'ok').map((l) => t(licenceState(l, x.today) === 'expired' ? 'ctl.aExpired' : 'ctl.aSoon', { n: l.name, d: formatDate(l.expires_on) })),
  ...x.points.map((p) => [p, lastReading(x, p.id)]).filter(([, r]) => r && outOfRange(r)).map(([p, r]) => t('ctl.aTemp', { n: p.name, d: deg(r.temp_c) }))] : []);
export const controlNotice = (s) => { const a = controlAlerts(s.controls); return a.length ? html`<a class="notice danger ctl-notice" href="#/controls">${icon('alert')}<span>${a.slice(0, 3).map((m) => html`<span class="block">${m}</span>`)}</span></a>` : ''; };

const TONE = { ok: 'ok', soon: 'low', expired: 'out' };
const temp = (name, label, value = '') => html`<label class="field">${label}<span class="unit-in"><input name="${name}" autocomplete="off" maxlength="5" required pattern="-?[0-9]{1,2}([.,][0-9])?" value="${value === '' ? '' : String(Number(value)).replace('.', ',')}"><small aria-hidden="true">°C</small></span></label>`;

function pointForm(p, off) {
  return html`<form class="stack" data-form="ctl:point"><input type="hidden" name="id" value="${p?.id || ''}">
    <label class="field">${t('ctl.pointName')}<input name="name" maxlength="80" required value="${p?.name || ''}"></label>${temp('min_c', t('ctl.min'), p?.min_c ?? '')}${temp('max_c', t('ctl.max'), p?.max_c ?? '')}
    <div class="btnrow"><button class="btn" ${off}>${t('ctl.save')}</button>${p ? html`<button type="button" class="btn ghost" data-ctl="point" data-id="${p.id}" ${off}>${t('ctl.remove')}</button>` : ''}</div></form>`;
}
function licenceForm(l, off) {
  return html`<form class="stack" data-form="ctl:licence"><input type="hidden" name="id" value="${l?.id || ''}">
    <label class="field">${t('ctl.licName')}<input name="name" maxlength="120" required value="${l?.name || ''}"></label>
    <label class="field">${t('ctl.licNo')}<input name="number" maxlength="80" value="${l?.number || ''}"></label>
    <label class="field">${t('ctl.expires')}<input type="date" name="expires_on" required value="${l?.expires_on || ''}"></label>
    <label class="field">${t('ctl.remind')}<input type="number" name="remind_days" min="0" max="365" step="1" inputmode="numeric" required value="${l?.remind_days ?? 30}"></label>
    <div class="btnrow"><button class="btn" ${off}>${t('ctl.save')}</button>${l ? html`<button type="button" class="btn ghost" data-ctl="licence" data-id="${l.id}" ${off}>${t('ctl.remove')}</button>` : ''}</div></form>`;
}

function body(s, x) {
  const off = raw(x.busy || !s.online ? 'disabled' : ''), boss = manages(s);
  const edit = (row, form) => (boss ? html`<li><details><summary>${row}</summary>${form}</details></li>` : html`<li class="place-row">${row}</li>`);
  return html`<div class="two"><section class="card panel"><div class="section-head"><h2>${t('ctl.temps')}</h2></div>
      ${x.points.length ? html`<form class="stack" data-form="ctl:read">
        <label class="field">${t('ctl.point')}<select name="point" required>${x.points.map((p) => html`<option value="${p.id}">${p.name} (${deg(p.min_c)} – ${deg(p.max_c)})</option>`)}</select></label>
        ${temp('temp', t('ctl.temp'))}<label class="field">${t('ctl.note')}<input name="note" maxlength="300"></label><button class="btn" ${off}>${t('ctl.record')}</button></form>
        <ul class="plain ctl-list">${x.points.map((p) => { const r = lastReading(x, p.id); return edit(html`<span class="grow block"><b>${p.name}</b><span class="meta block">${r ? `${deg(r.temp_c)}, ${when(r.read_at)}` : t('ctl.noReading')}</span></span>${r ? html`<span class="tag ${outOfRange(r) ? 'out' : 'ok'}">${t(outOfRange(r) ? 'ctl.out' : 'ctl.in')}</span>` : ''}`, pointForm(p, off)); })}</ul>` : html`<p class="meta">${t(boss ? 'ctl.noPoint' : 'ctl.noPointStaff')}</p>`}
      ${boss ? html`<details class="sheet"><summary><b>${t('ctl.addPoint')}</b></summary>${pointForm(null, off)}</details>` : ''}</section>
    ${boss ? html`<section class="card panel"><div class="section-head"><h2>${t('ctl.licences')}</h2></div>
      ${x.licences.length ? html`<ul class="plain ctl-list">${x.licences.map((l) => { const st = licenceState(l, x.today); return edit(html`<span class="grow block"><b>${l.name}</b><span class="meta block">${l.number ? `${l.number}, ` : ''}${t('ctl.until', { d: formatDate(l.expires_on) })}</span></span><span class="tag ${TONE[st]}">${t(`ctl.st.${st}`)}</span>`, licenceForm(l, off)); })}</ul>` : html`<p class="meta">${t('ctl.noLicence')}</p>`}
      <details class="sheet"><summary><b>${t('ctl.addLicence')}</b></summary>${licenceForm(null, off)}</details></section>` : ''}</div>
    ${x.readings.length ? html`<section class="card panel"><div class="section-head"><h2>${t('ctl.history')}</h2></div><ul class="plain ctl-list">${x.readings.slice(0, 40).map((r) => html`<li class="place-row"><span class="grow block"><b>${r.point}: ${deg(r.temp_c)}</b><span class="meta block wrapword">${when(r.read_at)}${r.by ? `, ${r.by}` : ''}${r.note ? `. ${r.note}` : ''}</span></span><span class="tag ${outOfRange(r) ? 'out' : 'ok'}">${t(outOfRange(r) ? 'ctl.out' : 'ctl.in')}</span></li>`)}</ul></section>` : ''}
    <p class="meta">${t('ctl.help')}</p>`;
}

export function controlsScreen(s) {
  const x = s.controls || {};
  return html`${appbar(s, t('ctl.title'), s.account?.establishment.name || '', '#/more')}<div class="content">${!seesControls(s) ? html`<p class="notice">${t('error.denied')}</p>`
    : x.error ? html`<p class="notice danger" role="alert">${t(x.error)}</p><button type="button" class="btn" data-ctl="load">${t('auth.retry')}</button>`
      : !x.ready ? (s.online ? skeleton(2) : html`<p class="notice">${t('ctl.offline')}</p>`) : body(s, x)}</div>`;
}

export function createControlsController({ state, getBackend, render, toast }) {
  const id = () => state.account.establishment.id;
  const set = (patch) => { state.controls = { ...(state.controls || {}), ...patch }; render(); };
  let last = null;   // menm demann = menm nimewo: si rezo a koupe, tanperati a pa antre de fwa
  const op = (key) => { if (last?.key !== key) last = { key, id: crypto.randomUUID() }; return last.id; };
  async function load(quiet = false) {
    if (!seesControls(state) || !state.online) return;
    const at = id();
    try { const r = await getBackend().controls.snapshot(at); if (state.account && id() === at) { const had = controlAlerts(state.controls).length; Object.assign(state.controls ||= {}, r, { ready: true, error: '', at }); if (!quiet || had || controlAlerts(state.controls).length) render(); } }
    catch (err) { if (quiet) console.warn(err); else set({ error: err.key || 'error.generic' }); }
  }
  async function run(work, msg) {
    if (state.controls?.busy) return;
    state.controls.busy = true;
    try { await work(getBackend().controls); document.querySelector('#main form[data-dirty]')?.removeAttribute('data-dirty'); toast(t(msg), null, 'ok'); await load(); }
    finally { set({ busy: false }); }
  }
  return {
    entered(quiet) { if (state.controls?.at !== state.account?.establishment.id) state.controls = {}; load(quiet); },
    async click(d) {
      if (d.ctl === 'load') { set({ error: '' }); return load(); }
      try { await run((b) => b.save(id(), d.ctl, { id: d.id, remove: true }), 'ctl.removed'); } catch (err) { toast(t(err.key || 'error.generic')); }
    },
    async submit(name, d) {
      if (name === 'read') {
        const v = parseTemp(d.temp); if (v === null) return toast(t('ctl.badTemp'));
        await run((b) => b.read(id(), op(JSON.stringify(d)), { point: d.point, temp: v, note: d.note?.trim() || null }), 'ctl.saved'); last = null; return;
      }
      const key = d.id ? { id: d.id } : {};
      if (name === 'licence') return run((b) => b.save(id(), 'licence', { ...key, name: d.name.trim(), number: d.number.trim(), expires_on: d.expires_on, remind_days: Number(d.remind_days) }), 'ctl.saved');
      const min = parseTemp(d.min_c), max = parseTemp(d.max_c);
      if (min === null || max === null || min >= max) return toast(t('ctl.badRange'));
      return run((b) => b.save(id(), 'point', { ...key, name: d.name.trim(), min_c: min, max_c: max }), 'ctl.saved');
    },
  };
}
