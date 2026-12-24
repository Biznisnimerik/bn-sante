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
  ['sell', 'sell', '#/sell', 'cart', null, (s) => s.account?.establishment.kind !== 'clinic'],
  ['bill', 'billing', '#/billing', 'wallet', null, (s) => canClinic(s, 'invoice.collect')],
  ['team', null, '#/team', 'users', (s) => s.team?.length > 1, (s) => can(role(s), 'members.manage')],
  ['follow', 'v360', '#/v360', 'chart'],
  ['security', 'security', '#/security', 'lock'],
];
const role = (s) => s.account?.role || 'owner';

// shortcut: sa moun nan make alamen rete sou aparèy sa a, mete l nan baz la si yo mande l swiv yo sou lòt aparèy
const key = (s) => `bnpharma:guide:${s.account?.establishment.id || 'demo'}:${s.user?.email || ''}`;
const read = (s) => { try { return JSON.parse(localStorage.getItem(key(s))) || {}; } catch { return {}; } };
const memo = (s) => { const k = key(s); return s.guide?.k === k ? s.guide : (s.guide = { k, done: [], hidden: false, ...read(s) }); };

export function guideSteps(s) {
  const routes = new Set([...menu(s).flatMap((g) => g.items.map((x) => x.route)), ...(s.account?.establishment.kind === 'laboratory' ? ['lab'] : [])]);
  const mine = memo(s).done;
  return STEPS.filter(([, page, , , , ok]) => (!page || routes.has(page)) && (!ok || ok(s)))
    .map(([id, , href, ic, auto]) => { const seen = Boolean(auto?.(s)); return { id, href, icon: ic, auto: seen, done: seen || mine.includes(id) }; });
}
const bar = (n, all) => html`<progress class="gd-bar" max="${all}" value="${n}" aria-label="${t('guide.progress', { n, all })}"></progress>`;

/** Kat sou akèy la: pwochen etap la sèlman. Li disparèt lè tout fini oswa lè moun nan kache l. */
export function guideCard(s) {
  const steps = guideSteps(s), next = steps.find((x) => !x.done), n = steps.filter((x) => x.done).length;
  if (!next || memo(s).hidden) return '';
  return html`<section class="card panel gd-card" aria-labelledby="h-guide"><div class="section-head"><h2 id="h-guide">${t('guide.title')}</h2><span class="meta">${t('guide.progress', { n, all: steps.length })}</span></div>
    ${bar(n, steps.length)}
    <div class="gd-next"><span class="tile-ico">${icon(next.icon)}</span><p class="grow"><b class="block">${t(`guide.${next.id}`)}</b><span class="meta">${t(`guide.${next.id}.why`)}</span></p></div>
    <div class="gd-acts"><a class="btn" href="${next.href}">${t('guide.go')}</a><a class="btn ghost" href="#/guide">${t('guide.all')}</a><button type="button" class="btn ghost" data-guide="hide">${t('guide.hide')}</button></div></section>`;
}

export function guideScreen(s) {
  const steps = guideSteps(s), next = steps.find((x) => !x.done), n = steps.length - steps.filter((x) => !x.done).length;
  return html`${appbar(s, t('guide.title'), s.account?.establishment.name || t('demo.badge'), '#/more')}<div class="content narrow">${statusline(s)}
    <section class="card panel"><p>${t(next ? 'guide.lead' : 'guide.finished')}</p><p class="meta">${t('guide.progress', { n, all: steps.length })}</p>${bar(n, steps.length)}</section>
    <ol class="gd-list">${steps.map((x, i) => html`<li><details class="card gd-step" name="guide" ${x === next ? 'open' : ''}><summary><span class="gd-num ${x.done ? 'ok' : ''}" aria-hidden="true">${x.done ? icon('check') : i + 1}</span><b class="grow">${t(`guide.${x.id}`)}</b>${x.done ? html`<span class="tag ok">${t('guide.done')}</span>` : ''}</summary>
      <p class="meta">${t(`guide.${x.id}.why`)}</p><ol class="gd-how">${t(`guide.${x.id}.how`).split('|').map((l) => html`<li>${l}</li>`)}</ol>
      <div class="gd-acts"><a class="btn" href="${x.href}">${t('guide.go')}</a>${x.auto ? '' : html`<button type="button" class="btn ghost" data-guide="${x.id}">${t(x.done ? 'guide.undo' : 'guide.mark')}</button>`}</div></details></li>`)}</ol>
    ${s.account && can(role(s), 'support.chat') ? html`<p class="meta">${t('guide.stuck')} <a class="link" href="#/support">${t('sup.title')}</a></p>` : ''}</div>`;
}

export const createGuideController = ({ state, render }) => ({
  click(id) {
    const m = memo(state);
    if (id === 'hide') m.hidden = true; else m.done = m.done.includes(id) ? m.done.filter((x) => x !== id) : [...m.done, id];
    try { localStorage.setItem(m.k, JSON.stringify({ done: m.done, hidden: m.hidden })); } catch { /* memwa sèlman */ }
    render();
  },
});
