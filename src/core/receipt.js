// Resi a an tèks lajè fiks: menm sous la pou enprimant tèmik (58/80 mm), PDF ak WhatsApp.
import { formatMoney } from './money.js';

export const PAPER = Object.freeze({ 58: { cols: 32 }, 80: { cols: 48 } });

const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
function wrap(text, cols) {
  const out = [];
  let line = '';
  for (let word of clean(text).split(/\s+/)) {
    while (word.length > cols) { if (line) { out.push(line); line = ''; } out.push(word.slice(0, cols)); word = word.slice(cols); }
    if (line && line.length + word.length + 1 > cols) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out;
}
const center = (text, cols) => wrap(text, cols).map((l) => ' '.repeat(Math.floor((cols - l.length) / 2)) + l);
// Tit adwat, valè agoch; si yo pa antre sou yon liy, nou mete valè a sou pwochen liy lan
function pair(left, right, cols) {
  const l = clean(left);
  if (l.length + right.length + 1 <= cols) return [l + ' '.repeat(cols - l.length - right.length) + right];
  return [...wrap(l, cols), right.padStart(cols)];
}

/** `sale` = repons sale_detail. `t` = fonksyon tradiksyon. Tout montan an HTG. */
export function receiptLines(sale, t, paper = 80, when = (iso) => new Date(iso).toLocaleString('fr-HT', { timeZone: 'America/Port-au-Prince' })) {
  const cols = PAPER[paper].cols;
  const money = (v) => formatMoney(v, 'HTG').replace('−', '-');
  const rule = '-'.repeat(cols);
  const out = [...center(sale.establishment.name, cols)];
  for (const x of [sale.establishment.address, sale.establishment.city, sale.establishment.phone]) if (x) out.push(...center(x, cols));
  if (sale.tax_number) out.push(...center(`NIF: ${sale.tax_number}`, cols));
  out.push(rule, ...pair(t('receipt.no', { n: sale.receipt_no }), '', cols).map((l) => l.trimEnd()), ...wrap(when(sale.created_at), cols),
    ...wrap(`${t('receipt.cashier')}: ${sale.cashier}`, cols));
  if (sale.customer_name) out.push(...wrap(`${t('receipt.customer')}: ${sale.customer_name}`, cols));
  if (sale.void) out.push(rule, ...center(`*** ${t('receipt.voided')} ***`, cols));
  out.push(rule);
  for (const l of sale.lines) {
    const unit = l.level === 'base' ? l.base_unit : t(`inv.level.${l.level}`);
    out.push(...wrap(l.name, cols), ...pair(`  ${l.quantity} ${unit} x ${money(l.unit_price_minor)}`, money(l.gross_minor), cols));
  }
  out.push(rule);
  if (sale.discount_minor || (sale.tax_rate_bp !== null && !sale.tax_included)) out.push(...pair(t('receipt.subtotal'), money(sale.subtotal_minor), cols));
  if (sale.discount_minor) out.push(...pair(`${t('receipt.discount')} (${sale.discount_bp / 100}%)`, `-${money(sale.discount_minor)}`, cols));
  const taxLabel = sale.tax_rate_bp !== null && sale.tax_rate_bp !== undefined ? `TCA ${sale.tax_rate_bp / 100}%` : null;
  if (taxLabel && !sale.tax_included) out.push(...pair(taxLabel, money(sale.tax_minor), cols));
  out.push(...pair(t('sell.total'), money(sale.total_minor), cols));
  if (taxLabel && sale.tax_included) out.push(...pair(`${t('receipt.ofWhich')} ${taxLabel}`, money(sale.tax_minor), cols));
  out.push(rule);
  for (const p of sale.payments) {
    const amount = formatMoney(p.amount_minor, p.currency);
    out.push(...pair(t(`pay.${p.method}`), amount, cols));
    if (p.reference) out.push(...wrap(`  Ref: ${p.reference}`, cols));
  }
  if (sale.credit_minor) out.push(...pair(t('pay.credit'), money(sale.credit_minor), cols));
  if (sale.change_minor) out.push(...pair(t('pay.change'), money(sale.change_minor), cols));
  for (const r of sale.returns || []) out.push(rule, ...pair(t('receipt.refund'), money(r.refund_minor), cols));
  out.push(rule);
  if (sale.footer) out.push(...center(sale.footer, cols));
  out.push(...center(t('receipt.thanks'), cols), ...center('BN Santé - Biznis Nimerik', cols));
  return out;
}

// PDF senp (Courier, WinAnsi) pou ka pataje resi a san okenn bibliyotèk.
export function receiptPdf(lines, paper = 80) {
  const width = (paper * 72) / 25.4, margin = 8;
  const size = (width - margin * 2) / (PAPER[paper].cols * 0.6);
  const leading = size * 1.35;
  const height = Math.ceil(margin * 2 + leading * lines.length);
  const safe = (s) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[−–—]/g, '-').replace(/[  ]/g, ' ')
    .replace(/[^\x20-\x7e\xa1-\xff]/g, '?').replace(/[\\()]/g, '\\$&');
  const content = `BT /F1 ${size.toFixed(2)} Tf ${leading.toFixed(2)} TL ${margin} ${(height - margin - size).toFixed(2)} Td\n${lines.map((l) => `(${safe(l)}) Tj T*`).join('\n')}\nET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width.toFixed(2)} ${height}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Chak karaktè se yon oktè (Latin-1), kidonk pozisyon xref yo kòrèk
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0) & 255);
}
