// BN Scan Facture: tèks OCR → bouyon liy resepsyon. Fonksyon pi.
// Pa gen anyen ki valide otomatikman: se itilizatè a ki revize epi konfime nan fòm resepsyon an.
const strip = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => strip(s).toLowerCase();

const SKIP = /\b(sous[\s-]?total|total|t\.?v\.?a|t\.?p\.?s|taxe|net\s*a\s*payer|a\s*payer|montant|remise|escompte|acompte|solde|page|tel|fax|adresse|facture|invoice|client|vendeur|livraison|merci|signature|date|bon\s*de|designation|description|article|quantite|qte|prix|p\.?u\.?|banque|compte|reglement|echeance|nif|cin|rcs)\b/i;
const UNIT_WORDS = { bte: 'box', btes: 'box', boite: 'box', boites: 'box', box: 'box', carton: 'box', cartons: 'box', bt: 'box',
  plaq: 'blister', plaquette: 'blister', plaquettes: 'blister', blister: 'blister', fl: 'base', flacon: 'base', flacons: 'base', tube: 'base', tubes: 'base',
  amp: 'base', sachet: 'base', sachets: 'base', u: 'base', pce: 'base', pces: 'base', pcs: 'base', unite: 'base', unites: 'base' };
const DOSE_UNITS = /^(mg|g|ml|mcg|ug|ui|iu|l|cl|%|cp|comp|cps|gel|gelules?|amp|tab|tabs|sach|dose|doses)$/i;
const CURRENCY_TOKEN = /^(g|gd|gdes|htg|usd|us\$|\$|rd\$|dop|gourdes?)$/i;

/** "1,500.00" "1.500,00" "1 500" "12,5" "1500" → nonb, oswa null. */
export function parseNumber(token) {
  let s = String(token).trim().replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    const dec = Math.max(dot, comma) === dot ? '.' : ',';
    s = s.split(dec === '.' ? ',' : '.').join('');
    s = s.replace(dec, '.');
  } else if (dot >= 0 || comma >= 0) {
    const sep = dot >= 0 ? '.' : ',';
    const parts = s.split(sep);
    if (parts.length > 2) s = parts.join('');                          // 1.234.567
    else if (parts[1].length === 3 && parts[0].length <= 3 && parts[0] !== '0') s = parts.join('');   // 1,500 → 1500
    else s = `${parts[0]}.${parts[1]}`;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Dat ekspirasyon: mm/aaaa, mm/aa, jj/mm/aaaa. Retounen YYYY-MM-DD (dènye jou mwa a pou mm/aaaa), oswa null. */
export function parseExpiry(text) {
  const m = String(text).match(/(?:^|[^\d])(?:(\d{1,2})[\/\-.])?(\d{1,2})[\/\-.](\d{4}|\d{2})(?!\d)/);
  if (!m) return null;
  let [, d, mo, y] = m; mo = Number(mo); y = Number(y.length === 2 ? `20${y}` : y);
  if (mo < 1 || mo > 12 || y < 2000 || y > 2100) return null;
  const day = d ? Number(d) : lastDay(y, mo);
  if (day < 1 || day > lastDay(y, mo)) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
const EXP_RE = /(?:exp(?:ir\w*)?|p[ée]remp\w*|p[ée]rim\w*|ex[pd])\s*[:.\-]?\s*((?:\d{1,2}[\/\-.])?\d{1,2}[\/\-.]\d{2,4})/i;
const LOT_RE = /\b(?:lot|batch|lt|n[°o]\s*lot)\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-\/]{2,19})\b/i;

function takeLotExpiry(line) {
  let rest = line, lot = null, expiry = null;
  const e = rest.match(EXP_RE);
  if (e) { expiry = parseExpiry(e[1]); rest = rest.replace(e[0], ' '); }
  const l = rest.match(LOT_RE);
  if (l && /\d/.test(l[1])) { lot = l[1].toUpperCase(); rest = rest.replace(l[0], ' '); }
  if (!expiry && lot !== null) {                                   // dat san mo "EXP" sou liy ki gen lot
    const bare = rest.match(/(?:\d{1,2}[\/\-.])?\d{1,2}[\/\-.]\d{4}|\d{1,2}[\/\-.]\d{2}(?!\d)/);
    if (bare && parseExpiry(bare[0])) { expiry = parseExpiry(bare[0]); rest = rest.replace(bare[0], ' '); }
  }
  return { rest: rest.replace(/\s+/g, ' ').trim(), lot, expiry };
}

const near = (a, b) => Math.abs(a - b) <= Math.max(0.51, Math.abs(b) * 0.01);
function pickColumns(nums) {
  const n = nums.length;
  if (n >= 3) {
    for (let i = n - 3; i >= Math.max(0, n - 4); i--) {            // ou menm 4 nonb: chèche (kantite, pri, total)
      const [q, u, tot] = nums.slice(i, i + 3);
      if (Number.isInteger(q) && q > 0 && near(q * u, tot)) return { quantity: q, unit: u, total: tot, ok: true };
    }
    const [q, u, tot] = nums.slice(-3);
    if (Number.isInteger(u) && u > 0 && near(u * q, tot)) return { quantity: u, unit: q, total: tot, ok: true };   // pri anvan kantite
    return { quantity: q, unit: u, total: tot, ok: false };
  }
  if (n === 2) return { quantity: nums[0], unit: nums[1], total: null, ok: false };
  return { quantity: nums[0], unit: null, total: null, ok: false };
}

/** Jwenn yon liy pwodwi nan yon liy OCR. Retounen null si se pa yon liy pwodwi. */
export function parseItemLine(line) {
  const { rest, lot, expiry } = takeLotExpiry(line);
  const tokens = rest.split(' ').filter(Boolean);
  const raws = [];
  let end = tokens.length;
  while (end > 0) {
    const tk = tokens[end - 1];
    if (CURRENCY_TOKEN.test(tk)) { end--; continue; }
    const stripped = tk.replace(/(?:htg|usd|\$|g)$/i, '');
    if (/^\d[\d.,]*$/.test(stripped) && parseNumber(stripped) !== null && !(end < tokens.length && DOSE_UNITS.test(tokens[end]))) { raws.unshift(stripped); end--; continue; }
    break;
  }
  let nameTokens = tokens.slice(0, end), unit = null;
  const lastWord = nameTokens.length ? norm(nameTokens[nameTokens.length - 1]).replace(/[^a-z]/g, '') : '';
  if (UNIT_WORDS[lastWord]) { unit = UNIT_WORDS[lastWord]; nameTokens = nameTokens.slice(0, -1); }
  const name = nameTokens.join(' ').replace(/^[\s\-–•*.\d]{1,4}(?=[A-Za-zÀ-ÿ])/, '').replace(/[|_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const letters = (name.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  if (letters < 3) return lot || expiry ? { name: '', lot, expiry, quantity: null, unit_cost: null, total: null, level: null, ok: false, continuation: true } : null;
  if (!raws.length && !lot && !expiry) return null;
  // "2 750,00" ka se yon sèl nonb (milye ak espas) oswa de kolòn: nou eseye toude, epi nou kenbe sa ki kalkile.
  let cols = { quantity: null, unit: null, total: null, ok: false };
  if (raws.length) {
    cols = pickColumns(raws.map(parseNumber));
    for (let k = raws.length - 2; k >= 0 && !cols.ok; k--) {   // yon sèl pè "2 750,00" → 2750,00
      if (/^\d{1,3}$/.test(raws[k]) && /^\d{3}([.,]\d{1,2})?$/.test(raws[k + 1])) {
        const alt = pickColumns([...raws.slice(0, k), raws[k] + raws[k + 1], ...raws.slice(k + 2)].map(parseNumber));
        if (alt.ok) cols = alt;
      }
    }
  }
  return { name, lot, expiry, quantity: cols.quantity, unit_cost: cols.unit, total: cols.total, level: unit, ok: cols.ok, continuation: false };
}

/** Tèks konplè → { items, invoice_no, currency, supplier_hint, warnings }. */
export function parseInvoice(text, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = { items: [], invoice_no: null, currency: 'HTG', supplier_hint: lines.slice(0, 4).join(' '), warnings: [] };
  const all = lines.join('\n');
  if (/\b(usd|us\s?\$)|\$/i.test(all)) out.currency = 'USD'; else if (/\b(dop|rd\$|pesos?)\b/i.test(all)) out.currency = 'DOP';
  for (const l of lines) {
    const m = l.match(/\b(?:facture|invoice|fact\.?|bon\s+de\s+livraison|b\.?l\.?)\s*(?:n[°o]?\.?|#|no\.?)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/]{2,})/i);
    if (m && /\d/.test(m[1])) { out.invoice_no = m[1].toUpperCase(); break; }
  }
  let prev = null;
  for (const l of lines) {
    const hasLot = LOT_RE.test(l) || EXP_RE.test(l);
    if (SKIP.test(l) && !hasLot) continue;
    const item = parseItemLine(l);
    if (!item) continue;
    if (item.continuation) {
      if (prev) { prev.lot ||= item.lot; prev.expiry ||= item.expiry; }
      continue;
    }
    out.items.push(item); prev = item;
  }
  for (const it of out.items) {
    it.warnings = [];
    if (!it.ok) it.warnings.push('columns');
    if (it.quantity !== null && (!Number.isInteger(it.quantity) || it.quantity < 1)) it.warnings.push('quantity');
    if (it.unit_cost === null) it.warnings.push('cost');
    if (it.expiry && it.expiry < today) it.warnings.push('expired');
    it.check = it.warnings.length > 0;
  }
  if (!out.items.length) out.warnings.push('no_items');
  return out;
}

// ---------- Matche ak katalòg la ----------
const STOP = new Set(['de', 'du', 'la', 'le', 'les', 'des', 'et', 'pour', 'bte', 'btes', 'boite', 'boites', 'box', 'u', 'pce', 'pces', 'fl', 'x', 'cp', 'comp', 'tab', 'tabs']);
export function tokensOf(name) {
  const s = norm(name).replace(/(\d)\s+(mg|g|ml|mcg|ui|iu|%)\b/g, '$1$2').replace(/[^a-z0-9%]+/g, ' ').trim();
  return s.split(' ').filter((t) => t && !STOP.has(t));
}
export function similarity(a, b) {
  const A = new Set(tokensOf(a)), B = new Set(tokensOf(b));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const t of A) {
    if (B.has(t)) hit++;
    else if (t.length >= 5 && [...B].some((u) => u.length >= 5 && (u.startsWith(t.slice(0, 5)) || t.startsWith(u.slice(0, 5))))) hit += 0.7;
  }
  let score = (2 * hit) / (A.size + B.size);
  const dose = (S) => [...S].filter((t) => /\d/.test(t));
  const da = dose(A), db = dose(B);
  if (da.length && db.length && !da.some((x) => db.includes(x))) score *= 0.5;   // dòz diferan = pa menm pwodwi
  return score;
}
/** Top 3 pwodwi; `auto` mete sèlman si pwodwi a klè (pi wo ak yon bon mamjin). Itilizatè a toujou ka chanje. */
export function matchProduct(name, products) {
  const ranked = products.filter((p) => p.status === 'active').map((p) => ({ product: p, score: similarity(name, `${p.name} ${p.generic || ''}`.trim()) }))
    .filter((r) => r.score > 0.3).sort((a, b) => b.score - a.score).slice(0, 3);
  const [first, second] = ranked;
  const auto = first && first.score >= 0.75 && (!second || first.score - second.score >= 0.15) ? first.product : null;
  return { auto, candidates: ranked };
}
// Non founisè a dwe parèt nan tèt fakti a: nou konte ki pati nan non li ki nan tèks la (pa fiziyon ak lòt mo).
export function matchSupplier(hint, suppliers) {
  const H = new Set(tokensOf(hint));
  const ranked = suppliers.filter((s) => s.status === 'active').map((s) => {
    const T = tokensOf(s.name);
    const cover = T.length ? T.filter((x) => H.has(x)).length / T.length : 0;
    return { s, score: Math.max(cover, similarity(hint, s.name)) };
  }).filter((r) => r.score >= 0.99 || (r.score >= 0.6 && tokensOf(r.s.name).length > 1)).sort((a, b) => b.score - a.score);
  if (ranked.length > 1 && ranked[0].score - ranked[1].score < 0.01) return null;   // ambigu: itilizatè a chwazi
  return ranked[0]?.s || null;
}
// Mete nivo inite a: sèlman si pwodwi a genyen nivo sa a, sinon inite baz.
export const pickLevel = (product, level) => (level && product.units.some((u) => u.level === level) ? level : 'base');
