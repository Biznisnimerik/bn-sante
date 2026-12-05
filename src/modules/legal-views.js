// Paj piblik (pa bezwen kont): Politik Konfidansyalite ak Kondisyon Itilizasyon BN Santé.
import { html } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { LEGAL } from '../core/legal.js';
import { themeButton } from './ui.js';

const SUPPORT = 'biznimerik@gmail.com';
const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];

export function legalScreen(doc) {
  const all = LEGAL[getLang()] || LEGAL.ht;
  const d = all[doc] || all.privacy;
  return html`<div class="legal">
    <header class="legal-top"><a class="auth-brand" href="#/"><img src="public/icons/icon-64.png" alt="" width="34" height="34">BN Santé</a>
      <span class="auth-tools">${themeButton()}<span class="segment">${LANGS.map(([c, n]) => html`<button type="button" data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</span></span></header>
    <button type="button" class="link" data-legal-back>‹ ${t('legal.back')}</button>
    <nav class="legal-tabs" aria-label="${t('legal.title')}">${['privacy', 'terms'].map((k) => html`<a href="#/legal/${k}" ${k === doc ? html`aria-current="page"` : ''}>${all[k].title}</a>`)}</nav>
    <article class="card legal-doc"><h1 tabindex="-1">${d.title}</h1><p class="legal-upd">${d.updated}</p><p class="legal-lead">${d.intro}</p>
      ${d.sections.map((s) => html`<section><h2>${s.h}</h2>${(s.p || []).map((x) => html`<p>${x}</p>`)}${s.li ? html`<ul>${s.li.map((x) => html`<li>${x}</li>`)}</ul>` : ''}</section>`)}
      <section class="legal-contact"><h2>${t('legal.contact')}</h2><p>Biznis Nimerik · <a href="mailto:${SUPPORT}">${SUPPORT}</a> · <a href="https://www.biznimerik.com" target="_blank" rel="noopener">www.biznimerik.com</a></p></section>
    </article></div>`;
}
