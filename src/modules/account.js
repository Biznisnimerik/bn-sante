import { canPay, payPanel } from './subscribe.js';
import { html, raw } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { ROLES_FOR, isClinicLike } from '../core/permissions.js';
import { formatMoney } from '../core/money.js';
import { ecgPath } from '../design/art.js';
import { icon } from '../design/icons.js';
import { appbar, art3d, formatDate, themeButton } from './ui.js';
import { captchaOn } from './captcha.js';
import { KINDS, CYCLES, planAmount, monthPrice, tierOf, plansFor, DEFAULT_PLANS } from '../core/plans.js';

const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
const langBar = () => html`<div class="segment auth-lang">${LANGS.map(([c, n]) => html`<button type="button" data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</div>`;
const messages = (a) => html`${a.error ? html`<p class="notice danger" role="alert">${t(a.error)}</p>` : ''}${a.info ? html`<p class="notice good" role="status">${t(a.info)}</p>` : ''}`;
const field = (name, label, attrs, value = '') => html`<label class="field">${label}<input name="${name}" ${raw(attrs)} value="${value}"></label>`;
const emailField = (a) => field('email', t('auth.email'), 'type="email" autocomplete="email" inputmode="email" required maxlength="254"', a.email);
const submit = (a, label) => html`<button class="btn block" ${raw(a.busy ? 'disabled aria-busy="true"' : '')}>${a.busy ? t('auth.wait') : label}</button>`;
const captcha = () => (captchaOn() ? html`<div class="captcha" data-captcha></div>` : '');
const google = (a) => html`<form data-form="google" class="stack"><button class="btn gbtn block" ${raw(a.busy ? 'disabled' : '')}>${raw("<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" aria-hidden=\"true\"><path fill=\"#4285F4\" d=\"M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z\"/><path fill=\"#34A853\" d=\"M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.730-4.960H1.290v3.090C3.260 21.300 7.310 24 12 24z\"/><path fill=\"#FBBC05\" d=\"M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z\"/><path fill=\"#EA4335\" d=\"M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z\"/></svg>")}<span>${t('auth.google')}</span></button></form>`;
const pwField = (auto) => html`<label class="field">${t('auth.password')}<span class="pw"><input name="password" type="password" autocomplete="${auto}" required ${raw(auto === 'new-password' ? 'minlength="8"' : '')}><button type="button" data-reveal aria-pressed="false" aria-label="${t('auth.showPassword')}">${icon('eye')}</button></span></label>`;
const link = (view, label) => html`<button type="button" class="link" data-auth="${view}">${label}</button>`;

const tabs = (view) => (['login', 'signup'].includes(view) ? html`<div class="segment auth-tabs" role="tablist">${['login', 'signup'].map((v) => html`<button type="button" role="tab" data-auth="${v}" aria-selected="${String(view === v)}" aria-pressed="${String(view === v)}">${t(v === 'login' ? 'auth.login' : 'auth.signup')}</button>`)}</div>` : '');
const shell = (title, lead, body, view = '') => html`<div class="auth">
  <section class="auth-hero"><div class="auth-top"><span class="auth-brand"><img src="public/icons/icon-64.png" alt="" width="34" height="34">BN Santé</span><span class="auth-tools">${themeButton()}${langBar()}</span></div>
    <p class="hero-title">${t('hero.title')}</p><p class="hero-lead">${t('hero.lead')}</p>
    <ul class="hero-points">${['p1', 'p2', 'p3'].map((k) => html`<li>${icon('check')}<span>${t(`hero.${k}`)}</span></li>`)}</ul>
    ${art3d('sante', 'hero-art')}
    <a class="btn light find-cta" href="#/jwenn">${icon('pin')}${t('find.cta')}</a>
    <svg class="hero-ecg" viewBox="0 0 230 50" aria-hidden="true"><path d="${raw(ecgPath)}"/></svg></section>
  <main class="auth-panel"><div class="card auth-card">${tabs(view)}<h1 tabindex="-1">${title}</h1>${lead ? html`<p class="meta">${lead}</p>` : ''}${body}
    <p class="meta auth-legal">${t('hero.legal')} <a href="#/legal/terms">${t('legal.terms')}</a> · <a href="#/legal/privacy">${t('legal.privacy')}</a></p></div></main></div>`;

export function authScreen(a, preview) {
  const note = preview ? html`<p class="notice">${t('preview.auth')}</p>` : '';
  if (a.view === 'loading') return shell('BN Santé', t('auth.wait'), '');
  if (a.view === 'blocked') return shell(t('blocked.title'), t(`blocked.${a.reason}`), html`${messages(a)}<button class="btn block" data-auth="retry">${t('auth.retry')}</button>${link('logout', t('auth.logout'))}`);
  if (a.view === 'signup') return shell(t('auth.signupTitle'), t('auth.signupLead'), html`<form data-form="signup" class="stack">${note}${messages(a)}${emailField(a)}
    ${pwField('new-password')}<p class="meta">${t('auth.passwordHelp')}</p><label class="check"><input type="checkbox" name="accept" required><span>${t('legal.accept')} <a href="#/legal/terms">${t('legal.terms')}</a> · <a href="#/legal/privacy">${t('legal.privacy')}</a></span></label>${captcha()}${submit(a, t('auth.signup'))}</form><div class="divider">${t('hero.or')}</div>${google(a)}`, 'signup');
  if (a.view === 'forgot') return shell(t('auth.forgotTitle'), t('auth.forgotLead'), html`<form data-form="forgot" class="stack">${note}${messages(a)}${emailField(a)}${captcha()}${submit(a, t('auth.sendLink'))}</form>${link('login', t('auth.back'))}`);
  if (a.view === 'password') return shell(t('auth.newPasswordTitle'), '', html`<form data-form="password" class="stack">${messages(a)}
    ${field('password', t('auth.password'), 'type="password" autocomplete="new-password" required minlength="8"')}<p class="meta">${t('auth.passwordHelp')}</p>${submit(a, t('auth.savePassword'))}</form>`);
  const codeField = field('code', t('mfa.code'), 'inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required');
  if (a.view === 'mfaCode') return shell(t('mfa.codeTitle'), a.user?.email, html`<form data-form="mfaCode" class="stack">${messages(a)}<p class="meta">${t('mfa.codeLead')}</p>${codeField}${submit(a, t('mfa.verify'))}</form>
    <p class="meta">${t('mfa.lost')}</p>${link('logout', t('auth.logout'))}`);
  if (a.view === 'mfaEnroll') return shell(t('mfa.enrollTitle'), a.user?.email, html`${messages(a)}<p class="meta">${t('mfa.enrollLead')}</p>
    ${a.qr ? html`<img class="mfa-qr" src="${a.qr}" alt="${t('mfa.qrAlt')}" width="200" height="200"><p class="meta">${t('mfa.secret')}</p><code class="mfa-secret wrapword">${a.secret}</code>
    <form data-form="mfaEnroll" class="stack">${codeField}${submit(a, t('mfa.enable'))}</form>` : html`<button class="btn block" data-auth="retry">${t('auth.retry')}</button>`}
    ${link('logout', t('auth.logout'))}`);
  if (a.view === 'onboarding') {
    const departments = [...new Set(a.cities.map((c) => c.department))];
    return shell(t('onboard.title'), a.user?.email, html`${messages(a)}
      ${a.invitations.length ? html`<section class="stack"><h2 class="h2">${t('onboard.invited')}</h2>${a.invitations.map((i) => html`<div class="invite"><div class="grow"><b>${i.establishment_name}</b><p class="meta">${t(`role.${i.role}`)}</p></div><button class="btn" data-accept="${i.id}">${t('onboard.accept')}</button></div>`)}</section>` : ''}
      <form data-form="establishment" class="stack"><h2 class="h2">${t('onboard.create')}</h2>
        <fieldset class="kinds"><legend>${t('onboard.kind')}</legend>${KINDS.filter((k) => k.ready).map((k, i) => html`<label class="kind">
          <input type="radio" name="kind" value="${k.code}" ${raw(i === 0 ? 'checked' : '')}><span class="grow">${t(`kind.${k.code}`)}</span>
</label>`)}</fieldset>
        ${field('name', t('onboard.name'), 'required minlength="2" maxlength="120" autocomplete="organization"', a.establishmentName)}
        <label class="field">${t('onboard.department')}<select name="department" required><option value="">${t('onboard.chooseDepartment')}</option>${departments.map((d) => html`<option value="${d}">${d}</option>`)}</select></label>
        <label class="field">${t('onboard.city')}<select name="city" required disabled><option value="">${t('onboard.chooseCity')}</option></select></label>
        <label class="field" data-locality hidden>${t('onboard.locality')}<input name="locality" minlength="2" maxlength="80" disabled autocomplete="address-level2"><span class="meta">${t('onboard.otherHelp')}</span></label>
        ${a.cities.length ? '' : html`<p class="notice">${t('onboard.noCities')}</p>`}
        <p class="meta">${t(a.adding ? 'places.noTrial' : 'onboard.trial')}</p>${submit(a, t('onboard.submit'))}</form>
      <p class="meta">${t('onboard.employee')}</p><button type="button" class="btn ghost block" data-auth="retry">${t(a.adding ? 'inv.back' : 'auth.retry')}</button>${link('logout', t('auth.logout'))}`);
  }
  return shell(t('auth.loginTitle'), t('app.tagline'), html`<form data-form="login" class="stack">${note}${messages(a)}${emailField(a)}
    ${pwField('current-password')}<button type="button" class="link forgot" data-auth="forgot">${t('auth.forgot')}</button>${captcha()}${submit(a, t('auth.login'))}</form>
    <div class="divider">${t('hero.or')}</div>${google(a)}${preview ? html`<button type="button" class="btn ghost block" data-auth="demo">${t('auth.demo')}</button>` : ''}`, 'login');
}

// "Lòt zòn" toujou parèt an dènye
export const cityOptions = (cities, department) => html`<option value="">${t('onboard.chooseCity')}</option>${cities.filter((c) => c.department === department)
  .sort((a, b) => a.is_other - b.is_other || a.name.localeCompare(b.name))
  .map((c) => html`<option value="${c.id}" ${raw(c.is_other ? 'data-other' : '')}>${c.is_other ? t('onboard.otherZone') : c.name}</option>`)}`;

export function planBadge(s) {
  const e = s.account?.entitlement;
  if (!e) return '';
  return html`<a class="pill ${e.can_write ? '' : 'demo'}" href="#/plans">${planName(e.plan_code)}: ${t(`planStatus.${e.status}`)}</a>`;
}

export function team(s) {
  const a = s.account;
  const body = !a ? html`<section class="card panel"><p>${t('team.needAccount')}</p><button class="btn" data-auth="login">${t('auth.login')}</button></section>`
    : a.role !== 'owner' ? html`<section class="card panel"><p>${t('team.ownerOnly')}</p></section>`
    : a.offline ? html`<section class="card panel"><p>${t('error.network')}</p></section>` : html`
    ${s.teamError ? html`<p class="notice danger" role="alert">${t(s.teamError)}</p>` : ''}
    <section class="card panel"><h2 class="h2">${t('team.count', { n: s.team.filter((m) => m.is_active).length, max: a.entitlement.max_members })}</h2>
      <ul class="modules">${s.team.map((m) => html`<li><div class="grow"><b class="wrapword">${m.email}</b><p class="meta">${t(`role.${m.role}`)}${m.is_clinician ? `, ${t('team.clinician')}` : ''}${m.in_pharmacy ? `, ${t('team.pharmacy')}` : ''}${m.is_active ? '' : `, ${t('team.inactive')}`}</p></div>
        ${isClinicLike(a.establishment.kind) && m.is_active && m.role !== 'pharmacist' ? html`<button class="btn ghost" data-cl="pharmacy" data-value="${m.user_id}">${t(m.in_pharmacy ? 'team.pharmacyOff' : 'team.pharmacyOn')}</button>` : ''}
        ${a.establishment.kind === 'clinic' && m.is_active && ['owner', 'manager'].includes(m.role) ? html`<button class="btn ghost" data-cl="clinician" data-value="${m.user_id}">${t(m.is_clinician ? 'team.clinicianOff' : 'team.clinicianOn')}</button>` : ''}
        ${m.role === 'owner' ? '' : html`<button class="btn ghost" data-member="${m.user_id}">${t(m.is_active ? 'team.disable' : 'team.enable')}</button>`}</li>`)}</ul>${isClinicLike(a.establishment.kind) ? html`<p class="meta">${t('team.pharmacyHelp')}</p>` : ''}</section>
    <form class="card panel" data-form="invite"><h2 class="h2">${t('team.invite')}</h2>${field('email', t('auth.email'), 'type="email" required maxlength="254" autocomplete="off"')}
      <label class="field">${t('team.role')}<select name="role">${ROLES_FOR[a.establishment.kind || 'pharmacy'].filter((r) => r !== 'owner').map((r) => html`<option value="${r}" ${raw(r === (a.establishment.kind === 'clinic' ? 'receptionist' : 'cashier') ? 'selected' : '')}>${t(`role.${r}`)}</option>`)}</select></label>
      <button class="btn">${t('team.send')}</button><p class="meta">${t('team.noEmail')}</p></form>
    ${s.pending.length ? html`<section class="card panel"><h2 class="h2">${t('team.pending')}</h2><ul class="modules">${s.pending.map((i) => html`<li><div class="grow"><b class="wrapword">${i.email}</b><p class="meta">${t(`role.${i.role}`)}</p></div><button class="btn ghost" data-revoke="${i.id}">${t('team.cancel')}</button></li>`)}</ul></section>` : ''}`;
  return html`${appbar(s, t('team.title'), a?.establishment.name || t('home.establishment'))}<div class="content">${body}</div>`;
}

const CYCLE_LABEL = { month: 'plan.cycle.month', quarter: 'plan.cycle.quarter', half: 'plan.cycle.half', year: 'plan.cycle.year' };
const planFeatures = (p) => {
  const f = p.features || {}, out = [];
  if (p.tier === 'free') out.push('trial15', 'readonlyAfter');
  if (p.tier === 'custom') return ['custom'];
  if (f.offline) out.push('offline');
  out.push('forecast');
  if (f.scan && f.scan !== 'none') out.push('scan');
  // multi_branch: ekran siksisal yo poko egziste, kidonk nou pa pwomèt li isit la
  return out;
};
export const planName = (code) => t(`plan.${tierOf(code)}`);
export function plans(s) {
  const e = s.account?.entitlement, kind = s.account?.establishment?.kind || 'pharmacy';
  const list = plansFor(s.planList || DEFAULT_PLANS, kind);
  return html`${appbar(s, t('plan.title'), t(`plan.lead.${kind}`))}<div class="content">
    ${e ? html`<p class="card panel"><b>${planName(e.plan_code)}: ${t(`planStatus.${e.status}`)}</b><span class="meta">${t('plan.until', { d: formatDate(e.valid_until.slice(0, 10)) })}</span></p>` : ''}
    <div class="plans">${list.map((p) => {
      const m = monthPrice(p);
      return html`<section class="card plan ${e?.plan_code === p.code ? 'current' : ''} ${p.tier === 'pro' ? 'featured' : ''}">
      <h2>${planName(p.code)}</h2>
      <p class="plan-price">${p.tier === 'custom' ? t('plan.onDemand') : p.tier === 'free' ? t('plan.freeDays') : t('plan.perMonth', { p: formatMoney(m, 'HTG') })}</p>
      ${m ? html`<ul class="plan-cycles">${CYCLES.slice(1).map((c) => html`<li><span>${t(CYCLE_LABEL[c])}</span><b>${formatMoney(planAmount(m, c), 'HTG')}</b></li>`)}</ul>` : ''}
      <ul class="rules">${p.max_members ? html`<li>${icon('users')}<span>${t('plan.users', { n: p.max_members })}</span></li>` : ''}${planFeatures(p).map((f) => html`<li>${icon('check')}<span>${t(`feature.${f}`)}</span></li>`)}</ul>
      ${m && canPay(s) ? html`<button type="button" class="btn block" data-sub="plan" data-value="${p.code}">${t('sub.payThis', { p: planName(p.code) })}</button>` : ''}</section>`;
    })}</div>
    ${payPanel(s)}
    <p class="meta">${t('plan.future')}</p></div>`;
}
