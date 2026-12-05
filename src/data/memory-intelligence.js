// Istwa vant nan memwa: demo ak apèsi SÈLMAN. Li imite demand_history (0010).
// Nan demo, nou ajoute yon istwa SENTETIK (75 jou) pou ekran an gen sa pou montre. Li pa janm itilize ak vrè kont.
import { BackendError } from './backend.js';
import { haitiToday } from '../core/inventory.js';

const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 864e5);
const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 864e5).toISOString().slice(0, 10);

// Jenera deterministik: menm pwodwi → menm kantite chak fwa.
function lcg(seed) { let x = seed >>> 0 || 1; return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296; }

export function createMemoryIntelligence(sales, inventory) {
  return {
    history: async (_, days) => {
      if (!Number.isInteger(days) || days < 14 || days > 365) throw new BackendError('inv.err.invalid_range');
      const today = haitiToday();
      const { products } = await inventory.snapshot(0);
      const byDay = new Map();
      const add = (id, ago, qty) => { const m = byDay.get(id) || new Map(); m.set(ago, (m.get(ago) || 0) + qty); byDay.set(id, m); };
      const span = Math.min(days, 75);
      products.forEach((p, i) => {
        const stock = p.lots.reduce((n, l) => n + l.on_hand, 0);
        const kind = i % 5;
        const perDay = [stock / 4, stock / 25, 0, stock / 12, stock / 300][kind];
        if (perDay <= 0) return;
        const rnd = lcg(i + 7);
        for (let ago = 1; ago < span; ago++) if (rnd() < Math.min(0.95, 0.35 + perDay / 6)) add(p.id, ago, Math.max(1, Math.round(perDay * (0.6 + rnd() * 0.8))));
      });
      const facts = await sales.demandFacts();
      let first = addDays(today, -(Math.min(days, 75) - 1));
      for (const s of facts) {
        if (s.void) continue;
        for (const l of s.lines) add(l.product_id, dayNumber(today) - dayNumber(s.day), l.base);
      }
      return {
        today, days, first_sale_day: first,
        products: [...byDay.entries()].map(([id, m]) => ({ id, daily: [...m.entries()].sort((a, b) => a[0] - b[0]), returned: 0 })),
        incoming: [],
      };
    },
  };
}
