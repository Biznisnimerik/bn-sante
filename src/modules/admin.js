// Panèl admin BN: meni sou kote (tiwa sou telefòn) + 9 seksyon. Sèvè a verifye chak aksyon ankò.
// Admin lan PA janm wè pasyan, dyagnostik, vant oswa stock: sèlman kantite (detay etablisman).
import { html, raw } from '../core/html.js';
import { t, getLang } from '../core/i18n.js';
import { formatMoney } from '../core/money.js';
import { icon } from '../design/icons.js';
import { formatDate, longDate, themeButton } from './ui.js';
import { CYCLES, planAmount, monthPrice, tierOf, plansFor, KINDS } from '../core/plans.js';

export const PAGE = 20;
const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English']];
const TZ = 'America/Port-au-Prince';
const day = (iso) => (iso ? formatDate(iso.slice(0, 10)) : '');
const locale = () => ({ ht: 'fr-HT', fr: 'fr-FR', en: 'en-US' }[getLang()] || 'fr-FR');
export const when = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const num = (n) => Number(n || 0).toLocaleString(locale());
const htg = (minor) => formatMoney(Number(minor || 0), 'HTG');
export const usd = (cents) => `${(Number(cents || 0) / 100).toFixed(2)} $`;
const note = (a) => html`${a.error ? html`<p class="notice danger" role="alert">${t(a.error)}</p>` : ''}${a.info ? html`<p class="notice good" role="status">${t(a.info)}</p>` : ''}`;
const badge = (v) => html`<span class="tag ${v === 'verified' ? 'ok' : v === 'pending' ? 'low' : 'out'}">${t(`verify.${v}`)}</span>`;
const place = (p) => [p.city || p.locality, p.department].filter(Boolean).join(', ');
const planName = (code) => t(`plan.${tierOf(code)}`);
const subscription = (p) => (p.plan_code ? `${planName(p.plan_code)}: ${t(`planStatus.${p.status}`)}` : '');
const option = (value, label, current) => html`<option value="${value}" ${raw(value === current ? 'selected' : '')}>${label}</option>`;
const dis = (a) => raw(a.busy ? 'disabled' : '');
export const methodName = (m) => ({ moncash: 'MonCash', natcash: 'NatCash', binance: 'Binance Pay', meru: 'Meru' }[m] || (m === 'gift' ? t('adm.gift') : t(`method.${m}`)));
/** Montan pou chèche nan kont lan: dola pou Binance / Meru, goud pou lòt yo. */
export const due = (r) => (r.currency === 'USD' ? usd(r.amount_usd_cents) : htg(r.amount_htg));
export const tone = (st) => (st === 'approved' ? 'ok' : st === 'rejected' ? 'out' : 'low');
/** Mesaj otomatik sèvè a ("BN:payment_approved") tradui pou lektè a. */
export const msgText = (body) => {
  if (body === 'BN:payment_approved') return t('adm.msg.approved');
  if (body?.startsWith('BN:payment_rejected')) return t('adm.msg.rejected', { note: body.replace(/^BN:payment_rejected:?\s*/, '') || '·' });
  const note = body?.match(/^BN:feedback_(advice|critique|problem)\n([\s\S]*)$/);
  return note ? `${t(`fb.${note[1]}`)}: ${note[2]}` : body;
};

// Plan peyan pou kalite etablisman ki chwazi a (Free ak Antrepriz pa nan lis la).
export const paid = (a) => plansFor(a.plans, a.selected?.kind || 'pharmacy').filter((p) => monthPrice(p));

export const SECTIONS = [
  ['g.platform', [['dash', 'chart'], ['pay', 'wallet'], ['est', 'building'], ['inbox', 'chat']]],
  ['g.config', [['plans', 'layers'], ['methods', 'phone']]],
  ['g.security', [['admins', 'shield'], ['journal', 'journal'], ['security', 'lock']]],
];

// ---------- Ti grafik ak ba (HTML/CSS, pa gen bibliyotèk) ----------
function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  if (getLang() === 'ht') return t('cal.months').split(',')[m - 1].slice(0, 3);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale(), { month: 'short', timeZone: 'UTC' }).replace('.', '');
}
const compact = (minor) => {
  const v = Number(minor || 0) / 100;
  return v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : String(Math.round(v));
};
function bars(title, ic, series, fmt, short = fmt) {
  const max = Math.max(1, ...series.map((x) => x.value));
  return html`<section class="card adm-panel"><h2 class="adm-h">${icon(ic)}${title}</h2>
    <div class="adm-bars" role="img" aria-label="${title}: ${series.map((x) => `${x.label} ${fmt(x.value)}`).join(', ')}">
      ${series.map((x, i) => html`<div class="adm-bar" style="--h:${Math.max(x.value ? 4 : 0, (x.value / max) * 100)}%;--i:${i}" title="${x.label}: ${fmt(x.value)}">
        <span class="adm-bar-v">${x.value ? short(x.value) : ''}</span><i></i><span class="adm-bar-l">${x.label}</span></div>`)}</div></section>`;
}

// ---------- Kad chif ----------
const kpi = (ic, label, value, sub, go, toneCls = '') => {
  const body = html`<span class="adm-kpi-l"><i>${icon(ic)}</i>${label}</span><b class="adm-kpi-v">${value}</b>${sub ? html`<span class="adm-kpi-s">${sub}</span>` : ''}`;
  return go ? html`<button type="button" class="adm-kpi ${toneCls}" data-admin="go" data-value="${go}">${body}</button>` : html`<div class="adm-kpi ${toneCls}">${body}</div>`;
};

function dashboard(a) {
  const s = a.stats;
  if (!s) return html`<p class="card empty">${t('auth.wait')}</p>`;
  const h = Number(new Date().toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }));
  const st = s.by_status || {};
  const kinds = KINDS.map((k) => [k.code, s.by_kind?.[k.code] || 0]);
  const total = s.establishments || 1;
  const series = s.series || [];
  return html`<section class="adm-hero">
      <svg class="hero-pulse" viewBox="0 0 460 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40 H120 l6 -26 l8 46 l7 -32 l5 12 H290 l6 -26 l8 46 l7 -32 l5 12 H460"/></svg>
      <div class="adm-hero-txt"><p class="adm-hero-date">${longDate(new Date().toLocaleDateString('en-CA', { timeZone: TZ }))}</p>
        <h2>${t(h < 12 ? 'home.hello.morning' : h < 18 ? 'home.hello.afternoon' : 'home.hello.evening')}</h2><p>${t('adm.heroSub')}</p></div>
      <div class="adm-hero-nums"><div><span>${t('adm.k.establishments')}</span><b>${num(s.establishments)}</b></div>
        <div><span>${t('adm.k.users')}</span><b>${num(s.users)}</b></div>
        <div><span>${t('adm.k.revenueMonth')}</span><b>${htg(s.revenue_month)}</b></div></div></section>
    <div class="adm-kpis">
      ${kpi('wallet', t('adm.k.pendingPay'), num(s.pending_payments), t('adm.k.pendingPayHelp'), 'pay', s.pending_payments ? 'hot' : '')}
      ${kpi('chat', t('adm.k.unread'), num(s.unread_messages), t('adm.k.unreadHelp'), 'inbox', s.unread_messages ? 'hot' : '')}
      ${kpi('shield', t('adm.k.toVerify'), num(s.pending_verification), t('adm.k.toVerifyHelp'), 'est:pending')}
      ${kpi('clock', t('adm.k.expiring'), num(s.expiring), t('adm.k.expiringHelp'), 'est:expiring', s.expiring ? 'warn' : '')}
      ${kpi('dollar', t('adm.k.rate'), s.usd_rate ? `${Number(s.usd_rate).toFixed(2)} G` : '·', s.usd_rate_date ? t('adm.rateOf', { d: day(s.usd_rate_date) }) : t('adm.rateMissing'), 'methods', s.usd_rate ? '' : 'warn')}
    </div>
    <div class="adm-cols">
      ${bars(t('adm.ch.revenue'), 'chart', series.map((x) => ({ label: monthLabel(x.month), value: Number(x.revenue) })), htg, compact)}
      <section class="card adm-panel"><h2 class="adm-h">${icon('building')}${t('adm.ch.kinds')}</h2>
        <div class="adm-stack" role="img" aria-label="${kinds.map(([k, n]) => `${t(`kind.${k}`)} ${n}`).join(', ')}">
          ${kinds.map(([, n], i) => (n ? html`<i class="k${i}" style="--w:${(n / total) * 100}%"></i>` : ''))}</div>
        <ul class="adm-legend">${kinds.map(([k, n], i) => html`<li><i class="k${i}"></i>${t(`kind.${k}`)} <b>${num(n)}</b></li>`)}</ul>
        <h2 class="adm-h">${icon('pulse')}${t('adm.ch.health')}</h2>
        ${['active', 'trial', 'grace', 'read_only'].map((k) => html`<div class="adm-hrow"><span class="tag ${k === 'active' ? 'ok' : k === 'read_only' ? 'out' : k === 'grace' ? 'low' : ''}">${t(`planStatus.${k}`)}</span><b>${num(st[k])}</b></div>`)}
      </section>
      ${bars(t('adm.ch.signups'), 'building', series.map((x) => ({ label: monthLabel(x.month), value: Number(x.signups) })), num)}
    </div>`;
}

// ---------- Prèv peman ----------
function payments(a) {
  if (a.review) return review(a);
  const f = a.payStatus;
  return html`<div class="segment adm-seg" role="group">${['pending', 'approved', 'rejected', 'all'].map((k) => html`<button data-admin="payStatus" data-value="${k}" aria-pressed="${String(f === k)}">${t(`adm.p.${k}`)}${k === 'pending' && a.stats?.pending_payments ? html` <span class="adm-count">${a.stats.pending_payments}</span>` : ''}</button>`)}</div>
    ${a.reqs === null ? html`<p class="card empty">${t('auth.wait')}</p>` : a.reqs.length ? html`<ul class="list adm-list">${a.reqs.map((r) => html`<li><button type="button" class="card row adm-row" data-admin="review" data-value="${r.id}">
        <span class="adm-avatar ${r.currency === 'USD' ? 'usd' : ''}">${icon(r.currency === 'USD' ? 'dollar' : 'wallet')}</span>
        <span class="grow"><b>${r.establishment}</b><span class="meta">${planName(r.plan_code)} · ${t(`admin.cycle.${r.cycle}`)} · ${methodName(r.method)}</span>
          <span class="meta">${when(r.created_at)}${r.admin_note ? ` · ${r.admin_note}` : ''}</span></span>
        <span class="adm-amt"><b>${due(r)}</b><span class="tag ${tone(r.status)}">${t(`adm.p.${r.status}`)}</span></span></button></li>`)}</ul>`
      : html`<p class="card empty calm">${icon('check')} ${t('adm.p.none')}</p>`}`;
}

function review(a) {
  const r = a.review;
  return html`<button class="btn ghost back" data-admin="closeReview">${icon('back')} ${t('adm.p.backList')}</button>
    <section class="card adm-panel adm-proof">
      <div class="adm-proof-img">${a.proofUrl ? html`<a href="${a.proofUrl}" target="_blank" rel="noopener noreferrer"><img src="${a.proofUrl}" alt="${t('adm.p.proof')}"></a>`
        : a.proofError ? html`<p class="empty">${t('adm.p.proofMissing')}</p>` : html`<p class="empty">${t('auth.wait')}</p>`}</div>
      <div class="adm-proof-info">
        <div class="section-head"><h2 class="h2">${r.establishment}</h2><span class="tag ${tone(r.status)}">${t(`adm.p.${r.status}`)}</span></div>
        <dl class="adm-dl">
          <dt>${t('adm.p.amount')}</dt><dd class="big">${due(r)}</dd>
          ${r.currency === 'USD' ? html`<dt>${t('adm.p.usdCalc')}</dt><dd>${htg(r.amount_htg)} ÷ ${Number(r.usd_rate).toFixed(2)}</dd>` : ''}
          <dt>${t('admin.plan')}</dt><dd>${planName(r.plan_code)} (${t(`kind.${r.kind || 'pharmacy'}`)}), ${t(`admin.cycle.${r.cycle}`)}</dd>
          <dt>${t('admin.method')}</dt><dd>${methodName(r.method)}</dd>
          <dt>${t(r.currency === 'USD' ? 'adm.p.senderUsd' : 'adm.p.sender')}</dt><dd class="wrapword">${r.sender}</dd>
          <dt>${t('adm.p.ref')}</dt><dd class="wrapword">${r.reference || t('adm.p.photoOnly')}</dd>
          <dt>${t('adm.p.sent')}</dt><dd>${when(r.created_at)}${r.by ? html`<br><span class="meta wrapword">${r.by}</span>` : ''}</dd>
          ${r.reviewed_at ? html`<dt>${t('adm.p.reviewed')}</dt><dd>${when(r.reviewed_at)}${r.reviewer ? `, ${r.reviewer}` : ''}${r.admin_note ? html`<br>${r.admin_note}` : ''}</dd>` : ''}
        </dl>
        <button class="btn ghost small" data-admin="openEst" data-value="${r.establishment_id}">${icon('building')} ${t('adm.p.seeEst')}</button>
        ${r.status === 'pending' ? html`<p class="notice">${t('adm.p.check')}</p>
          ${a.rejecting ? html`<form class="stack" data-form="adminReject"><label class="field">${t('adm.p.reason')}<textarea name="note" required minlength="3" maxlength="200" rows="2"></textarea></label>
              <div class="actions"><button class="btn danger" ${dis(a)}>${icon('x')} ${t('adm.p.reject')}</button><button type="button" class="btn ghost" data-admin="cancelReject">${t('team.cancel')}</button></div></form>`
            : html`<div class="actions"><button class="btn" data-admin="approve" ${dis(a)}>${icon('check')} ${t('adm.p.approve')}</button>
              <button class="btn ghost" data-admin="reject" ${dis(a)}>${icon('x')} ${t('adm.p.reject')}</button></div>`}` : ''}
      </div></section>`;
}

// ---------- Etablisman ----------
function list(a) {
  const total = a.rows[0] ? Number(a.rows[0].total) : 0;
  return html`<div class="segment adm-seg" role="group">${['all', 'pending', 'expiring'].map((f) => html`<button data-admin="filter" data-value="${f}" aria-pressed="${String(a.filter === f)}">${t(`admin.filter.${f}`)}</button>`)}</div>
    <form class="card search" data-form="adminSearch"><span class="sr-only">${t('admin.search')}</span><input name="q" type="search" maxlength="120" placeholder="${t('admin.search')}" aria-label="${t('admin.search')}" value="${a.search}"><button class="btn">${t('admin.find')}</button></form>
    ${a.loading ? html`<p class="card empty">${t('auth.wait')}</p>` : a.rows.length ? html`<p class="meta">${t('adm.total', { n: total })}</p>
      <ul class="list adm-list">${a.rows.map((p) => html`<li><button class="card row adm-row" data-admin="open" data-value="${p.id}">
        <span class="adm-avatar ${p.kind === 'clinic' ? 'clinic' : ''}">${icon(p.kind === 'clinic' ? 'stetho' : 'medicines')}</span>
        <span class="grow"><b>${p.name}</b><span class="meta">${t(`kind.${p.kind || 'pharmacy'}`)} · ${place(p)}</span><span class="meta wrapword">${p.owner_email}</span><span class="meta">${subscription(p)}</span></span>${badge(p.verification)}</button></li>`)}</ul>
      ${total > PAGE ? html`<div class="pager"><button class="btn ghost" data-admin="page" data-value="${a.offset - PAGE}" ${raw(a.offset ? '' : 'disabled')}>${t('admin.prev')}</button>
        <button class="btn ghost" data-admin="page" data-value="${a.offset + PAGE}" ${raw(a.offset + PAGE < total ? '' : 'disabled')}>${t('admin.next')}</button></div>` : ''}`
      : a.error ? '' : html`<p class="card empty">${t('adm.empty')}</p>`}`;
}

function detail(a) {
  const p = a.selected, d = a.draft, x = a.detail;
  const states = ['verified', 'rejected', 'suspended'].filter((v) => v !== p.verification);
  const u = x?.usage || {}, cur = x || p;
  return html`<button class="btn ghost back" data-admin="back">${icon('back')} ${t('admin.back')}</button>
    <section class="card adm-panel adm-est-head"><span class="adm-avatar big ${p.kind === 'clinic' ? 'clinic' : ''}">${icon(p.kind === 'clinic' ? 'stetho' : 'medicines')}</span>
      <div class="grow"><div class="section-head"><h2 class="h2">${p.name}</h2>${badge(p.verification)}</div>
        <p><span class="tag">${t(`kind.${p.kind || 'pharmacy'}`)}</span> ${place(p)}</p><p class="meta wrapword">${p.owner_email}</p>
        <p class="meta">${subscription(cur)}${cur.valid_until ? ` (${t('plan.until', { d: day(cur.valid_until) })})` : ''}</p>
        ${x?.banner ? html`<p class="notice">${x.banner}</p>` : ''}</div></section>
    ${x ? html`<div class="adm-kpis small">
        ${kpi('users', t('adm.u.members'), `${num(u.members)}${x.max_members ? ` / ${x.max_members}` : ''}`)}
        ${kpi('stock', t('adm.u.products'), num(u.products))}
        ${p.kind === 'clinic' ? html`${kpi('users', t('adm.u.patients'), num(u.patients))}${kpi('calendar', t('adm.u.visits'), num(u.visits_30d))}` : ''}
        ${kpi('cart', t('adm.u.sales'), num(u.sales_30d))}</div>
      <p class="meta">${t('adm.u.privacy')}</p>` : ''}
    <div class="adm-cols">
      <section class="card adm-panel"><h2 class="adm-h">${icon('shield')}${t('admin.verification')}</h2><p class="meta">${t('admin.verifyHelp')}</p>
        ${a.confirmState ? html`<p class="notice">${t('admin.confirmState', { s: t(`verify.${a.confirmState}`), n: p.name })}</p>
          <div class="actions"><button class="btn" data-admin="applyState" ${dis(a)}>${t('admin.yes')}</button><button class="btn ghost" data-admin="cancelState">${t('team.cancel')}</button></div>`
          : html`<div class="actions">${states.map((v) => html`<button class="btn ${v === 'verified' ? '' : 'ghost'}" data-admin="askState" data-value="${v}">${t(`admin.action.${v}`)}</button>`)}</div>`}</section>
      <section class="card adm-panel"><h2 class="adm-h">${icon('gift')}${t('adm.giftTitle')}</h2><p class="meta">${t('adm.giftHelp')}</p>
        <form class="stack" data-form="adminGift"><div class="adm-inline"><label class="field days">${t('adm.giftDays')}<input name="days" type="number" inputmode="numeric" min="1" max="365" required value="7"></label>
          <label class="field grow">${t('adm.reason')}<input name="reason" required minlength="3" maxlength="200" autocomplete="off"></label></div>
          <button class="btn" ${dis(a)}>${icon('gift')} ${t('adm.giftGo')}</button></form></section>
      <section class="card adm-panel"><h2 class="adm-h">${icon('flag')}${t('adm.bannerTitle')}</h2><p class="meta">${t('adm.bannerHelp')}</p>
        <form class="stack" data-form="adminBanner"><label class="field"><span class="sr-only">${t('adm.bannerTitle')}</span><textarea name="text" maxlength="300" rows="2">${x?.banner || ''}</textarea></label>
          <div class="actions"><button class="btn" ${dis(a)}>${t('admin.save')}</button>${x?.banner ? html`<button class="btn ghost" name="clear" value="1" ${dis(a)}>${t('adm.bannerClear')}</button>` : ''}</div></form></section>
      <section class="card adm-panel"><h2 class="adm-h">${icon('note')}${t('adm.noteTitle')}</h2><p class="meta">${t('adm.noteHelp')}</p>
        <form class="stack" data-form="adminNote"><label class="field"><span class="sr-only">${t('adm.noteTitle')}</span><textarea name="note" maxlength="2000" rows="3">${x?.note || ''}</textarea></label>
          <button class="btn ghost" ${dis(a)}>${t('admin.save')}</button></form></section>
    </div>
    <section class="card adm-panel"><h2 class="adm-h">${icon('chat')}${t('adm.msgTitle')}</h2>
      <p class="meta">${x?.unread ? t('adm.msgUnread', { n: x.unread }) : t('adm.msgHelp')}</p>
      <button class="btn ghost" data-admin="openThread" data-value="${p.id}">${icon('chat')} ${t('adm.msgOpen')}</button></section>
    ${x ? html`<section class="card adm-panel"><h2 class="adm-h">${icon('users')}${t('adm.membersTitle')}</h2>
      <ul class="adm-members">${x.members.map((m) => html`<li><span class="grow wrapword"><b>${m.email}</b><span class="meta">${t(`role.${m.role}`)} · ${t('adm.since', { d: day(m.since) })}</span></span>
        ${m.mfa ? html`<span class="tag ok">${t('adm.mfaOn')}</span>` : ''}${m.active ? '' : html`<span class="tag out">${t('adm.inactive')}</span>`}</li>`)}</ul></section>` : ''}
    ${x?.requests?.length ? html`<section class="card adm-panel"><h2 class="adm-h">${icon('wallet')}${t('adm.proofsTitle')}</h2>
      <ul class="adm-members">${x.requests.map((r) => html`<li><span class="grow"><b>${planName(r.plan_code)}, ${due(r)}</b><span class="meta">${methodName(r.method)} · ${when(r.created_at)}</span></span><span class="tag ${tone(r.status)}">${t(`adm.p.${r.status}`)}</span></li>`)}</ul></section>` : ''}
    <section class="card adm-panel"><h2 class="adm-h">${icon('receipt')}${t('admin.payment')}</h2><p class="meta">${t('adm.manualHelp')}</p>
      ${a.quote ? html`<dl class="quote">
          <dt>${t('admin.plan')}</dt><dd>${planName(d.plan)}, ${t(`admin.cycle.${d.cycle}`)}</dd>
          <dt>${t('admin.amount')}</dt><dd>${htg(a.quote.amount_minor)}</dd>
          <dt>${t('admin.method')}</dt><dd class="wrapword">${methodName(d.method)}, ${d.reference}</dd>
          <dt>${t('admin.starts')}</dt><dd>${day(a.quote.period_start)}</dd>
          <dt>${t('admin.ends')}</dt><dd>${day(a.quote.period_end)}</dd>
          ${Number(a.quote.credit_minor) ? html`<dt>${t('admin.credit')}</dt><dd>${htg(a.quote.credit_minor)}</dd>` : ''}</dl>
          <p class="notice">${t('admin.irreversible')}</p>
          <div class="actions"><button class="btn" data-admin="confirmPayment" ${dis(a)}>${t('admin.confirmPayment')}</button><button class="btn ghost" data-admin="editPayment">${t('admin.edit')}</button></div>`
      : html`<form class="stack" data-form="adminQuote">
          <div class="adm-inline"><label class="field grow">${t('admin.plan')}<select name="plan">${paid(a).map((pl) => option(pl.code, `${planName(pl.code)} (${htg(monthPrice(pl))})`, d.plan))}</select></label>
          <label class="field grow">${t('admin.duration')}<select name="cycle">${CYCLES.map((c) => option(c, t(`admin.cycle.${c}`), d.cycle))}</select></label></div>
          <div class="adm-inline"><label class="field grow">${t('admin.method')}<select name="method">${['moncash', 'natcash', 'binance', 'meru', 'bank', 'cash'].map((c) => option(c, methodName(c), d.method))}</select></label>
          <label class="field grow">${t('admin.reference')}<input name="reference" required minlength="3" maxlength="100" autocomplete="off" value="${d.reference}"></label></div>
          <p class="meta">${t('admin.referenceHelp')}</p><button class="btn">${t('admin.preview')}</button></form>`}</section>
    <section class="card adm-panel"><h2 class="adm-h">${icon('clock')}${t('admin.history')}</h2>
      ${a.payments.length ? html`<ul class="adm-members">${a.payments.map((y) => html`<li><div class="grow"><b>${planName(y.plan_code)}, ${y.method === 'gift' ? t('adm.gift') : htg(y.amount_minor)}</b>
        <p class="meta wrapword">${methodName(y.method)}, ${y.reference}</p><p class="meta">${day(y.period_start)} – ${day(y.period_end)}</p></div>
        ${y.converted ? html`<span class="tag low">${t('admin.converted')}</span>` : ''}</li>`)}</ul>` : html`<p class="meta">${t('admin.noPayments')}</p>`}</section>`;
}

// ---------- Mesaj ----------
const bubble = (m) => html`<li class="bubble ${m.from_bn ? 'bn' : 'them'}"><p>${msgText(m.body)}</p><span class="meta">${m.from_bn ? (m.by || 'BN') : (m.by || '')} · ${when(m.created_at)}</span></li>`;
export const thread = (messages, form, emptyKey) => html`<ul class="chat" aria-live="polite">${messages.length ? messages.map(bubble) : html`<li class="meta chat-empty">${t(emptyKey)}</li>`}</ul>${form}`;

function inbox(a) {
  if (a.thread) {
    const th = a.thread;
    return html`<button class="btn ghost back" data-admin="closeThread">${icon('back')} ${t('adm.inboxBack')}</button>
      <section class="card adm-panel"><div class="section-head"><h2 class="h2">${th.establishment?.name || ''}</h2>
        <button class="btn ghost small" data-admin="openEst" data-value="${th.establishment?.id}">${icon('building')} ${t('adm.p.seeEst')}</button></div>
        ${thread(th.messages, html`<form class="chat-form" data-form="adminReply"><label class="sr-only" for="adm-reply">${t('adm.reply')}</label>
          <textarea id="adm-reply" name="body" required maxlength="1000" rows="2" placeholder="${t('adm.reply')}"></textarea><button class="btn" ${dis(a)} aria-label="${t('adm.send')}">${icon('send')}</button></form>`, 'adm.threadEmpty')}</section>`;
  }
  return a.inbox === null ? html`<p class="card empty">${t('auth.wait')}</p>` : a.inbox.length ? html`<ul class="list adm-list">${a.inbox.map((x) => html`<li><button class="card row adm-row ${x.unread ? 'unread' : ''}" data-admin="openThread" data-value="${x.establishment_id}">
      <span class="adm-avatar ${x.kind === 'clinic' ? 'clinic' : ''}">${icon('chat')}</span>
      <span class="grow"><b>${x.name}</b><span class="meta clip">${x.last_from_bn ? `${t('adm.you')}: ` : ''}${msgText(x.last)}</span></span>
      <span class="adm-amt"><span class="meta">${when(x.last_at)}</span>${x.unread ? html`<span class="adm-count">${x.unread}</span>` : ''}</span></button></li>`)}</ul>`
    : html`<p class="card empty calm">${icon('check')} ${t('adm.inboxEmpty')}</p>`;
}

// ---------- Plan ----------
function planEditor(a) {
  return html`${KINDS.filter((k) => a.plans.some((p) => p.kind === k.code)).map((k) => html`<section class="card adm-panel"><h2 class="adm-h">${icon('layers')}${t(`kind.${k.code}`)}</h2><div class="plan-grid">
    ${plansFor(a.plans.map((p) => ({ ...p, is_active: true })), k.code).map((pl) => {
      const real = a.plans.find((p) => p.code === pl.code), m = monthPrice(real);
      return html`<details class="adm-fold"><summary><b class="grow">${planName(pl.code)}</b><span class="meta">${m ? `${htg(m)} / ${t('sub.month')}` : ''}</span></summary><form class="plan-edit" data-form="adminPlan:${pl.code}">
        <label class="field">${t('admin.planName')}<input name="name" required minlength="2" maxlength="40" value="${real.name}"></label>
        ${['free', 'custom'].includes(real.tier) ? '' : html`<label class="field">${t('admin.planPrice')}<input name="month" type="number" inputmode="numeric" required min="1" max="1000000" step="1" value="${m ? m / 100 : ''}"></label>
          ${m ? html`<p class="meta">${CYCLES.slice(1).map((c) => `${t(`admin.cycle.${c}`)}: ${htg(planAmount(m, c))}`).join(' · ')}</p>` : ''}`}
        ${real.tier === 'custom' ? '' : html`<label class="field">${t('admin.planUsers')}<input name="max" type="number" inputmode="numeric" required min="1" max="100000" step="1" value="${real.max_members ?? ''}"></label>`}
        ${real.tier === 'free' ? '' : html`<label class="check"><input type="checkbox" name="active" ${raw(real.is_active ? 'checked' : '')}> ${t('admin.planActive')}</label>`}
        <button class="btn" ${dis(a)}>${t('admin.save')}</button></form></details>`;
    })}</div></section>`)}<p class="meta">${t('admin.planHelp')}</p>`;
}

// ---------- Metòd peman ----------
const KIND_FOR = { moncash: ['phone', 'agent'], natcash: ['phone', 'agent'], binance: ['pay_id'], meru: ['email'] };
function methods(a, qrUrl) {
  const s = a.settings;
  if (!s) return html`<p class="card empty">${t('auth.wait')}</p>`;
  const today = new Date().toLocaleString('en-CA', { timeZone: TZ }).slice(0, 10);
  return html`<section class="card adm-panel adm-rate"><h2 class="adm-h">${icon('dollar')}${t('adm.rateTitle')}</h2><p class="meta">${t('adm.rateHelp')}</p>
      ${s.usd_rate ? html`<p class="adm-rate-now"><b>1 $ = ${Number(s.usd_rate).toFixed(2)} G</b><span class="meta">${t('adm.rateOf', { d: day(s.usd_rate_date) })}</span></p>` : html`<p class="notice">${t('adm.rateMissing')}</p>`}
      <form class="adm-inline" data-form="adminRate"><label class="field grow">${t('adm.rateValue')}<input name="rate" type="number" inputmode="decimal" min="50" max="1000" step="0.0001" required value="${s.usd_rate ?? ''}"></label>
        <label class="field grow">${t('adm.rateDate')}<input name="date" type="date" required max="${today}" value="${s.usd_rate_date || today}"></label><button class="btn" ${dis(a)}>${t('admin.save')}</button></form></section>
    <div class="adm-methods">${s.methods.map((m) => html`<details class="card adm-fold adm-method ${m.active ? 'on' : ''}">
      <summary><h2 class="adm-h">${icon(m.currency === 'USD' ? 'dollar' : 'phone')}${m.label}</h2><span class="tag ${m.active ? 'ok' : ''}">${m.currency} · ${t(m.active ? 'adm.m.on' : 'adm.m.off')}</span></summary>
      <form class="stack" data-form="adminMethod:${m.code}">
        <label class="check"><input type="checkbox" name="active" ${raw(m.active ? 'checked' : '')}> ${t('adm.m.active')}</label>
        ${KIND_FOR[m.code].length > 1 ? html`<label class="field">${t('adm.m.kind')}<select name="kind">${KIND_FOR[m.code].map((k) => option(k, t(`adm.m.kind.${k}`), m.account_kind))}</select></label>` : html`<input type="hidden" name="kind" value="${KIND_FOR[m.code][0]}">`}
        <label class="field">${t(`adm.m.number.${m.code === 'meru' ? 'email' : m.code === 'binance' ? 'pay_id' : 'phone'}`)}<input name="number" maxlength="80" autocomplete="off" value="${m.account_number}" ${raw(m.code === 'meru' ? 'type="email"' : 'inputmode="numeric"')}></label>
        <label class="field">${t('adm.m.name')}<input name="name" maxlength="60" autocomplete="off" value="${m.account_name}"></label>
        <label class="field">${t('adm.m.link')}<input name="link" type="url" maxlength="300" placeholder="https://" value="${m.pay_link}"></label>
        <label class="field">${t('adm.m.instructions')}<textarea name="instructions" maxlength="500" rows="2">${m.instructions}</textarea></label>
        <button class="btn" ${dis(a)}>${t('admin.save')}</button></form>
      <form class="adm-qr" data-form="adminQr:${m.code}"><div class="adm-qr-img">${m.qr_path ? html`<img src="${qrUrl(m.qr_path)}" alt="QR ${m.label}" width="120" height="120">` : icon('image')}</div>
        <div class="grow stack"><b>${t('adm.m.qr')}</b><span class="meta">${t('adm.m.qrHelp')}</span>
          <input name="qr" type="file" accept="image/png,image/jpeg,image/webp" aria-label="${t('adm.m.qr')}">
          <div class="actions"><button class="btn ghost small" ${dis(a)}>${icon('upload')} ${t('adm.m.qrUpload')}</button>
          ${m.qr_path ? html`<button class="btn ghost small" name="remove" value="1" formnovalidate ${dis(a)}>${icon('trash')} ${t('adm.m.qrRemove')}</button>` : ''}</div></div></form>
    </details>`)}</div>`;
}

// ---------- Admin yo ----------
function admins(a) {
  return html`<section class="card adm-panel"><h2 class="adm-h">${icon('shield')}${t('adm.adminsTitle')}</h2><p class="meta">${t('adm.adminsHelp')}</p>
      ${a.admins === null ? html`<p class="meta">${t('auth.wait')}</p>` : html`<ul class="adm-members">${a.admins.map((x) => html`<li><span class="grow wrapword"><b>${x.email}</b>
        <span class="meta">${t('adm.addedOn', { d: day(x.added_at) })}${x.added_by ? `, ${x.added_by}` : ''}</span></span>
        ${x.mfa ? html`<span class="tag ok">${t('adm.mfaOn')}</span>` : html`<span class="tag low">${t('adm.mfaOff')}</span>`}
        ${x.me ? html`<span class="tag">${t('adm.you')}</span>` : a.confirmRemove === x.user_id
          ? html`<span class="actions"><button class="btn danger small" data-admin="removeAdmin" data-value="${x.user_id}" ${dis(a)}>${t('adm.removeYes')}</button><button class="btn ghost small" data-admin="cancelRemove">${t('team.cancel')}</button></span>`
          : html`<button class="btn ghost small" data-admin="askRemove" data-value="${x.user_id}" aria-label="${t('adm.remove')} ${x.email}">${icon('trash')}</button>`}</li>`)}</ul>`}</section>
    <form class="card adm-panel stack" data-form="adminAddAdmin"><h2 class="adm-h">${icon('plus')}${t('adm.addAdmin')}</h2><p class="meta">${t('adm.addAdminHelp')}</p>
      <label class="field">${t('auth.email')}<input name="email" type="email" required maxlength="254" autocomplete="off"></label><button class="btn" ${dis(a)}>${t('adm.addAdminGo')}</button></form>`;
}

// ---------- Jounal ----------
const detailText = (j) => {
  const d = j.details || {};
  if (j.action.startsWith('payment.')) return [d.plan && planName(d.plan), d.cycle && t(`admin.cycle.${d.cycle}`), d.method && methodName(d.method), d.amount_htg && htg(d.amount_htg), d.amount_minor && htg(d.amount_minor), d.reference, d.note].filter(Boolean).join(' · ');
  if (j.action === 'establishment.verification') return `${t(`verify.${d.from}`)} → ${t(`verify.${d.to}`)}`;
  if (j.action === 'establishment.gift_days') return `${t('adm.giftN', { n: d.days })} · ${d.reason}`;
  if (j.action === 'establishment.banner') return d.text || t('adm.bannerCleared');
  if (j.action === 'settings.usd_rate') return `${d.from ?? '·'} → ${d.to} (${day(d.date)})`;
  if (j.action === 'settings.payment_method' || j.action === 'settings.payment_qr') return `${methodName(d.code)}${d.active === undefined ? '' : ` · ${t(d.active ? 'adm.m.on' : 'adm.m.off')}`}`;
  if (j.action === 'plan.update') return planName(d.plan);
  return d.email || '';
};
const JKNOWN = ['payment.record', 'payment.approve', 'payment.reject', 'establishment.verification', 'establishment.gift_days', 'establishment.banner', 'establishment.note',
  'settings.usd_rate', 'settings.payment_method', 'settings.payment_qr', 'admin.add', 'admin.remove', 'message.send', 'plan.update', 'mfa.reset'];
function journal(a) {
  return a.journal === null ? html`<p class="card empty">${t('auth.wait')}</p>` : a.journal.length ? html`<ol class="card adm-journal">${a.journal.map((j) => html`<li>
      <span class="adm-jdot ${j.action.split('.')[0]}" aria-hidden="true"></span><div class="grow"><b>${JKNOWN.includes(j.action) ? t(`adm.j.${j.action}`) : j.action}</b>${j.establishment ? html` · <button class="linkbtn" data-admin="openEst" data-value="${j.establishment_id}">${j.establishment}</button>` : ''}
      <span class="meta wrapword">${detailText(j)}</span><span class="meta">${when(j.at)}${j.actor ? ` · ${j.actor}` : ''}</span></div></li>`)}</ol>
    ${a.journal.length >= 100 && !a.journalEnd ? html`<button class="btn ghost" data-admin="moreJournal">${t('adm.more')}</button>` : ''}` : html`<p class="card empty">${t('adm.journalEmpty')}</p>`;
}

function security(a) {
  return html`<form class="card adm-panel stack" data-form="adminMfaReset"><h2 class="adm-h">${icon('lock')}${t('admin.mfaReset')}</h2>
    <p class="meta">${t('admin.mfaResetHelp')}</p><label class="field">${t('auth.email')}<input name="email" type="email" required maxlength="254" autocomplete="off"></label>
    <button class="btn" ${dis(a)}>${t('admin.mfaResetGo')}</button></form>`;
}

function body(a, qrUrl) {
  if (a.sec === 'pay') return payments(a);
  if (a.sec === 'est') return a.selected ? detail(a) : list(a);
  if (a.sec === 'inbox') return inbox(a);
  if (a.sec === 'plans') return planEditor(a);
  if (a.sec === 'methods') return methods(a, qrUrl);
  if (a.sec === 'admins') return admins(a);
  if (a.sec === 'journal') return journal(a);
  if (a.sec === 'security') return security(a);
  return dashboard(a);
}

const count = (a, k) => (k === 'pay' ? a.stats?.pending_payments : k === 'inbox' ? a.stats?.unread_messages : 0);
function side(a) {
  return html`<aside class="adm-side" id="adm-side" aria-label="${t('admin.title')}">
    <div class="adm-brand"><img src="public/icons/icon-64.png" alt="" width="38" height="38"><div><b>${t('admin.title')}</b><small>BN Santé</small></div></div>
    <nav>${SECTIONS.map(([g, items]) => html`<p class="adm-group">${t(`adm.${g}`)}</p>
      ${items.map(([k, ic]) => html`<button type="button" class="adm-link" data-admin="go" data-value="${k}" ${raw(a.sec === k ? 'aria-current="page"' : '')}>${icon(ic)}<span>${t(`adm.nav.${k}`)}</span>${count(a, k) ? html`<span class="adm-count">${count(a, k)}</span>` : ''}</button>`)}`)}</nav>
    <div class="adm-side-foot"><p class="meta wrapword">${a.email}</p>
      <div class="segment">${LANGS.map(([c, n]) => html`<button type="button" data-lang="${c}" lang="${c}" aria-pressed="${String(getLang() === c)}">${n}</button>`)}</div>
      <button type="button" class="adm-link" data-auth="logout">${icon('logout')}<span>${t('auth.logout')}</span></button></div></aside>`;
}

/** Ba anba sou telefòn: 4 paj admin nan louvri chak jou yo, ak meni an pou rès la. */
const TABS = ['dash', 'pay', 'est', 'inbox'];
const tabs = (a) => html`<nav class="adm-tabs" aria-label="${t('admin.title')}">${SECTIONS.flatMap(([, items]) => items).filter(([k]) => TABS.includes(k)).map(([k, ic]) => html`<button type="button" data-admin="go" data-value="${k}" ${raw(a.sec === k ? 'aria-current="page"' : '')}>${icon(ic)}<span>${t(`adm.nav.${k}`)}</span>${count(a, k) ? html`<b class="adm-count">${count(a, k)}</b>` : ''}</button>`)}
  <button type="button" data-admin="menu" aria-controls="adm-side" aria-expanded="${String(Boolean(a.menu))}" ${raw(TABS.includes(a.sec) ? '' : 'aria-current="page"')}>${icon('menu')}<span>${t('nav.more')}</span></button></nav>`;

export const adminScreen = (a, preview, qrUrl = () => '') => html`<div class="adm ${a.menu ? 'open' : ''}">
  ${side(a)}${a.menu ? html`<div class="adm-scrim" data-admin="menu" role="presentation"></div>` : ''}
  <div class="adm-main">
    <header class="adm-top"><button type="button" class="iconbtn adm-menu" data-admin="menu" aria-label="${t('adm.menu')}" aria-controls="adm-side" aria-expanded="${String(Boolean(a.menu))}">${icon('menu')}</button>
      <div class="grow"><h1 tabindex="-1">${t(`adm.nav.${a.sec}`)}</h1>${a.stats ? html`<p class="sub">${t('adm.updated', { t: when(a.stats.generated_at) })}</p>` : ''}</div>
      ${themeButton()}<button type="button" class="iconbtn ${a.loadingAll ? 'spin' : ''}" data-admin="refresh" aria-label="${t('adm.refresh')}" title="${t('adm.refresh')}">${icon('refresh')}</button></header>
    <div class="adm-body">${preview ? html`<p class="notice">${t('preview.admin')}</p>` : ''}${note(a)}${body(a, qrUrl)}</div></div>${tabs(a)}</div>`;
