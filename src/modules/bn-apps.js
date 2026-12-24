// Lòt app BizNimerik yo, anba « Jwenn swen » ak anba Paramèt. Tèks yo soti sou biznimerik.com: pa pwomèt anyen ki pa la deja.
import { html } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { icon } from '../design/icons.js';

const APPS = ['kapital', 'school'];
const site = (path = '') => `https://biznimerik.com/${getLang() === 'ht' ? '' : `${getLang()}/`}${path}`;

export const bnApps = () => html`<section class="bn-apps" aria-labelledby="bn-apps-t">
  <div class="bn-apps-head"><div><h2 class="h2" id="bn-apps-t">${t('apps.title')}</h2><p class="meta">${t('apps.lead')}</p></div>
    <a class="link" href="${site()}" target="_blank" rel="noopener">${t('apps.all')}</a></div>
  <ul class="bn-apps-list">${APPS.map((k) => html`<li class="card bn-app">
    <img src="public/apps/${k}.webp" alt="" width="56" height="56" loading="lazy">
    <div><h3>BN ${k === 'kapital' ? 'Kapital' : 'School'}</h3><p>${t(`apps.${k}.lead`)}</p>
      <ul class="bn-app-does">${[1, 2, 3].map((n) => html`<li>${icon('check')}<span>${t(`apps.${k}.${n}`)}</span></li>`)}</ul>
      <a class="btn ghost" href="${site(`${k}/`)}" target="_blank" rel="noopener">${t('apps.see', { app: `BN ${k === 'kapital' ? 'Kapital' : 'School'}` })}</a></div></li>`)}</ul></section>`;
