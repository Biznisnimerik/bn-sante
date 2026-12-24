// Transfòme yon tablo (CSV/Excel) an pwodwi. Pa gen anyen ki devine: sa ki pa klè bay yon erè sou liy lan.
import { parseAmount, CURRENCIES } from './money.js';
import { CATEGORIES } from './inventory.js';

export const MAX_IMPORT = 500;
const plain = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// [chan, tit kreyòl (sèvi pou modèl la), lòt tit nou aksepte]
const COLUMNS = [
  ['name', 'non', 'nom', 'name', 'pwodwi', 'produit', 'product'],
  ['generic_name', 'non jenerik', 'nom generique', 'generic name', 'dci'],
  ['brand', 'mak', 'marque', 'brand'],
  ['category', 'kategori', 'categorie', 'category'],
  ['base_unit', 'inite', 'unite', 'unit'],
  ['currency', 'deviz', 'devise', 'currency'],
  ['price', 'pri inite', 'prix unite', 'unit price'],
  ['barcode', 'kod ba', 'code barres', 'code barre', 'barcode'],
  ['blister_factor', 'inite pa plaket', 'unites par plaquette', 'units per blister'],
  ['blister_price', 'pri plaket', 'prix plaquette', 'blister price'],
  ['blister_barcode', 'kod plaket', 'code plaquette', 'blister barcode'],
  ['box_factor', 'inite pa bwat', 'unites par boite', 'units per box'],
  ['box_price', 'pri bwat', 'prix boite', 'box price'],
  ['box_barcode', 'kod bwat', 'code boite', 'box barcode'],
  ['min_stock', 'stock minimom', 'stock minimum', 'min stock'],
  ['regulated', 'reglemante', 'reglemente', 'regulated'],
  ['quantity', 'kantite', 'quantite', 'quantity'],
  ['lot_number', 'lot', 'numero de lot', 'lot number', 'nimewo lot'],
  ['expiry', 'ekspirasyon', 'expiration', 'expiry'],
  ['cost', 'pri acha total', 'cout total', 'total cost'],
  ['storage_info', 'konsevasyon', 'conservation', 'storage'],
  ['no_expiry', 'san ekspirasyon', 'sans expiration', 'no expiry'],
];
export const TEMPLATE_HEADERS = COLUMNS.map((c) => c[1]);
const FIELD = new Map(COLUMNS.flatMap(([key, ...names]) => names.map((n) => [n, key])));
const CATEGORY_NAMES = {
  pain: ['doule', 'douleur', 'pain'], antibiotic: ['antibyotik', 'antibiotique', 'antibiotic'], vitamin: ['vitamin', 'vitamine', 'vitamins', 'vitamines'],
  digestive: ['dijesyon', 'digestion', 'digestif', 'digestive'], care: ['swen', 'soins', 'care'], cosmetic: ['kosmetik', 'bote', 'cosmetique', 'cosmetiques', 'cosmetic', 'cosmetics', 'beaute', 'beauty'],
  hygiene: ['ijyen', 'hygiene', 'toilette'], baby: ['tibebe', 'bebe', 'baby'], food: ['manje', 'manje ak bwason', 'bwason', 'alimentation', 'aliments et boissons', 'boissons', 'food', 'food and drinks', 'drinks'], equipment: ['aparey', 'aparey ak materyel', 'materyel', 'appareils et materiel', 'appareils', 'materiel', 'equipment', 'devices'], reagent: ['reyaktif', 'reactif', 'reactifs', 'reagent', 'reagents'], other: ['lot', 'autre', 'other', ''],
};
const CATEGORY = new Map(CATEGORIES.flatMap((c) => CATEGORY_NAMES[c].map((n) => [n, c])));
const YES = ['wi', 'oui', 'yes', '1'], NO = ['', 'non', 'no', '0'];

const pad = (n) => String(n).padStart(2, '0');
function isoIfReal(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}
/** 2027-03-31, 31/03/2027, 03/2027 (dènye jou mwa a), oswa nimewo dat Excel. */
export function parseExpiry(text) {
  let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text))) return isoIfReal(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text))) return isoIfReal(+m[3], +m[2], +m[1]);
  if ((m = /^(\d{1,2})\/(\d{4})$/.exec(text))) {
    const month = +m[1];
    return month >= 1 && month <= 12 ? `${m[2]}-${pad(month)}-${pad(new Date(Date.UTC(+m[2], month, 0)).getUTCDate())}` : null;
  }
  if (/^\d{5}(\.0+)?$/.test(text)) {
    const iso = new Date(Date.UTC(1899, 11, 30) + Math.trunc(+text) * 864e5).toISOString().slice(0, 10);
    return iso >= '2000-01-01' && iso <= '2100-12-31' ? iso : null;
  }
  return null;
}
const whole = (text, min, max) => (/^\d{1,9}(\.0+)?$/.test(text) && +text >= min && +text <= max ? Math.trunc(+text) : null);
const money = (text) => {
  // Excel kenbe nimewo tankou 12.5000000001: nou aksepte sèlman si se vrèman 2 desimal
  const near = /^\d+\.\d{6,}$/.test(text) && Math.abs(Number(text) * 100 - Math.round(Number(text) * 100)) < 1e-6;
  return parseAmount(near ? Number(text).toFixed(2) : text);
};

export function mapImport(table, { today, existingNames = [], existingBarcodes = [], canCost = false, canMove = true, canRegulate = true } = {}) {
  const rows = table.map((r) => r.map((c) => String(c ?? '').trim()));
  const headerAt = rows.findIndex((r) => r.some(Boolean));
  if (headerAt < 0) return { fatal: 'import.emptyFile', rows: [], ignored: [] };
  const header = rows[headerAt].map((h) => FIELD.get(plain(h)));
  const ignored = rows[headerAt].filter((h, i) => h && !header[i]);
  const known = header.filter(Boolean);
  if (new Set(known).size !== known.length) return { fatal: 'import.duplicateColumn', rows: [], ignored };
  if (!known.includes('name') || !known.includes('base_unit')) return { fatal: 'import.missingColumns', rows: [], ignored };
  const data = rows.map((cells, i) => ({ cells, line: i + 1 })).slice(headerAt + 1).filter((r) => r.cells.some(Boolean));
  if (!data.length) return { fatal: 'import.emptyFile', rows: [], ignored };
  if (data.length > MAX_IMPORT) return { fatal: 'import.tooMany', rows: [], ignored };

  const names = new Set(existingNames.map((n) => n.toLowerCase()));
  const codes = new Set(existingBarcodes.filter(Boolean));
  const out = data.map(({ cells, line }) => {
    const v = {};
    header.forEach((key, i) => { if (key) v[key] = cells[i] ?? ''; });
    const errors = [];
    const fail = (key) => { errors.push(key); return null; };
    const amount = (key) => (v[key] ? money(v[key]) ?? fail('import.e.price') : null);
    if (v.name.length < 2 || v.name.length > 160) fail('import.e.name');
    else if (names.has(v.name.toLowerCase())) fail('import.e.duplicateName');
    else names.add(v.name.toLowerCase());
    if (!v.base_unit || v.base_unit.length > 30) fail('import.e.unit');
    const category = CATEGORY.get(plain(v.category || '')) ?? fail('import.e.category');
    const currency = (v.currency || 'HTG').toUpperCase();
    if (!Object.hasOwn(CURRENCIES, currency)) fail('import.e.currency');
    const flag = plain(v.regulated || '');
    if (!YES.includes(flag) && !NO.includes(flag)) fail('import.e.regulated');
    const regulated = YES.includes(flag);
    if (regulated && !canRegulate) fail('inv.err.regulated');
    const minStock = v.min_stock ? whole(v.min_stock, 0, 1e9) ?? fail('import.e.quantity') : 0;
    const barcode = (key) => {
      const code = v[key];
      if (!code) return null;
      if (!/^[A-Za-z0-9._-]{3,64}$/.test(code) || /^\d(\.\d+)?e\+?\d+$/i.test(code)) return fail('import.e.barcode');
      if (codes.has(code)) return fail('inv.err.barcode_taken');
      codes.add(code);
      return code;
    };
    const units = [{ level: 'base', factor: 1, price_minor: amount('price'), barcode: barcode('barcode') }];
    for (const level of ['blister', 'box']) {
      if (!v[`${level}_factor`]) {
        if (v[`${level}_price`] || v[`${level}_barcode`]) fail('import.e.factor');
        continue;
      }
      units.push({ level, factor: whole(v[`${level}_factor`], 2, 100000) ?? fail('import.e.factor'),
        price_minor: amount(`${level}_price`), barcode: barcode(`${level}_barcode`) });
    }
    const noExpiryFlag = plain(v.no_expiry || '');
    if (!YES.includes(noExpiryFlag) && !NO.includes(noExpiryFlag)) fail('import.e.regulated');
    const noExpiry = YES.includes(noExpiryFlag);
    if (noExpiry && (v.lot_number || v.expiry)) fail('import.e.noExpiryLot');
    let entry = null;
    if (v.quantity && v.quantity !== '0') {
      if (!canMove) fail('error.denied');
      const quantity = whole(v.quantity, 1, 1e6) ?? fail('import.e.quantity');
      const expiry = v.expiry ? parseExpiry(v.expiry) ?? fail('import.e.expiry') : null;
      if (!noExpiry && (!v.lot_number || !v.expiry)) fail('inv.err.lot_required');
      if (expiry && expiry < today) fail('inv.err.already_expired');
      const cost = amount('cost');
      if (cost !== null && !canCost) fail('inv.err.costs_forbidden');
      entry = { level: 'base', quantity, lot_number: v.lot_number || null, expiry, ...(cost !== null ? { cost_minor: cost, cost_currency: currency } : {}) };
    } else if (v.lot_number || v.expiry || v.cost) fail('import.e.quantity');
    const product = { name: v.name, generic_name: v.generic_name || null, brand: v.brand || null, category, base_unit: v.base_unit,
      currency, min_stock: minStock, is_regulated: regulated, tracks_expiry: !noExpiry,
      storage_info: v.storage_info || null, description: null, units };
    return { line, name: v.name, errors: [...new Set(errors)], data: { product, entry } };
  });
  return { fatal: null, rows: out, ignored };
}
