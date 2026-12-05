import ht from '../locales/ht.js';
import fr from '../locales/fr.js';
import en from '../locales/en.js';
export const DICTS = { ht, fr, en };
let lang = 'ht';
export const getLang = () => lang;
export function setLang(next) {
  lang = DICTS[next] ? next : 'ht';
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}
export function t(key, vars = {}) {
  const text = DICTS[lang][key] ?? DICTS.ht[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
}

// Non deviz pou moun li: DOP parèt "Pèso"; lòt kòd yo rete kòm yo ye a.
export const curName = (c) => (c === 'DOP' ? t('cur.DOP') : c);
