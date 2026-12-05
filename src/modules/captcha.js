// CAPTCHA Turnstile sou fòm koneksyon, kont ak modpas bliye. Mache sèlman si TURNSTILE_SITE_KEY genyen yon valè.
import { TURNSTILE_SITE_KEY } from '../config.js';

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading = null;
const load = () => loading ??= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = SRC; s.async = true; s.onload = () => resolve(window.turnstile); s.onerror = () => { loading = null; reject(new Error('captcha')); };
  document.head.append(s);
});

// Pa sou fichye lokal (apèsi a): Turnstile refize domèn ki pa nan lis li (erè 110200)
export const captchaOn = () => Boolean(TURNSTILE_SITE_KEY) && typeof location !== 'undefined' && location.protocol === 'https:';

// Mete widget la nan chak [data-captcha] ki poko genyen l (apre chak render ekran kont yo)
export async function mountCaptcha(root = document) {
  if (!captchaOn()) return;
  const slots = [...root.querySelectorAll('[data-captcha]:not([data-mounted])')];
  if (!slots.length) return;
  try {
    const ts = await load();
    for (const el of slots) { el.dataset.mounted = '1'; const action = (el.closest('form')?.dataset.form || 'auth').replace(/[^\w-]/g, '').slice(0, 32) || 'auth';
      el.dataset.widget = ts.render(el, { sitekey: TURNSTILE_SITE_KEY, size: 'flexible', action }); }
  } catch (err) { console.warn(err); }
}

// Tokèn lan sèvi yon sèl fwa: apre yon erè nou mande yon lòt.
export const captchaToken = (form) => (captchaOn() ? form.querySelector('[name="cf-turnstile-response"]')?.value || undefined : undefined);
export function resetCaptcha(form) {
  const el = form?.querySelector('[data-captcha][data-widget]');
  if (el && window.turnstile) window.turnstile.reset(el.dataset.widget);
}
