// Kontablite: rezilta, bilan, balans jeneral, jounal, gran liv, ekriti alamen, plan kontab ak kloti. Chif yo soti nan jounal la (0045).
import { html, raw } from '../core/html.js';
import { t, curName } from '../core/i18n.js';
import { formatMoney, parseAmount } from '../core/money.js';
import { can } from '../core/permissions.js';
import { haitiToday } from '../core/inventory.js';
import { addDays } from '../core/finance.js';
import { TEMPLATES, TYPES, trialBalance, incomeStatement, balanceSheet, treasury, toCsv } from '../core/accounting.js';
import { icon } from '../design/icons.js';
import { formatDate, skeleton } from './ui.js';
import { sheet } from './sheet.js';
import { formError } from './stock-controller.js';

export const TABS = ['result', 'balance', 'trial', 'journal', 'books'];
const PAGE = 100;
const G = (m) => formatMoney(m, 'HTG');
const A = (m) => (m < 0 ? `(${G(-m)})` : G(m));            // negatif ant parantèz, jan kontab yo ekri l
const name = (a) => a.name || t(`acc.a.${a.key}`);
const dis = (flag) => raw(flag ? 'disabled' : '');
const byKey = (o) => Object.fromEntries(o.accounts.map((a) => [a.key, a]));
const span = (o) => t('acc.span', { a: formatDate(o.from), b: formatDate(o.to) });
const mayClose = (s) => can(s.account?.role || 'owner', 'establishment.manage');

// ---------- Tablo yo: menm yo menm sou ekran ak sou papye ----------
const rows = (list) => list.map((a) => html`<tr><td><span class="acc-code">${a.code}</span> ${name(a)}</td><td>${A(a.value)}</td></tr>`);
const total = (label, v, cls = '') => html`<tr class="acc-total ${cls}"><td>${label}</td><td>${A(v)}</td></tr>`;
const head = (label) => html`<tr class="acc-head"><th colspan="2" scope="colgroup">${label}</th></tr>`;
const two = (label, body) => html`<table class="acc-table sh-money"><thead><tr><th scope="col">${label}</th><th scope="col">${curName('HTG')}</th></tr></thead><tbody>${body}</tbody></table>`;

function resultTable(o) {
  const r = incomeStatement(o);
  return two(t('acc.tab.result'), html`${head(t('acc.revenue'))}${rows(r.income)}${total(t('acc.revenueTotal'), r.revenue)}
    ${head(t('acc.cost'))}${rows(r.cogs)}${total(t('acc.gross'), r.gross)}
    ${head(t('acc.charges'))}${rows(r.expenses)}${total(t('acc.chargesTotal'), r.spent)}
    ${total(t(r.net < 0 ? 'acc.loss' : 'acc.profit'), r.net, 'final')}`);
}
function balanceTable(o) {
  const b = balanceSheet(o);
  return html`<div class="acc-sides">${two(t('acc.assets'), html`${rows(b.assets)}<tr class="acc-fill" aria-hidden="true"><td colspan="2"></td></tr>${total(t('acc.assetsTotal'), b.totalAssets, 'final')}`)}
    ${two(t('acc.sources'), html`${head(t('acc.equity'))}${rows(b.equity)}<tr><td>${t('acc.yearResult')}</td><td>${A(b.result)}</td></tr>${total(t('acc.equityTotal'), b.totalEquity)}
      ${head(t('acc.liabilities'))}${rows(b.liabilities)}${total(t('acc.liabilitiesTotal'), b.totalLiabilities)}${total(t('acc.sourcesTotal'), b.totalEquity + b.totalLiabilities, 'final')}`)}</div>`;
}
const cashTable = (o) => { const list = treasury(o); return list.length ? html`<table class="acc-table wide sh-money"><thead><tr><th scope="col">${t('acc.treasury')}</th>${['open', 'in', 'out', 'close'].map((k) => html`<th scope="col">${t(`acc.col.${k}`)}</th>`)}</tr></thead>
  <tbody>${list.map((a) => html`<tr><td>${name(a)}</td><td data-k="${t('acc.col.open')}">${A(a.open)}</td><td data-k="${t('acc.col.in')}">${G(a.debit)}</td><td data-k="${t('acc.col.out')}">${G(a.credit)}</td><td data-k="${t('acc.col.close')}"><b>${A(a.close)}</b></td></tr>`)}</tbody></table>` : ''; };
function trialTable(o, link) {
  const b = trialBalance(o), n = (v) => (v ? A(v) : '');
  return html`<table class="acc-table wide sh-money"><thead><tr><th scope="col">${t('acc.account')}</th>${['open', 'debit', 'credit', 'close'].map((k) => html`<th scope="col">${t(`acc.col.${k}`)}</th>`)}</tr></thead>
    <tbody>${b.rows.map((a) => html`<tr><td><span class="acc-code">${a.code}</span> ${link && a.key !== 'retained' ? html`<button class="link" data-fin="ledger" data-value="${a.key}">${name(a)}</button>` : name(a)}</td><td data-k="${t('acc.col.open')}">${n(a.open)}</td><td data-k="${t('acc.col.debit')}">${n(a.debit)}</td><td data-k="${t('acc.col.credit')}">${n(a.credit)}</td><td data-k="${t('acc.col.close')}"><b>${n(a.close)}</b></td></tr>`)}
    <tr class="acc-total final"><td>${t('acc.total')}</td><td data-k="${t('acc.col.open')}">${G(b.openGap)}</td><td data-k="${t('acc.col.debit')}">${G(b.debit)}</td><td data-k="${t('acc.col.credit')}">${G(b.credit)}</td><td data-k="${t('acc.col.close')}">${G(b.closeDebit - b.closeCredit)}</td></tr></tbody></table>`;
}
const srcName = (e) => t(`acc.src.${e.src}`);

const TABLES = { result: resultTable, balance: (o) => html`${balanceTable(o)}${cashTable(o)}`, trial: trialTable };
const printed = (s, o, tab) => sheet(s, { title: t(`acc.tab.${tab}`), fields: [[t('acc.period'), tab === 'balance' ? t('acc.at', { d: formatDate(o.to) }) : span(o)], [t('buy.currency'), curName('HTG')]], body: TABLES[tab](o), signLabel: t('acc.sign') });

const tools = (tab) => html`<div class="acc-tools">${TABLES[tab] ? html`<button type="button" class="btn ghost" data-print>${icon('receipt')} ${t('acc.print')}</button>` : ''}
  <button type="button" class="btn ghost" data-fin="csv" data-value="${tab}">${icon('share')} ${t('acc.csv')}</button></div>`;

function notes(o) {
  const b = balanceSheet(o);
  return html`${o.no_cost ? html`<p class="notice" role="status">${t('acc.noCost', { n: o.no_cost })}</p>` : ''}${o.no_rate ? html`<p class="notice" role="status">${t('acc.noRate', { n: o.no_rate })}</p>` : ''}
    ${o.closing?.drift ? html`<p class="notice danger" role="alert">${t('acc.drift', { d: formatDate(o.closing.to) })}</p>` : ''}${b.gap ? html`<p class="notice danger" role="alert">${t('acc.gap', { v: A(b.gap) })}</p>` : ''}`;
}

// ---------- Jounal ak gran liv ----------
const entry = (s, e, acc, perms) => html`<li class="acc-entry ${e.reversed || e.reverses ? 'voided' : ''}"><div class="acc-entry-head"><span><b>${srcName(e)}</b>${e.ref ? ` #${e.ref}` : ''}${e.memo ? html`<span class="meta block">${e.memo}</span>` : ''}</span><time>${formatDate(e.day)}</time></div>
  <ul>${e.lines.map((l) => html`<li><span class="${l.v < 0 ? 'cr' : ''}">${acc[l.k] ? `${acc[l.k].code} ${name(acc[l.k])}` : l.k}</span><span>${l.v > 0 ? G(l.v) : ''}</span><span>${l.v < 0 ? G(-l.v) : ''}</span></li>`)}</ul>
  ${e.src === 'manual' && !e.reversed && !e.reverses ? (s.fin.acc.reversing === e.sid
    ? html`<form class="formgrid" data-form="fin:reverse" novalidate><input type="hidden" name="id" value="${e.sid}"><label class="field">${t('expense.reason')}<input name="reason" minlength="3" maxlength="150" required autocomplete="off"></label><button class="btn">${t('acc.reverse')}</button><button type="button" class="btn ghost" data-fin="askReverse" data-value="">${t('fin.cancel')}</button></form>`
    : html`<button class="btn ghost small" data-fin="askReverse" data-value="${e.sid}" ${dis(!perms.write)}>${t('acc.reverse')}</button>`) : ''}</li>`;

const options = (o, current = '') => html`<option value="">${t('acc.pick')}</option>${TYPES.map((ty) => html`<optgroup label="${t(`acc.type.${ty}`)}">${o.accounts.filter((a) => a.type === ty && a.key !== 'retained').map((a) => html`<option value="${a.key}" ${raw(a.key === current ? 'selected' : '')}>${a.code} ${name(a)}</option>`)}</optgroup>`)}`;
const dayField = () => html`<label class="field">${t('expense.date')}<input type="date" name="day" value="${haitiToday()}" max="${haitiToday()}" required></label>`;

function entryForms(s, o, perms) {
  const f = s.fin.acc;
  if (!f.form) return html`<div class="acc-tools"><button class="btn" data-fin="entryForm" data-value="simple" ${dis(!perms.write)}>${icon('plus')} ${t('acc.addMove')}</button><button class="btn ghost" data-fin="entryForm" data-value="full" ${dis(!perms.write)}>${t('acc.addFull')}</button></div>`;
  if (f.form === 'simple') return html`<form class="card panel" data-form="fin:move" novalidate><h2 class="h2">${t('acc.addMove')}</h2><p class="meta">${t('acc.moveHelp')}</p><div class="formgrid">
    <label class="field">${t('acc.moveKind')}<select name="template" required><option value="">${t('acc.pick')}</option>${Object.keys(TEMPLATES).map((k) => html`<option value="${k}">${t(`acc.t.${k}`)}</option>`)}</select></label>
    <label class="field">${t('acc.amount')}<input name="amount" inputmode="decimal" autocomplete="off" required></label>${dayField()}
    <label class="field">${t('buy.note')}<input name="memo" maxlength="200" autocomplete="off"></label></div>
    <div class="acc-tools"><button class="btn">${t('sale.save')}</button><button type="button" class="btn ghost" data-fin="entryForm" data-value="">${t('fin.cancel')}</button></div></form>`;
  return html`<form class="card panel" data-form="fin:entry" novalidate><h2 class="h2">${t('acc.addFull')}</h2><p class="meta">${t('acc.fullHelp')}</p>
    <div class="formgrid"><label class="field">${t('acc.memo')}<input name="memo" minlength="3" maxlength="200" value="${f.draft.memo || ''}" required autocomplete="off"></label>${dayField()}<label class="field">${t('acc.ref')}<input name="ref" maxlength="60" value="${f.draft.ref || ''}" autocomplete="off"></label></div>
    <div class="acc-lines">${f.draft.lines.map((l, i) => html`<fieldset><legend class="sr-only">${t('acc.line', { n: i + 1 })}</legend><label class="field">${t('acc.account')}<select name="a${i}">${options(o, l.a)}</select></label>
      <label class="field">${t('acc.col.debit')}<input name="d${i}" inputmode="decimal" value="${l.d || ''}" autocomplete="off"></label><label class="field">${t('acc.col.credit')}<input name="c${i}" inputmode="decimal" value="${l.c || ''}" autocomplete="off"></label></fieldset>`)}</div>
    <div class="acc-tools"><button type="button" class="btn ghost" data-fin="addLine">${icon('plus')} ${t('acc.addLine')}</button><button class="btn">${t('sale.save')}</button><button type="button" class="btn ghost" data-fin="entryForm" data-value="">${t('fin.cancel')}</button></div></form>`;
}

function journal(s, o, perms) {
  const f = s.fin.acc, j = f.journal, acc = byKey(o), a = acc[f.account];
  return html`${entryForms(s, o, perms)}
    <section class="card panel"><div class="section-head"><h2 class="h2">${a ? t('acc.ledgerOf', { a: `${a.code} ${name(a)}` }) : t('acc.tab.journal')}</h2>${a ? html`<button class="link" data-fin="ledger" data-value="">${t('acc.allEntries')}</button>` : ''}</div>
      <label class="field acc-filter">${t('acc.filter')}<select data-fin-account>${options(o, f.account || '')}</select></label>
      ${a ? html`<p class="meta">${t('acc.ledgerLine', { o: A(a.open), d: G(a.debit), c: G(a.credit), e: A(a.open + a.debit - a.credit) })}</p>` : ''}
      ${!j ? skeleton(3) : j.rows.length ? html`<p class="meta">${t('acc.count', { n: j.total })}</p><p class="acc-cols" aria-hidden="true"><span>${t('acc.account')}</span><span>${t('acc.col.debit')}</span><span>${t('acc.col.credit')}</span></p><ul class="acc-journal">${j.rows.map((e) => entry(s, e, acc, perms))}</ul>
        ${j.rows.length < j.total ? html`<button class="btn ghost block" data-fin="moreEntries">${t('acc.more')}</button>` : ''}` : html`<p class="meta">${t('acc.none')}</p>`}</section>${tools('journal')}`;
}

// ---------- Plan kontab, ane fiskal, kloti ----------
function books(s, o, perms) {
  const f = s.fin.acc, c = o.closing, close = mayClose(s), monthEnd = addDays(`${haitiToday().slice(0, 8)}01`, -1);
  const form = (a) => html`<form class="formgrid acc-edit" data-form="fin:account" novalidate>${a ? html`<input type="hidden" name="key" value="${a.key}">` : ''}<label class="field">${t('acc.code')}<input name="code" inputmode="numeric" maxlength="8" value="${a?.code || ''}" required autocomplete="off"></label>
    <label class="field">${t('acc.name')}<input name="name" maxlength="80" value="${a ? name(a) : ''}" required autocomplete="off"></label>${a ? '' : html`<label class="field">${t('acc.type')}<select name="type">${TYPES.map((x) => html`<option value="${x}">${t(`acc.type.${x}`)}</option>`)}</select></label>`}
    <button class="btn">${t('sale.save')}</button><button type="button" class="btn ghost" data-fin="editAccount" data-value="">${t('fin.cancel')}</button></form>`;
  return html`<section class="card panel"><h2 class="h2">${t('acc.closing')}</h2><p class="meta">${t('acc.closingHelp')}</p>
      ${c ? html`<p><b>${t('acc.closedTo', { d: formatDate(c.to) })}</b></p>` : ''}
      ${!close ? html`<p class="meta">${t('acc.ownerOnly')}</p>` : html`<form class="formgrid" data-form="fin:close" novalidate><label class="field">${t('acc.closeTo')}<input type="date" name="to" value="${c && c.to >= monthEnd ? '' : monthEnd}" max="${addDays(haitiToday(), -1)}" required></label><button class="btn" ${dis(!perms.write)}>${t('acc.close')}</button></form>
      ${c ? html`<form class="formgrid" data-form="fin:reopen" novalidate><input type="hidden" name="id" value="${c.id}"><label class="field">${t('acc.reopenWhy')}<input name="reason" minlength="3" maxlength="300" required autocomplete="off"></label><button class="btn ghost" ${dis(!perms.write)}>${t('acc.reopen')}</button></form>` : ''}`}</section>
    <section class="card panel"><h2 class="h2">${t('acc.year')}</h2><form class="formgrid" data-form="fin:year" novalidate><label class="field">${t('acc.yearStart')}<select name="month">${Array.from({ length: 12 }, (_, i) => html`<option value="${i + 1}" ${raw(o.fy_month === i + 1 ? 'selected' : '')}>${t(`acc.m.${i + 1}`)}</option>`)}</select></label><button class="btn ghost" ${dis(!perms.write)}>${t('sale.save')}</button></form></section>
    <section class="card panel"><div class="section-head"><h2 class="h2">${t('acc.chart')}</h2><button class="btn ghost small" data-fin="editAccount" data-value="new" ${dis(!perms.write)}>${icon('plus')} ${t('acc.addAccount')}</button></div><p class="meta">${t('acc.chartHelp')}</p>
      ${f.editing === 'new' ? form(null) : ''}${TYPES.map((ty) => html`<h3 class="h3">${t(`acc.type.${ty}`)}</h3><ul class="acc-chart">${o.accounts.filter((a) => a.type === ty).map((a) => html`<li>${f.editing === a.key ? form(a) : html`<span class="acc-code">${a.code}</span><span class="grow">${name(a)}</span><button class="link" data-fin="editAccount" data-value="${a.key}" aria-label="${t('acc.edit')}: ${name(a)}" ${dis(!perms.write)}>${t('acc.edit')}</button>`}</li>`)}</ul>`)}</section>`;
}

export const tabBar = (s) => { const now = s.sub[0] || ''; return html`<nav class="acc-tabs" aria-label="${t('fin.title')}">${[['', 'fin.summary'], ['expenses', 'fin.expensesLink'], ...TABS.map((k) => [k, `acc.tab.${k}`])].map(([k, label]) => html`<a href="#/fin${k ? `/${k}` : ''}" ${raw(k === now ? 'aria-current="page"' : '')}>${t(label)}</a>`)}</nav>`; };

export function accBody(s, perms) {
  const tab = s.sub[0], f = s.fin.acc, o = f.over;
  if (f.error) return html`<section class="card panel"><p class="notice danger" role="alert">${t(f.error)}</p><button class="btn" data-fin="reload">${t('auth.retry')}</button></section>`;
  if (!o) return skeleton(4);
  if (tab === 'journal') return html`${notes(o)}${journal(s, o, perms)}`;
  if (tab === 'books') return html`${notes(o)}${books(s, o, perms)}`;
  return html`${notes(o)}<section class="card panel acc-paper"><p class="meta">${tab === 'balance' ? t('acc.at', { d: formatDate(o.to) }) : span(o)}</p>${tab === 'trial' ? trialTable(o, true) : TABLES[tab](o)}</section>${tools(tab)}${printed(s, o, tab)}`;
}

// ---------- Aksyon ----------
export const freshAcc = () => ({ over: null, journal: null, account: null, form: '', draft: { lines: [{}, {}] }, reversing: null, editing: null, error: '' });
const readDraft = (d) => { const lines = []; for (let i = 0; `a${i}` in d; i++) lines.push({ a: d[`a${i}`], d: d[`d${i}`], c: d[`c${i}`] }); return { memo: d.memo, ref: d.ref, lines }; };
const money = (v) => { if (!String(v || '').trim()) return 0; const n = parseAmount(v); if (n === null || n < 0) throw formError('inv.err.invalid_amount'); return n; };

/** ctx: { state, repo(), pid(), operation(key), done(key), range(), render, show() } */
export function createAcc({ state, repo, pid, operation, done, range, render, show }) {
  const f = () => state.fin.acc;
  let request = 0;
  const wantsJournal = () => state.sub[0] === 'journal';
  async function load() {
    const mine = ++request, { from, to } = range(), a = f();
    try {
      const [over, journal] = await Promise.all([repo().overview(pid(), from, to), wantsJournal() ? repo().journal(pid(), from, to, a.account, 0, PAGE) : null]);
      if (mine === request) Object.assign(a, { over, journal, error: '' });
    } catch (err) { if (mine === request) a.error = err.key || 'error.generic'; }
    if (mine === request) show();
  }
  const save = async (key, fn) => { await fn(operation(key)); done(key); Object.assign(f(), { form: '', draft: freshAcc().draft, reversing: null, editing: null }); document.querySelector('#main form[data-dirty]')?.removeAttribute('data-dirty'); await load(); };
  const forms = {
    move: (d) => {
      const [dr, cr] = TEMPLATES[d.template] || (() => { throw formError('inv.err.invalid_entry'); })(), v = money(d.amount);
      if (!v) throw formError('inv.err.invalid_amount');
      return save('acc', (op) => repo().addEntry(pid(), op, { day: d.day, memo: d.memo?.trim().length > 2 ? d.memo.trim() : t(`acc.t.${d.template}`), ref: null, lines: [{ account: dr, amount: v }, { account: cr, amount: -v }] }));
    },
    entry: (d) => {
      const x = readDraft(d); f().draft = x;
      const lines = x.lines.map((l) => ({ account: l.a, amount: money(l.d) - money(l.c) })).filter((l) => l.account || l.amount);
      if (lines.length < 2 || lines.some((l) => !l.account || !l.amount)) throw formError('inv.err.invalid_entry');
      if (lines.reduce((n, l) => n + l.amount, 0)) throw formError('inv.err.entry_unbalanced');
      return save('acc', (op) => repo().addEntry(pid(), op, { day: d.day, memo: d.memo, ref: d.ref || null, lines }));
    },
    reverse: (d) => save(`rev:${d.id}`, (op) => repo().reverseEntry(pid(), op, d.id, d.reason)),
    account: (d) => save('account', () => repo().saveAccount(pid(), { key: d.key || null, code: d.code?.trim(), name: d.name, type: d.type || null })),
    year: (d) => save('year', () => repo().saveYear(pid(), Number(d.month))),
    close: (d) => save('close', (op) => repo().close(pid(), op, d.to)),
    reopen: (d) => save('reopen', () => repo().reopen(pid(), d.id, d.reason)),
  };
  const set = (x) => { Object.assign(f(), x); render(); };
  function csvRows(tab, o, j) {
    const acc = byKey(o), n = (v) => v / 100, line = (a) => [a.code, name(a), n(a.value)];
    if (tab === 'journal') return [['expense.date', 'acc.kind', 'acc.ref', 'acc.memo', 'acc.code', 'acc.account', 'acc.col.debit', 'acc.col.credit'].map((k) => t(k)),
      ...j.rows.flatMap((e) => e.lines.map((l) => [e.day, srcName(e), e.ref || '', e.memo || '', acc[l.k]?.code || '', acc[l.k] ? name(acc[l.k]) : l.k, l.v > 0 ? n(l.v) : 0, l.v < 0 ? n(-l.v) : 0]))];
    if (tab === 'trial') return [[t('acc.code'), t('acc.account'), ...['open', 'debit', 'credit', 'close'].map((k) => t(`acc.col.${k}`))], ...trialBalance(o).rows.map((a) => [a.code, name(a), n(a.open), n(a.debit), n(a.credit), n(a.close)])];
    if (tab === 'result') { const r = incomeStatement(o); return [[t('acc.code'), t('acc.account'), curName('HTG')], ...r.income.map(line), ['', t('acc.revenueTotal'), n(r.revenue)], ...r.cogs.map(line), ['', t('acc.gross'), n(r.gross)], ...r.expenses.map(line), ['', t('acc.chargesTotal'), n(r.spent)], ['', t(r.net < 0 ? 'acc.loss' : 'acc.profit'), n(r.net)]]; }
    const b = balanceSheet(o); return [[t('acc.code'), t('acc.account'), curName('HTG')], ...b.assets.map(line), ['', t('acc.assetsTotal'), n(b.totalAssets)], ...b.equity.map(line), ['', t('acc.yearResult'), n(b.result)], ...b.liabilities.map(line), ['', t('acc.sourcesTotal'), n(b.totalEquity + b.totalLiabilities)]];
  }
  return {
    load, forms,
    reset() { request++; },
    actions: {
      ledger: (v) => { Object.assign(f(), { account: v || null, journal: null }); if (wantsJournal()) { render(); load(); } else location.hash = '#/fin/journal'; },
      entryForm: (v) => set({ form: v, draft: freshAcc().draft }),
      addLine: () => { const d = readDraft(Object.fromEntries(new FormData(document.querySelector('[data-form="fin:entry"]')))); d.lines.push({}); set({ draft: d }); },
      askReverse: (v) => set({ reversing: v || null }),
      editAccount: (v) => set({ editing: v || null }),
      moreEntries: async () => { const a = f(), { from, to } = range(); try { const j = await repo().journal(pid(), from, to, a.account, a.journal.rows.length, PAGE); a.journal = { total: j.total, rows: [...a.journal.rows, ...j.rows] }; } catch (err) { a.error = err.key || 'error.generic'; } render(); },
      csv: async (tab) => {
        const o = f().over, j = tab === 'journal' ? await repo().journal(pid(), o.from, o.to, f().account, 0, 5000) : null;
        const url = URL.createObjectURL(new Blob([toCsv(csvRows(tab, o, j))], { type: 'text/csv;charset=utf-8' }));
        Object.assign(document.createElement('a'), { href: url, download: `${tab}-${o.from}-${o.to}.csv` }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      },
    },
  };
}
