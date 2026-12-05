// Tout done yo "escape" otomatikman: yon non pwodwi pa ka enjekte kòd nan paj la.
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Safe(String(s));
const render = (v) => {
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  if (v === null || v === undefined || v === false) return '';
  return String(v).replace(/[&<>"']/g, (c) => MAP[c]);
};
export const html = (parts, ...vals) =>
  new Safe(parts.reduce((out, p, i) => out + p + (i < vals.length ? render(vals[i]) : ''), ''));
