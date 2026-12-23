// Sikisal: chanje etablisman, ajoute youn, epi voye stock youn bay lòt (0031_stock_transfers.sql).
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { sortLots } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { appbar, formatDate } from './ui.js';

const haitiDay = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' });
const owns =(s) => s.account?.role === 'owner';
const several = (s) => (s.account?.memberships?.length || 0) > 1;
const role = (s) => s.account?.role || 'owner';
const hasStock = (s) => can(role(s), 'stock.view') && s.account?.establishment.kind !== 'laboratory';
export const seesPlaces = (s) => Boolean(s.account && (owns(s) || several(s) || can(role(s), 'stock.move')));

/** Lo ki ka vwayaje: gen stock epi yo poko ekspire. */
export const movable = (data) => (data ? data.products.filter((p) => p.status !== 'archived').flatMap((p) => sortLots(p.lots)
  .filter((l) => l.on_hand > 0 && !(l.expiry && l.expiry < data.today)).map((l) => ({ p, l }))) : []);

const list = (s) => html`<section class="menu-group shown"><h2>${t('places.mine')}</h2><ul>${s.account.memberships.map((m) => {
  const here = m.establishment.id === s.account.establishment.id;
  return html`<li class="place-row">${icon('building')}<span class="grow block"><b class="name">${m.establishment.name}</b><span class="meta block">${t(`kind.${m.establishment.kind}`)}</span></span>
    ${here ? html`<span class="pill">${t('places.here')}</span>` : html`<button type="button" class="btn ghost" data-place="open" data-id="${m.establishment.id}" ${raw(s.online ? '' : 'disabled')}>${t('places.open')}</button>`}</li>`; })}</ul>
  ${owns(s) ? html`<button type="button" class="btn ghost" data-place="add" ${raw(s.online ? '' : 'disabled')}>${icon('plus')}${t('places.add')}</button><p class="meta">${t('places.addHelp')}</p>` : ''}</section>`;

function sendForm(s, x) {
  if (!x.places.length) return html`<p class="card panel meta">${t('places.needTwo')}</p>`;
  const lots = movable(s.inv.data);
  if (!lots.length) return html`<p class="card panel meta">${t('places.noStock')}</p>`;
  return html`<section class="card panel"><h2 class="h2">${t('places.send')}</h2><form data-form="place:send" class="stack">
    <label class="field">${t('places.to')}<select name="to" required>${x.places.map((p) => html`<option value="${p.id}">${p.name}</option>`)}</select></label>
    <label class="field">${t('places.lot')}<select name="lot" required><option value="">${t('places.choose')}</option>${lots.map(({ p, l }) => html`<option value="${l.id}">${p.name}${l.lot_number ? `, ${l.lot_number}` : ''} (${l.on_hand} ${p.base_unit})</option>`)}</select></label>
    <label class="field">${t('places.quantity')}<input name="quantity" type="number" inputmode="numeric" min="1" max="1000000" step="1" required></label>
    <label class="field">${t('places.note')}<input name="note" maxlength="300"></label>
    <button class="btn">${t('places.sendNow')}</button><p class="meta">${t('places.sendHelp')}</p></form></section>`;
}
const row = (r, action = '') => html`<li class="place-row"><span class="grow block"><b class="name">${r.product}</b><span class="meta block">${r.quantity} ${r.unit}${r.lot_number ? `, ${r.lot_number}` : ''}. ${t(r.outgoing ? 'places.toName' : 'places.fromName', { name: r.place })}, ${formatDate(haitiDay(r.sent_at))}</span>${r.note ? html`<span class="meta block">${r.note}</span>` : ''}</span>${action}</li>`;

function transfers(s, x) {
  const move = can(role(s), 'stock.move'), open = x.transfers.filter((r) => r.status === 'sent'), past = x.transfers.filter((r) => r.status !== 'sent');
  const busy = raw(x.busy || !s.online ? 'disabled' : '');
  const group = (title, rows, empty) => html`<section class="menu-group shown"><h2>${title}</h2>${rows.length ? html`<ul>${rows}</ul>` : html`<p class="meta">${empty}</p>`}</section>`;
  return html`${group(t('places.incoming'), open.filter((r) => !r.outgoing).map((r) => row(r, move ? html`<button type="button" class="btn" data-place="receive" data-id="${r.id}" ${busy}>${t('places.receive')}</button>` : '')), t('places.noIncoming'))}
    ${group(t('places.outgoing'), open.filter((r) => r.outgoing).map((r) => row(r, move ? html`<button type="button" class="btn ghost" data-place="cancel" data-id="${r.id}" ${busy}>${t('places.cancel')}</button>` : '')), t('places.noOutgoing'))}
    ${move ? sendForm(s, x) : ''}
    ${past.length ? group(t('places.history'), past.map((r) => row(r, html`<span class="pill">${t(`places.st.${r.status}`)}</span>`)), '') : ''}`;
}

export function placesScreen(s) {
  const x = s.places || {};
  let body = '';
  if (!seesPlaces(s)) body = html`<p class="notice">${t('error.denied')}</p>`;
  else if (hasStock(s)) {
    if (x.error) body = html`<p class="notice danger" role="alert">${t(x.error)}</p><button type="button" class="btn" data-place="load">${t('auth.retry')}</button>`;
    else if (!x.ready) body = s.online ? html`<div class="skeleton" style="height:160px"></div>` : html`<p class="notice">${t('places.offline')}</p>`;
    else body = transfers(s, x);
  }
  return html`${appbar(s, t('places.title'), t('places.subtitle'), '#/more')}<div class="content narrow stack">${seesPlaces(s) ? list(s) : ''}${body}</div>`;
}

export function createPlacesController({ state, getBackend, stock, enter, addPlace, render, toast }) {
  const id = () => state.account.establishment.id;
  const set = (patch) => { state.places = { ...(state.places || {}), ...patch }; render(); };
  // Menm nimewo operasyon pou menm demann: si rezo a koupe epi moun nan peze ankò, sèvè a pa fè l de fwa.
  let last = null;
  const op = (key) => { if (last?.key !== key) last = { key, id: crypto.randomUUID() }; return last.id; };
  async function load() {
    if (!seesPlaces(state) || !hasStock(state) || !state.online) return;
    const at = id();
    try { const r = await getBackend().transfers.snapshot(at); if (state.account && id() === at) set({ ...r, ready: true, error: '' }); }
    catch (err) { set({ error: err.key || 'error.generic' }); }
  }
  const done = async (msg) => { last = null; toast(t(msg), null, 'ok'); stock.click('reload'); await load(); };
  return {
    entered: () => { state.places = {}; load(); },
    async click(d) {
      if (d.place === 'load') return set({ error: '', ready: false }), load();
      if (d.place === 'add') return addPlace();
      if (d.place === 'open') { location.hash = '#/home'; return enter(d.id); }
      if (state.places?.busy) return;
      set({ busy: true });
      try {
        await getBackend().transfers[d.place](id(), op(`${d.place}:${d.id}`), d.id);
        await done(d.place === 'receive' ? 'places.received' : 'places.cancelled');
      } catch (err) { toast(t(err.key || 'error.generic')); await load(); }
      finally { set({ busy: false }); }
    },
    async submit(name, data) {
      const q = Number(data.quantity), hit = movable(state.inv.data).find(({ l }) => l.id === data.lot);
      if (!hit || !Number.isInteger(q) || q < 1) return toast(t('inv.err.invalid_quantity'));
      if (q > hit.l.on_hand) return toast(t('places.tooMuch', { n: hit.l.on_hand }));
      await getBackend().transfers.send(id(), op(JSON.stringify(data)), { to: data.to, lot: data.lot, quantity: q, note: data.note?.trim() });
      await done('places.sent');
    },
  };
}
