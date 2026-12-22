// Vitrin piblik etablisman an nan "Jwenn swen", ak demann randevou moun voye (0030_public_care.sql).
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { NEEDS } from '../core/directory.js';
import { icon } from '../design/icons.js';
import { appbar, formatDate } from './ui.js';

const manages = (s) => Boolean(s.account && can(s.account.role, 'establishment.manage'));
const answers = (s) => Boolean(s.account && (manages(s) || can(s.account.role, 'queue.manage')));
export const seesPublic = answers;
const check = (name, on, label) => html`<label class="check"><input type="checkbox" name="${name}" ${raw(on ? 'checked' : '')}><span>${label}</span></label>`;

const inbox = (x) => html`<section class="card panel"><h2 class="h2">${t('pub.requests')}</h2>
  ${x.requests.length ? html`<ul class="pub-list">${x.requests.map((r) => html`<li><div><b>${r.name}</b><p class="meta">${formatDate(r.day)}${r.need ? `, ${t(`find.need.${r.need}`)}` : ''}</p><a href="tel:${r.phone}">${r.phone}</a></div>
    <div class="btnrow"><button type="button" class="btn" data-pub="accept" data-id="${r.id}">${t('pub.accept')}</button><button type="button" class="btn ghost" data-pub="decline" data-id="${r.id}">${t('pub.decline')}</button></div></li>`)}</ul>
    <p class="meta">${t('pub.callFirst')}</p>` : html`<p class="meta">${t('pub.noRequests')}</p>`}</section>`;

function form(x) {
  const p = x.profile || {}, at = x.at || (p.lat != null ? { lat: p.lat, lng: p.lng } : null);
  return html`<section class="card panel"><h2 class="h2">${t('pub.formTitle')}</h2><p class="meta">${t('pub.lead')}</p>
    ${x.verified ? '' : html`<p class="notice">${t('pub.notVerified')}</p>`}
    <form data-form="pub:save" class="stack">
      <div class="pub-place"><p>${at ? html`<b>${t('pub.placeOk')}</b> <a href="https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}" target="_blank" rel="noopener">${t('pub.placeSee')}</a>` : t('pub.placeNone')}</p>
        <button type="button" class="btn ghost" data-pub="place">${icon('pin')}${t(x.locating ? 'find.locating' : 'pub.placeSet')}</button></div>
      <input type="hidden" name="lat" value="${at?.lat ?? ''}"><input type="hidden" name="lng" value="${at?.lng ?? ''}">
      <label class="field"><span>${t('pub.phone')}</span><input name="phone" type="tel" maxlength="20" pattern="[0-9 +()\\-]{6,20}" value="${p.phone || ''}"></label>
      <label class="field"><span>${t('pub.about')}</span><textarea name="about" rows="3" maxlength="200">${p.about || ''}</textarea></label>
      <fieldset class="pub-needs"><legend>${t('pub.needs')}</legend>${NEEDS.map((n) => check(`need_${n.id}`, p.needs?.includes(n.id), t(`find.need.${n.id}`)))}</fieldset>
      ${check('open24', p.open24, t('find.open24'))}${check('takes_requests', p.takes_requests, t('pub.takes'))}${check('is_listed', p.is_listed, t('pub.listed'))}
      <button class="btn">${t('pub.save')}</button></form></section>`;
}

export function publicScreen(s) {
  const x = s.pub || {};
  let body;
  if (!answers(s)) body = html`<p class="notice">${t('error.denied')}</p>`;
  else if (!s.online && !x.ready) body = html`<p class="notice">${t('pub.offline')}</p>`;
  else if (x.error) body = html`<p class="notice danger" role="alert">${t(x.error)}</p><button type="button" class="btn" data-pub="load">${t('auth.retry')}</button>`;
  else if (!x.ready) body = html`<div class="skeleton" style="height:180px"></div>`;
  else body = html`${inbox(x)}${manages(s) ? form(x) : ''}`;
  return html`${appbar(s, t('pub.title'), t('pub.subtitle'), '#/more')}<div class="content narrow stack">${body}</div>`;
}

export function createPublicController({ state, getBackend, render, toast }) {
  const set = (patch) => { state.pub = { ...(state.pub || {}), ...patch }; render(); };
  const id = () => state.account.establishment.id;
  async function load() {
    if (!answers(state) || !state.online) return;
    set({ error: '' });
    try {
      const care = getBackend().care;
      const [requests, mine] = await Promise.all([care.inbox(id()), manages(state) ? care.profile(id()) : {}]);
      set({ ready: true, requests, verified: mine.verified, profile: mine.profile, at: null });
    } catch (err) { set({ error: err.key || 'error.generic' }); }
  }
  // Sa moun nan te deja ekri nan fòm nan pa dwe pèdi lè pozisyon an rive
  const draft = () => { const f = document.querySelector('[data-form="pub:save"]'); return f ? read(Object.fromEntries(new FormData(f))) : state.pub.profile; };
  const read = (d) => ({ lat: d.lat === '' ? null : Number(d.lat), lng: d.lng === '' ? null : Number(d.lng), phone: d.phone, about: d.about, open24: Boolean(d.open24),
    takes_requests: Boolean(d.takes_requests), is_listed: Boolean(d.is_listed), needs: NEEDS.map((n) => n.id).filter((n) => d[`need_${n}`]) });
  return {
    entered: () => { state.pub = {}; load(); },
    async click(d) {
      if (d.pub === 'load') return load();
      if (d.pub === 'place') {
        if (!navigator.geolocation) return toast(t('find.geo.fail'));
        set({ profile: draft(), locating: true });
        return navigator.geolocation.getCurrentPosition((p) => set({ profile: draft(), locating: false, at: { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) } }),
          (e) => { set({ profile: draft(), locating: false }); toast(t(e.code === 1 ? 'pub.geoDenied' : 'pub.geoFail')); }, { enableHighAccuracy: true, timeout: 20000 });
      }
      try { await getBackend().care.answer(id(), d.id, d.pub === 'accept'); set({ profile: draft(), requests: state.pub.requests.filter((r) => r.id !== d.id) }); toast(t(d.pub === 'accept' ? 'pub.accepted' : 'pub.declined'), null, 'ok'); }
      catch (err) { toast(t(err.key || 'error.generic')); }
    },
    async submit(name, data) {
      const p = read(data);
      if (p.lat == null) { toast(t('pub.placeNeeded')); return; }
      await getBackend().care.saveProfile(id(), p);
      toast(t('pub.saved'), null, 'ok');
      await load();
    },
  };
}
