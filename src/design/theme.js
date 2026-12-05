// Mòd klè / nwa. Chwa a rete sou aparèy la (localStorage). Pa defo: klè.
const KEY = 'bn-theme';
export const theme = () => (typeof document === 'undefined' ? 'light' : document.documentElement.dataset.theme || 'light');
export function applyTheme(value) {
  const v = value === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = v;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', v === 'dark' ? '#0b1622' : '#3a5f7e');
  return v;
}
export function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* navigatè prive */ }
  return applyTheme(saved);
}
export function toggleTheme() {
  const v = applyTheme(theme() === 'dark' ? 'light' : 'dark');
  try { localStorage.setItem(KEY, v); } catch { /* pa grav */ }
  return v;
}
