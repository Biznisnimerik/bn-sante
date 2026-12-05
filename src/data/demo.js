// DONE DEMONSTRASYON. Pri, lot ak dat yo envante pou montre entèfas la.
import { haitiToday } from '../core/inventory.js';

export function demoInventory(today = haitiToday()) {
  const day = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const P = (n, name, category, base_unit, price, qty, min, expiresIn, extra = {}) => ({
    id: `p${n}`, name, generic_name: null, brand: null, category, base_unit, currency: 'HTG', min_stock: min, description: null, storage_info: null,
    is_regulated: false, tracks_expiry: true, status: 'active', updated_at: `demo-${n}`,
    units: [{ level: 'base', factor: 1, price_minor: price, barcode: `DEMO00000${n}` }],
    lots: [{ id: `l${n}`, lot_number: `DM-P${n}`, expiry: day(expiresIn), on_hand: qty,
      cost: { cost_minor: Math.round(price * qty * 0.7), quantity: qty || 1, currency: 'HTG' } }],
    ...extra,
  });
  const strips = (price, blisterPrice, boxPrice) => [{ level: 'base', factor: 1, price_minor: price, barcode: 'DEMO000001' },
    { level: 'blister', factor: 10, price_minor: blisterPrice, barcode: null }, { level: 'box', factor: 100, price_minor: boxPrice, barcode: 'DEMO100001' }];
  return [
    P(1, 'Paracetamol 500 mg', 'pain', 'tablèt', 1000, 80, 200, 400, { units: strips(1000, 9000, 80000), generic_name: 'Paracetamol' }),
    P(2, 'Ibuprofen 400 mg', 'pain', 'tablèt', 1500, 640, 150, 250),
    P(3, 'Amoxicillin 500 mg', 'antibiotic', 'gelil', 2500, 120, 250, 55),
    P(4, 'Vitamin C 1000 mg', 'vitamin', 'tablèt', 1800, 410, 100, 520),
    P(5, 'Multivitamin', 'vitamin', 'tablèt', 1200, 170, 80, 25),
    P(6, 'Sèl reyidratasyon (SRO)', 'digestive', 'sachè', 3500, 230, 50, 330),
    P(7, 'Antiasid siwo 200 ml', 'digestive', 'flakon', 39500, 0, 6, 190),
    P(8, 'Gaz esteril', 'care', 'pake', 12500, 5, 12, 80),
    P(9, 'Alkòl 70 % 250 ml', 'care', 'flakon', 17500, 36, 10, -6),
  ];
}
