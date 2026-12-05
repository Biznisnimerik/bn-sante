// BN Scan Facture: ekran eskanè a (foto, pwogrè, tèks OCR ki ka korije, rezime).
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { icon } from '../design/icons.js';
import { appbar, statusline } from './ui.js';

const WARN = ['columns', 'quantity', 'cost', 'expired'];
export function scanPage(s) {
  const sc = s.scan;
  const blocked = s.account && (s.account.entitlement.features?.scan ?? 'none') === 'none';
  const r = sc.result;
  const upload = html`<div class="scanpick">
      <label class="btn block ${blocked ? 'disabled' : ''}">${icon('scan')} ${t('scan.camera')}<input class="sr-only" type="file" accept="image/*" capture="environment" data-scanfile ${raw(blocked ? 'disabled' : '')}></label>
      <label class="btn ghost block ${blocked ? 'disabled' : ''}">${icon('upload')} ${t('scan.gallery')}<input class="sr-only" type="file" accept="image/*" data-scanfile ${raw(blocked ? 'disabled' : '')}></label>
      <button type="button" class="btn ghost block" data-scan="paste">${t('scan.paste')}</button></div>`;
  const body = blocked ? html`<p class="card empty">${t('scan.err.plan')}</p>`
    : sc.phase === 'working' ? html`<section class="card panel scanwork" aria-live="polite"><h2 class="h2">${t('scan.working')}</h2>
        <progress max="100" value="${sc.progress}" data-scanbar></progress><p class="meta"><span data-scanpct>${sc.progress}%</span> · ${t(`scan.status.${['load', 'recognizing'].includes(sc.status) ? sc.status : 'load'}`)}</p>
        <button type="button" class="btn ghost" data-scan="reset">${t('scan.cancel')}</button></section>`
    : sc.phase === 'done' ? resultCard(s) : html`<section class="card panel"><h2 class="h2">${t('scan.title')}</h2><p class="meta">${t('scan.intro')}</p>
        ${sc.error ? html`<p class="notice danger" role="alert">${t(sc.error)}</p>` : ''}${upload}
        <ul class="meta scantips"><li>${t('scan.tip1')}</li><li>${t('scan.tip2')}</li><li>${t('scan.tip3')}</li></ul></section>`;
  return html`${appbar(s, t('scan.title'), s.account?.establishment.name || t('demo.badge'), '#/buy')}<div class="content">
    ${statusline(s)}
    ${s.buy.readOnly ? html`<p class="notice">${t(s.online ? 'inv.readOnly' : 'sale.needOnline')}</p>` : ''}
    ${body}
    <p class="meta">${t('scan.privacy')}</p></div>`;
}
function resultCard(s) {
  const sc = s.scan, r = sc.result;
  const warns = r ? r.warnings.filter((w) => w === 'no_items') : [];
  return html`<section class="card panel"><h2 class="h2">${t('scan.result')}</h2>
    ${sc.error ? html`<p class="notice danger" role="alert">${t(sc.error)}</p>` : ''}
    ${r ? html`<p class="meta">${t('scan.found', { n: r.items.length })}${r.invoice_no ? ` · ${t('rc.invoice', { n: r.invoice_no })}` : ''} · ${r.currency}${sc.confidence !== null ? ` · ${t('scan.conf', { n: Math.round(sc.confidence) })}` : ''}</p>
      ${warns.map((w) => html`<p class="notice">${t(`scan.warn.${w}`)}</p>`)}
      ${r.items.length ? html`<ul class="list">${r.items.slice(0, 200).map((it) => html`<li class="row"><span class="grow block"><b>${it.name}</b>
        <span class="meta block">${it.quantity ?? '?'} × ${it.unit_cost ?? '?'}${it.lot ? ` · ${t('rc.lot')} ${it.lot}` : ''}${it.expiry ? ` · ${it.expiry}` : ''}</span></span>
        ${it.check ? html`<span class="tag low">${t('scan.check')}</span>` : html`<span class="tag ok">${t('scan.okTag')}</span>`}</li>`)}</ul>` : ''}` : ''}
    <label class="field">${t('scan.text')}<textarea rows="8" data-scantext spellcheck="false" autocomplete="off">${sc.text}</textarea><span class="meta">${t('scan.textHelp')}</span></label>
    <div class="submitbar"><button type="button" class="btn ghost" data-scan="reanalyse">${t('scan.reanalyse')}</button>
      <button type="button" class="btn block" data-scan="review" ${raw(s.buy.readOnly || !(r && r.items.length) ? 'disabled' : '')}>${t('scan.review')}</button></div>
    <p class="meta">${t('scan.noAuto')}</p>
    <button type="button" class="btn ghost block" data-scan="reset">${t('scan.again')}</button></section>`;
}
/** Bandwòl sou paj resepsyon an lè bouyon an soti nan eskanè a. */
export const scanBanner = (d) => (d?.scanned ? html`<p class="notice scanbanner">${icon('scan')} ${t('scan.banner', { n: d.lines.filter((l) => l.scan?.check).length })}</p>` : '');
export const scanHint = (l) => (l?.scan ? html`<p class="meta scanhint ${l.scan.check ? 'warn' : ''}">${t('scan.read')}: <b>${l.scan.name}</b>${l.scan.check ? html` · ${t(l.product_id ? 'scan.verify' : 'scan.pick')}` : ''}${l.scan.warnings.filter((w) => WARN.includes(w)).map((w) => html` · ${t(`scan.w.${w}`)}`)}</p>` : '');
