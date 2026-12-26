// IA ki konekte (0048_ai.sql): paj "Wi, kite l li" a (#/konekte/<id>) ak lis koneksyon yo nan Sekirite. Pwopriyetè a sèlman.
import { html } from '../core/html.js';
import { t } from '../core/i18n.js';

const DOOR = 'https://ia.biznimerik.com', HOME = 'https://sante.biznimerik.com';
const isOwner = (s) => s.account?.role === 'owner' && !s.account.offline;
const day = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric', year: 'numeric' });

export function iaScreen(s) {
  const x = s.ia || {}, err = x.error ? html`<p class="notice danger" role="alert">${t(x.error)}</p>` : '';
  const page = (body) => html`<div class="content narrow ia-page"><section class="card panel"><img src="public/icons/icon-192.png" alt="" width="55" height="55">${body}</section></div>`;
  const back = html`<a class="btn ghost" href="#/home">${t('ia.back')}</a>`;
  if (x.done) return page(html`<h1 class="h2">${t('ia.done')}</h1><p class="meta">${t('ia.doneHelp')}</p>`);
  if (!isOwner(s)) return page(html`<h1 class="h2">${t('ia.connect')}</h1><p>${t(s.online ? 'ia.ownerOnly' : 'sec.offline')}</p>${back}`);
  if (!x.who) return page(html`<h1 class="h2">${t('ia.connect')}</h1>${err || html`<div class="skeleton" style="height:140px" aria-busy="true"></div>`}${back}`);
  return page(html`<h1 class="h2">${t('ia.wants', { n: x.who.name })}</h1><p><b>${s.account.establishment.name}</b></p>
    <p>${t('ia.sees')}</p>
    <form data-form="ia:yes" class="stack"><label class="ia-pick"><input type="checkbox" name="stock" value="1"><span>${t('ia.stock')}</span></label>
      <p class="meta">${t('ia.never')}</p><p class="meta">${t('ia.host', { h: x.who.host })}</p>${err}
      <button class="btn" ${x.busy ? 'disabled' : ''}>${t('ia.yes')}</button><a class="btn ghost" href="#/home">${t('ia.no')}</a></form>`);
}

export function iaCard(s) {
  if (!isOwner(s)) return '';
  const list = s.ia?.list;
  return html`<section class="card panel"><h2 class="h2">${t('ia.title')}</h2><p class="meta">${t('ia.lead')}</p>
    ${s.ia?.error ? html`<p class="notice danger" role="alert">${t(s.ia.error)}</p>` : ''}
    ${(list || []).map((c) => html`<div class="ia-row"><div><b>${c.name}</b><p class="meta">${t(c.scopes.includes('stock') ? 'ia.rightsStock' : 'ia.rights')} ${c.last_used_at ? t('ia.used', { d: day(c.last_used_at) }) : t('ia.notUsed')}</p></div>
      <button class="btn ghost" data-ia="cut" data-value="${c.id}">${t('ia.cut')}</button></div>`)}
    ${list && !list.length ? html`<p>${t('ia.none')}</p>` : ''}
    <a class="btn ghost" href="https://biznimerik.com/ia/" target="_blank" rel="noopener">${t('ia.how')}</a></section>`;
}

export function createIaController({ state, getBackend, render, toast, requestId }) {
  const set = (patch) => { state.ia = { ...(state.ia || {}), ...patch }; render(); };
  const fail = (err) => set({ error: err.key || 'error.generic', busy: false });
  const est = () => state.account.establishment.id;
  async function list() {
    if (!isOwner(state)) return;
    try { set({ list: await getBackend().ia.list(est()), error: '' }); } catch (err) { fail(err); }
  }
  return {
    list: () => { state.ia = {}; list(); },
    async entered() {
      state.ia = {}; if (!isOwner(state)) return;
      try { set({ who: await getBackend().ia.request(est(), requestId()) }); } catch (err) { fail(err); }
    },
    async click(action, id) {
      if (action !== 'cut') return;
      try { await getBackend().ia.cut(est(), id); toast(t('ia.wasCut'), null, 'ok'); } catch (err) { return fail(err); }
      await list();
    },
    async submit(name, data) {
      set({ busy: true, error: '' });
      try {
        const r = await getBackend().ia.approve(est(), requestId(), data.stock ? ['figures', 'stock'] : ['figures']), u = new URL(r.uri);
        u.searchParams.set('code', r.door ? 'snt.' + r.code : r.code); if (r.state !== null) u.searchParams.set('state', r.state);
        u.searchParams.set('iss', r.door ? DOOR : HOME);
        set({ done: true }); location.replace(u);
      } catch (err) { fail(err); }
    },
  };
}
