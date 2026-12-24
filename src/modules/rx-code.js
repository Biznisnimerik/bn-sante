// Kòd sou òdonans (0040_rx_code.sql): famasi a tape oswa eskane kòd la, li wè medikaman yo, li make sa li bay.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { code128 } from '../core/code128.js';
import { icon } from '../design/icons.js';
import { barsSvg } from './labels.js';
import { appbar, statusline } from './ui.js';
import { day, lineText } from './meds-views.js';

export const seesRxCode = (s) => (s.account?.establishment.kind || 'pharmacy') === 'pharmacy' && can(s.account?.role || 'owner', 'stock.regulated');
export const showCode = (c) => `${c.slice(0, 5)}-${c.slice(5)}`;
export const codeOnPaper = (c) => html`<div class="sh-code">${barsSvg(code128(c))}<p><b>${showCode(c)}</b><span>${t('rxc.paper')}</span></p></div>`;

const given = (r, l) => html`<span class="tag ok">${t(l.given.here ? 'rxc.givenHere' : 'rxc.givenElsewhere', { d: day(l.given.at) })}</span>`;
const text = (l) => html`<b>${l.drug}</b>${l.high_alert ? html` <span class="tag out">${t('rx.highAlert')}</span>` : ''}<span class="block">${lineText(l)}</span>${l.instructions ? html`<span class="meta block">${l.instructions}</span>` : ''}`;

function result(r) {
  if (r.status === 'not_found') return html`<p class="notice danger" role="alert">${t('rxc.notFound')}</p>`;
  const open = r.status === 'active' ? r.lines.filter((l) => !l.given) : [];
  return html`<section class="card panel rxc"><p class="row-top"><span class="grow"><b>${r.patient.last_name.toUpperCase()} ${r.patient.first_name}</b>
      <span class="meta block">${r.clinic.name}${r.clinic.phone ? `, ${r.clinic.phone}` : ''}</span></span><span class="meta">${t('rx.no', { n: r.rx_no })}<span class="block">${day(r.at)}</span></span></p>
    ${r.status === 'cancelled' ? html`<p class="notice danger" role="alert">${icon('alert')} ${t('rxc.cancelled')}</p>`
      : r.status === 'dispensed' ? html`<p class="notice">${t('rxc.clinicGave')}</p>` : !open.length ? html`<p class="notice">${t('rxc.allGiven')}</p>` : ''}
    <form data-form="cl:rxGive" class="stack"><ul class="plain rxc-lines">${r.lines.map((l) => html`<li>${open.includes(l)
      ? html`<label class="check"><input type="checkbox" name="line_${l.id}" value="${l.id}"><span>${text(l)}</span></label>` : html`<div>${text(l)}${l.given ? given(r, l) : ''}</div>`}</li>`)}</ul>
      ${open.length ? html`<p class="meta">${t('rxc.giveHelp')}</p><div class="actions"><button class="btn">${icon('check')} ${t('rxc.give')}</button><a class="btn ghost" href="#/sell">${icon('cart')} ${t('rx.toSell')}</a></div>` : ''}</form>
    ${r.status === 'active' ? r.lines.filter((l) => l.given?.here).map((l) => html`<details><summary class="link">${t('rxc.undo', { d: l.drug })}</summary><form class="withbtn" data-form="cl:rxUndo"><input type="hidden" name="line" value="${l.id}">
      <label class="field grow">${t('rxc.undoReason')}<input name="reason" required minlength="3" maxlength="300"></label><button class="btn ghost">${t('rxc.undoSave')}</button></form></details>`) : ''}</section>`;
}

export function rxCodeScreen(s) {
  const c = s.clinic, off = raw(s.account && (!s.online || s.account.offline) ? 'disabled' : '');
  return html`${appbar(s, t('rxc.title'), s.account?.establishment.name || t('demo.badge'), '#/more')}<div class="content narrow stack">${statusline(s)}
    ${!seesRxCode(s) ? html`<p class="card panel">${t('error.denied')}</p>` : html`${c.error ? html`<p class="notice danger" role="alert">${t(c.error)}</p>` : ''}
    <section class="card panel stack"><p class="meta">${t('rxc.help')}</p>
      <form class="stack" data-form="cl:rxCode"><label class="field">${t('rxc.code')}<input name="code" class="rxc-code" required minlength="10" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="7K2QF-9M4XT" value="${c.rxCode?.code ? showCode(c.rxCode.code) : ''}"></label>
        <div class="actions"><button class="btn" ${off}>${icon('search')} ${t('rxc.open')}</button><button type="button" class="btn ghost" data-cl="rxScan" ${off}>${icon('scan')} ${t('rxc.scan')}</button></div></form></section>
    ${c.rxCode?.data ? result(c.rxCode.data) : ''}`}</div>`;
}
