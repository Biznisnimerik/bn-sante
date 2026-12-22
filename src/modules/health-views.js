// Ribrik sante: lis sijè yo, epi yon paj pou chak sijè (#/health/<id>).
import { html } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { HEALTH } from '../core/health.js';
import { icon } from '../design/icons.js';
import { appbar, art3d, formatDate } from './ui.js';

const text = (x) => x[getLang()] || x.ht;

export function healthScreen(s) {
  const one = HEALTH.find((x) => x.id === s.sub[0]);
  if (!one) return html`${appbar(s, t('health.title'), 'BN Santé', '#/more')}<div class="content">
    <section class="care-hero"><div class="hero-head"><div><h2>${t('health.lead')}</h2><p class="ch-lead">${t('health.notice')}</p></div>${art3d('sante')}</div></section>
    <ul class="list more-list">${HEALTH.map((x) => html`<li><a class="card row" href="#/health/${x.id}"><span class="qicon">${icon(x.icon)}</span><span class="grow block"><b class="name">${text(x).t}</b><span class="meta block">${text(x).s}</span></span>${icon('chevron')}</a></li>`)}</ul></div>`;
  const d = text(one);
  return html`${appbar(s, d.t, t('health.title'), '#/health')}<div class="content"><article class="card legal-doc">
    <p class="legal-lead">${d.s}</p><ul>${d.b.map((x) => html`<li>${x}</li>`)}</ul>
    <section class="health-alert"><h2>${t('health.when')}</h2><p>${d.a}</p></section>
    <section><p class="meta">${t('health.notice')}</p><p class="meta">${t('health.source', { d: formatDate(one.date) })} <a href="${one.url}" target="_blank" rel="noopener">who.int</a></p></section></article></div>`;
}
