import { menu } from './menu.js';
import { html, raw } from '../core/html.js';
import { t, getLang, curName } from '../core/i18n.js';
import { CURRENCY_ORDER, rateToString } from '../core/money.js';
import { can } from '../core/permissions.js';
import { stockState } from '../core/stock-status.js';
import { expiryAlerts } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { theme } from '../design/theme.js';
import { bnApps } from './bn-apps.js';
import { planBadge } from './account.js';
import { clinicHome, pharmacyHero } from './clinic-home.js';
import { labScreen } from './lab-views.js';
import { appbar, art3d, statusline, stockRow, skeleton } from './ui.js';
import { guideCard, guideGate } from './guide.js';
import { controlNotice } from './controls.js';
import { finPerms, weekChart } from './fin-views.js';

const CATS = ['all', 'pain', 'antibiotic', 'vitamin', 'digestive', 'care'];
const cats = (active) => html`<div class="cats">${CATS.map((c) => html`<button class="cat" data-cat="${c}" aria-pressed="${String(active === c)}"><span>${icon(c)}</span>${t(`cat.${c}`)}</button>`)}</div>`;
const isLow = (p) => stockState(p) !== 'ok';

export function home(s) {
  const gate = guideGate(s); if (gate) return gate;
  if (s.account?.establishment.kind === 'clinic') return clinicHome(s);
  if (s.account?.establishment.kind === 'laboratory') return labScreen(s);
  const low = s.products.filter(isLow);
  const alerts = s.inv.data ? expiryAlerts(s.inv.data.products, s.inv.data.today) : [];
  const expiring = new Set(alerts.map((a) => a.product.id));
  const exp = s.products.filter((p) => expiring.has(p.id));
  const watch = [...new Set([...exp, ...low])].slice(0, 5), role = s.account?.role || 'owner';
  return html`${appbar(s, s.account?.establishment.name || t('home.establishment'), t('home.greeting'))}<div class="content">
    ${pharmacyHero(s, low.length, alerts.length)}
    ${controlNotice(s)}${statusline(s)}${guideCard(s)}
    <div class="home-acts">${can(role, 'sales.create') ? html`<a class="btn" href="#/sell">${icon('cart')} ${t('home.newSale')}</a>` : ''}${can(role, 'purchasing.manage') ? html`<a class="btn ghost" href="#/buy/receive">${icon('stock')} ${t('home.receive')}</a>` : ''}</div>
    <div class="two"><div class="side-main">${finPerms(s).see ? weekChart(s) : ''}
    <section><div class="section-head"><h2>${t('home.categories')}</h2><a class="link" href="#/stock" data-cat="all">${t('home.viewAll')}</a></div>${cats(null)}</section></div>
      <section class="card panel" aria-labelledby="h-watch"><div class="section-head"><h2 id="h-watch">${t('home.watch')}</h2><a class="link" href="#/stock">${t('home.viewAll')}</a></div>
      ${!s.inv.data ? skeleton(2) : watch.length ? html`<ul class="list flat">${watch.map((p) => stockRow(s, p))}</ul>` : s.products.length ? html`<p class="meta">${t('home.stockOk')}</p>` : html`<div class="emptycard">${art3d('medikaman')}<p>${t('inv.emptyCatalog')}</p><a class="btn" href="#/stock">${t('nav.stock')}</a></div>`}</section></div>
    ${s.account ? '' : html`<p class="meta">${t('demo.note')}</p>`}</div>`;
}


const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
// Paramèt: paj sa yo rete nan griy « Kont ak reglaj » la, pa nan gwoup travay yo
const SETTINGS = ['guide', 'places', 'letterhead', 'public', 'security', 'support', 'feedback'];
const setTile = (s, x) => html`<li class="set-li"><a class="card tile" href="#/${x.route}"><span class="tile-ico">${icon(x.icon)}</span><span class="set-text"><b>${x.label}</b>${x.help ? html`<span class="meta">${x.help}</span>` : ''}</span>${x.route === 'support' && s.bn?.unread ? html`<span class="badge">${s.bn.unread}</span>` : ''}</a></li>`;
const setGrid = (s, title, items, cls = '') => (items.length ? html`<section class="${cls}"><h2 class="set-title">${title}</h2><ul class="set-grid">${items.map((x) => setTile(s, x))}</ul></section>` : '');
export function more(s) {
  const groups = menu(s), all = groups.flatMap((g) => g.items), a = s.account;
  const settings = [{ route: 'team', icon: 'users', label: t('more.team'), help: t('more.teamHelp') }, { route: 'plans', icon: 'wallet', label: t('more.plans'), help: t('more.plansHelp') },
    ...(can(a?.role || 'owner', 'sales.approve') ? [{ route: 'sell/settings', icon: 'dollar', label: t('sale.settings'), help: t('more.rates') }] : []),
    ...SETTINGS.flatMap((r) => all.filter((x) => x.route === r))];
  return html`${appbar(s, t('more.title'), 'BN Santé, BizNimerik')}<div class="content">
  ${statusline(s)}
  <section class="card panel set-me">${a ? html`<div><h2 class="h2">${a.establishment.name}</h2><p class="meta wrapword">${s.user.email}, ${t(`role.${a.role}`)}</p></div>` : html`<h2 class="h2">${t('more.account')}</h2>`}
    <button class="btn ghost" data-auth="${a ? 'logout' : 'login'}">${t(a ? 'auth.logout' : 'auth.login')}</button></section>
  ${groups.map((g) => setGrid(s, g.title, g.items.filter((x) => x.route !== 'home' && !SETTINGS.includes(x.route)), 'set-phone'))}
  ${setGrid(s, t('menu.settings'), settings)}
  <section class="card panel set-prefs"><div><h2 class="h2">${t('more.language')}</h2><div class="segment">${LANGS.map(([c, n]) => html`<button data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</div></div>
    <div><h2 class="h2">${t('more.look')}</h2><div class="segment">${['light', 'dark'].map((k) => html`<button type="button" ${theme() === k ? '' : raw('data-darkmode')} aria-pressed="${String(theme() === k)}">${t(`more.${k}`)}</button>`)}</div></div>
    <div><h2 class="h2">${t('more.currency')}</h2><div class="segment">${CURRENCY_ORDER.map((c) => html`<button data-currency="${c}" aria-pressed="${String(s.currency === c)}">${curName(c)}</button>`)}</div>
      <p class="meta">${['USD', 'DOP'].map((c) => html`<span class="block">${t('more.rateLabel', { c: curName(c) })}: <b>${s.rates[c] ? rateToString(s.rates[c]) : t('more.noRate')}</b></span>`)}</p></div></section>
  ${bnApps()}
  <section class="card panel set-about"><img src="public/icons/icon-64.png" alt="" width="40" height="40"><p class="grow"><b class="block">BN Santé</b><span class="meta">${t('more.developedBy')}</span></p>
    <nav aria-label="${t('legal.title')}"><a class="link" href="#/legal/privacy">${t('legal.privacy')}</a><a class="link" href="#/legal/terms">${t('legal.terms')}</a><a class="link" href="https://biznimerik.com" target="_blank" rel="noopener noreferrer">biznimerik.com</a></nav>
    ${s.canInstall ? html`<button class="btn" data-install>${t('more.install')}</button>` : html`<p class="meta set-wide">${t('more.installHelp')}</p>`}${a ? '' : html`<p class="meta set-wide">${t('sync.local')}</p>`}</section></div>`;
}
