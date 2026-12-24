// Vi 360: tout etablisman an sou yon sèl paj (menm stil ak "Lekòl la 360"). Chak wòl wè sèlman pati dwa li louvri,
// epi chak chif louvri lis ki dèyè l. Pa gen okenn chif envante: tout soti nan menm fonksyon lòt paj yo itilize.
import { html } from '../core/html.js';
import { t } from '../core/i18n.js';
import { convert, formatMoney } from '../core/money.js';
import { can } from '../core/permissions.js';
import { expiryAlerts, haitiToday, usableQty } from '../core/inventory.js';
import { groupDaily } from '../core/finance.js';
import { canClinic } from './clinic-views.js';
import { controlAlerts } from './controls.js';
import { seesChronic } from './chronic-views.js';
import { appbar, art3d, formatDate, skeleton, statusline } from './ui.js';

const G = (m) => formatMoney(m, 'HTG');
const role = (s) => s.account?.role || 'owner';
const ART = { today: 'o-revey', stock: 'medikaman', money: 'o-lajan', debts: 'et-bwat-other', patients: 'pasyan', lab: 'laboratwa', pharm: 'famasi', bills: 'o-lajan' };
const COL = { ok: 'var(--c-ok)', warn: 'var(--c-warn)', bad: 'var(--c-bad)', off: 'var(--c-off)' };
const person = (p) => `${p.last_name} ${p.first_name}`;
const clock = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { timeZone: 'America/Port-au-Prince', hour: '2-digit', minute: '2-digit' });

// Ki done chak pati bezwen, ak dwa ki louvri l. Sèvè a verifye dwa yo ankò.
const wants = (s) => {
  const kind = s.account?.establishment.kind, care = kind === 'clinic' || kind === 'laboratory', clinic = kind === 'clinic', may = (p) => can(role(s), p), cl = (p) => canClinic(s, p);
  return { stock: may('stock.view'), sales: kind !== 'laboratory' && may('sales.create'), rx: clinic && cl('rx.dispense'), money: may('reports.finance') && may('costs.view'), buy: may('purchasing.manage') && may('costs.view'),
    queue: clinic && cl('patient.view'), chronic: clinic && seesChronic(s) && cl('clinical.view'), vax: clinic && cl('vaccine.view'), lab: care && cl('lab.write'), bills: care && cl('invoice.view') };
};
export const sees360 = (s) => { const w = wants(s); return w.money || w.queue || w.lab || (w.stock && w.sales) || w.bills; };

// ---------- Desen yo ----------
const R = 62, C = 2 * Math.PI * R;
function donut(big, small, parts) {
  const live = parts.filter((p) => p.v > 0), total = live.reduce((n, p) => n + p.v, 0) || 1, gap = live.length > 1 ? 3 : 0; let at = 0;
  return html`<div class="v3-donut"><div class="v3-ring"><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="${R}" class="base"/>${live.map((p) => { const len = (p.v / total) * C, off = -at; at += len;
    return html`<circle class="arc" cx="80" cy="80" r="${R}" stroke="${p.c}" stroke-dasharray="${Math.max(1.5, len - gap).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" style="animation-delay:${Math.round((-off / C) * 750)}ms;animation-duration:${Math.max(90, Math.round((len / C) * 750))}ms"/>`; })}</svg>
    <span><b>${big}</b><small>${small}</small></span></div>
    <ul>${parts.map((p) => html`<li>${rowTag(p, html`<i style="background:${p.c}"></i><u>${p.l}</u><b>${p.txt ?? p.v}</b>`)}</li>`)}</ul></div>`;
}
const rowTag = (p, body) => (p.v && p.open ? html`<button type="button" data-v360="${p.open}">${body}</button>` : html`<div>${body}</div>`);
function hbars(rows) {
  const top = Math.max(1, ...rows.map((r) => r.v));
  return html`<ul class="v3-bars">${rows.map((r, i) => html`<li style="--i:${i}">${rowTag(r, html`<u>${r.l}</u><b>${r.txt}</b><span class="track"><i style="width:${((r.v / top) * 100).toFixed(1)}%"></i></span>`)}</li>`)}</ul>`;
}
function cols(names, list) {
  const top = Math.max(1, ...list.flatMap((c) => c.v)), last = list.at(-1);
  return html`<p class="v3-key">${names.map((n, i) => html`<span><i class="s${i}"></i>${n}: <b>${G(last.v[i])}</b></span>`)}<small>${last.d}</small></p>
    <ol class="v3-cols">${list.map((c, i) => html`<li style="--i:${i}" title="${c.d}: ${names.map((n, j) => `${n} ${G(c.v[j])}`).join(', ')}"><span class="pair">${c.v.map((v, j) => html`<i class="s${j}" style="height:${((Math.max(0, v) / top) * 100).toFixed(1)}%"></i>`)}</span><small>${c.d}</small></li>`)}</ol>`;
}

// ---------- Pati yo. f: { l, v, red, rows: [{ a, b, href }] } ----------
function parts(s) {
  const d = s.v360.data, out = [], today = haitiToday(), htg = (m, c) => convert(m, c, 'HTG', s.rates);
  const phead = (p) => ({ a: person(p), href: canClinic(s, 'patient.view') ? `#/patients/p/${p.id}` : null });

  const inside = s.account?.establishment.kind === 'clinic';
  // Famasi entèn klinik la: parèt sèlman si klinik la gen pwodwi oswa vant
  if (inside && (d.rx?.length || d.sales?.today?.count || d.stock?.products.length)) {
    const v = d.sales?.today, rx = d.rx, old = (rx || []).filter((r) => Date.now() - Date.parse(r.at) > 864e5), rows = (l) => l.map((r) => ({ a: person(r.patient), b: `${r.lines.map((x) => x.drug).join(', ')} · ${formatDate(r.at.slice(0, 10))}`, href: '#/rx' }));
    out.push({ k: 'pharm', h: t('menu.inside'), href: d.sales ? '#/sell' : '#/rx', pics: [], f: [...(v ? [{ l: t('v360.sales'), v: String(v.count ?? 0) }, { l: t('v360.salesTotal'), v: G(v.total_minor ?? 0) }, { l: t('v360.refunds'), v: G(v.refunds_minor ?? 0) }] : []),
      ...(rx ? [{ l: t('rx.queue'), v: String(rx.length), rows: rows(rx) }, { l: t('v360.rxOld'), v: String(old.length), red: old.length, rows: rows(old) }] : [])] });
  }
  if ((d.sales && !inside) || d.queue) {
    const f = [], pics = [], v = inside ? null : d.sales, q = d.queue?.visits;
    if (v) {
      const open = (v.sessions || []).filter((x) => !x.closed_at && !x.is_direct), waiting = (v.approvals || []).filter((a) => a.status === 'pending' && !a.mine), back = v.quarantine || [];
      f.push({ l: t('v360.sales'), v: String(v.today?.count ?? 0) }, { l: t('v360.salesTotal'), v: G(v.today?.total_minor ?? 0) }, { l: t('v360.refunds'), v: G(v.today?.refunds_minor ?? 0) },
        { l: t('v360.approvals'), v: String(waiting.length), red: waiting.length, rows: waiting.map((a) => ({ a: (a.needs || []).map((n) => t(`approval.need.${n}`)).join(', ') || t('v360.approvals'), b: `${t('v360.until')} ${clock(a.expires_at)}`, href: '#/sell/approvals' })) },
        { l: t('v360.returns'), v: String(back.length), red: back.length, rows: back.map((x) => ({ a: x.name, b: `${x.quantity} · ${x.reason}`, href: '#/sell/returns' })) });
      if (s.sales.data?.settings?.cash_mode === 'register') f.push({ l: t('v360.registers'), v: String(open.length), rows: open.map((x) => ({ a: x.email || t('demo.badge'), b: `${t('v360.since')} ${clock(x.opened_at)}` })) });
    }
    if (q) {
      const by = (...st) => q.filter((x) => st.includes(x.status)), rows = (l) => l.map((x) => ({ ...phead(x.patient), b: `#${x.ticket_no} · ${clock(x.arrived_at)}${x.service ? ` · ${x.service}` : ''}` }));
      const wait = by('waiting', 'triaged'), inn = by('in_consult'), done = by('done'), gone = by('left', 'cancelled'), urgent = [...wait, ...inn].filter((x) => x.is_emergency), a = d.appointments || [], late = a.filter((x) => x.status === 'booked' && Date.parse(x.starts_at) < Date.now() - 9e5);
      const slow = wait.filter((x) => Date.now() - Date.parse(x.arrived_at) > 36e5);
      if (q.length) pics.push([t('v360.visits'), donut(String(q.length), t('v360.cameToday'), [{ l: t('v360.waiting'), v: wait.length, c: COL.warn, open: 'l:wait' }, { l: t('v360.inside'), v: inn.length, c: COL.off, open: 'l:in' }, { l: t('v360.done'), v: done.length, c: COL.ok, open: 'l:done' }, { l: t('v360.gone'), v: gone.length, c: COL.bad, open: 'l:gone' }])]);
      f.push({ l: t('v360.urgent'), v: String(urgent.length), red: urgent.length, rows: rows(urgent) }, { l: t('v360.slow'), v: String(slow.length), red: slow.length, rows: rows(slow) },
        { l: t('v360.appts'), v: String(a.length), rows: a.map((x) => ({ ...phead(x.patient), b: `${clock(x.starts_at)}${x.service ? ` · ${x.service}` : ''}` })) }, { l: t('v360.apptLate'), v: String(late.length), rows: late.map((x) => ({ ...phead(x.patient), b: clock(x.starts_at) })) });
      Object.assign(s.v360.lists, { 'l:wait': [t('v360.waiting'), rows(wait)], 'l:in': [t('v360.inside'), rows(inn)], 'l:done': [t('v360.done'), rows(done)], 'l:gone': [t('v360.gone'), rows(gone)] });
    }
    out.push({ k: 'today', h: t('v360.today'), href: q ? '#/queue' : '#/sell', f, pics });
  }

  if (d.stock) {
    const all = d.stock.products.filter((p) => (p.status || 'active') === 'active'), day = d.stock.today || today, qty = (p) => usableQty(p, day), href = (p) => `#/stock/p/${p.id}`;
    const none = all.filter((p) => qty(p) <= 0), low = all.filter((p) => qty(p) > 0 && qty(p) <= (p.min_stock ?? 0)), good = all.length - none.length - low.length;
    const al = expiryAlerts(all, day), gone = al.filter((x) => x.lot.expiry < day), soon = al.filter((x) => x.lot.expiry >= day), unpriced = all.filter((p) => !p.units.some((u) => u.price_minor != null));
    const rows = (l) => l.map((p) => ({ a: p.name, b: t('v360.left', { n: qty(p), u: p.base_unit }), href: href(p) })), lots = (l) => l.map((x) => ({ a: x.product.name, b: `${formatDate(x.lot.expiry)} · ${t('v360.left', { n: x.lot.on_hand, u: x.product.base_unit })}`, href: href(x.product) }));
    const cat = new Map(); for (const p of all) { const c = cat.get(p.category) || []; c.push(p); cat.set(p.category, c); }
    const cats = [...cat].sort((a, b) => b[1].length - a[1].length).slice(0, 6);
    for (const [c, l] of cats) s.v360.lists[`c:${c}`] = [t(`cat.${c}`), rows(l)];
    Object.assign(s.v360.lists, { 'l:none': [t('v360.none'), rows(none)], 'l:low': [t('v360.low'), rows(low)] });
    out.push({ k: 'stock', h: t('nav.stock'), href: '#/stock', pics: all.length ? [[t('v360.shelf'), donut(`${Math.round((good / all.length) * 100)}%`, t('v360.enough'), [{ l: t('v360.enough'), v: good, c: COL.ok }, { l: t('v360.low'), v: low.length, c: COL.warn, open: 'l:low' }, { l: t('v360.none'), v: none.length, c: COL.bad, open: 'l:none' }])],
      ...(cats.length > 1 ? [[t('v360.byCat'), hbars(cats.map(([c, l]) => ({ l: t(`cat.${c}`), v: l.length, txt: String(l.length), open: `c:${c}` })))]] : [])] : [], f: [
      { l: t('v360.products'), v: String(all.length) }, { l: t('v360.noneP'), v: String(none.length), red: none.length, rows: rows(none), only: true },
      { l: t('v360.expired'), v: String(gone.length), red: gone.length, rows: lots(gone) }, { l: t('v360.soon'), v: String(soon.length), rows: lots(soon) },
      { l: t('v360.unpriced'), v: String(unpriced.length), rows: unpriced.map((p) => ({ a: p.name, b: '', href: href(p) })) },
      ...(() => { const c = controlAlerts(s.controls); return s.controls?.ready ? [{ l: t('v360.controls'), v: String(c.length), red: c.length, rows: c.map((x) => ({ a: x, b: '', href: '#/controls' })) }] : []; })()] });
  }

  if (d.money) {
    const months = groupDaily(d.money.daily, 'month').slice(-6), m = months.at(-1), sold = m.sales_minor - m.refunds_minor;
    out.push({ k: 'money', h: t('v360.money'), href: '#/fin', pics: !months.some((x) => x.sales_minor || x.cogs_minor || x.expenses_minor) ? [] : [[t('v360.byMonth'), cols([t('v360.in'), t('v360.out')], months.map((x) => ({ d: t(`acc.m.${Number(x.key.slice(5))}`).slice(0, 3), v: [x.sales_minor - x.refunds_minor, x.cogs_minor + x.expenses_minor] })))]], f: [
      { l: t('v360.monthSales'), v: G(sold) }, { l: t('fin.gross'), v: G(sold - m.cogs_minor) }, { l: t('v360.monthSpent'), v: G(m.expenses_minor) }, { l: t('fin.net'), v: G(m.net_minor), neg: m.net_minor < 0 }] });
  }

  const cust = (d.sales?.customers || []).filter((c) => c.balance_minor > 0).sort((a, b) => b.balance_minor - a.balance_minor);
  const sup = (d.buy?.suppliers || []).map((x) => ({ ...x, owed: Object.entries(x.balances || {}).filter(([, v]) => v > 0) })).filter((x) => x.owed.length);
  if ((d.sales && role(s) !== 'cashier') || d.buy) {
    const orders = (d.buy?.orders || []).filter((o) => ['ordered', 'partial'].includes(o.status)), late = orders.filter((o) => o.expected_date && o.expected_date < today), name = (id) => d.buy.suppliers.find((x) => x.id === id)?.name || '';
    const bars = cust.slice(0, 5), order = (o) => ({ a: `${t('v360.order')} ${o.no}`, b: `${name(o.supplier_id)}${o.expected_date ? ` · ${formatDate(o.expected_date)}` : ''}`, href: `#/buy/po/${o.id}` });
    for (const c of bars) s.v360.lists[`d:${c.id}`] = [c.name, [{ a: G(c.balance_minor), b: c.phone || '', href: '#/sell/customers' }]];
    const f = [];
    if (d.sales) f.push({ l: t('v360.owedUs'), v: G(cust.reduce((n, c) => n + c.balance_minor, 0)), rows: cust.map((c) => ({ a: c.name, b: G(c.balance_minor), href: '#/sell/customers' })) });
    if (d.buy) { const tot = sup.flatMap((x) => x.owed).reduce((n, [c, v]) => n + (htg(v, c) ?? 0), 0);
      f.push({ l: t('v360.weOwe'), v: G(tot), rows: sup.map((x) => ({ a: x.name, b: x.owed.map(([c, v]) => formatMoney(v, c)).join(', '), href: `#/buy/supplier/${x.id}` })) }, { l: t('v360.orders'), v: String(orders.length), rows: orders.map(order) }, { l: t('v360.lateOrders'), v: String(late.length), red: late.length, rows: late.map(order) }); }
    out.push({ k: 'debts', h: t('v360.debts'), href: d.buy ? '#/buy' : '#/sell/customers', f, pics: bars.length ? [[t('v360.topDebts'), hbars(bars.map((c) => ({ l: c.name, v: c.balance_minor, txt: G(c.balance_minor), open: `d:${c.id}` })))]] : [] });
  }

  if (d.bills) {
    const b = d.bills.summary, owe = d.bills.invoices, cut = owe.filter((x) => x.totals.pending_discount > 0);
    out.push({ k: 'bills', h: t('bill.title'), href: '#/billing', pics: b.unpaid_total + b.insurer_pending + b.collected_today > 0 ? [[t('v360.billState'), donut(String(b.open_count), t('v360.unpaidCount'), [{ l: t('v360.collected'), v: b.collected_today, txt: G(b.collected_today), c: COL.ok }, { l: t('v360.unpaid'), v: b.unpaid_total, txt: G(b.unpaid_total), c: COL.bad }, { l: t('v360.insurer'), v: b.insurer_pending, txt: G(b.insurer_pending), c: COL.warn }])]] : [], f: [
      { l: t('v360.unpaid'), v: G(b.unpaid_total), rows: owe.map((x) => ({ a: person(x.patient), b: `${x.invoice_no} · ${G(x.totals.due)}`, href: `#/billing/i/${x.id}` })) },
      { l: t('v360.discounts'), v: String(b.pending_discounts), red: b.pending_discounts && canClinic(s, 'invoice.approve'), rows: cut.map((x) => ({ a: person(x.patient), b: `${x.invoice_no} · ${G(x.totals.pending_discount)}`, href: `#/billing/i/${x.id}` })) }] });
  }
  if (d.chronic || d.vax) {
    const f = [], pics = [];
    if (d.chronic) { const c = d.chronic, late = c.items.filter((x) => x.next_on && x.next_on < c.today), rows = late.map((x) => ({ ...phead(x.patient), b: t('v360.due', { d: formatDate(x.next_on) }) }));
      s.v360.lists['l:chr'] = [t('v360.chronicLate'), rows];
      f.push({ l: t('v360.chronic'), v: String(c.total) }, { l: t('v360.chronicLate'), v: String(late.length), red: late.length, rows });
      if (c.items.length) pics.push([t('v360.follow'), donut(`${Math.round(((c.items.length - late.length) / c.items.length) * 100)}%`, t('v360.onTime'), [{ l: t('v360.onTime'), v: c.items.length - late.length, c: COL.ok }, { l: t('v360.lateShort'), v: late.length, c: COL.bad, open: 'l:chr' }])]); }
    if (d.vax) f.push({ l: t('v360.vax'), v: String(d.vax.length), rows: d.vax.map((x) => ({ ...phead(x.patient), b: t('v360.due', { d: formatDate(x.oldest) }) })) });
    out.push({ k: 'patients', h: t('nav.patients'), href: '#/patients', f, pics });
  }
  if (d.lab) {
    const o = d.lab, urgent = o.filter((x) => x.urgent), old = o.filter((x) => Date.now() - Date.parse(x.at) > 864e5), rows = (l) => l.map((x) => ({ ...phead(x.patient), b: `${x.items.length} ${t('v360.tests')} · ${formatDate(x.at.slice(0, 10))}`, href: '#/lab' }));
    out.push({ k: 'lab', h: t('v360.lab'), href: '#/lab', pics: [], f: [{ l: t('v360.labOpen'), v: String(o.length), rows: rows(o) }, { l: t('v360.labUrgent'), v: String(urgent.length), red: urgent.length, rows: rows(urgent) }, { l: t('v360.labOld'), v: String(old.length), red: old.length, rows: rows(old) }] });
  }
  // Stock la pi long: li pase apre, pou 2 kolòn yo rete egal
  return out.sort((a, b) => (a.k === 'stock') - (b.k === 'stock'));
}

const fig = (f, id) => (f.rows?.length ? html`<button type="button" data-v360="${id}"><span>${f.l}</span><b class="${f.red ? 'red' : ''}">${f.v}</b></button>` : html`<div class="f"><span>${f.l}</span><b class="${f.neg ? 'red' : ''}">${f.v}</b></div>`);

export function v360Screen(s) {
  const v = s.v360 ||= { lists: {} };
  if (!sees360(s)) return html`${appbar(s, t('v360.title'), '', '#/more')}<div class="content"><p class="card empty">${t('fin.noRight')}</p></div>`;
  v.lists = {};
  const list = v.data ? parts(s) : [], todo = [];
  for (const p of list) p.f.forEach((f, i) => { const id = `${p.k}:${i}`; if (f.rows?.length) v.lists[id] = [f.l, f.rows]; if (f.red) todo.push([f, id]); });
  return html`${appbar(s, t('v360.title'), s.account?.establishment.name || t('demo.badge'), '#/home')}<div class="content v3 ${v.shown ? 'still' : ''}">
    ${statusline(s)}${v.failed?.length ? html`<p class="notice" role="status">${t('v360.partial')}</p>` : ''}
    ${!v.data ? skeleton(5) : html`<section class="card panel v3-todo"><h2>${t('v360.todo')}</h2>${todo.length ? todo.map(([f, id]) => fig(f, id)) : html`<p class="meta">${t('v360.nothing')}</p>`}</section>
    <div class="v3-grid">${list.map((p) => html`<section class="card panel"><header><div><h2>${p.h}</h2><a class="link" href="${p.href}" aria-label="${t('v360.openPage')}: ${p.h}">${t('v360.openPage')}</a></div>${art3d(ART[p.k])}</header>
      ${p.pics.map(([h, body]) => html`<h3>${h}</h3>${body}`)}<div class="v3-figs">${p.f.map((f, i) => (f.only ? '' : fig(f, `${p.k}:${i}`)))}</div></section>`)}</div>`}</div>`;
}

export function createV360Controller({ state, getBackend, demo, render }) {
  let request = 0, stamp = 0;
  const on = () => /^#\/v360/.test(location.hash) && !state.auth;
  async function load() {
    const mine = ++request, id = state.account?.establishment.id || 'demo', w = wants(state), b = state.account ? getBackend() : demo(), today = haitiToday(), first = `${today.slice(0, 7)}-15`;
    const from = new Date(Date.parse(`${first}T00:00:00Z`)); from.setUTCMonth(from.getUTCMonth() - 5);
    const jobs = { stock: w.stock && (() => b.inventory.snapshot(id)), sales: w.sales && (() => b.sales.snapshot(id)), money: w.money && (() => b.finance.report(id, `${from.toISOString().slice(0, 7)}-01`, today)), buy: w.buy && (() => b.purchasing.snapshot(id)),
      rx: w.rx && (() => b.clinic.rxQueue(id)), queue: w.queue && (() => b.clinic.queue(id)), appointments: w.queue && (() => b.clinic.appointments(id, today)), chronic: w.chronic && (() => b.clinic.chronicList(id)), vax: w.vax && (() => b.clinic.vaccineDue(id)), lab: w.lab && (() => b.clinic.labWorklist(id, false)), bills: w.bills && (() => b.billing.board(id, 'unpaid')) };
    const keys = Object.keys(jobs).filter((k) => jobs[k]), got = await Promise.allSettled(keys.map(async (k) => jobs[k]()));
    if (mine !== request) return;
    const old = state.v360?.data || {}, data = {}, failed = [];
    got.forEach((r, i) => { if (r.status === 'fulfilled') data[keys[i]] = r.value; else { failed.push(keys[i]); console.warn(keys[i], r.reason); if (old[keys[i]]) data[keys[i]] = old[keys[i]]; } });
    const again = Boolean(state.v360?.data);
    state.v360 = { data, failed, lists: {}, shown: again }; stamp = Date.now();
    if (on()) { render(); state.v360.shown = true; }
  }
  return {
    entered() { if (state.v360?.data && Date.now() - stamp < 20000) return; load(); },
    reset() { request++; stamp = 0; state.v360 = { lists: {} }; },
    click(key) {
      const [title, rows] = state.v360.lists[key] || []; if (!rows?.length) return;
      const box = document.createElement('dialog'); box.className = 'v3-dialog'; box.setAttribute('aria-label', title);
      box.innerHTML = String(html`<header><h2>${title}</h2><button type="button" class="iconbtn" data-close aria-label="${t('v360.close')}">×</button></header><ul>${rows.slice(0, 200).map((r) => html`<li>${r.href ? html`<a href="${r.href}"><b>${r.a}</b><small>${r.b}</small></a>` : html`<div><b>${r.a}</b><small>${r.b}</small></div>`}</li>`)}</ul>${rows.length > 200 ? html`<p class="meta">${t('v360.others', { n: rows.length - 200 })}</p>` : ''}`);
      box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('a,[data-close]')) box.close(); });
      box.addEventListener('close', () => box.remove()); document.body.append(box); box.showModal();
    },
  };
}
