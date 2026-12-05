// BN Scan Facture: foto → tèks (OCR sou telefòn) → bouyon resepsyon. Stòk la pa janm chanje isit la:
// itilizatè a revize epi konfime nan paj resepsyon an (menm dwa ak resepsyon machandiz).
import { t } from '../core/i18n.js';
import { parseInvoice, matchProduct, matchSupplier, pickLevel } from '../core/invoice-parse.js';
import { recognize } from '../core/ocr.js';
import { blankLine } from './buy-controller.js';

export const MAX_BYTES = 15 * 1024 * 1024;
export const MAX_LINES = 200;
const fresh = () => ({ phase: 'idle', progress: 0, status: '', text: '', confidence: null, result: null, error: '', fileName: '' });

/** Bouyon resepsyon an, nan fòma buy-controller (kòb an inite majè, tèks). Fonksyon pi: fasil pou teste. */
export function buildDraft(parsed, { products, suppliers, op }) {
  const supplier = matchSupplier(parsed.supplier_hint || '', suppliers);
  const lines = parsed.items.slice(0, MAX_LINES).map((it) => {
    const { auto, candidates } = matchProduct(it.name, products);
    const l = blankLine();
    l.product_id = auto?.id || '';
    l.level = auto ? pickLevel(auto, it.level) : 'base';
    l.quantity = it.quantity !== null && it.quantity !== undefined ? String(it.quantity) : '';
    l.cost = it.unit_cost !== null && it.unit_cost !== undefined ? String(it.unit_cost) : '';
    l.lot = it.lot || '';
    l.expiry = it.expiry || '';
    l.scan = { name: it.name, check: it.check || !auto, matched: Boolean(auto), guesses: candidates.map((c) => c.product.id), warnings: it.warnings || [] };
    return l;
  });
  return { op, supplier_id: supplier?.id || '', po_id: '', currency: parsed.currency || 'HTG', invoice_no: parsed.invoice_no || '', note: t('scan.note'), lines: lines.length ? lines : [blankLine()], scanned: true };
}

export function createScanController({ state, buy, stock, render }) {
  let request = 0;
  state.scan = fresh();
  const account = () => state.account;
  // Plan "none" pa gen eskanè; mòd demo ouvè.
  const allowed = () => !account() || (account().entitlement.features?.scan ?? 'none') !== 'none';
  const onScan = () => !state.auth && !state.admin && location.hash.startsWith('#/buy/scan');
  const set = (patch) => { Object.assign(state.scan, patch); if (onScan()) render(); };

  function analyse(text) {
    const parsed = parseInvoice(text);
    set({ phase: 'done', text, result: parsed, error: '' });
  }
  async function file(f) {
    if (!f) return;
    if (!allowed()) { set({ phase: 'error', error: 'scan.err.plan' }); return; }
    if (!/^image\//.test(f.type)) { set({ phase: 'error', error: 'scan.err.type' }); return; }
    if (f.size > MAX_BYTES) { set({ phase: 'error', error: 'scan.err.size' }); return; }
    const mine = ++request;
    set({ phase: 'working', progress: 0, status: 'load', error: '', result: null, text: '', fileName: f.name || '' });
    try {
      const { text, confidence } = await recognize(f, (m) => {
        if (mine !== request) return;
        state.scan.status = m.status || state.scan.status;
        state.scan.progress = Math.max(state.scan.progress, Math.round((m.progress || 0) * 100));
        if (onScan()) { const bar = document.querySelector('#main [data-scanbar]'); if (bar) { bar.value = state.scan.progress; document.querySelector('#main [data-scanpct]').textContent = `${state.scan.progress}%`; } }
      });
      if (mine !== request) return;
      state.scan.confidence = confidence;
      analyse(text);
    } catch (err) {
      if (mine !== request) return;
      set({ phase: 'error', error: err?.message === 'OCR_LOAD' ? 'scan.err.load' : 'scan.err.ocr' });
    }
  }
  const actions = {
    reset: () => { request++; state.scan = fresh(); render(); },
    reanalyse: () => {
      const box = document.querySelector('#main [data-scantext]');
      analyse(box ? box.value : state.scan.text);
    },
    paste: () => set({ phase: 'done', text: state.scan.text || '', result: null, error: '' }),
    review: () => {
      const s = state.scan, box = document.querySelector('#main [data-scantext]');
      const parsed = box ? parseInvoice(box.value) : s.result;
      if (!parsed?.items.length) { set({ error: 'scan.err.empty' }); return; }
      const products = (state.inv.data?.products || []);
      const suppliers = buy_suppliers();
      state.buy.rcDraft = buildDraft(parsed, { products, suppliers, op: crypto.randomUUID() });
      state.scan = fresh();
      location.hash = '#/buy/receive';
    },
  };
  const buy_suppliers = () => state.buy.data?.suppliers || [];
  return {
    file, allowed,
    click: (name) => actions[name]?.(),
    change(el) { if (el?.matches?.('[data-scanfile]')) { const f = el.files?.[0]; el.value = ''; file(f); } },
    entered() { if (state.scan.phase === 'working') return; },
    reset() { request++; state.scan = fresh(); },
  };
}
