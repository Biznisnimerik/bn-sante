// Bò etablisman an: peye abònman BN (menm metòd ak BN Kapital) ak pale ak sipò BN.
// MonCash / NatCash: montan an goud, foto resi a ase. Binance / Meru: montan an dola (to BRH admin lan), ID tranzaksyon obligatwa.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { formatMoney } from '../core/money.js';
import { can } from '../core/permissions.js';
import { CYCLES, planAmount, monthPrice, plansFor, tierOf, DEFAULT_PLANS } from '../core/plans.js';
import { icon } from '../design/icons.js';
import { appbar, formatDate } from './ui.js';
import { due, methodName, tone, when, thread, usd } from './admin.js';

const planName = (code) => t(`plan.${tierOf(code)}`);
const option = (value, label, current) => html`<option value="${value}" ${raw(value === current ? 'selected' : '')}>${label}</option>`;
export const canPay = (s) => Boolean(s.account && can(s.account.role, 'subscription.pay'));
export const canChat = (s) => Boolean(s.account && can(s.account.role, 'support.chat'));

/** Bannyè admin BN lan (egzanp: "Peman ou a an reta"), pou tout manm etablisman an. */
export const bnBanner = (s) => (s.bn?.banner ? html`<p class="notice bn-banner" role="status">${icon('flag')}<span><b>BN Santé:</b> ${s.bn.banner}</span></p>` : '');

function methodCard(m, x, amount) {
  const usdMode = m.currency === 'USD';
  return html`<div class="pay-method">
    <div class="pay-due"><span class="meta">${t('sub.send')}</span><b>${usdMode ? (amount.usd ? usd(amount.usd) : '·') : formatMoney(amount.htg, 'HTG')}</b>
      ${usdMode ? html`<span class="meta">${amount.usd ? t('sub.rateLine', { htg: formatMoney(amount.htg, 'HTG'), r: Number(x.opts.usd_rate).toFixed(2), d: formatDate(x.opts.usd_rate_date) }) : t('sub.rateMissing')}</span>` : ''}</div>
    ${m.account_number ? html`<div class="pay-account"><span class="meta">${t(`sub.account.${m.account_kind}`)}</span>
      <b class="wrapword">${m.account_number}</b>${m.account_name ? html`<span class="meta">${m.account_name}</span>` : ''}
      <button type="button" class="btn ghost small" data-sub="copy" data-value="${m.account_number}">${icon('copy')} ${t('sub.copy')}</button></div>` : ''}
    ${m.qr_url ? html`<img class="pay-qr" src="${m.qr_url}" alt="QR ${m.label}" width="180" height="180">` : ''}
    ${m.pay_link ? html`<a class="btn ghost" href="${m.pay_link}" target="_blank" rel="noopener noreferrer">${icon('link')} ${t('sub.payLink', { m: m.label })}</a>` : ''}
    ${m.instructions ? html`<p class="meta pay-instr">${m.instructions}</p>` : ''}</div>`;
}

/** Kad "Peye abònman" sou paj Plan an. */
export function payPanel(s) {
  if (!canPay(s)) return '';
  const x = s.pay, kind = s.account.establishment.kind || 'pharmacy';
  const list = plansFor(s.planList || DEFAULT_PLANS, kind).filter((p) => monthPrice(p));
  if (!x || x.opts === null) return html`<section class="card panel"><h2 class="h2">${t('sub.title')}</h2><p class="meta">${x?.error ? t(x.error) : t('auth.wait')}</p></section>`;
  const methods = x.opts.methods;
  const plan = list.find((p) => p.code === x.plan) || list[0];
  const m = methods.find((y) => y.code === x.method) || methods[0];
  const htg = plan ? planAmount(monthPrice(plan), x.cycle) : 0;
  const amount = { htg, usd: m?.currency === 'USD' && x.opts.usd_rate ? Math.round(htg / x.opts.usd_rate) : null };
  const pending = x.opts.requests.filter((r) => r.status === 'pending').length;
  return html`<section class="card panel pay-panel" id="pay"><h2 class="h2">${icon('wallet')} ${t('sub.title')}</h2><p class="meta">${t('sub.lead')}</p>${s.account.entitlement?.status === 'trial' ? html`<p class="notice good">${t('sub.keepDays')}</p>` : ''}
    ${x.error ? html`<p class="notice danger" role="alert">${t(x.error)}</p>` : ''}${x.info ? html`<p class="notice good" role="status">${t(x.info)}</p>` : ''}
    ${!methods.length ? html`<p class="notice">${t('sub.noMethod')}</p>` : pending >= 3 ? html`<p class="notice">${t('sub.tooMany')}</p>` : html`<form class="stack" data-form="sub:pay">
      <div class="adm-inline"><label class="field grow">${t('admin.plan')}<select name="plan" data-sub-pick>${list.map((p) => option(p.code, `${planName(p.code)} (${formatMoney(monthPrice(p), 'HTG')} / ${t('sub.month')})`, plan?.code))}</select></label>
        <label class="field grow">${t('admin.duration')}<select name="cycle" data-sub-pick>${CYCLES.map((c) => option(c, t(`admin.cycle.${c}`), x.cycle))}</select></label></div>
      <fieldset class="pay-pick"><legend>${t('admin.method')}</legend><div class="segment pick">${methods.map((y) => html`<label><input type="radio" name="method" value="${y.code}" data-sub-pick ${raw(y.code === m.code ? 'checked' : '')}><span>${y.label}<small>${y.currency}</small></span></label>`)}</div></fieldset>
      ${methodCard(m, x, amount)}
      <label class="field">${t(m.currency === 'USD' ? 'sub.senderUsd' : 'sub.sender')}<input name="sender" required ${raw(m.currency === 'USD' ? 'minlength="3" maxlength="80"' : 'inputmode="tel" minlength="8" maxlength="20"')} autocomplete="off" value="${x.sender}"></label>
      <label class="field">${t(m.currency === 'USD' ? 'sub.refUsd' : 'sub.refHtg')}<input name="reference" ${raw(m.currency === 'USD' ? 'required minlength="4"' : '')} maxlength="40" autocomplete="off" value="${x.reference}"></label>
      <label class="field">${t('sub.photo')}<input name="photo" type="file" accept="image/*" ${raw(x.photo ? '' : 'required')}>${x.photo ? html`<span class="meta wrapword">${icon('check')} ${x.photo.name}</span>` : ''}</label>
      <p class="meta">${t('sub.photoHelp')}</p>
      <button class="btn" ${raw(x.busy || (m.currency === 'USD' && !amount.usd) ? 'disabled' : '')}>${icon('upload')} ${t(x.busy ? 'sub.sending' : 'sub.submit')}</button></form>`}
    ${x.opts.requests.length ? html`<h3 class="h3">${t('sub.history')}</h3><ul class="adm-members">${x.opts.requests.map((r) => html`<li><span class="grow"><b>${planName(r.plan_code)}, ${due(r)}</b>
      <span class="meta">${t(`admin.cycle.${r.cycle}`)} · ${methodName(r.method)} · ${when(r.created_at)}</span>${r.admin_note ? html`<span class="meta">${r.admin_note}</span>` : ''}</span>
      <span class="tag ${tone(r.status)}">${t(`adm.p.${r.status}`)}</span></li>`)}</ul>` : ''}
    ${canChat(s) ? html`<a class="btn ghost" href="#/support">${icon('chat')} ${t('sup.open')}</a>` : ''}</section>`;
}

/** Paj #/support: konvèsasyon ak BN. */
export function supportScreen(s) {
  const x = s.support;
  return html`${appbar(s, t('sup.title'), t('sup.sub'), '#/more')}<div class="content">
    ${bnBanner(s)}
    <section class="card panel">${!canChat(s) ? html`<p class="notice">${t('error.denied')}</p>` : x?.messages === null || !x ? html`<p class="meta">${t('auth.wait')}</p>`
      : thread(x.messages, html`<form class="chat-form" data-form="sub:send"><label class="sr-only" for="sup-body">${t('sup.write')}</label>
        <textarea id="sup-body" name="body" required maxlength="1000" rows="2" placeholder="${t('sup.write')}"></textarea><button class="btn" ${raw(x.busy ? 'disabled' : '')} aria-label="${t('adm.send')}">${icon('send')}</button></form>`, 'sup.empty')}
      ${x?.error ? html`<p class="notice danger" role="alert">${t(x.error)}</p>` : ''}</section>
    <p class="meta">${t('sup.help')}</p></div>`;
}

/** Paj #/feedback: tout manm ekip la ka bay yon konsèy oswa yon kritik. */
export function feedbackScreen(s) {
  const x = s.feedback || {}, kind = x.kind || 'advice';
  return html`${appbar(s, t('fb.title'), t('fb.lead'), '#/more')}<div class="content narrow">
    ${!s.account ? html`<p class="card panel">${t('error.denied')}</p>` : x.sent ? html`<section class="card panel stack" role="status"><h2 class="h2">${t('fb.thanks')}</h2><p>${t(canChat(s) ? 'fb.replyMe' : 'fb.replyBoss')}</p>
      <div class="actions"><button type="button" class="btn" data-sub="fbAgain">${t('fb.again')}</button>${canChat(s) ? html`<a class="btn ghost" href="#/support">${t('sup.title')}</a>` : ''}</div></section>`
    : html`<form class="card panel stack" data-form="sub:feedback"><fieldset class="fb-kinds"><legend>${t('fb.kind')}</legend>${['advice', 'critique', 'problem'].map((k) => html`<label class="check"><input type="radio" name="kind" value="${k}" ${raw(k === kind ? 'checked' : '')}> ${t(`fb.${k}`)}</label>`)}</fieldset>
      <label class="field">${t('fb.body')}<textarea name="body" required minlength="3" maxlength="900" rows="6" placeholder="${t('fb.hint')}">${x.body || ''}</textarea></label>
      <p class="notice">${t(canChat(s) ? 'sup.help' : 'fb.seen')}</p>${x.error ? html`<p class="notice danger" role="alert">${t(x.error)}</p>` : ''}
      <button class="btn" ${raw(x.busy ? 'disabled' : '')}>${icon('send')} ${t('fb.send')}</button></form>`}</div>`;
}

// Foto a vin pi piti (1600 px, JPEG) pou l monte vit sou rezo mobil.
async function shrink(file) {
  if (!file?.type?.startsWith('image/')) throw Object.assign(new Error('photo'), { key: 'sub.photoBad' });
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
    if (blob && blob.size <= 3 * 1048576) return new File([blob], 'resi.jpg', { type: 'image/jpeg' });
  } catch { /* fòma foto a pa li: nou eseye voye l jan l ye */ }
  // HEIC ak lòt fòma: BN pa t ap ka wè foto a, kidonk nou mande yon lòt
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw Object.assign(new Error('photo'), { key: 'sub.photoBad' });
  if (file.size > 3 * 1048576) throw Object.assign(new Error('photo'), { key: 'sub.photoBig' });
  return file;
}

export function createSubscribeController({ state, getBackend, render, toast }) {
  const id = () => state.account?.establishment.id;
  const bn = () => getBackend().bn;
  const fresh = () => ({ opts: null, plan: '', cycle: 'month', method: '', sender: '', reference: '', photo: null, busy: false, error: '', info: '' });
  async function loadOptions() {
    if (!canPay(state) || !bn()) return;
    const x = state.pay && state.pay.est === id() ? state.pay : (state.pay = { ...fresh(), est: id() });
    try {
      const opts = await bn().options(id());
      opts.methods = opts.methods.map((m) => ({ ...m, qr_url: bn().qrUrl(m.qr_path) }));
      x.opts = opts;
      if (!opts.methods.some((m) => m.code === x.method)) x.method = opts.methods[0]?.code || '';
      if (!x.plan) {
        const kind = state.account.establishment.kind || 'pharmacy';
        const list = plansFor(state.planList || DEFAULT_PLANS, kind).filter((p) => monthPrice(p));
        const cur = list.find((p) => p.code === state.account.entitlement?.plan_code);
        x.plan = (cur || list[0])?.code || '';
      }
    } catch (err) { x.error = err.key || 'error.generic'; x.opts = x.opts || null; }
    render();
  }
  async function refreshStatus() {
    if (!state.account || !bn() || !navigator.onLine) return;
    try { state.bn = await bn().status(id()); } catch { /* pa bloke app la */ }
  }
  async function loadThread() {
    if (!canChat(state) || !bn()) return;
    state.support = { messages: state.support?.messages ?? null, busy: false, error: '' };
    try { state.support.messages = await bn().thread(id()); if (state.bn) state.bn.unread = 0; } catch (err) { state.support.error = err.key || 'error.generic'; state.support.messages = []; }
    render();
  }
  return {
    refreshStatus,
    async entered(route) {
      if (route === 'plans') { await refreshStatus(); return loadOptions(); }
      if (route === 'support') return loadThread();
      if (route === 'feedback' && state.feedback?.sent) { state.feedback = null; render(); }
      if (['home', 'more'].includes(route)) { const before = JSON.stringify(state.bn); await refreshStatus(); if (JSON.stringify(state.bn) !== before) render(); }
      return undefined;
    },
    // Nenpòt chanjman: nou kenbe sa moun nan te deja ekri ak foto a, paske ekran an ka refè
    change(el) {
      const f = el.form;
      if (f?.dataset.form !== 'sub:pay' || !state.pay) return;
      if (f.photo.files[0]) state.pay.photo = f.photo.files[0];
      Object.assign(state.pay, { plan: f.plan.value, cycle: f.cycle.value, method: f.method.value || f.querySelector('[name=method]:checked')?.value,
        sender: f.sender?.value || '', reference: f.reference?.value || '', error: '', info: '' });
      if (el.matches('[data-sub-pick]')) render();
    },
    click(name, value) {
      if (name === 'plan' && state.pay) { state.pay.plan = value; render(); document.querySelector('#pay')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
      if (name === 'fbAgain') { state.feedback = null; render(); }
      if (name === 'copy') navigator.clipboard?.writeText(value).then(() => toast(t('sub.copied'), null, 'ok'), () => {});
    },
    async submit(kind, data) {
      if (kind === 'feedback') {
        if (state.feedback?.busy) return;
        const x = state.feedback = { kind: data.kind, body: data.body, busy: true }; render();
        try { await bn().feedback(id(), x.kind, x.body.trim()); state.feedback = { sent: true }; } catch (err) { x.error = err.key || 'error.generic'; x.busy = false; }
        render(); return;
      }
      if (kind === 'send') {
        const x = state.support;
        if (!x || x.busy) return;
        x.busy = true; x.error = ''; render();
        try { x.messages = await bn().send(id(), data.body.trim()); } catch (err) { x.error = err.key || 'error.generic'; }
        x.busy = false; render();
        document.querySelector('#sup-body')?.focus();
        return;
      }
      const x = state.pay;
      if (!x || x.busy) return;
      Object.assign(x, { plan: data.plan, cycle: data.cycle, method: data.method, sender: data.sender.trim(), reference: data.reference.trim(), photo: data.photo?.size ? data.photo : x.photo, busy: true, error: '', info: '' });
      render();
      try {
        const photo = await shrink(x.photo);
        await bn().submit(id(), { plan: x.plan, cycle: x.cycle, method: x.method, sender: x.sender, reference: x.reference }, photo);
        Object.assign(x, { sender: '', reference: '', photo: null, info: 'sub.sent' });
        x.busy = false;
        await loadOptions();
        document.querySelector('#pay')?.scrollIntoView({ block: 'start' });
        return;
      } catch (err) { x.error = err.key || 'error.generic'; if (/^sub\.photo/.test(x.error)) x.photo = null; }
      x.busy = false; render();
      document.querySelector('#pay')?.scrollIntoView({ block: 'start' });
    },
  };
}
