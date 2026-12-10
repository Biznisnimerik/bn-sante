// Plan BN Santé: menm lojik ak BN Kapital. Sèvè a (0012_sante_foundation.sql) rekalkile tout montan yo;
// fichye sa a sèvi sèlman pou montre pri yo epi prepare demann admin lan.
export const CYCLES = Object.freeze(['month', 'quarter', 'half', 'year']);
export const CYCLE_MONTHS = Object.freeze({ month: 1, quarter: 3, half: 6, year: 12 });
export const TIERS = Object.freeze(['free', 'basic', 'pro', 'plus', 'custom']);

// Kalite etablisman. "ready" = parèt nan kreyasyon kont lan. V1: famasi ak klinik sèlman; lòt yo kache jiskaske yo fini.
export const KINDS = Object.freeze([
  { code: 'pharmacy', ready: true }, { code: 'clinic', ready: true }, { code: 'health_center', ready: false },
  { code: 'hospital', ready: false }, { code: 'dispensary', ready: false }, { code: 'laboratory', ready: false },
]);

// Menm fòmil ak private.plan_amount: 3 mwa -5 %, 6 mwa -10 %, 12 mwa = peye 10.
export function planAmount(month, cycle) {
  const m = Number(month);
  if (!Number.isFinite(m) || m <= 0) return null;
  if (cycle === 'month') return m;
  if (cycle === 'quarter') return Math.round(m * 3 * 0.95);
  if (cycle === 'half') return Math.round(m * 6 * 0.9);
  if (cycle === 'year') return m * 10;
  return null;
}
export const monthPrice = (plan) => {
  const v = Number(plan?.prices?.HTG?.month);
  return Number.isFinite(v) && v > 0 ? v : null;
};
// "clinic-basic" → "basic": tradiksyon yo baze sou nivo a, pa sou kòd la.
export const tierOf = (code) => String(code || '').replace(/^[a-z_]+-(?=(free|basic|pro|plus|custom)$)/, '');

export const plansFor = (list, kind) => TIERS.map((tier) => list.find((p) => p.kind === kind && p.tier === tier && p.is_active !== false)).filter(Boolean);

// Valè enstalasyon an (menm ak 0012). Sèvi lè pa gen koneksyon oswa nan demonstrasyon.
const P = (code, kind, tier, name, month, max, features) => ({ code, kind, tier, name, prices: month ? { HTG: { month } } : {}, max_members: max, features, is_active: true });
export const DEFAULT_PLANS = Object.freeze([
  P('free', 'pharmacy', 'free', 'Free', null, 3, { offline: false, forecast: false, scan: 'none', multi_branch: false }),
  P('basic', 'pharmacy', 'basic', 'Basic', 50000, 5, { offline: true, forecast: false, scan: 'limited', multi_branch: false }),
  P('pro', 'pharmacy', 'pro', 'Pro', 75000, 10, { offline: true, forecast: true, scan: 'limited', multi_branch: false }),
  P('plus', 'pharmacy', 'plus', 'Plus', 100000, 20, { offline: true, forecast: true, scan: 'extended', multi_branch: true }),
  P('custom', 'pharmacy', 'custom', 'Antrepriz', null, null, {}),
  P('clinic-free', 'clinic', 'free', 'Free', null, 5, { offline: false, multi_branch: false }),
  P('clinic-basic', 'clinic', 'basic', 'Basic', 100000, 10, { offline: true, multi_branch: false }),
  P('clinic-pro', 'clinic', 'pro', 'Pro', 200000, 25, { offline: true, multi_branch: false }),
  P('clinic-plus', 'clinic', 'plus', 'Plus', 350000, 50, { offline: true, multi_branch: true }),
  P('clinic-custom', 'clinic', 'custom', 'Antrepriz', null, null, {}),
  P('laboratory-free', 'laboratory', 'free', 'Free', null, 3, { offline: false, multi_branch: false }),
  P('laboratory-basic', 'laboratory', 'basic', 'Basic', 75000, 6, { offline: true, multi_branch: false }),
  P('laboratory-pro', 'laboratory', 'pro', 'Pro', 150000, 12, { offline: true, multi_branch: false }),
  P('laboratory-plus', 'laboratory', 'plus', 'Plus', 250000, 25, { offline: true, multi_branch: true }),
  P('laboratory-custom', 'laboratory', 'custom', 'Antrepriz', null, null, {}),
]);
