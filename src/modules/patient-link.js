// Dosye pasyan an sou telefòn li (0041): kat klinik la pou kreye oswa fèmen lyen an, ak paj piblik pasyan an louvri ak kòd li.
import { html } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { waNumber } from '../core/reminders.js';
import { icon } from '../design/icons.js';
import { art3d, formatDate, skeleton, themeButton } from './ui.js';
import { canClinic } from './clinic-views.js';
import { day, lineText } from './meds-views.js';
import { showCode } from './rx-code.js';

const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
const when = (iso) => new Date(iso).toLocaleString('fr-HT', { timeZone: 'America/Port-au-Prince', dateStyle: 'short', timeStyle: 'short' });
export const linkUrl = (token, base = location.href.split('#')[0]) => `${base}#/pasyan/${token}`;

// ---------- Bò klinik la ----------
export function linkSection(s, c, p) {
  if (!c.file?.clinical_access) return '';
  const title = html`<h2 class="h2">${t('plk.title')}</h2>`, x = c.linkFor === p.id ? c.link : null;
  if (!x) return html`<section class="card panel">${title}${skeleton(1)}</section>`;
  if (!x.state) return x.error ? html`<section class="card panel">${title}<p class="notice" role="alert">${t(x.error)}</p></section>` : '';
  const write = canClinic(s, 'clinical.write'), m = x.made, wa = waNumber(p.phone);
  const text = m && t('plk.msg', { n: p.first_name, e: s.account?.establishment.name || 'BN Santé', u: linkUrl(m.token) });
  return html`<section class="card panel stack">${title}<p class="meta">${t('plk.help')}</p>
    ${m ? html`<p class="notice" role="status">${t('plk.once')}</p>
      <p class="plk-pin"><span class="meta block">${t('plk.pin')}</span><b>${m.pin.slice(0, 3)} ${m.pin.slice(3)}</b></p>
      <label class="field">${t('plk.link')}<input readonly value="${linkUrl(m.token)}"></label>
      <div class="actions"><button type="button" class="btn ghost" data-cl="linkCopy">${t('plk.copy')}</button>${wa ? html`<a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/${wa}?text=${encodeURIComponent(text)}">${t('plk.wa')}</a>` : ''}</div>`
    : x.state === 'none' ? '' : html`<p><span class="tag ${x.state === 'open' ? 'ok' : 'out'}">${t(`plk.state.${x.state}`)}</span></p>
      <p class="meta">${x.last_opened_at ? t('plk.last', { d: when(x.last_opened_at), n: x.opens }) : t('plk.never')} ${t('plk.until', { d: day(x.expires_at) })}</p>`}
    ${write ? html`${x.state === 'none' ? html`<button type="button" class="btn" data-cl="linkMake">${t('plk.make')}</button>` : html`<details><summary>${t('plk.change')}</summary><p class="meta">${t('plk.changeHelp')}</p>
      <div class="actions"><button type="button" class="btn ghost" data-cl="linkMake">${t('plk.renew')}</button><button type="button" class="btn danger" data-cl="linkClose">${t('plk.close')}</button></div></details>`}` : ''}</section>`;
}

// ---------- Bò pasyan an ----------
const f = { token: '', data: null, error: '' };
const reset = () => { f.data = null; f.error = ''; };
function record(d) {
  const rx = d.prescriptions, tel = d.clinic.phone?.replace(/[^\d+]/g, '');
  return html`<section class="card panel"><h2 class="h2">${t('plk.appts')}</h2>${d.appointments.length ? html`<ul class="plain plk-list">${d.appointments.map((a) => html`<li><b class="grow">${when(a.at)}</b>${a.service ? html`<span class="meta">${a.service}</span>` : ''}</li>`)}</ul>` : html`<p class="meta">${t('plk.noAppts')}</p>`}
      ${tel ? html`<a class="btn ghost" href="tel:${tel}">${icon('phone')} ${t('plk.call', { e: d.clinic.name })}</a>` : ''}</section>
    <section class="card panel"><h2 class="h2">${t('plk.rx')}</h2>${rx.length ? rx.map((r, i) => html`<details class="plk-rx" ${i ? '' : 'open'}><summary><b>${day(r.at)}</b> ${r.status === 'active' && !r.lines.every((l) => l.given) ? '' : html`<span class="tag ok">${t('plk.given')}</span>`}</summary>
      <ul class="plain">${r.lines.map((l) => html`<li><span class="grow"><b class="block">${l.drug}</b><span class="block">${lineText(l).split(' · ').join(', ')}</span>${l.instructions ? html`<span class="meta block">${l.instructions}</span>` : ''}</span>${l.given ? html`<span class="tag ok">${t('plk.given')}</span>` : ''}</li>`)}</ul>
      ${r.status === 'active' ? html`<p class="meta">${t('plk.code')} <b class="plk-code">${showCode(r.code)}</b></p>` : ''}</details>`) : html`<p class="meta">${t('plk.noRx')}</p>`}</section>
    <section class="card panel"><h2 class="h2">${t('plk.vax')}</h2>${d.vaccines.length ? html`<ul class="plain plk-list">${d.vaccines.map((v) => html`<li><b class="grow">${v.series} ${v.dose_no}</b><span class="meta">${formatDate(v.on)}</span></li>`)}</ul>` : html`<p class="meta">${t('plk.noVax')}</p>`}</section>
    <p class="find-warn">${t('plk.limits')}</p><button type="button" class="btn ghost block" data-plk="lock">${t('plk.lock')}</button>`;
}
export function patientLinkScreen(token = '') {
  if (f.token !== token) { reset(); f.token = token; }
  const d = f.data;
  return html`<div class="legal finder">
    <header class="legal-top"><a class="auth-brand" href="#/"><img src="public/icons/icon-64.png" alt="" width="34" height="34">BN Santé</a>
      <span class="auth-tools">${themeButton()}<span class="segment">${LANGS.map(([c, n]) => html`<button type="button" data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</span></span></header>
    <section class="care-hero"><div class="hero-head"><div><h1 tabindex="-1">${d ? `${d.patient.first_name} ${d.patient.last_name}` : t('plk.mine')}</h1><p class="ch-lead">${d ? `${d.clinic.name}, ${d.patient.record_no}` : t('plk.lead')}</p></div>${art3d('pasyan')}</div></section>
    ${d ? record(d) : ['closed', 'blocked'].includes(f.error) ? html`<p class="card panel" role="alert">${t(`plk.err.${f.error}`)}</p>` : html`<form class="card panel stack" data-form="link:open">
      <label class="field">${t('plk.enter')}<input class="plk-in" name="pin" inputmode="numeric" autocomplete="off" pattern="[0-9 ]{6,7}" maxlength="7" required></label>
      <button class="btn block">${t('plk.open')}</button><p class="meta">${t('plk.forgot')}</p></form>`}</div>`;
}
export function createPatientLink(render, getBackend) {
  const here = () => location.hash.startsWith('#/pasyan/');
  const lock = () => { reset(); if (here()) render(); };
  let hidden = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) hidden = Date.now(); else if (f.data && Date.now() - hidden > 3e5) lock(); });   // telefòn nan rete poukont li 5 minit
  window.addEventListener('hashchange', () => { if (!here()) reset(); });
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-plk=lock]')) lock(); });
  return {
    async submit(_name, d) {
      const token = f.token, r = await getBackend().care.openLink(token, d.pin.replace(/\D/g, ''));
      if (f.token !== token || !here()) return;
      if (r.status === 'wrong') throw Object.assign(new Error('wrong'), { key: r.left === 1 ? 'plk.err.last' : 'plk.err.wrong' });
      f.error = r.status === 'ok' ? '' : r.status; f.data = r.status === 'ok' ? r : null;
      render(); window.scrollTo(0, 0);
    },
  };
}
