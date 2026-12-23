import { menu } from './menu.js';
import { html, raw } from '../core/html.js';
import { t, getLang, curName } from '../core/i18n.js';
import { CURRENCY_ORDER, rateToString } from '../core/money.js';
import { can } from '../core/permissions.js';
import { stockState } from '../core/stock-status.js';
import { expiryAlerts } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { productArt } from '../design/art.js';
import { planBadge } from './account.js';
import { clinicHome, pharmacyHero } from './clinic-home.js';
import { labScreen } from './lab-views.js';
import { appbar, art3d, statusline, stockRow, skeleton } from './ui.js';
import { controlNotice } from './controls.js';
import { finPerms, weekChart } from './fin-views.js';

const CATS = ['all', 'pain', 'antibiotic', 'vitamin', 'digestive', 'care'];
const cats = (active) => html`<div class="cats">${CATS.map((c) => html`<button class="cat" data-cat="${c}" aria-pressed="${String(active === c)}"><span>${icon(c)}</span>${t(`cat.${c}`)}</button>`)}</div>`;
const isLow = (p) => stockState(p) !== 'ok';

export function home(s) {
  if (s.account?.establishment.kind === 'clinic') return clinicHome(s);
  if (s.account?.establishment.kind === 'laboratory') return labScreen(s);
  const low = s.products.filter(isLow);
  const alerts = s.inv.data ? expiryAlerts(s.inv.data.products, s.inv.data.today) : [];
  const expiring = new Set(alerts.map((a) => a.product.id));
  const exp = s.products.filter((p) => expiring.has(p.id));
  const watch = [...new Set([...exp, ...low])].slice(0, 5), role = s.account?.role || 'owner';
  return html`${appbar(s, s.account?.establishment.name || t('home.establishment'), t('home.greeting'))}<div class="content">
    ${pharmacyHero(s, low.length, alerts.length)}
    ${controlNotice(s)}${statusline(s)}
    <div class="home-acts">${can(role, 'sales.create') ? html`<a class="btn" href="#/sell">${icon('cart')} ${t('home.newSale')}</a>` : ''}${can(role, 'purchasing.manage') ? html`<a class="btn ghost" href="#/buy/receive">${icon('stock')} ${t('home.receive')}</a>` : ''}</div>
    <div class="two"><div class="side-main">${finPerms(s).see ? weekChart(s) : ''}
    <section><div class="section-head"><h2>${t('home.categories')}</h2><a class="link" href="#/stock" data-cat="all">${t('home.viewAll')}</a></div>${cats(null)}</section></div>
      <section class="card panel" aria-labelledby="h-watch"><div class="section-head"><h2 id="h-watch">${t('home.watch')}</h2><a class="link" href="#/stock">${t('home.viewAll')}</a></div>
      ${!s.inv.data ? skeleton(2) : watch.length ? html`<ul class="list flat">${watch.map((p) => stockRow(s, p))}</ul>` : s.products.length ? html`<p class="meta">${t('home.stockOk')}</p>` : html`<div class="emptycard">${art3d('medikaman')}<p>${t('inv.emptyCatalog')}</p><a class="btn" href="#/stock">${t('nav.stock')}</a></div>`}</section></div>
    ${s.account ? '' : html`<p class="meta">${t('demo.note')}</p>`}</div>`;
}


const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
export const more = (s) => html`${appbar(s, t('more.title'), 'BN Santé, BizNimerik')}<div class="content">
  ${statusline(s)}${menu(s).map((g) => html`<section class="menu-group"><h2>${g.title}</h2><ul>${g.items.filter((x) => x.route !== 'home').map((x) => html`<li><a href="#/${x.route}">${icon(x.icon)}<span class="grow block"><b class="name">${x.label}</b>${x.route === 'support' && s.bn?.unread ? html` <span class="adm-count">${s.bn.unread}</span>` : ''}${x.help ? html`<span class="meta block">${x.help}</span>` : ''}</span>${icon('chevron')}</a></li>`)}</ul></section>`)}<div class="two">
  <section class="card panel"><h2 class="h2">${t('more.account')}</h2>${s.account ? html`<p><b>${s.account.establishment.name}</b></p><p class="meta wrapword">${s.user.email}, ${t(`role.${s.account.role}`)}</p>${planBadge(s)}` : ''}
    <a class="btn" href="#/team">${t('more.team')}</a><a class="btn ghost" href="#/plans">${t('more.plans')}</a>
    <button class="btn ghost" data-auth="${s.account ? 'logout' : 'login'}">${t(s.account ? 'auth.logout' : 'auth.login')}</button></section>
  <section class="card panel"><h2 class="h2">${t('more.language')}</h2><div class="segment">${LANGS.map(([c, n]) => html`<button data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</div>
    <h2 class="h2">${t('more.currency')}</h2><div class="segment">${CURRENCY_ORDER.map((c) => html`<button data-currency="${c}" aria-pressed="${String(s.currency === c)}">${curName(c)}</button>`)}</div></section>
  <section class="card panel"><h2 class="h2">${t('more.rates')}</h2><p class="meta">${t('more.rateHelp')}</p>
    ${['USD', 'DOP'].map((c) => html`<p>${t('more.rateLabel', { c: curName(c) })}: <b>${s.rates[c] ? rateToString(s.rates[c]) : t('more.noRate')}</b></p>`)}
    ${can(s.account?.role || 'owner', 'sales.approve') ? html`<a class="btn" href="#/sell/settings">${t('sale.settings')}</a>` : ''}</section>
  <section class="card panel"><h2 class="h2">${t('more.device')}</h2><p class="meta">${t('more.installHelp')}</p>
    ${s.canInstall ? html`<button class="btn" data-install>${t('more.install')}</button>` : ''}<p class="meta">${t('sync.local')}</p></section>
  <section class="card panel"><h2 class="h2">${t('legal.title')}</h2><p class="meta">${t('legal.help')}</p>
    <a class="btn ghost" href="#/legal/privacy">${t('legal.privacy')}</a><a class="btn ghost" href="#/legal/terms">${t('legal.terms')}</a></section>
  <section class="card panel about"><img src="public/icons/icon-64.png" alt="" width="48" height="48"><h2 class="h2">BN Santé</h2>
    <p>${t('more.developedBy')}</p><a class="btn ghost" href="https://biznimerik.com" target="_blank" rel="noopener noreferrer">biznimerik.com</a></section>
  </div></div>`;
