// Lè pou pran medikaman. Yo ekri nan "frequency" kòm tèks: "maten, aswè" oswa "2 fwa pa jou (maten, aswè)".
export const TIMES = Object.freeze(['morning', 'noon', 'evening', 'bedtime']);
const WORDS = [['maten', 'midi', 'aswè', 'anvan dòmi'], ['matin', 'midi', 'soir', 'au coucher'], ['morning', 'noon', 'evening', 'bedtime']];

/** Mete lè yo ansanm ak tèks lib doktè a. lang = 0 kreyòl, 1 fransè, 2 anglè. */
export function writeTimes(picked, text = '', lang = 0) {
  const list = TIMES.map((k, i) => (picked.includes(k) ? WORDS[lang][i] : '')).filter(Boolean).join(', '), free = text.trim();
  return !list ? free : free ? `${free} (${list})` : list;
}
/** Li lè yo sèlman si tout lis la egzak; yon fraz lib ("pa pran l aswè") pa janm tounen yon kaz koche. */
export function readTimes(frequency) {
  const s = String(frequency || '').trim(), inner = s.match(/^.+ \(([^()]+)\)$/)?.[1] ?? s;
  const parts = inner.split(',').map((x) => x.trim().toLowerCase());
  for (const words of WORDS) {
    const at = parts.map((x) => words.indexOf(x));
    if (at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1]))) return at.map((i) => TIMES[i]);
  }
  return [];
}
