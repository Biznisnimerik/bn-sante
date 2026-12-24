// Eta finansye yo, kalkile sou balans kont yo (public.acc_overview). Montan: + debi, - kredi, an santim HTG.
export const CASH = ['cash', 'moncash', 'natcash', 'bank'];
const PL = ['income', 'expense'];
export const TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];
// Operasyon app la pa ka konnen pou kont li: [debi, kredi]
export const TEMPLATES = { start_cash: ['cash', 'capital'], start_bank: ['bank', 'capital'], deposit: ['bank', 'cash'], withdraw: ['cash', 'bank'],
  mobile_out: ['cash', 'moncash'], owner_out: ['owner', 'cash'], loan: ['bank', 'loan'], loan_pay: ['loan', 'bank'], interest: ['interest', 'bank'],
  equipment: ['equipment', 'bank'], amortization: ['amortization', 'depreciation'], tax_pay: ['tax_sales', 'cash'], other_income: ['cash', 'other_income'], till_expense: ['cash', 'cash_diff'] };

const sum = (list, f) => list.reduce((n, a) => n + f(a), 0);

/** Balans jeneral: rezilta ane fiskal ki pase yo antre nan kont "retained", tankou apre yon kloti anyèl. */
export function trialBalance(o) {
  const past = sum(o.accounts.filter((a) => PL.includes(a.type)), (a) => a.fy_open);
  const rows = o.accounts.map((a) => {
    const open = PL.includes(a.type) ? a.open - a.fy_open : a.key === 'retained' ? a.open + past : a.open;
    return { ...a, open, close: open + a.debit - a.credit };
  }).filter((a) => a.open || a.debit || a.credit);
  return { rows, debit: sum(rows, (a) => a.debit), credit: sum(rows, (a) => a.credit), openGap: sum(rows, (a) => a.open), closeDebit: sum(rows, (a) => Math.max(0, a.close)), closeCredit: sum(rows, (a) => Math.max(0, -a.close)) };
}

/** Kont rezilta peryòd la. */
export function incomeStatement(o) {
  const lines = (type, keep = () => true) => o.accounts.filter((a) => a.type === type && keep(a)).map((a) => ({ ...a, value: type === 'income' ? a.credit - a.debit : a.debit - a.credit })).filter((a) => a.value);
  const income = lines('income'), cogs = lines('expense', (a) => a.key === 'cogs'), expenses = lines('expense', (a) => a.key !== 'cogs');
  const revenue = sum(income, (a) => a.value), cost = sum(cogs, (a) => a.value), spent = sum(expenses, (a) => a.value);
  return { income, cogs, expenses, revenue, cost, gross: revenue - cost, spent, net: revenue - cost - spent };
}

/** Bilan nan dat "to". result = rezilta ane fiskal la jiska dat sa a. */
export function balanceSheet(o) {
  const close = (a) => a.open + a.debit - a.credit, pl = o.accounts.filter((a) => PL.includes(a.type)), past = sum(pl, (a) => a.fy_to);
  const side = (type, sign) => o.accounts.filter((a) => a.type === type).map((a) => ({ ...a, value: sign * (close(a) + (a.key === 'retained' ? past : 0)) })).filter((a) => a.value);
  const assets = side('asset', 1), liabilities = side('liability', -1), equity = side('equity', -1), result = -(sum(pl, close) - past);
  const tot = (l) => sum(l, (a) => a.value);
  return { assets, liabilities, equity, result, totalAssets: tot(assets), totalLiabilities: tot(liabilities), totalEquity: tot(equity) + result,
    gap: tot(assets) - tot(liabilities) - tot(equity) - result };
}

export const treasury = (o) => CASH.map((k) => o.accounts.find((a) => a.key === k)).filter((a) => a && (a.open || a.debit || a.credit)).map((a) => ({ ...a, close: a.open + a.debit - a.credit }));

/** CSV pou Excel. Yon tèks ki kòmanse ak = + - @ pa dwe tounen yon fòmil. */
export function toCsv(rows) {
  const cell = (v) => (typeof v === 'number' ? String(v) : `"${String(v ?? '').replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`);
  return `\uFEFF${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
}
