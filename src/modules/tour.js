// Limyè gid la: li montre yon sèl bouton oswa yon sèl chan alafwa, rès ekran an vin pal.
// Rès la rete klikab: nan yon klinik, yon ijans pa ka tann yon gid.
import { t } from '../core/i18n.js';
import { activeStep } from './guide.js';

const FORM = { identity: ['sheet:save', ['address', 'phone']], product: ['stk:product', ['name', 'category', 'base_unit', 'base_price', 'quantity', 'expiry']], patient: ['cl:patient'], team: ['invite'], queue: ['cl:checkin'] };
const PRESS = { rx: '[data-cl=openPharmacy],[data-cl=rxToCart]', queue: '#main a[href^="#/patients/p/"]' };
const shown = (el) => el && !el.disabled && el.getClientRects().length > 0 && el;
const first = (sel) => [...document.querySelectorAll(sel)].find(shown) || null;

/** Pwochen chan vid la, epi bouton pou anrejistre a. `busy`: moun nan ap ekri ladan l toujou. */
function inForm(form, names, busy) {
  const all = [...form.elements].filter((e) => e.name && e.type !== 'hidden' && shown(e));
  for (const e of names ? names.map((n) => all.find((x) => x.name === n)).filter(Boolean) : all.filter((x) => x.required)) {
    if (e.type === 'radio') { if (!form.querySelector(`[name="${e.name}"]:checked`)) return e.closest('fieldset') || e; continue; }
    if (e.name === 'expiry' && (form.elements.no_expiry?.checked || !form.elements.quantity?.value)) continue;
    if (e.type === 'checkbox' ? !e.checked : !e.value.trim() || busy(e)) return e;
  }
  return [...form.querySelectorAll('button:not([type=button])')].find(shown) || null;
}
function target(step, busy) {
  const here = location.hash;
  if (step.forced && !here.startsWith(step.href)) return first('.gd-gate a.btn') || first('.gd-bar-top a.btn');
  if (step.id === 'sell') {
    const pay = document.querySelector('form[data-form="sale:pay"]');
    return pay ? inForm(pay, ['cashHTG'], busy) : first('.cartbox a.pay') || first('.pcard [data-add]');
  }
  const [name, names] = step.id === 'services' ? [document.querySelector('form[data-form="cl:service"]') ? 'cl:service' : 'cl:department'] : FORM[step.id] || [];
  const form = name && document.querySelector(`form[data-form="${name}"]`);
  return form ? inForm(form, names, busy) : PRESS[step.id] ? first(PRESS[step.id]) : null;
}

export function createTour({ state }) {
  let spot = null, last = null, typed = 0, timer, frame = 0;
  const busy = (e) => e === document.activeElement && e.tagName !== 'SELECT' && Date.now() - typed < 1200;
  function draw() {
    frame = 0;
    const step = state.auth || state.admin || document.body.classList.contains('auth-mode') || document.querySelector('dialog[open]') ? null : activeStep(state);
    const el = step && target(step, busy);
    if (!el) { spot?.remove(); spot = last = null; return; }
    if (!spot) { spot = document.createElement('div'); spot.className = 'gd-spot'; spot.append(document.createElement('b')); spot.firstChild.setAttribute('role', 'status'); document.body.append(spot); }
    const id = `${location.hash}|${el.name || el.getAttribute('href') || el.textContent}`;
    if (id !== last) { last = id; el.scrollIntoView({ block: 'center' }); }
    const r = el.getBoundingClientRect(), pad = 5;
    Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
    const press = el.matches('a,button');   // yon chan: etikèt la adwat, pou l pa kache non chan an
    spot.classList.toggle('up', !press || r.bottom > innerHeight - 140); spot.classList.toggle('right', !press || r.left > innerWidth / 2);
    const text = t(press ? 'guide.press' : el.matches('select,fieldset') ? 'guide.pick' : 'guide.write');
    if (spot.firstChild.textContent !== text) spot.firstChild.textContent = text;
  }
  const soon = () => { frame ||= requestAnimationFrame(draw); };
  document.addEventListener('input', () => { typed = Date.now(); clearTimeout(timer); timer = setTimeout(soon, 1250); soon(); });
  for (const e of ['change', 'focusout', 'click']) document.addEventListener(e, () => setTimeout(soon, 60));
  for (const e of ['animationend', 'transitionend']) document.addEventListener(e, (x) => { if (!x.target.classList?.contains('gd-spot')) soon(); });   // paj la fin glise: remete ankadreman an
  addEventListener('scroll', soon, { passive: true, capture: true }); addEventListener('resize', soon);
  new MutationObserver(soon).observe(document.querySelector('#main'), { childList: true, subtree: true });
}
