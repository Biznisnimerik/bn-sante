// BN Klinik S5: kès klinik la, fakti, peman pasyèl, asirans ak rabè (0019_clinic_billing.sql).
// Sèvè a rekalkile tout montan yo epi verifye tout dwa yo. Kesye a pa janm wè kontni medikal.
import { html, raw } from '../core/html.js';
import { t } from '../core/i18n.js';
import { formatMoney, parseAmount } from '../core/money.js';
import { icon } from '../design/icons.js';
import { sheet, patientFields } from './sheet.js';
import { canClinic } from './clinic-views.js';
import { appbar, skeleton } from './ui.js';

const FILTERS = ['unpaid', 'today', 'insurance', 'discounts'];
const htg = (n) => formatMoney(Number(n) || 0, 'HTG');
const who = (p) => html`<b>${p.last_name.toUpperCase()} ${p.first_name}</b>`;
const err = (b) => (b.error ? html`<p class="notice danger" role="alert">${t(b.error)}</p>` : '');
const hhmm = (iso) => new Date(iso).toLocaleTimeString('fr-HT', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Port-au-Prince' });
const pct = (bp) => `${(bp / 100).toLocaleString('fr-HT', { maximumFractionDigits: 2 })} %`;
const money = (name, label, value = '', extra = '') => html`<label class="field">${label}<span class="unit-in"><input name="${name}" inputmode="decimal" autocomplete="off" required pattern="[0-9]+([.,][0-9]{1,2})?" value="${value}" ${raw(extra)}><small aria-hidden="true">HTG</small></span></label>`;
const toInput = (minor) => (minor > 0 ? (minor / 100).toFixed(2) : '');

function dueTag(x) {
  if (x.status === 'void') return html`<span class="tag">${t('bill.void')}</span>`;
  if (x.totals.due > 0) return html`<span class="tag low">${t('bill.due')} ${htg(x.totals.due)}</span>`;
  // yon fakti ki poko gen liy pa "Peye": pèsonn poko peye anyen
  if (!x.totals.gross && !x.totals.paid) return html`<span class="tag">${t('bill.empty')}</span>`;
  return html`<span class="tag ok">${icon('check')} ${t('bill.paidFull')}</span>`;
}
const invRow = (x) => html`<li><a class="card row" href="#/billing/i/${x.id}"><span class="grow block">${who(x.patient)}
  <span class="meta block">${x.invoice_no} · ${hhmm(x.created_at)}${x.insurer ? ` · ${x.insurer.name} ${pct(x.coverage_bp)}` : ''}</span></span>${dueTag(x)}${icon('chevron')}</a></li>`;

// ---------- Kès moun nan ----------
function cashCard(s, cash) {
  if (!cash?.can_own) return '';
  const ses = cash.session;
  if (ses) return html`<section class="card panel cash-open"><div class="row-top"><span class="sec-dot on" aria-hidden="true"></span>
      <div class="grow"><b>${t(ses.is_direct ? 'bill.cashDirect' : 'bill.cashOpen', { t: hhmm(ses.opened_at) })}</b>
      <p class="meta">${t('bill.cashCollected')} ${htg(ses.collected)}${ses.expected ? ` · ${t('bill.cashExpected')} ${htg(ses.expected.HTG)}` : ''}</p></div></div>
    ${ses.is_direct ? '' : html`<details><summary>${t('bill.cashClose')}</summary><form class="stack" data-form="bill:close"><input type="hidden" name="session" value="${ses.id}">
      <p class="meta">${t('bill.cashCountHelp')}</p>${money('counted', t('bill.cashCounted'))}
      <label class="field">${t('bill.note')}<input name="note" maxlength="200"></label><button class="btn">${t('bill.cashClose')}</button></form></details>`}</section>`;
  if (cash.mode === 'direct') return html`<p class="card empty calm">${icon('check')} ${t('bill.cashAuto')}</p>`;
  return html`<section class="card panel"><h2 class="h2">${t('bill.cashClosed')}</h2><p class="meta">${t('bill.cashOpenHelp')}</p>
    <form class="stack" data-form="bill:open">${money('opening', t('bill.cashOpening'), toInput(cash.last_counted?.HTG ?? 0), 'pattern="[0-9]*([.,][0-9]{1,2})?"')}
    <button class="btn block">${t('bill.cashOpenBtn')}</button></form></section>`;
}

function board(s, b) {
  const x = b.board;
  if (!x) return html`${err(b)}${skeleton(3)}`;
  const m = x.summary;
  const stat = (v, label, tone = '') => html`<div class="stat ${tone}"><b>${v}</b><span>${label}</span></div>`;
  return html`${err(b)}<section class="bill-hero card"><div class="bill-kpis">
      ${stat(htg(m.collected_today), t('bill.kCollected'), 'good')}${stat(htg(m.unpaid_total), t('bill.kUnpaid'), m.unpaid_total ? 'warn' : '')}
      ${stat(htg(m.insurer_pending), t('bill.kInsurer'))}${stat(m.pending_discounts, t('bill.kDiscounts'), m.pending_discounts ? 'warn' : '')}</div></section>
    ${cashCard(s, x.cash)}
    <div class="segment tabs" role="tablist">${FILTERS.map((f) => html`<button type="button" role="tab" data-bill="filter" data-value="${f}" aria-pressed="${String(b.filter === f)}">${t(`bill.f.${f}`)}</button>`)}</div>
    ${x.invoices.length ? html`<ul class="list">${x.invoices.map(invRow)}</ul>` : html`<p class="card empty calm">${icon('check')} ${t(`bill.empty.${b.filter}`)}</p>`}
    ${canClinic(s, 'invoice.approve') ? html`<a class="btn ghost block" href="#/billing/insurers">${icon('users')} ${t('bill.insurers')}</a>` : ''}`;
}

// ---------- Yon fakti ----------
function totalsTable(x, paper = false) {
  const T = x.totals;
  const rows = [[t('bill.gross'), T.gross], T.discount ? [t('bill.discount'), -T.discount] : null,
    x.insurer && T.insurer ? [`${x.insurer.name} (${pct(x.coverage_bp)})`, -T.insurer] : null,
    [t('bill.patientShare'), T.patient], T.paid ? [t('bill.paid'), -T.paid] : null].filter(Boolean);
  return html`<dl class="bill-totals">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${htg(v)}</dd></div>`)}
    <div class="due ${T.due > 0 ? 'open' : 'settled'}"><dt>${t(paper || T.due > 0 || (!T.gross && !T.paid) ? 'bill.due' : 'bill.paidFull')}</dt><dd>${htg(Math.max(T.due, 0))}</dd></div></dl>`;
}

function invoiceSheet(s, x) {
  const paid = x.payments || [];
  return sheet(s, { title: t('bill.invoice'), no: x.invoice_no, date: x.created_at, note: x.status === 'open' ? '' : t('bill.voided'),
    fields: patientFields(x.patient, x.insurer ? [[t('sheet.insurer'), `${x.insurer.name}${x.member_no ? `, ${x.member_no}` : ''}`]] : []),
    body: html`${x.status === 'open' ? '' : html`<p class="sh-alert"><b>${t('bill.voided')}</b></p>`}<table class="sh-money"><thead><tr><th>${t('sheet.item')}</th><th>${t('bill.qty')}</th><th>${t('bill.amount')}</th></tr></thead>
      <tbody>${x.lines.filter((l) => !l.cancels && !l.cancelled).map((l) => html`<tr><td>${l.label}</td><td>${l.qty}</td><td>${htg(l.amount_htg)}</td></tr>`)}</tbody></table>${totalsTable(x, true)}
      ${paid.length ? html`<section><h2>${t('bill.payments')}</h2><p>${paid.filter((m) => m.kind !== 'invoice_change').map((m) => `${t(`bill.m.${m.method}`)}${m.reference ? ` (${m.reference})` : ''}`).join(', ')}</p></section>` : ''}` });
}
function invoiceView(s, b) {
  const x = b.inv;
  if (!x) return html`${err(b)}${b.none ? html`<p class="card panel meta">${t('bill.noInvoice')}</p>` : skeleton(3)}`;
  const open = x.status === 'open', T = x.totals;
  const edit = open && canClinic(s, 'invoice.edit'), approver = canClinic(s, 'invoice.approve');
  const services = (b.services || []).filter((v) => v.is_active);
  return html`${err(b)}<div class="side-cols flip"><div class="side-col"><section class="card panel invoice ${open ? '' : 'is-void'}">
      <div class="row-top"><div class="grow"><p class="meta">${t('bill.invoice')} ${x.invoice_no}</p><h2 class="h2">${who(x.patient)}</h2>
        <p class="meta">${x.patient.record_no}${x.insurer ? ` · ${x.insurer.name}${x.member_no ? ` (${x.member_no})` : ''}` : ''}</p></div>${dueTag(x)}</div>
      ${x.insurer ? html`<p class="vchips"><span class="tag ${x.insurer_status === 'paid' ? 'ok' : x.insurer_status === 'rejected' ? 'out' : 'low'}">${t(`bill.ins.${x.insurer_status}`)}</span>${x.insurer_note ? html` <span class="meta">${x.insurer_note}</span>` : ''}</p>` : ''}
      ${x.void_reason ? html`<p class="notice">${t('bill.voided')}: ${x.void_reason}</p>` : ''}
      ${totalsTable(x)}
      <div class="actions"><a class="btn ghost" href="#/billing/p/${x.patient.id}">${t('bill.patientAccount')}</a><a class="btn ghost" href="#/queue/v/${x.visit_id}">${t('care.visit')}</a>
        ${x.lines.length ? html`<button type="button" class="btn ghost" data-print>${icon('receipt')} ${t('sheet.printInvoice')}</button>` : ''}</div></section>
    ${open && T.due > 0 && canClinic(s, 'invoice.collect') ? html`<section class="card panel pay-box"><h2 class="h2">${icon('receipt')} ${t('bill.collect')}</h2>
      <form class="stack" data-form="bill:pay"><input type="hidden" name="invoice" value="${x.id}">
        <fieldset class="radios"><legend>${t('bill.method')}</legend><div class="segment pick">${['cash', 'moncash', 'natcash'].map((m, i) => html`<label><input type="radio" name="method" value="${m}" ${raw(i ? '' : 'checked')}><span>${t(`bill.m.${m}`)}</span></label>`)}</div></fieldset>
        ${money('amount', t('bill.amount'), toInput(T.due))}
        <label class="field">${t('bill.reference')}<input name="reference" maxlength="80" autocomplete="off" placeholder="${t('bill.referenceHelp')}"></label>
        <p class="meta">${t('bill.partialHelp')}</p><button class="btn block">${t('bill.collectBtn')}</button></form></section>` : ''}</div><div class="side-main">
    <section class="card panel"><h2 class="h2">${t('bill.lines')}</h2>
      ${x.lines.length ? html`<ul class="plain bill-lines">${x.lines.map((l) => html`<li class="${l.cancels ? 'neg' : l.cancelled ? 'struck' : ''}">
        <span class="grow">${l.qty > 1 ? `${l.qty} × ` : ''}${l.label}${l.cancels ? html`<span class="meta block">${t('bill.cancelled')}: ${l.reason}</span>` : ''}
          ${l.currency !== 'HTG' ? html`<span class="meta block">${formatMoney(l.unit_minor * l.qty, l.currency)}</span>` : ''}</span><b>${htg(l.amount_htg)}</b>
        ${edit && !l.cancels && !l.cancelled ? html`<details class="inline"><summary>${t('bill.cancelShort')}</summary><form class="stack" data-form="bill:cancel"><input type="hidden" name="line" value="${l.id}">
          <label class="field">${t('bill.reason')}<input name="reason" required minlength="3" maxlength="200"></label><button class="btn ghost">${t('bill.cancelLine')}</button></form></details>` : ''}</li>`)}</ul>`
        : html`<p class="meta">${t('bill.noLines')}</p>`}
      ${edit ? html`<details><summary>${icon('plus')} ${t('bill.addLine')}</summary><form class="stack" data-form="bill:line"><input type="hidden" name="invoice" value="${x.id}">
        <label class="field">${t('care.service')}<select name="service">${approver ? html`<option value="">${t('bill.customLine')}</option>` : ''}${services.map((v) => html`<option value="${v.id}">${v.name} · ${formatMoney(v.price_minor, v.currency)}</option>`)}</select></label>
        <label class="field">${t('bill.qty')}<input name="qty" type="number" min="1" max="1000" value="1" required></label>
        ${approver ? html`<label class="field">${t('bill.customLabel')}<input name="label" maxlength="160"></label>
          <label class="field">${t('bill.customPrice')}<span class="unit-in"><input name="price" inputmode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?"><small aria-hidden="true">HTG</small></span></label>
          <p class="meta">${t('bill.customHelp')}</p>` : ''}
        <button class="btn">${t('bill.addLine')}</button></form></details>` : ''}</section>
    ${x.discounts.length || edit ? html`<section class="card panel"><h2 class="h2">${t('bill.discounts')}</h2>
      ${x.discounts.length ? html`<ul class="plain">${x.discounts.map((d) => html`<li><span class="grow">${htg(d.amount_htg)} · ${d.reason}<span class="meta block">${t(`bill.ds.${d.status}`)} · ${d.requested_by || ''}${d.decided_by ? ` → ${d.decided_by}` : ''}</span></span>
        ${d.status === 'pending' && approver && open ? html`<span class="btnrow"><button type="button" class="btn small" data-bill="approve" data-value="${d.id}">${t('bill.approve')}</button><button type="button" class="btn small ghost" data-bill="reject" data-value="${d.id}">${t('bill.reject')}</button></span>` : ''}</li>`)}</ul>` : ''}
      ${edit && T.net > 0 ? html`<details><summary>${t(approver ? 'bill.giveDiscount' : 'bill.askDiscount')}</summary><form class="stack" data-form="bill:discount"><input type="hidden" name="invoice" value="${x.id}">
        ${money('amount', t('bill.amount'))}<label class="field">${t('bill.reason')}<input name="reason" required minlength="3" maxlength="200" placeholder="${t('bill.discountHelp')}"></label>
        <button type="button" class="btn ghost small" data-bill="free" data-value="${T.net}">${t('bill.free')}</button>
        <button class="btn">${t(approver ? 'bill.giveDiscount' : 'bill.askDiscount')}</button></form></details>` : ''}</section>` : ''}
    ${x.payments.length ? html`<section class="card panel"><h2 class="h2">${t('bill.payments')}</h2><ul class="plain">${x.payments.map((m) => html`<li><span class="grow">${t(m.kind === 'invoice_change' ? 'bill.change' : `bill.m.${m.method}`)}${m.reference ? ` · ${m.reference}` : ''}<span class="meta block">${hhmm(m.created_at)} · ${m.by || ''}</span></span><b>${formatMoney(m.amount_minor, m.currency)}</b></li>`)}</ul></section>` : ''}
    ${approver && open && x.insurer && x.coverage_bp ? html`<section class="card panel"><h2 class="h2">${t('bill.insurerShare')} · ${htg(Math.round((T.net * x.coverage_bp) / 10000))}</h2>
      <form class="stack" data-form="bill:insurer"><input type="hidden" name="invoice" value="${x.id}"><label class="field">${t('bill.note')}<input name="note" maxlength="200" value="${x.insurer_note || ''}"></label>
      <div class="btnrow">${['paid', 'pending', 'rejected'].filter((k) => k !== x.insurer_status).map((k) => html`<button class="btn ${k === 'paid' ? '' : 'ghost'}" name="status" value="${k}">${t(`bill.insSet.${k}`)}</button>`)}</div></form></section>` : ''}
    ${approver && open && !x.payments.length ? html`<details class="card panel"><summary>${t('bill.voidInvoice')}</summary><form class="stack" data-form="bill:void"><input type="hidden" name="invoice" value="${x.id}">
      <label class="field">${t('bill.reason')}<input name="reason" required minlength="3" maxlength="200"></label><button class="btn danger">${t('bill.voidInvoice')}</button></form></details>` : ''}</div></div>${invoiceSheet(s, x)}`;
}

// ---------- Kont pasyan ----------
function patientView(s, b) {
  const x = b.patient;
  if (!x) return html`${err(b)}${skeleton(3)}`;
  const ins = (b.setup?.insurers || []).filter((i) => i.is_active);
  return html`${err(b)}${x.balance > 0 ? html`<p class="notice warn" role="status">${icon('alert')} ${t('bill.balanceWarn', { a: htg(x.balance) })}</p>`
      : html`<p class="card empty calm">${icon('check')} ${t('bill.noBalance')}</p>`}
    <div class="side-cols flip"><div class="side-col"><section class="card panel"><h2 class="h2">${t('bill.coverage')}</h2>
      <p class="meta">${x.coverage ? `${x.coverage.name} · ${pct(x.coverage.coverage_bp)}${x.coverage.member_no ? ` · ${x.coverage.member_no}` : ''}` : t('bill.noCoverage')}</p>
      ${canClinic(s, 'invoice.edit') ? html`<details><summary>${t('bill.changeCoverage')}</summary><form class="stack" data-form="bill:coverage">
        <label class="field">${t('bill.insurer')}<select name="insurer"><option value="">${t('bill.noCoverage')}</option>${ins.map((i) => html`<option value="${i.id}" ${raw(x.coverage?.insurer_id === i.id ? 'selected' : '')}>${i.name} · ${pct(i.coverage_bp)}</option>`)}</select></label>
        <label class="field">${t('bill.memberNo')}<input name="member" maxlength="60" value="${x.coverage?.member_no || ''}"></label>
        <p class="meta">${t('bill.coverageHelp')}</p><button class="btn">${t('care.save')}</button></form></details>` : ''}</section></div>
    <section class="side-main"><div class="section-head"><h2>${t('bill.invoices')}</h2></div>
      ${x.invoices.length ? html`<ul class="list">${x.invoices.map(invRow)}</ul>` : html`<p class="card empty">${t('bill.noInvoices')}</p>`}</section></div>`;
}

function insurersView(s, b) {
  const list = b.setup?.insurers;
  if (!list) return html`${err(b)}${skeleton(2)}`;
  return html`${err(b)}<section class="card panel"><h2 class="h2">${t('bill.insurers')}</h2><p class="meta">${t('bill.insurersHelp')}</p>
      ${list.length ? html`<ul class="plain">${list.map((i) => html`<li><span class="grow"><b>${i.name}</b><span class="meta block">${t('bill.covers', { p: pct(i.coverage_bp) })}${i.is_active ? '' : ` · ${t('bill.inactive')}`}</span></span>
        <details class="inline"><summary>${t('clinic.edit')}</summary><form class="stack" data-form="bill:insurer-save"><input type="hidden" name="id" value="${i.id}">
          <label class="field">${t('bill.insurerName')}<input name="name" required minlength="2" maxlength="120" value="${i.name}"></label>
          <label class="field">${t('bill.coveragePct')}<span class="unit-in"><input name="pct" type="number" min="0" max="100" step="0.01" required value="${i.coverage_bp / 100}"><small aria-hidden="true">%</small></span></label>
          <label class="check"><input type="checkbox" name="active" ${raw(i.is_active ? 'checked' : '')}> ${t('bill.active')}</label><button class="btn">${t('care.save')}</button></form></details></li>`)}</ul>` : ''}</section>
    <section class="card panel"><h2 class="h2">${t('bill.newInsurer')}</h2><form class="stack" data-form="bill:insurer-save"><input type="hidden" name="active" value="on">
      <label class="field">${t('bill.insurerName')}<input name="name" required minlength="2" maxlength="120"></label>
      <label class="field">${t('bill.coveragePct')}<span class="unit-in"><input name="pct" type="number" min="0" max="100" step="0.01" required value="80"><small aria-hidden="true">%</small></span></label>
      <button class="btn">${t('bill.addInsurer')}</button></form></section>`;
}

export function billingScreen(s) {
  const b = s.bill || {};
  const [, kind] = location.hash.replace('#/', '').split('/');
  const back = kind === 'i' || kind === 'v' || kind === 'insurers' ? '#/billing' : kind === 'p' ? (b.patient ? '#/billing' : '#/billing') : '#/more';
  const title = { i: 'bill.invoice', v: 'bill.invoice', p: 'bill.patientAccount', insurers: 'bill.insurers' }[kind] || 'bill.title';
  const body = kind === 'i' || kind === 'v' ? invoiceView(s, b) : kind === 'p' ? patientView(s, b) : kind === 'insurers' ? insurersView(s, b) : board(s, b);
  return html`${appbar(s, t(title), s.account?.establishment.name || t('demo.badge'), back)}<div class="content narrow">${body}</div>`;
}

export function createBillingController({ state, getBackend, render, toast, clinicApi }) {
  state.bill = { filter: 'unpaid' };
  const b = () => state.bill;
  const pid = () => state.account?.establishment.id || 'demo';
  const api = () => (state.account ? getBackend().billing : clinicApi().billing);
  const onBilling = () => location.hash.startsWith('#/billing');
  const redraw = () => { if (onBilling()) render(); };
  const fail = (err) => { b().error = err.key || 'error.generic'; redraw(); };
  const bad = (key) => Object.assign(new Error(key), { key });
  const amount = (v) => { const n = parseAmount(String(v || '').replace(/\s/g, '')); if (n === null) throw bad('bill.err.amount'); return n; };
  const op = () => crypto.randomUUID();

  async function loadBoard() { try { b().board = await api().board(pid(), b().filter); redraw(); } catch (err) { fail(err); } }
  async function loadSetup() {
    try {
      b().setup = await api().setup(pid());
      if (!b().services) b().services = (await (state.account ? getBackend().clinic : clinicApi()).setup(pid())).services;
      redraw();
    } catch (err) { fail(err); }
  }
  const showInvoice = (x) => { b().inv = x; b().none = !x; redraw(); };
  return {
    entered() {
      const [, kind, id] = location.hash.replace('#/', '').split('/');
      Object.assign(b(), { error: '' });
      if (kind === 'i') { if (b().inv?.id !== id) b().inv = null; loadSetup(); return api().detail(pid(), id).then(showInvoice, fail); }
      if (kind === 'v') { b().inv = null; b().none = false; loadSetup(); return api().forVisit(pid(), id).then(showInvoice, fail); }
      if (kind === 'p') { if (b().patientId !== id) b().patient = null; b().patientId = id; loadSetup(); return api().patient(pid(), id).then((x) => { b().patient = x; redraw(); }, fail); }
      if (kind === 'insurers') return loadSetup();
      b().board = null; return loadBoard();
    },
    async click(action, value) {
      try {
        if (action === 'filter') { b().filter = value; b().board = null; render(); return loadBoard(); }
        if (action === 'approve' || action === 'reject') { showInvoice(await api().decideDiscount(pid(), value, action === 'approve')); toast(t('bill.saved'), null, 'ok'); }
        if (action === 'free') {
          const f = document.querySelector('[data-form="bill:discount"]');
          if (f) { f.amount.value = toInput(Number(value)); f.reason.focus(); }
        }
      } catch (err) { toast(t(err.key || 'error.generic')); }
    },
    async submit(kind, d) {
      const x = api();
      if (kind === 'pay') {
        const method = d.method || 'cash';
        const r = await x.pay(pid(), op(), d.invoice, [{ method, currency: 'HTG', amount_minor: amount(d.amount), reference: method === 'cash' ? null : (d.reference || '').trim() }]);
        showInvoice(r.invoice);
        toast(r.change ? t('bill.changeGive', { a: htg(r.change) }) : t('bill.paidOk'), null, 'ok');
        return;
      }
      if (kind === 'line') {
        const line = { qty: Number(d.qty) || 1 };
        if (d.service) line.service_id = d.service; else line.label = (d.label || '').trim();
        if (d.price) line.unit_minor = amount(d.price);
        if (!line.service_id && (!line.label || line.unit_minor == null)) throw bad('bill.err.custom');
        showInvoice(await x.addLine(pid(), op(), d.invoice, line));
      } else if (kind === 'cancel') showInvoice(await x.cancelLine(pid(), op(), d.line, d.reason.trim()));
      else if (kind === 'discount') showInvoice(await x.discount(pid(), op(), d.invoice, amount(d.amount), d.reason.trim()));
      else if (kind === 'insurer') showInvoice(await x.setInsurer(pid(), d.invoice, d.status, d.note));
      else if (kind === 'void') showInvoice(await x.voidInvoice(pid(), d.invoice, d.reason.trim()));
      else if (kind === 'coverage') { b().patient = await x.setCoverage(pid(), b().patientId, d.insurer || null, (d.member || '').trim()); redraw(); }
      else if (kind === 'insurer-save') {
        const bp = Math.round(Number(d.pct) * 100);
        if (!(bp >= 0 && bp <= 10000)) throw bad('inv.err.coverage');
        await x.saveInsurer(pid(), { id: d.id || null, name: d.name.trim(), coverage_bp: bp, active: d.active === 'on' });
        await loadSetup();
      } else if (kind === 'open') { await getBackend().sales.openCash(pid(), op(), { HTG: amount(d.opening || '0') }); await loadBoard(); }
      else if (kind === 'close') { await getBackend().sales.closeCash(pid(), op(), d.session, { HTG: amount(d.counted) }, (d.note || '').trim()); await loadBoard(); }
      toast(t('bill.saved'), null, 'ok');
    },
  };
}
