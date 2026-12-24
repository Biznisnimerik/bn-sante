// Stock nan memwa: pou mòd demonstrasyon ak apèsi a SÈLMAN. Anyen pa sove.
// Li imite règ migrasyon 0006 la; vrè sekirite a se sou sèvè a.
import { BackendError } from './backend.js';
import { haitiToday, OUT_REASONS } from '../core/inventory.js';

const fail = (code) => { throw new BackendError(`inv.err.${code}`); };
const copy = (v) => JSON.parse(JSON.stringify(v));
let serial = 0;
const id = (prefix) => `${prefix}-${++serial}`;

export function createMemoryInventory({ products = [], today = () => haitiToday() } = {}) {
  const items = copy(products);
  const moves = [];
  const ops = new Map();
  let count = null;
  const conflicts = (line) => moves.some((m) => m.lot_id === line.lot_id && m.id > line.mark && (m.kind === 'adjust' || m.kind === 'count' || m.reason === 'loss'));
  const product = (pid) => items.find((p) => p.id === pid) || fail('not_found');
  const lotById = (lid) => {
    for (const p of items) { const lot = p.lots.find((l) => l.id === lid); if (lot) return { p, lot }; }
    return fail('not_found');
  };
  const once = (op, request, work) => {
    const key = JSON.stringify(request), prior = ops.get(op);
    if (prior) return prior.key === key ? prior.result : fail('operation_conflict');
    const result = work();
    ops.set(op, { key, result });
    return result;
  };
  const move = (p, lot, kind, delta, level, factor, extra = {}) => {
    if (lot.on_hand + delta < 0) fail('stock_insufficient');
    lot.on_hand += delta;
    moves.unshift({ id: ++serial, product_id: p.id, lot_id: lot.id, lot_number: lot.lot_number, kind, delta, unit_level: level, unit_factor: factor,
      reason: null, note: null, supplier_name: null, actor_email: null, created_at: new Date().toISOString(), ...extra });
  };
  function writeProduct(x) {
    const old = x.id ? product(x.id) : null;
    if (old && old.updated_at !== x.updated_at) fail('stale');
    if (old && moves.some((m) => m.product_id === old.id) && (old.base_unit !== x.base_unit || old.tracks_expiry !== x.tracks_expiry)) fail('unit_locked');
    if (!x.name || x.name.trim().length < 2 || !x.base_unit) fail('invalid');
    if (x.units.filter((u) => u.level === 'base' && u.factor === 1).length !== 1 || x.units.some((u) => u.level !== 'base' && !(u.factor > 1))) fail('invalid_units');
    const codes = x.units.map((u) => u.barcode).filter(Boolean);
    if (new Set(codes).size !== codes.length || items.some((p) => p.id !== x.id && p.units.some((u) => codes.includes(u.barcode)))) fail('barcode_taken');
    const next = { description: null, storage_info: null, generic_name: null, brand: null, ...copy(x), id: old?.id || id('prd'),
      status: x.status || 'active', updated_at: `${new Date().toISOString()}#${++serial}`, lots: old?.lots || [] };
    next.units.sort((a, b) => a.factor - b.factor);
    if (old) items[items.indexOf(old)] = next; else items.push(next);
    return next.id;
  }
  function writeIn(x) {
    const p = product(x.product_id);
    if (p.status !== 'active') fail('archived');
    const unit = p.units.find((u) => u.level === x.level) || fail('invalid_units');
    if (!Number.isInteger(x.quantity) || x.quantity < 1 || x.quantity > 1e6) fail('invalid_quantity');
    let num = x.lot_number?.trim() || null, expiry = x.expiry || null;
    if (p.tracks_expiry) {
      if (!num || !expiry) fail('lot_required');
      if (expiry < today()) fail('already_expired');
    } else expiry = null;
    let lot = p.lots.find((l) => l.lot_number === num);
    if (lot && lot.expiry !== expiry) fail('lot_expiry_mismatch');
    const hasCost = x.cost_minor !== undefined && x.cost_minor !== null;
    if (hasCost && lot?.cost && lot.cost.currency !== x.cost_currency) fail('cost_currency_mismatch');
    if (!lot) { lot = { id: id('lot'), lot_number: num, expiry, on_hand: 0, cost: null }; p.lots.push(lot); }
    const quantity = x.quantity * unit.factor;
    if (hasCost) lot.cost = { cost_minor: (lot.cost?.cost_minor || 0) + x.cost_minor, quantity: (lot.cost?.quantity || 0) + quantity, currency: x.cost_currency };
    move(p, lot, 'in', quantity, unit.level, unit.factor, { note: x.note || null, supplier_name: x.supplier || null });
  }
  return {
    // pou memory-sales.js sèlman: li dwe wè menm stock la ak menm jounal mouvman an
    internal: { items, moves, move, today, once },
    snapshot: async () => copy({ today: today(),
      count: count && { ...count, lines: count.lines.map(({ mark, ...l }) => ({ ...l, conflict: l.counted !== l.expected && conflicts({ ...l, mark }) })) },
      products: [...items].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ ...p, lots: [...p.lots].sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999')) })) }),
    saveProduct: async (_, x) => {
      if (items.some((p) => p.id !== x.id && p.status === 'active' && (x.status || 'active') === 'active'
        && p.name.trim().toLowerCase() === x.name.trim().toLowerCase())) fail('duplicate_name');
      return writeProduct(x);
    },
    stockIn: async (_, op, entry) => once(op, ['in', entry], () => { writeIn(entry); return {}; }),
    stockOut: async (_, op, x) => once(op, ['out', x], () => {
      const { p, lot } = lotById(x.lot);
      const unit = p.units.find((u) => u.level === x.level) || fail('invalid_units');
      if (!Number.isInteger(x.quantity) || x.quantity < 1) fail('invalid_quantity');
      if (!OUT_REASONS.includes(x.reason)) fail('reason_required');
      if (['loss', 'other'].includes(x.reason) && !x.note?.trim()) fail('note_required');
      move(p, lot, 'out', -x.quantity * unit.factor, unit.level, unit.factor, { reason: x.reason, note: x.note || null });
      return {};
    }),
    stockAdjust: async (_, op, x) => once(op, ['adjust', x], () => {
      const { p, lot } = lotById(x.lot);
      if (lot.on_hand !== x.expected) fail('stale');
      if (!Number.isInteger(x.next) || x.next < 0 || x.next === x.expected) fail('invalid_quantity');
      if (!x.note?.trim()) fail('note_required');
      move(p, lot, 'adjust', x.next - x.expected, 'base', 1, { note: x.note });
      return {};
    }),
    importProducts: async (_, op, rows) => once(op, ['import', rows], () => {
      const backup = copy(items), moveCount = moves.length;
      let entries = 0, i = 0;
      try {
        for (const row of rows) {
          i++;
          if (items.some((p) => p.status === 'active' && p.name.toLowerCase() === row.product.name.toLowerCase())) fail('duplicate_name');
          const pid = writeProduct(row.product);
          if (row.entry) { entries++; writeIn({ ...row.entry, product_id: pid }); }
        }
      } catch (err) {
        items.splice(0, items.length, ...backup); moves.splice(0, moves.length - moveCount);
        throw Object.assign(new BackendError('inv.err.row'), { row: i, inner: err.key });
      }
      return { products: rows.length, entries };
    }),
    countStart: async () => { count ||= { id: id('count'), created_at: new Date().toISOString(), mine: true, lines: [] }; return count.id; },
    countSet: async (_, session, lotId, counted) => {
      if (count?.id !== session) fail('count_closed');
      const { lot } = lotById(lotId);
      // menm kantite voye ankò: nou kenbe premye foto a
      if (counted !== null && count.lines.some((l) => l.lot_id === lotId && l.counted === counted)) return;
      count.lines = count.lines.filter((l) => l.lot_id !== lotId);
      if (counted !== null) count.lines.push({ lot_id: lotId, counted, expected: lot.on_hand, mark: moves.find((m) => m.lot_id === lotId)?.id || 0 });
    },
    countClose: async (_, session, approve) => {
      if (count?.id !== session) fail('count_closed');
      let changed = 0;
      if (approve) {
        const plan = count.lines.filter((l) => l.counted !== l.expected).map((l) => ({ ...lotById(l.lot_id), diff: l.counted - l.expected }));
        if (count.lines.some((l) => l.counted !== l.expected && conflicts(l))) fail('count_conflict');
        if (plan.some((x) => x.lot.on_hand + x.diff < 0)) fail('stock_insufficient');
        for (const x of plan) { move(x.p, x.lot, 'count', x.diff, 'base', 1); changed++; }
      }
      count = null;
      return changed;
    },
    history: async (_, pid, before) => copy(moves.filter((m) => m.product_id === pid && (!before || m.id < before)).slice(0, 30)),
  };
}
