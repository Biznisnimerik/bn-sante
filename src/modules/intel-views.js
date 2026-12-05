// Ekran Faz 6: BN Stock Intelligence. Tout bagay se ESTIMASYON ki baze sou istwa vant; pa gen garanti.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { haitiToday } from '../core/inventory.js';
import { LEAD_OPTIONS, COVER_OPTIONS, TABS, MIN_OBSERVED_DAYS, analyze, tabRows } from '../core/intelligence.js';
import { icon } from '../design/icons.js';
import { appbar, statusline, skeleton, unitName, formatDate } from './ui.js';

export const intelPerms = (s) => can(s.account?.role || 'owner', 'stock.view') && can(s.account?.role || 'owner', 'catalog.view');
const num = (n, d = 1) => (Number.isFinite(n) ? n.toLocaleString('fr-HT', { maximumFractionDigits: d }) : '–');
const qtyText = (p, n) => `${num(n, 0)} ${p.base_unit}`;
const unitsText = (p, parts) => parts.map((x) => `${x.n} ${unitName(p, x.level)}`).join(' + ');
const TONE = { out: 'out', risk: 'low', watch: 'reg', slow: 'reg', ok: 'ok' };

const page = (s, body) => html`${appbar(s, t('intel.title'), s.account?.establishment.name || t('demo.badge'), '#/more')}<div class="content">
  ${statusline(s)}${body}</div>`;

const segment = (name, label, options, current, unit) => html`<div class="field"><span class="label">${label}</span>
  <div class="segment small" role="tablist">${options.map((n) => html`<button role="tab" data-intel="${name}" data-value="${n}" aria-pressed="${String(current === n)}">${n} ${unit}</button>`)}</div></div>`;

function rowView(r, tab) {
  const p = r.product;
  return html`<li><a class="card row" href="#/stock/p/${p.id}"><span class="grow block"><b>${p.name}</b>
    <span class="meta block">${t('intel.onHand')}: ${qtyText(p, r.on_hand)}${r.incoming ? html` · ${t('intel.incoming')}: ${qtyText(p, r.incoming)}` : ''}</span>
    ${r.rate !== null ? html`<span class="meta block">${t('intel.rate', { n: num(r.rate) })} ${p.base_unit}${r.days_left !== null ? html` · ${t('intel.daysLeft', { n: num(r.days_left, 0) })}` : ''}${r.trend ? html` · ${t(`intel.trend.${r.trend}`)}` : ''}</span>` : ''}
    ${tab === 'expiry' ? html`<span class="meta block">${t('intel.expiryRisk', { q: qtyText(p, r.expiring.unsold), d: formatDate(r.expiring.first) })}</span>` : ''}
    ${r.confidence === 'low' ? html`<span class="meta block">${t('intel.lowConfidence')}</span>` : ''}</span>
    <span class="side">
      ${tab === 'reorder' ? html`<span class="price">${qtyText(p, r.suggest)}</span>${r.suggest_units.length > 1 || (r.suggest_units[0] && r.suggest_units[0].level !== 'base') ? html`<span class="meta">≈ ${unitsText(p, r.suggest_units)}</span>` : ''}`
        : html`<span class="tag ${TONE[r.status]}">${t(`intel.status.${r.status}`)}</span>`}
      ${r.confidence ? html`<span class="meta">${t(`intel.conf.${r.confidence}`)}</span>` : ''}</span></a></li>`;
}

export function intelScreen(s) {
  const i = s.intel;
  if (!intelPerms(s)) return page(s, html`<p class="card empty">${t('intel.noRight')}</p>`);
  if (i.blocked) return page(s, html`<section class="card panel"><h2 class="h2">${icon('lock')} ${t('intel.planTitle')}</h2><p>${t('intel.planText')}</p><a class="btn" href="#/plans">${t('intel.seePlans')}</a></section>`);
  if (!i.history || !s.inv.data) return page(s, i.loadError ? html`<section class="card panel"><p class="notice danger" role="alert">${t(i.loadError)}</p><button class="btn" data-intel="reload">${t('auth.retry')}</button></section>` : skeleton(4));
  const res = analyze({ products: s.inv.data.products, history: i.history, today: haitiToday(), lead: i.lead, cover: i.cover });
  const head = html`<p class="notice">${t('intel.estimate')}</p>${s.account ? '' : html`<p class="notice">${t('intel.demoNote')}</p>`}`;
  if (!res.enough) return page(s, html`${head}<section class="card panel"><h2 class="h2">${t('intel.notEnoughTitle')}</h2>
    <p>${t('intel.notEnoughText', { have: res.observed, need: MIN_OBSERVED_DAYS })}</p></section>`);
  const tab = TABS.includes(i.tab) ? i.tab : 'risk';
  const rows = tabRows(res, tab);
  const counts = { risk: res.summary.out + res.summary.risk + res.summary.watch, reorder: res.summary.reorder, slow: res.summary.slow, expiry: res.summary.expiring };
  return page(s, html`${head}
    <section class="card panel"><p class="meta">${t('intel.basis', { n: res.observed })}</p>
      ${segment('lead', t('intel.lead'), LEAD_OPTIONS, i.lead, t('intel.days'))}${segment('cover', t('intel.cover'), COVER_OPTIONS, i.cover, t('intel.days'))}</section>
    <div class="segment tabs" role="tablist">${TABS.map((k) => html`<button role="tab" data-intel="tab" data-value="${k}" aria-pressed="${String(tab === k)}">${t(`intel.tab.${k}`)} <b>${counts[k]}</b></button>`)}</div>
    <p class="meta">${t(`intel.help.${tab}`)}</p>
    ${rows.length ? html`<ul class="list">${rows.map((r) => rowView(r, tab))}</ul>` : html`<p class="card empty">${t(`intel.none.${tab}`)}</p>`}`);
}
