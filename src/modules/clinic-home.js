// Akèy klinik: banyè jounen an (salitasyon, dat, endikatè), triyaj an kou, pwochen pasyan, aksyon rapid.
// Tout chif yo soti nan done reyèl klinik la (fil datant ak randevou jodi a). Pa gen okenn chif envante.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { can } from '../core/permissions.js';
import { stockState } from '../core/stock-status.js';
import { expiryAlerts } from '../core/inventory.js';
import { icon } from '../design/icons.js';
import { canClinic } from './clinic-views.js';
import { controlNotice } from './controls.js';
import { seesOffVisit } from './offvisit.js';
import { appbar, art3d, longDate, statusline, skeleton } from './ui.js';

const TZ = 'America/Port-au-Prince';
const OPEN = ['waiting', 'triaged', 'in_consult'];
const COLORS = ['red', 'orange', 'yellow', 'green'];
const RANK = { red: 1, orange: 2, yellow: 3, green: 4 };

function haitiNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', hour: 'numeric', weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { hour: Number(p.hour), dow, day: Number(p.day), month: Number(p.month) - 1, year: Number(p.year) };
}
const dateLabel = (n) => longDate(new Date(Date.UTC(n.year, n.month, n.day)).toISOString().slice(0, 10));
const greeting = (h) => t(h < 12 ? 'home.hello.morning' : h < 18 ? 'home.hello.afternoon' : 'home.hello.evening');

// Liy ECG banyè a: yon batman kè ki pase dousman (dekorasyon, aria-hidden)
const PULSE = 'M0 40 H70 l8 -6 l6 6 H120 l6 -26 l8 46 l7 -32 l5 12 H210 l7 -5 l6 5 H290 l6 -26 l8 46 l7 -32 l5 12 H380 l7 -5 l6 5 H460';

function stat(key, value, label, ic, href, tone = '') {
  const body = html`<span class="hs-ico">${icon(ic)}</span><b class="hs-num" data-count="${key}:${value}">${value}</b><span class="hs-label">${label}</span>`;
  return href ? html`<a class="hs ${tone}" href="${href}" ${key === 'low' ? html`data-low` : ''}>${body}</a>` : html`<div class="hs ${tone}">${body}</div>`;
}

// Gwo banyè akèy la: menm bagay pou klinik ak famasi
function banner(n, art, lead, stats) {
  return html`<section class="care-hero" aria-labelledby="hero-title">
    <svg class="hero-pulse" viewBox="0 0 460 60" preserveAspectRatio="none" aria-hidden="true"><path d="${raw(PULSE)}"/></svg>
    <div class="hero-head"><div><p class="hero-date">${dateLabel(n)}</p>
      <h2 id="hero-title">${greeting(n.hour)}</h2>
      <p class="ch-lead">${lead}</p></div>${art3d(art)}</div>
  </section>${stats ? html`<div class="hero-stats">${stats}</div>` : ''}`;
}
export function pharmacyHero(s, low, alerts) {
  const ready = Boolean(s.inv.data), v = (x) => (ready ? x : '·');
  return banner(haitiNow(), 'famasi', ready ? t(!s.products.length ? 'inv.emptyCatalog' : low ? 'home.bannerText' : 'home.stockOk', { n: low }) : '', html`
    ${stat('prod', v(s.products.length), t('home.prodCount'), 'medicines', '#/stock')}
    ${stat('low', v(low), t('home.lowCount'), 'stock', '#/stock', low ? 'alert' : '')}
    ${stat('exp', v(alerts), t('home.expShort'), 'clock', '#/stock/expiry', alerts ? 'alert' : '')}
    ${stat('today', s.sales.data ? s.sales.data.today?.count ?? '·' : '·', t('home.salesToday'), 'cart', '#/sell/history')}`);
}

function hero(s, canSee) {
  const c = s.clinic, n = haitiNow();
  const visits = c.queue?.visits || [];
  const open = visits.filter((v) => OPEN.includes(v.status));
  const today = c.queue?.today;
  const done = visits.filter((v) => v.status === 'done' && (!today || v.visit_date === today)).length;
  const appts = c.appts?.day === c.appts?.today ? c.appts?.list : null;
  const booked = appts ? appts.filter((a) => a.status === 'booked').length : null;
  const emerg = open.filter((v) => v.is_emergency).length;
  const ready = Boolean(c.queue);
  const dash = (v) => (ready ? v : '·');
  const lead = canSee ? t(emerg ? 'home.leadEmergency' : open.length ? 'home.leadBusy' : 'home.leadCalm', { n: open.length, e: emerg }) : t('home.leadStaff');
  return banner(n, 'klinik', lead, canSee ? html`
      ${stat('open', dash(open.length), t('home.stWaiting'), 'clock', '#/queue')}
      ${stat('emerg', dash(emerg), t('home.stEmergency'), 'siren', '#/queue', emerg ? 'alert' : '')}
      ${stat('appt', booked ?? '·', t('home.stAppts'), 'calendar', '#/appointments')}
      ${stat('done', dash(done), t('home.stDone'), 'check', '#/queue')}` : '');
}

function triageMix(open) {
  const counts = COLORS.map((k) => [k, open.filter((v) => v.priority === k).length]);
  const none = open.filter((v) => !v.priority).length;
  const total = open.length || 1;
  return html`<section class="card panel mix"><div class="section-head"><h2>${t('home.triageMix')}</h2><a class="link" href="#/queue">${t('nav.queue')}</a></div>
    <div class="mixbar" role="img" aria-label="${counts.map(([k, v]) => `${t(`care.tri.${k}`)} ${v}`).join(', ')}, ${t('home.untriaged')} ${none}">
      ${counts.filter(([, v]) => v).map(([k, v]) => html`<i class="${k}" style="--w:${(v / total) * 100}%"></i>`)}${none ? html`<i class="none" style="--w:${(none / total) * 100}%"></i>` : ''}</div>
    <ul class="mixlegend">${counts.map(([k, v]) => html`<li><i class="${k}"></i>${t(`care.tri.${k}`)} <b>${v}</b></li>`)}<li><i class="none"></i>${t('home.untriaged')} <b>${none}</b></li></ul></section>`;
}

function nextUp(open) {
  const next = [...open].filter((v) => v.status !== 'in_consult')
    .sort((a, b) => (b.is_emergency - a.is_emergency) || ((RANK[a.priority] || 5) - (RANK[b.priority] || 5)) || String(a.arrived_at).localeCompare(String(b.arrived_at))).slice(0, 3);
  return html`<section><div class="section-head"><h2>${t('home.nextUp')}</h2><a class="link" href="#/queue">${t('home.viewAll')}</a></div>
    ${next.length ? html`<ul class="list">${next.map((v) => html`<li><a class="card row nextrow ${v.is_emergency ? 'is-emergency' : ''}" href="#/queue/v/${v.id}">
        <span class="ticket small">${v.ticket_no}</span><span class="grow block"><b>${v.patient.last_name.toUpperCase()} ${v.patient.first_name}</b>
        <span class="meta block">${v.is_emergency ? t('care.emergency') : v.priority ? t(`care.tri.${v.priority}`) : t('home.untriaged')}${v.service ? ` · ${v.service}` : ''}</span></span>
        ${v.priority ? html`<i class="tri-dot ${v.priority}" aria-hidden="true"></i>` : ''}${icon('chevron')}</a></li>`)}</ul>`
      : html`<p class="card empty calm">${icon('check')} ${t('home.queueEmpty')}</p>`}</section>`;
}

export function clinicHome(s) {
  const c = s.clinic, low = s.products.filter((p) => stockState(p) !== 'ok');
  const alerts = s.inv.data ? expiryAlerts(s.inv.data.products, s.inv.data.today) : [];
  const canSee = canClinic(s, 'patient.view');
  const open = (c.queue?.visits || []).filter((v) => OPEN.includes(v.status));
  const tile = (href, ic, label, help) => html`<a class="card qtile" href="${href}"><span class="qicon">${icon(ic)}</span><span class="qtext"><b>${label}</b><span class="meta">${help}</span></span></a>`;
  const recent = (c.results || []).slice(0, 5);
  return html`${appbar(s, s.account?.establishment.name || t('home.establishment'), t('home.greeting'))}<div class="content">
    ${hero(s, canSee)}${controlNotice(s)}
    ${statusline(s)}
    <section><div class="section-head"><h2>${t('home.quick')}</h2></div><div class="qgrid">
      ${canClinic(s, 'queue.manage') ? tile('#/patients', 'clock', t('home.qCheckin'), t('home.qCheckinHelp')) : ''}
      ${seesOffVisit(s) && (!s.online || s.account.offline || s.off?.ops?.length) ? tile('#/offvisit', s.off?.ops?.some((o) => o.status !== 'pending') ? 'alert' : 'note', t('off.title'), s.off?.ops?.length ? `${t('off.kept')}: ${s.off.ops.length}` : t('off.tile')) : ''}
      ${canClinic(s, 'invoice.collect') ? tile('#/billing', 'wallet', t('bill.title'), t('bill.tileHelp')) : ''}
      ${canClinic(s, 'patient.edit') ? tile('#/patients/new', 'plus', t('clinic.new'), t('home.qNew')) : ''}
      ${canSee ? tile('#/appointments', 'calendar', t('nav.appointments'), t('home.qAppts')) : ''}
      ${can(s.account?.role || 'owner', 'stock.view') ? tile('#/stock', 'stock', t('nav.stock'), t('home.qStock')) : ''}
      ${canClinic(s, 'services.manage') ? tile('#/services', 'receipt', t('clinic.services'), t('home.qServices')) : ''}</div></section>
    ${canSee && c.queue ? html`<div class="two">${nextUp(open)}${triageMix(open)}</div>` : canSee ? skeleton(2) : ''}
    <div class="two">
      ${canSee ? html`<section><div class="section-head"><h2>${t('home.recent')}</h2><a class="link" href="#/patients">${t('home.viewAll')}</a></div>
        ${c.results === null ? skeleton(2) : recent.length ? html`<ul class="list">${recent.map((p) => html`<li><a class="card row" href="#/patients/p/${p.id}"><span class="avatar" aria-hidden="true">${(p.first_name || p.last_name || '?').slice(0, 1).toUpperCase()}</span><span class="grow block"><b>${p.last_name.toUpperCase()} ${p.first_name}</b><span class="meta block">${p.record_no}</span></span>${icon('chevron')}</a></li>`)}</ul>`
          : html`<p class="card empty">${t('clinic.empty')}</p>`}</section>` : ''}
      ${can(s.account?.role || 'owner', 'stock.view') ? html`<section><div class="section-head"><h2>${t('home.stockSummary')}</h2><a class="link" href="#/stock">${t('home.viewAll')}</a></div>
        <div class="card stats"><div class="stat"><b>${s.products.length}</b><span>${t('home.prodCount')}</span></div>
        <a class="stat" href="#/stock" data-low><b>${low.length}</b><span>${t('home.lowCount')}</span></a>
        <a class="stat" href="#/stock/expiry"><b>${alerts.length}</b><span>${t('inv.alertCard')}</span></a></div></section>` : ''}
    </div></div>`;
}
