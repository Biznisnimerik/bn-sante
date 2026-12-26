// Paramèt sekirite: chak itilizatè aktive oswa dezaktive verifikasyon an 2 etap li menm (0018_mfa_optional.sql).
import { html } from '../core/html.js';
import { t } from '../core/i18n.js';
import { appbar } from './ui.js';
import { iaCard } from './ia.js';

const codeField = () => html`<label class="field"><span>${t('mfa.code')}</span>
  <input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required></label>`;

export function securityScreen(s) {
  const x = s.sec || {};
  const on = Boolean(x.status?.has_factor);
  let body;
  if (!s.account) body = html`<p class="notice">${t('sec.needAccount')}</p>`;
  else if (!s.online) body = html`<p class="notice">${t('sec.offline')}</p>`;
  else if (!x.status) body = x.error ? html`<p class="notice danger" role="alert">${t(x.error)}</p><button class="btn" data-sec="load">${t('auth.retry')}</button>`
    : html`<div class="skeleton" style="height:140px"></div>`;
  else if (x.enroll) body = html`<div class="stack sec-enroll">
      <ol class="sec-steps"><li>${t('sec.step1')}</li><li>${t('sec.step2')}</li><li>${t('sec.step3')}</li></ol>
      ${x.enroll.qr ? html`<img class="mfa-qr" src="${x.enroll.qr}" alt="${t('mfa.qrAlt')}" width="200" height="200">` : ''}
      <p class="meta">${t('mfa.secret')}</p><code class="mfa-secret wrapword">${x.enroll.secret}</code>
      <form data-form="sec:enable" class="stack">${codeField()}
        <div class="btnrow"><button class="btn">${t('mfa.enable')}</button><button type="button" class="btn ghost" data-sec="cancel">${t('team.cancel')}</button></div></form></div>`;
  else if (x.disabling) body = html`<form data-form="sec:disable" class="stack"><p class="meta">${t('sec.disableLead')}</p>${codeField()}
      <div class="btnrow"><button class="btn danger">${t('sec.disable')}</button><button type="button" class="btn ghost" data-sec="cancel">${t('team.cancel')}</button></div></form>`;
  else body = html`<div class="sec-state ${on ? 'on' : 'off'}"><span class="sec-dot" aria-hidden="true"></span>
      <div><p><b>${t(on ? 'sec.on' : 'sec.off')}</b></p><p class="meta">${t(on ? 'sec.onHelp' : 'sec.offHelp')}</p></div></div>
    ${on ? html`<button class="btn ghost" data-sec="disable">${t('sec.disable')}</button>` : html`<button class="btn" data-sec="enable">${t('sec.enable')}</button>`}`;
  return html`${appbar(s, t('sec.title'), t('sec.subtitle'), '#/more')}<div class="content narrow">
    <section class="card panel"><h2 class="h2">${t('mfa.codeTitle')}</h2><p class="meta">${t('sec.lead')}</p>${body}</section>${iaCard(s)}</div>`;
}

export function createSecurityController({ state, getBackend, render, toast }) {
  const set = (patch) => { state.sec = { ...(state.sec || {}), ...patch }; render(); };
  async function load() {
    if (!state.account || !state.online) return;
    set({ error: '' });
    try { set({ status: await getBackend().securityStatus(), enroll: null, disabling: false }); }
    catch (err) { set({ error: err.key || 'error.generic' }); }
  }
  return {
    entered: () => { state.sec = { enroll: null, disabling: false }; load(); },
    async click(action) {
      if (action === 'load') return load();
      if (action === 'cancel') return set({ enroll: null, disabling: false });
      if (action === 'disable') return set({ disabling: true });
      if (action === 'enable') {
        try { set({ enroll: await getBackend().mfaEnroll() }); }
        catch (err) { toast(t(err.key || 'error.generic')); }
      }
    },
    async submit(name, data) {
      const b = getBackend();
      if (name === 'enable') {
        await b.mfaVerify(state.sec.enroll.factorId, data.code);
        toast(t('mfa.enabled'), null, 'ok');
      } else if (name === 'disable') {
        await b.mfaVerify(null, data.code);
        await b.mfaDisable();
        toast(t('sec.disabled'), null, 'ok');
      }
      await load();
    },
  };
}
