// "Jwenn swen": paj piblik (pa bezwen kont). Lis la soti nan OpenStreetMap, li mache san entènèt; pozisyon an rete sou aparèy la.
import { html } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { NEEDS, findCare, googleNearUrl, mapsUrl, withPartners } from '../core/directory.js';
import { icon } from '../design/icons.js';
import { bnApps } from './bn-apps.js';
import { art3d, formatDate, themeButton } from './ui.js';

const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']], PAGE = 24;   // 24: ranje yo plen ak 2 oswa 3 kolòn
const f = { data: null, error: false, need: '', text: '', near: null, geo: '', shown: PAGE, partners: [], book: '' };
const KEY = 'bn-sante:etablisman-bn';
const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const booking = (r) => html`<form data-form="care:book" class="stack find-book"><input type="hidden" name="id" value="${r.id}">
  <label class="field"><span>${t('care.name')}</span><input name="name" minlength="2" maxlength="120" autocomplete="name" required></label>
  <label class="field"><span>${t('care.phone')}</span><input name="phone" type="tel" minlength="8" maxlength="20" autocomplete="tel" required></label>
  <label class="field"><span>${t('care.day')}</span><input name="day" type="date" min="${day(0)}" max="${day(90)}" value="${day(1)}" required></label>
  <p class="meta">${t('care.note')}</p><div class="btnrow"><button class="btn">${t('care.send')}</button><button type="button" class="btn ghost" data-find="book" data-id="">${t('team.cancel')}</button></div></form>`;
const km = (v) => (v < 1 ? `${Math.max(50, Math.round(v * 20) * 50)} m` : `${v < 10 ? v.toFixed(1) : Math.round(v)} km`);

const active = () => Boolean(f.need || f.text.trim() || f.near);
function results() {
  if (f.error) return html`<p class="card panel" role="alert">${t('find.error')} <button type="button" class="link" data-find="retry">${t('find.retry')}</button></p>`;
  if (!f.data) return html`<p class="card panel" role="status">${t('find.loading')}</p>`;
  const list = findCare(withPartners(f.data.rows, f.partners), f);
  if (!list.length) return html`<p class="card panel" role="status">${t('find.none')}</p>`;
  return html`<p class="find-count" role="status">${t(f.near ? 'find.countNear' : 'find.count', { n: list.length })}</p>
    <ul class="find-list ${f.near ? '' : 'by-name'}">${list.slice(0, f.shown + (f.near ? 0 : list.filter((r) => r.bn).length)).map((r) => html`<li class="card find-card ${r.bn ? 'bn' : ''}">
      <div class="find-top"><span class="qicon">${icon(r.k === 'pharmacy' ? 'medicines' : r.k === 'laboratory' ? 'flask' : r.k === 'hospital' ? 'building' : 'stetho')}</span>
        <div class="grow"><h3>${r.n}</h3><p class="meta">${t(`find.kind.${r.k}`)}${r.c ? `, ${r.c}` : ''}</p>${r.bn ? html`<p class="find-bn">${t('care.partner')}</p>` : ''}</div>${r.km != null ? html`<b class="find-km">${km(r.km)}</b>` : ''}</div>
      ${r.about ? html`<p class="find-about">${r.about}</p>` : ''}
      ${r.h || r.s?.length ? html`<p class="find-tags">${r.h ? t('find.open24') : ''}${r.h && r.s?.length ? '. ' : ''}${r.s?.length ? `${t('find.has')} ${r.s.map((x) => t(`find.need.${x}`)).join(', ')}` : ''}</p>` : ''}
      <div class="find-act"><a class="btn" href="${mapsUrl(r)}" target="_blank" rel="noopener">${icon('pin')}${t('find.go')}</a>${r.p ? html`<a class="btn ghost" href="tel:${r.p.replace(/[^\d+]/g, '')}">${icon('phone')}${t('find.call')}</a>` : ''}</div>
      ${r.book ? (f.book === r.id ? booking(r) : html`<button type="button" class="btn ghost block" data-find="book" data-id="${r.id}">${icon('calendar')}${t('care.ask')}</button>`) : ''}</li>`)}</ul>
    ${list.length > f.shown + (f.near ? 0 : list.filter((r) => r.bn).length) ? html`<button type="button" class="btn ghost block" data-find="more">${t('find.more')}</button>` : ''}
    <p class="meta">${t('find.source', { d: formatDate(f.data.date) })} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></p>`;
}

export const finderScreen = () => html`<div class="legal finder find-wide">
  <header class="legal-top"><a class="auth-brand" href="#/"><img src="public/icons/icon-64.png" alt="" width="34" height="34">BN Santé</a>
    <span class="auth-tools">${themeButton()}<span class="segment">${LANGS.map(([c, n]) => html`<button type="button" data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</span></span></header>
  <section class="care-hero"><div class="hero-head"><div><h1 tabindex="-1">${t('find.title')}</h1><p class="ch-lead">${t('find.lead')}</p></div>${art3d('klinik')}</div>
    <div class="find-search"><label class="card search">${icon('search')}<span class="sr-only">${t('find.search')}</span><input id="find-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="${t('find.search')}" value="${f.text}"></label>
      <button type="button" class="btn light" data-find="near" aria-pressed="${String(Boolean(f.near))}">${icon('pin')}${t(f.geo === 'wait' ? 'find.locating' : 'find.near')}</button></div>
    ${['denied', 'fail'].includes(f.geo) ? html`<p class="ch-lead" role="alert">${t(`find.geo.${f.geo}`)}</p>` : ''}</section>
  <div class="find-body ${active() ? 'on' : ''}"><div class="find-side"><section><h2 class="h2">${t('find.needTitle')}</h2>
    <div class="find-needs">${NEEDS.map((n) => html`<button type="button" class="card find-need ${n.id === 'ijans' ? 'urgent' : ''}" data-find="need" data-need="${n.id}" aria-pressed="${String(f.need === n.id)}">${icon(n.icon)}<span>${t(`find.need.${n.id}`)}</span></button>`)}</div></section>
  <p class="find-warn">${t(f.need === 'ijans' ? 'find.warnUrgent' : 'find.warn')}</p>
  <p><a class="btn block find-google" href="${googleNearUrl(f.need, f.text)}" target="_blank" rel="noopener">${icon('pin')}${t('find.google')}</a></p></div>
  <section id="find-out">${results()}</section></div>
  ${bnApps()}</div>`;

export function createFinder(render, getBackend, toast) {
  const here = () => location.hash.startsWith('#/jwenn');
  const list = () => { const o = document.querySelector('#find-out'); if (o) { o.innerHTML = String(results()); document.querySelector('.find-body')?.classList.toggle('on', active()); } };
  // Sou telefòn rezilta yo te lwen anba 10 bezwen yo: mennen moun nan dirèk sou yo
  const reveal = () => {
    if (!active() || matchMedia('(min-width:1024px)').matches) return;
    const row = document.querySelector('.find-needs'), on = row?.querySelector('[aria-pressed=true]');
    if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 12;
    document.querySelector('.find-body').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  };
  const partners = async () => {
    try { f.partners = JSON.parse(localStorage.getItem(KEY)) || []; } catch { f.partners = []; }
    try { f.partners = await getBackend().care.directory(); localStorage.setItem(KEY, JSON.stringify(f.partners)); } catch (e) { console.warn(e); }   // san entènèt: dènye lis la
    if (here() && !f.book) list();
  };
  const load = async () => {
    if (f.data) return;
    partners();
    f.error = false;
    try { const r = await fetch('public/data/etablisman.json'); if (!r.ok) throw new Error(String(r.status)); f.data = await r.json(); } catch (e) { console.warn(e); f.error = true; }
    if (here()) list();
  };
  const near = () => {
    if (f.near) { f.near = null; f.geo = ''; f.shown = PAGE; return render(); }
    if (!navigator.geolocation) { f.geo = 'fail'; return render(); }
    f.geo = 'wait'; render();
    navigator.geolocation.getCurrentPosition(
      (p) => { f.near = { a: p.coords.latitude, o: p.coords.longitude }; f.geo = ''; f.shown = PAGE; if (here()) { render(); reveal(); } },
      (e) => { f.geo = e.code === 1 ? 'denied' : 'fail'; if (here()) render(); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
  };
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest?.('[data-find]'); if (!b) return;
    const a = b.dataset.find;
    if (a === 'need') { f.need = f.need === b.dataset.need ? '' : b.dataset.need; f.shown = PAGE; render(); document.querySelector(`[data-need="${b.dataset.need}"]`)?.focus({ preventScroll: true }); reveal(); }
    else if (a === 'near') near(); else if (a === 'more') { f.shown += PAGE; list(); } else if (a === 'book') { f.book = b.dataset.id; list(); document.querySelector('.find-book [name=name]')?.focus(); } else if (a === 'retry') { f.error = false; list(); load(); }
  });
  document.addEventListener('input', (ev) => { if (ev.target.id === 'find-q') { f.text = ev.target.value; f.shown = PAGE; list(); document.querySelector('.find-google').href = googleNearUrl(f.need, f.text); } });
  // « Chèche » sou klavye telefòn nan: fèmen klavye a epi montre rezilta yo
  document.addEventListener('keydown', (ev) => { if (ev.target.id === 'find-q' && ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); reveal(); } });
  return { load, async submit(name, d) {
    if (!navigator.onLine) { toast(t('care.offline')); return; }
    await getBackend().care.request(d.id, { ...d, need: f.need });
    f.book = ''; list(); toast(t('care.sent'), null, 'ok');
  } };
}
