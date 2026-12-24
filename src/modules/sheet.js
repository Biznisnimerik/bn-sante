// Fich pou enprime sou papye Letter US: menm antèt, menm kad pasyan ak menm plas siyati pou tout dokiman yo.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { openDatabase, getSetting, setSetting } from '../data/db.js';
import { scopeOf } from '../data/offline-sales.js';
import { canClinic } from './clinic-views.js';
import { appbar, formatDate } from './ui.js';

const day = (iso) => (/^\d{4}-\d\d-\d\d$/.test(iso) ? formatDate(iso) : formatDate(new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' })));
const head = (e, kind) => html`<header class="sh-head"><div><b class="sh-name">${e.name}</b><span>${kind}</span></div>
  <address>${[e.address, typeof e.city === 'string' ? e.city : e.city?.name, e.phone && t('sheet.phone', { p: e.phone })].filter(Boolean).map((x) => html`<span>${x}</span>`)}</address></header>`;
const kindOf = (s) => (s.account ? t(`kind.${s.account.establishment.kind}`) : '');
const field = ([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`;
/** Kaz enfòmasyon yo pou yon pasyan. */
export const patientFields = (p, extra = []) => {
  const age = p.birth_date ? Math.floor((Date.now() - Date.parse(p.birth_date)) / 31557600000) : null;
  return [[t('rx.patient'), html`<b>${p.last_name.toUpperCase()} ${p.first_name}</b>`], p.record_no && [t('sheet.record'), p.record_no],
    p.birth_date && p.birth_year_estimated && [t('sheet.age'), t('clinic.age', { n: age })],
    p.birth_date && !p.birth_year_estimated && [t('clinic.birth'), `${formatDate(p.birth_date)} (${age < 1 ? t('sheet.baby') : t('clinic.age', { n: age })})`],
    p.sex && t(`clinic.sex.${p.sex}`) !== `clinic.sex.${p.sex}` && [t('sheet.sex'), t(`clinic.sex.${p.sex}`)], ...extra].filter(Boolean);
};
/** Yon imèl pa janm enprime: non moun nan si li mete l, sinon plas la rete vid pou l ekri l alamen. */
export const signerName = (s, by) => (by ? s.signers?.[by]?.name || (by.includes('@') ? '' : by) : '');
// Wòl la soti nan kont lan, pa nan sa moun nan tape
export const signerRole = (s, by) => { const r = s.signers?.[by]?.role; return ['doctor', 'nurse', 'lab_tech'].includes(r) ? t(`role.${r}`) : ''; };
/** x: { title, no, date, fields, body, signer, sign (false = pa gen siyati), signLabel, note, est } */
export const sheet = (s, x) => html`<div id="rxprint" class="sheet" aria-hidden="true">${head(s.account?.establishment || x.est || { name: 'BN Santé' }, kindOf(s))}
  <div class="sh-title"><h1>${x.title}</h1><p>${x.no ? html`<b>${t('sheet.no', { n: x.no })}</b>` : ''}${x.date ? html`<span>${day(x.date)}</span>` : ''}</p></div>
  ${x.fields?.length ? html`<dl class="sh-fields">${x.fields.map(field)}</dl>` : ''}
  <div class="sh-body">${x.body}</div>
  ${x.sign === false ? '' : html`<div class="sh-sign"><div><b>${signerName(s, x.signer)}${signerRole(s, x.signer) ? html`<small>${signerRole(s, x.signer)}</small>` : ''}</b><span>${signerName(s, x.signer) ? t('sheet.sign') : x.signLabel || t('sheet.nameSign')}</span></div><div class="sh-stamp"><span>${t('sheet.stamp')}</span></div></div>`}
  <footer class="sh-foot"><span>${x.note || ''}</span><span>${(s.account?.establishment || x.est)?.name || ''}${x.no ? `, ${x.no}` : ''}</span></footer></div>`;

// Antèt: pwopriyetè a mete adrès ak telefòn ki parèt sou tout fich yo
const owns = (s) => Boolean(s.account && can(s.account.role || 'owner', 'establishment.manage'));
// Moun ki siyen preskripsyon, referans oswa rezilta
const signs = (s) => Boolean(s.account && canClinic(s, 'patient.view') && ['clinical.write', 'lab.write', 'vaccine.give'].some((p) => canClinic(s, p)));
export const seesLetterhead = (s) => owns(s) || signs(s);
export function letterheadScreen(s) {
  const e = s.account?.establishment, off = raw(s.online && !s.account?.offline ? '' : 'disabled');
  return html`${appbar(s, t('sheet.title'), e?.name || '', '#/more')}<div class="content narrow stack set-cols">${!seesLetterhead(s) ? html`<p class="notice">${t('error.denied')}</p>` : html`
    <section class="card panel"><h2 class="h2">${t('sheet.preview')}</h2><div class="sheet sh-demo">${head(e, kindOf(s))}</div></section>
    ${signs(s) ? html`<form class="card panel stack" data-form="sheet:name"><label class="field">${t('sheet.myName')}<input name="full_name" required minlength="2" maxlength="120" autocomplete="name" value="${s.signers?.[s.user?.email]?.name || ''}"></label>
      <button class="btn" ${off}>${t('ctl.save')}</button><p class="meta">${t('sheet.myNameHelp')}</p></form>` : ''}
    ${owns(s) ? html`<form class="card panel stack" data-form="sheet:save"><label class="field">${t('sheet.address')}<input name="address" maxlength="240" autocomplete="street-address" value="${e.address || ''}"></label>
      <label class="field">${t('sheet.phoneLabel')}<input name="phone" type="tel" maxlength="40" autocomplete="tel" value="${e.phone || ''}"></label>
      <button class="btn" ${off}>${t('ctl.save')}</button><p class="meta">${t('sheet.help')}</p></form>` : ''}`}</div>`;
}
export const createLetterheadController = ({ state, getBackend, render, toast }) => ({
  /** Non yo rete sou aparèy la tou, pou enpresyon san entènèt la. */
  async load() {
    state.signers = {};
    if (!state.account || !canClinic(state, 'patient.view')) return;
    const at = state.account.establishment.id;
    try {
      const db = await openDatabase(scopeOf(state));
      let names = null;
      if (state.online && !state.account.offline) try { names = await getBackend().printSigners(at); await setSetting(db, 'signers', names); } catch (err) { console.warn(err); }
      names ||= await getSetting(db, 'signers');
      if (names && state.account?.establishment.id === at) state.signers = names;
    } catch (err) { console.warn(err); }
  },
  async submit(name, d) {
    if (name === 'name') {
      const full = d.full_name.trim();
      await getBackend().setPrintName(state.account.establishment.id, full);
      state.signers = { ...state.signers, [state.user.email]: { ...state.signers?.[state.user.email], name: full } }; await this.load(); render(); return toast(t('ctl.saved'), null, 'ok');
    }
    const x = { address: d.address.trim() || null, phone: d.phone.trim() || null }, e = state.account.establishment;
    await getBackend().saveLetterhead(e.id, x);
    Object.assign(e, x); render(); toast(t('ctl.saved'), null, 'ok');
  },
});
