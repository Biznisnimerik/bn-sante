// Ilistrasyon orijinal BN Pharma (SVG): yo lejè, epi yo mache san entènèt.
import { raw } from '../core/html.js';
const TONES = { teal: ['#6aa6b3', '#34707f'], navy: ['#4c7699', '#1f3f63'] };
const cross = (x, y, s, c) => `<path fill="${c}" d="M${x - s / 6} ${y - s / 2}h${s / 3}v${s / 3}h${s / 3}v${s / 3}h-${s / 3}v${s / 3}h-${s / 3}v-${s / 3}h-${s / 3}v-${s / 3}h${s / 3}Z"/>`;
const shadow = '<ellipse cx="60" cy="91" rx="36" ry="5" fill="#1f3f63" opacity=".12"/>';
const SHAPES = {
  box: (a, b) => `<path fill="${b}" d="m88 26 13-9v62L88 90Z"/><path fill="#cfdee6" d="m19 26 13-9h69l-13 9Z"/><rect x="19" y="26" width="69" height="64" rx="3" fill="#fff" stroke="#d3e0e8"/><path fill="${a}" d="M19 59c22-13 43 12 69-4v32a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3Z"/>${cross(36, 42, 18, b)}<path stroke="#b7c9d5" stroke-width="3" stroke-linecap="round" d="M52 38h27M52 46h18"/>`,
  bottle: (a, b) => `<rect x="42" y="7" width="36" height="17" rx="4" fill="${b}"/><rect x="33" y="22" width="54" height="68" rx="12" fill="#fff" stroke="#cbdbe4" stroke-width="1.500"/><rect x="33" y="40" width="54" height="34" fill="${a}"/>${cross(60, 57, 20, '#fff')}`,
  syrup: (a, b) => `<rect x="48" y="6" width="24" height="15" rx="3" fill="#dbe7ee"/><path fill="${a}" d="M49 20h22v9c11 4 15 10 15 20v34a7 7 0 0 1-7 7H41a7 7 0 0 1-7-7V49c0-10 4-16 15-20Z"/><rect x="34" y="50" width="52" height="28" fill="#fff"/>${cross(60, 64, 17, b)}`,
  blister: (a, b) => `<g transform="rotate(-10 60 52)"><rect x="25" y="14" width="70" height="74" rx="9" fill="#e4edf2" stroke="#bfd1dc"/>${[0, 1, 2].map((r) => [0, 1].map((c) => `<rect x="${34 + c * 30}" y="${23 + r * 21}" width="22" height="13" rx="6.500" fill="${(r + c) % 2 ? a : b}"/>`).join('')).join('')}</g>`,
};
export const productArt = (kind, tone) => {
  const [a, b] = TONES[tone] || TONES.teal;
  return raw(`<svg viewBox="0 0 120 98" aria-hidden="true">${shadow}${(SHAPES[kind] || SHAPES.box)(a, b)}</svg>`);
};
export const bannerArt = raw(`<svg viewBox="0 0 112 104" aria-hidden="true"><ellipse cx="56" cy="96" rx="48" ry="6" fill="#0d2239" opacity=".25"/><rect x="40" y="10" width="34" height="14" rx="4" fill="#d7e7ee"/><rect x="32" y="22" width="50" height="72" rx="12" fill="#fff"/><rect x="32" y="42" width="50" height="34" fill="#1f3f63"/>${cross(57, 59, 21, '#b9dce1')}<g transform="rotate(-32 24 78)"><rect x="4" y="70" width="42" height="18" rx="9" fill="#fff"/><path fill="#6aa6b3" d="M25 70h12a9 9 0 0 1 0 18H25Z"/></g><circle cx="94" cy="80" r="13" fill="#e8f2f5"/><path stroke="#b2cbd6" stroke-width="2" d="m85 87 18-14"/></svg>`);
export const ecgPath = 'M0 25H70l9-10 8 10h16l8-22 11 42 9-27 7 7h20l8-9 9 9H230';
