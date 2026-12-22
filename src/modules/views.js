import { seesPublic } from './public-profile.js';
import { html, raw } from '../core/html.js';
import { t, getLang, curName } from '../core/i18n.js';
import { CURRENCY_ORDER, rateToString } from '../core/money.js';
import { can, isCare } from '../core/permissions.js';
import { stockState } from '../core/stock-status.js';
import { expiryAlerts } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { productArt } from '../design/art.js';
import { planBadge } from './account.js';
import { canClinic } from './clinic-views.js';
import { clinicHome, pharmacyHero } from './clinic-home.js';
import { labScreen } from './lab-views.js';
import { appbar, art3d, statusline, productCard, stockRow, skeleton } from './ui.js';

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
    ${pharmacyHero(s, low.length, alerts.length)}
    <section aria-labelledby="h-watch"><div class="section-head"><h2 id="h-watch" class="sr-only">${t('home.watch')}</h2></div>
      <div class="rail-scroll">${watch.length ? watch.map((p) => productCard(s, p)) : s.inv.data ? html`<div class="card panel emptycard">${art3d('medikaman')}<p>${t('inv.emptyCatalog')}</p><a class="btn" href="#/stock">${t('nav.stock')}</a></div>` : skeleton(1)}</div></section>
    ${statusline(s)}
    <section><div class="section-head"><h2>${t('home.categories')}</h2><a class="link" href="#/stock" data-cat="all">${t('home.viewAll')}</a></div>${cats(null)}</section>
    ${exp.length ? html`<section><div class="section-head"><h2>${t('home.expiring')}</h2><a class="link" href="#/stock/expiry">${t('home.viewAll')}</a></div><ul class="list">${exp.slice(0, 6).map((p) => stockRow(s, p))}</ul></section>` : ''}
    ${s.account ? '' : html`<p class="meta">${t('demo.note')}</p>`}</div>`;
}


const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
export const more = (s) => html`${appbar(s, t('more.title'), 'BN Santé, BizNimerik')}<div class="content">
  ${statusline(s)}<ul class="list one more-list">
  <li><a class="card row" href="#/jwenn"><span class="qicon">${icon('pin')}</span><span class="grow block"><b class="name">${t('find.title')}</b><span class="meta block">${t('find.lead')}</span></span>${icon('chevron')}</a></li>
  <li><a class="card row" href="#/health"><span class="qicon">${icon('care')}</span><span class="grow block"><b class="name">${t('health.title')}</b><span class="meta block">${t('health.moreHelp')}</span></span>${icon('chevron')}</a></li>
  ${s.account?.establishment.kind === 'clinic' && can(s.account.role, 'stock.view') ? html`<li><a class="card row" href="#/stock"><span class="qicon">${icon('stock')}</span><span class="grow block"><b class="name">${t('nav.stock')}</b><span class="meta block">${t('home.qStock')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${s.account?.establishment.kind === 'clinic' && canClinic(s, 'services.manage') ? html`<li><a class="card row" href="#/services"><span class="qicon">${icon('layers')}</span><span class="grow block"><b class="name">${t('clinic.services')}</b><span class="meta block">${t('more.servicesHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${can(s.account?.role || 'owner', 'stock.view') ? html`<li><a class="card row" href="#/intel"><span class="qicon">${icon('chart')}</span><span class="grow block"><b class="name">${t('mod.intel')}</b><span class="meta block">${t('more.intelHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${can(s.account?.role || 'owner', 'reports.finance') && can(s.account?.role || 'owner', 'costs.view') ? html`<li><a class="card row" href="#/fin"><span class="qicon">${icon('dollar')}</span><span class="grow block"><b class="name">${t('mod.fin')}</b><span class="meta block">${t('more.finHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${can(s.account?.role || 'owner', 'purchasing.manage') && can(s.account?.role || 'owner', 'costs.view') ? html`<li><a class="card row" href="#/buy"><span class="qicon">${icon('cart')}</span><span class="grow block"><b class="name">${t('mod.buy')}</b><span class="meta block">${t('more.buyHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${s.account?.establishment.kind === 'clinic' && canClinic(s, 'rx.dispense') ? html`<li><a class="card row" href="#/rx"><span class="qicon">${icon('rx')}</span><span class="grow block"><b class="name">${t('rx.queue')}</b><span class="meta block">${t('rx.moreHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${s.account?.establishment.kind === 'clinic' && (canClinic(s, 'vaccine.view') || canClinic(s, 'vaccine.manage')) ? html`<li><a class="card row" href="#/vax"><span class="qicon">${icon('syringe')}</span><span class="grow block"><b class="name">${t('vax.screen')}</b><span class="meta block">${t('vax.moreHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${s.account?.establishment.kind === 'clinic' && canClinic(s, 'report.health') ? html`<li><a class="card row" href="#/report"><span class="qicon">${icon('chart')}</span><span class="grow block"><b class="name">${t('rep.title')}</b><span class="meta block">${t('rep.moreHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${s.account?.establishment.kind === 'clinic' && (canClinic(s, 'lab.write') || canClinic(s, 'lab.manage')) ? html`<li><a class="card row" href="#/lab"><span class="qicon">${icon('flask')}</span><span class="grow block"><b class="name">${t('lab.screen')}</b><span class="meta block">${t('lab.moreHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${isCare(s.account?.establishment.kind) && canClinic(s, 'invoice.view') ? html`<li><a class="card row" href="#/billing"><span class="qicon">${icon('wallet')}</span><span class="grow block"><b class="name">${t('bill.title')}</b><span class="meta block">${t('bill.moreHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${s.account && can(s.account.role, 'support.chat') ? html`<li><a class="card row" href="#/support"><span class="qicon">${icon('chat')}</span><span class="grow block"><b class="name">${t('sup.title')}${s.bn?.unread ? html` <span class="adm-count">${s.bn.unread}</span>` : ''}</b><span class="meta block">${t('sup.moreHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${seesPublic(s) ? html`<li><a class="card row" href="#/public"><span class="qicon">${icon('building')}</span><span class="grow block"><b class="name">${t('pub.title')}</b><span class="meta block">${t('pub.subtitle')}</span></span>${icon('chevron')}</a></li>` : ''}
  ${s.account ? html`<li><a class="card row" href="#/security"><span class="qicon">${icon('lock')}</span><span class="grow block"><b class="name">${t('sec.title')}</b><span class="meta block">${t('sec.moreHelp')}</span></span>${icon('chevron')}</a></li>` : ''}
  </ul><div class="two">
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
