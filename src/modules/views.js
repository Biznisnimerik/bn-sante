import { html, raw } from '../core/html.js';
import { t, getLang, curName } from '../core/i18n.js';
import { CURRENCY_ORDER, rateToString } from '../core/money.js';
import { can } from '../core/permissions.js';
import { stockState } from '../core/stock-status.js';
import { expiryAlerts } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { bannerArt, productArt } from '../design/art.js';
import { planBadge } from './account.js';
import { canClinic } from './clinic-views.js';
import { appbar, statusline, productCard, stockRow, skeleton } from './ui.js';

const CATS = ['all', 'pain', 'antibiotic', 'vitamin', 'digestive', 'care'];
const cats = (active) => html`<div class="cats">${CATS.map((c) => html`<button class="cat" data-cat="${c}" aria-pressed="${String(active === c)}"><span>${icon(c)}</span>${t(`cat.${c}`)}</button>`)}</div>`;
const isLow = (p) => stockState(p) !== 'ok';

// Akèy klinik: pasyan an premye, stock la an rezime.
function clinicHome(s) {
  const c = s.clinic, low = s.products.filter(isLow);
  const alerts = s.inv.data ? expiryAlerts(s.inv.data.products, s.inv.data.today) : [];
  const tile = (href, ic, label, help) => html`<a class="card qtile" href="${href}"><span class="qicon">${icon(ic)}</span><b>${label}</b><span class="meta">${help}</span></a>`;
  const recent = (c.results || []).slice(0, 5);
  return html`${appbar(s, s.account?.establishment.name || t('home.establishment'), t('home.greeting'))}<div class="content">
    ${statusline(s)}
    <section><div class="section-head"><h2>${t('home.quick')}</h2></div><div class="qgrid">
      ${canClinic(s, 'patient.edit') ? tile('#/patients/new', 'plus', t('clinic.new'), t('home.qNew')) : ''}
      ${canClinic(s, 'patient.view') ? tile('#/patients', 'search', t('home.qSearch'), t('home.qSearchHelp')) : ''}
      ${can(s.account?.role || 'owner', 'stock.view') ? tile('#/stock', 'stock', t('nav.stock'), t('home.qStock')) : ''}
      ${canClinic(s, 'services.manage') ? tile('#/services', 'receipt', t('clinic.services'), t('home.qServices')) : ''}</div></section>
    <div class="two">
      ${canClinic(s, 'patient.view') ? html`<section><div class="section-head"><h2>${t('home.recent')}</h2><a class="link" href="#/patients">${t('home.viewAll')}</a></div>
        ${c.results === null ? skeleton(2) : recent.length ? html`<ul class="list">${recent.map((p) => html`<li><a class="card row" href="#/patients/p/${p.id}"><span class="grow block"><b>${p.last_name.toUpperCase()} ${p.first_name}</b><span class="meta block">${p.record_no}</span></span>${icon('chevron')}</a></li>`)}</ul>`
          : html`<p class="card empty">${t('clinic.empty')}</p>`}</section>` : ''}
      ${can(s.account?.role || 'owner', 'stock.view') ? html`<section><div class="section-head"><h2>${t('home.stockSummary')}</h2><a class="link" href="#/stock">${t('home.viewAll')}</a></div>
        <div class="card stats"><div class="stat"><b>${s.products.length}</b><span>${t('home.prodCount')}</span></div>
        <a class="stat" href="#/stock" data-low><b>${low.length}</b><span>${t('home.lowCount')}</span></a>
        <a class="stat" href="#/stock/expiry"><b>${alerts.length}</b><span>${t('inv.alertCard')}</span></a></div></section>` : ''}
    </div></div>`;
}

export function home(s) {
  if (s.account?.establishment.kind === 'clinic') return clinicHome(s);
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
