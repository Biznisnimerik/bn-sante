import { html, raw } from '../core/html.js';
import { t, getLang, curName } from '../core/i18n.js';
import { CURRENCY_ORDER, rateToString } from '../core/money.js';
import { can, isCare } from '../core/permissions.js';
import { stockState } from '../core/stock-status.js';
import { expiryAlerts } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { bannerArt, productArt } from '../design/art.js';
import { planBadge } from './account.js';
import { canClinic } from './clinic-views.js';
import { clinicHome } from './clinic-home.js';
import { labScreen } from './lab-views.js';
import { appbar, statusline, productCard, stockRow, skeleton } from './ui.js';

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
  const watch = [...new Set([...low, ...exp, ...s.products])].slice(0, 6);
  return html`${appbar(s, s.account?.establishment.name || t('home.establishment'), t('home.greeting'))}<div class="content">
    <section aria-labelledby="h-watch"><div class="section-head"><h2 id="h-watch" class="sr-only">${t('home.watch')}</h2></div>
      <div class="rail-scroll">${watch.length ? watch.map((p) => productCard(s, p)) : s.inv.data ? html`<div class="card panel emptycard"><p>${t('inv.emptyCatalog')}</p><a class="btn" href="#/stock">${t('nav.stock')}</a></div>` : skeleton(1)}</div></section>
    ${statusline(s)}
    <section><div class="section-head"><h2>${t('home.categories')}</h2><a class="link" href="#/stock" data-cat="all">${t('home.viewAll')}</a></div>${cats(null)}</section>
    <div class="two">
      <section class="banner"><div><h2>${t('home.bannerTitle')}</h2><p>${t('home.bannerText', { n: low.length })}</p><a class="btn light" href="#/stock" data-low>${t('home.bannerCta')}</a></div>${bannerArt}</section>
      <section class="card stats">
        <div class="stat"><b>${s.products.length}</b><span>${t('home.prodCount')}</span></div>
        <div class="stat"><b>${low.length}</b><span>${t('home.lowCount')}</span></div>
        <a class="stat" href="#/stock/expiry"><b>${alerts.length}</b><span>${t('inv.alertCard')}</span></a></section>
    </div>
    ${exp.length ? html`<section><div class="section-head"><h2>${t('home.expiring')}</h2><a class="link" href="#/stock/expiry">${t('home.viewAll')}</a></div><ul class="list">${exp.slice(0, 6).map((p) => stockRow(s, p))}</ul></section>` : ''}
    ${s.account ? '' : html`<p class="meta">${t('demo.note')}</p>`}</div>`;
}


const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
export const more = (s) => html`${appbar(s, t('more.title'), 'BN Santé, Biznis Nimerik')}<div class="content">
  ${statusline(s)}<div class="two">
  ${s.account?.establishment.kind === 'clinic' && can(s.account.role, 'stock.view') ? html`<section class="card panel"><h2 class="h2">${t('nav.stock')}</h2><p class="meta">${t('home.qStock')}</p><a class="btn" href="#/stock">${t('nav.stock')}</a></section>` : ''}
  ${s.account?.establishment.kind === 'clinic' && canClinic(s, 'services.manage') ? html`<section class="card panel"><h2 class="h2">${t('clinic.services')}</h2><p class="meta">${t('more.servicesHelp')}</p><a class="btn" href="#/services">${t('clinic.services')}</a></section>` : ''}
  ${can(s.account?.role || 'owner', 'stock.view') ? html`<section class="card panel"><h2 class="h2">${t('mod.intel')}</h2><p class="meta">${t('more.intelHelp')}</p><a class="btn" href="#/intel">${t('intel.title')}</a></section>` : ''}
  ${can(s.account?.role || 'owner', 'reports.finance') && can(s.account?.role || 'owner', 'costs.view') ? html`<section class="card panel"><h2 class="h2">${t('mod.fin')}</h2><p class="meta">${t('more.finHelp')}</p><a class="btn" href="#/fin">${t('fin.title')}</a></section>` : ''}
  ${can(s.account?.role || 'owner', 'purchasing.manage') && can(s.account?.role || 'owner', 'costs.view') ? html`<section class="card panel"><h2 class="h2">${t('mod.buy')}</h2><p class="meta">${t('more.buyHelp')}</p><a class="btn" href="#/buy">${t('buy.title')}</a></section>` : ''}
  <section class="card panel"><h2 class="h2">${t('more.account')}</h2>${s.account ? html`<p><b>${s.account.establishment.name}</b></p><p class="meta wrapword">${s.user.email}, ${t(`role.${s.account.role}`)}</p>${planBadge(s)}` : ''}
    <a class="btn" href="#/team">${t('more.team')}</a><a class="btn ghost" href="#/plans">${t('more.plans')}</a>
    <button class="btn ghost" data-auth="${s.account ? 'logout' : 'login'}">${t(s.account ? 'auth.logout' : 'auth.login')}</button></section>
  ${s.account?.establishment.kind === 'clinic' && canClinic(s, 'rx.dispense') ? html`<section class="card panel"><h2 class="h2">${t('rx.queue')}</h2><p class="meta">${t('rx.moreHelp')}</p><a class="btn" href="#/rx">${t('rx.open')}</a></section>` : ''}
  ${s.account?.establishment.kind === 'clinic' && (canClinic(s, 'lab.write') || canClinic(s, 'lab.manage')) ? html`<section class="card panel"><h2 class="h2">${t('lab.screen')}</h2><p class="meta">${t('lab.moreHelp')}</p><a class="btn" href="#/lab">${t('lab.open')}</a></section>` : ''}
  ${isCare(s.account?.establishment.kind) && canClinic(s, 'invoice.view') ? html`<section class="card panel"><h2 class="h2">${t('bill.title')}</h2><p class="meta">${t('bill.moreHelp')}</p><a class="btn ghost" href="#/billing">${t('bill.open')}</a></section>` : ''}
  ${s.account && can(s.account.role, 'support.chat') ? html`<section class="card panel"><h2 class="h2">${t('sup.title')}${s.bn?.unread ? html` <span class="adm-count">${s.bn.unread}</span>` : ''}</h2><p class="meta">${t('sup.moreHelp')}</p><a class="btn ghost" href="#/support">${t('sup.open')}</a></section>` : ''}
  ${s.account ? html`<section class="card panel"><h2 class="h2">${t('sec.title')}</h2><p class="meta">${t('sec.moreHelp')}</p><a class="btn ghost" href="#/security">${t('sec.manage')}</a></section>` : ''}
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
