// Premye pa: sa yon nouvo moun dwe fè, selon biznis li ak wòl li.
// Etap yo soti nan meni an: pèsonn pa wè yon etap li pa gen dwa fè.
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { html } from '../core/html.js';
import { icon } from '../design/icons.js';
import { appbar, statusline } from './ui.js';
import { menu } from './menu.js';
import { canClinic } from './clinic-views.js';

// id, paj ki dwe nan meni moun nan, lyen, ikòn, tès « deja fèt », kondisyon anplis
// Mèt la prepare biznis la: konsiltasyon ak rezilta se etap moun ki fè travay sa yo
const STEPS = [
  ['identity', 'letterhead', '#/letterhead', 'receipt', (s) => Boolean(s.account?.establishment.address && s.account.establishment.phone), (s) => role(s) === 'owner'],
  ['services', 'services', '#/services', 'layers'],
  ['tests', 'lab', '#/lab', 'flask', null, (s) => s.account?.establishment.kind === 'laboratory' && canClinic(s, 'lab.manage')],
  ['product', 'stock', '#/stock/new', 'plus', (s) => s.products.length > 0, (s) => can(role(s), 'catalog.edit')],
  ['receive', 'buy', '#/buy/receive', 'stock', (s) => s.products.some((p) => p.qty > 0), (s) => can(role(s), 'purchasing.manage')],
  ['patient', 'patients', '#/patients/new', 'users', (s) => !s.clinic?.query && s.clinic?.results?.length > 0, (s) => canClinic(s, 'patient.edit')],
  ['queue', 'queue', '#/patients', 'clock', (s) => s.clinic?.queue?.visits?.length > 0, (s) => canClinic(s, 'queue.manage')],
  ['consult', 'queue', '#/queue', 'care', null, (s) => role(s) !== 'owner' && canClinic(s, 'clinical.write')],
  ['results', 'lab', '#/lab', 'flask', null, (s) => role(s) !== 'owner' && canClinic(s, 'lab.write')],
  ['rx', 'rx', '#/rx', 'rx'],
  ['sell', 'sell', '#/sell', 'cart', (s) => s.sales?.data?.today?.count > 0, (s) => s.account?.establishment.kind !== 'clinic'],
  ['bill', 'billing', '#/billing', 'wallet', null, (s) => canClinic(s, 'invoice.collect')],
  ['team', null, '#/team', 'users', (s) => s.team?.length > 1, (s) => can(role(s), 'members.manage')],
  ['follow', 'v360', '#/v360', 'chart'],
  ['security', 'security', '#/security', 'lock'],
];
const role = (s) => s.account?.role || 'owner';

/** Gid ki klere a se pou moun ki fèk antre: yon kont ki gen mwens pase 14 jou (oswa yon vizitè nan demonstrasyon an). */
const NEW_DAYS = 14;
export const isNew = (s) => !s.account || Date.now() - new Date(s.user?.made || 0).getTime() < NEW_DAYS * 864e5;
let remember = null;
const key = (s) => `bnpharma:guide:${s.account?.establishment.id || 'demo'}:${s.user?.email || ''}`;
const read = (s) => { try { return JSON.parse(localStorage.getItem(key(s))) || {}; } catch { return {}; } };
const memo = (s) => { const k = key(s); return s.guide?.k === k ? s.guide : (s.guide = { k, done: [], hidden: false, ...(s.account && s.user?.guide?.[s.account.establishment.id]), ...read(s) }); };

export function guideSteps(s) {
  const routes = new Set([...menu(s).flatMap((g) => g.items.map((x) => x.route)), ...(s.account?.establishment.kind === 'laboratory' ? ['lab'] : [])]);
  const mine = memo(s).done;
  return STEPS.filter(([, page, , , , ok]) => (!page || routes.has(page)) && (!ok || ok(s)))
    .map(([id, , href, ic, auto]) => { const seen = Boolean(auto?.(s)); return { id, href, icon: ic, auto: seen, done: seen || mine.includes(id) }; });
}
const save = (m, s) => {
  // sou kont lan tou: sa moun nan deja wè pa janm tounen sou yon lòt telefòn
  if (remember && s?.account && isNew(s) && s.user && s.online) { s.user.guide = { ...s.user.guide, [s.account.establishment.id]: { done: m.done, hidden: m.hidden, base: m.base, started: m.started, seen: m.seen } }; Promise.resolve(remember(s.user.guide)).catch(() => {}); }
  try { localStorage.setItem(m.k, JSON.stringify({ done: m.done, hidden: m.hidden, base: m.base, started: m.started, seen: m.seen })); } catch { /* memwa sèlman */ } };

/**
 * Premye etap ki poko fèt, oswa null. Li kenbe akèy la jiskaske moun nan fè l; meni an rete ouvè, paske yon ijans pa ka tann.
 * `base`: sa ki te deja fèt lè yon anplwaye rive. Travay kòlèg li yo pa konte pou premye pa pa l.
 */
export function firstStep(s) {
  const m = memo(s);
  if (!s.account || !isNew(s) || m.started || !s.online || s.account.offline) return null;
  if (!s.inv?.data || !s.sales?.data || (s.account.establishment.kind !== 'pharmacy' && canClinic(s, 'patient.view') && !s.clinic?.results)) return null;   // done yo poko chaje
  const steps = guideSteps(s), auto = steps.filter((x) => x.auto).map((x) => x.id);
  if (!m.base) { m.base = role(s) === 'owner' ? [] : auto; m.started = role(s) === 'owner' && auto.some((id) => id !== 'identity'); save(m, s); if (m.started) return null; }   // biznis la deja ap mache
  // Mèt yon famasi: idantite a ak premye pwodwi a obligatwa. Lòt moun: premye etap travay yo.
  const must = role(s) === 'owner' && s.account.establishment.kind === 'pharmacy' ? steps.filter((x) => ['identity', 'product'].includes(x.id)) : steps.slice(0, 1);
  const i = must.findIndex((x) => !m.done.includes(x.id) && !(x.auto && !m.base.includes(x.id)));
  if (i < 0) { m.started = m.bravo = true; save(m, s); return null; }
  return { ...must[i], n: i + 1, all: must.length };
}
const how = (id) => html`<ol class="gd-how">${t(`guide.${id}.how`).split('|').map((l) => html`<li>${l}</li>`)}</ol>`;
/** Akèy yon nouvo moun: yon sèl bagay pou fè, san bouton pou kache l. */
export function guideGate(s) {
  const x = firstStep(s);
  return x && html`${appbar(s, s.account.establishment.name, t('home.greeting'))}<div class="content narrow"><section class="card panel gd-gate" aria-labelledby="h-gate"><p class="meta">${t('guide.gate', { n: x.n, all: x.all })}</p>
    <span class="tile-ico">${icon(x.icon)}</span><h2 id="h-gate">${t(`guide.${x.id}`)}</h2><p>${t(`guide.${x.id}.why`)}</p>${how(x.id)}<a class="btn block" href="${x.href}">${t('guide.start')}</a></section></div>`;
}
/** Sou lòt paj yo: yon ti ba ki raple premye etap la. Se sou paj etap la sèlman moun nan ka di li fè l. */
export function guideBar(s) {
  const x = firstStep(s), here = location.hash;
  if (/^(#\/?(home|guide)?)?$/.test(here)) return '';
  if (!x && !isNew(s)) return '';
  if (!x) {   // premye fwa sou paj sa a: 3 liy sou kijan li mache, jiskaske moun nan di li konprann
    const tip = guideSteps(s).find((y) => y.href === here && !y.done && !memo(s).seen?.includes(y.id));
    return tip ? html`<section class="card gd-tip" aria-labelledby="h-tip"><span class="tile-ico">${icon(tip.icon)}</span><div class="grow"><p class="meta">${t('guide.tip')}</p><h2 id="h-tip">${t(`guide.${tip.id}`)}</h2>${how(tip.id)}<button type="button" class="btn ghost" data-guide="seen:${tip.id}">${t('guide.understood')}</button></div></section>` : '';
  }
  const on = here.startsWith(x.href), can = on && !STEPS.find(([id]) => id === x.id)[4] || on && memo(s).base.includes(x.id);
  return html`<div class="card gd-bar-top"><span class="tile-ico">${icon(x.icon)}</span><div class="grow"><span class="meta block">${t('guide.gateShort')}</span><b>${t(`guide.${x.id}`)}</b>${on ? how(x.id) : ''}</div>${can ? html`<button type="button" class="btn" data-guide="${x.id}">${t('guide.mark')}</button>` : on ? '' : html`<a class="btn" href="${x.href}">${t('guide.go')}</a>`}</div>`;
}
/** Etap limyè a dwe swiv kounye a (tour.js): etap obligatwa a, oswa paj moun nan fèk dekouvri a. */
export function activeStep(s) {
  const x = firstStep(s), here = location.hash;
  if (x) return here === '#/guide' ? null : { ...x, forced: true };
  if (!isNew(s)) return null;
  const m = memo(s), base = here.replace(/^(#\/sell)\/pay$/, '$1').replace(/^(#\/patients)\/p\/.*/, '$1');
  return guideSteps(s).find((y) => y.href === base && !y.done && !m.seen?.includes(y.id)) || null;
}
const bar = (n, all) => html`<progress class="gd-bar" max="${all}" value="${n}" aria-label="${t('guide.progress', { n, all })}"></progress>`;

/** Kat sou akèy la: pwochen etap la sèlman. Li disparèt lè tout fini oswa lè moun nan kache l. */
export function guideCard(s) {
  const steps = guideSteps(s), next = steps.find((x) => !x.done), n = steps.filter((x) => x.done).length;
  if (!next || memo(s).hidden) return '';
  return html`<section class="card panel gd-card" aria-labelledby="h-guide"><div class="section-head"><h2 id="h-guide">${t('guide.title')}</h2><span class="meta">${t('guide.progress', { n, all: steps.length })}</span></div>
    ${memo(s).bravo ? html`<p class="notice okbox">${t('guide.bravo')}</p>` : ''}${bar(n, steps.length)}
    <div class="gd-next"><span class="tile-ico">${icon(next.icon)}</span><p class="grow"><b class="block">${t(`guide.${next.id}`)}</b><span class="meta">${t(`guide.${next.id}.why`)}</span></p></div>
    <div class="gd-acts"><a class="btn" href="${next.href}">${t('guide.go')}</a><a class="btn ghost" href="#/guide">${t('guide.all')}</a><button type="button" class="btn ghost" data-guide="hide">${t('guide.hide')}</button></div></section>`;
}

export function guideScreen(s) {
  const steps = guideSteps(s), next = steps.find((x) => !x.done), n = steps.length - steps.filter((x) => !x.done).length;
  return html`${appbar(s, t('guide.title'), s.account?.establishment.name || t('demo.badge'), '#/more')}<div class="content narrow">${statusline(s)}
    <section class="card panel"><p>${t(next ? 'guide.lead' : 'guide.finished')}</p><p class="meta">${t('guide.progress', { n, all: steps.length })}</p>${bar(n, steps.length)}</section>
    <ol class="gd-list">${steps.map((x, i) => html`<li><details class="card gd-step" name="guide" ${x === next ? 'open' : ''}><summary><span class="gd-num ${x.done ? 'ok' : ''}" aria-hidden="true">${x.done ? icon('check') : i + 1}</span><b class="grow">${t(`guide.${x.id}`)}</b>${x.done ? html`<span class="tag ok">${t('guide.done')}</span>` : ''}</summary>
      <p class="meta">${t(`guide.${x.id}.why`)}</p>${how(x.id)}
      <div class="gd-acts"><a class="btn" href="${x.href}">${t('guide.go')}</a>${x.auto || firstStep(s) ? '' : html`<button type="button" class="btn ghost" data-guide="${x.id}">${t(x.done ? 'guide.undo' : 'guide.mark')}</button>`}</div></details></li>`)}</ol>
    ${s.account && can(role(s), 'support.chat') ? html`<p class="meta">${t('guide.stuck')} <a class="link" href="#/support">${t('sup.title')}</a></p>` : ''}</div>`;
}

export const createGuideController = ({ state, render, remember: r = null }) => { remember = r; return {
  click(id) {
    const m = memo(state);
    if (id.startsWith('seen:')) m.seen = [...(m.seen || []), id.slice(5)];
    else if (id === 'hide') m.hidden = true; else m.done = m.done.includes(id) ? m.done.filter((x) => x !== id) : [...m.done, id];
    save(m, state); render();
  },
}; };
