// Limyè gid la: li montre yon sèl bouton oswa yon sèl chan alafwa, rès ekran an vin pal.
// Se sèl sa ki klere a moun nan ka peze. × la toujou kite l soti: nan yon klinik, yon ijans pa ka tann yon gid.
import { t } from '../core/i18n.js';
import { activeStep } from './guide.js';

const FORM = { identity: ['sheet:save', ['address', 'phone']], product: ['stk:product', ['name', 'category', 'base_unit', 'base_price', 'quantity', 'expiry']], patient: ['cl:patient'], team: ['invite'], queue: ['cl:checkin'] };
const PRESS = { rx: '[data-cl=openPharmacy],[data-cl=rxToCart]', queue: '#main a[href^="#/patients/p/"]' };
const shown = (el) => el && !el.disabled && el.getClientRects().length > 0 && el;
const first = (sel) => [...document.querySelectorAll(sel)].find(shown) || null;

/** Pwochen chan vid la, epi bouton pou anrejistre a. `busy`: moun nan ap ekri ladan l toujou. */
function inForm(form, names, busy) {
  if ([...form.querySelectorAll('[role=alert]')].some((e) => shown(e) && e.textContent.trim())) return null;   // limyè a etenn pou moun nan ka li erè a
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

/** Non moun nan wè sou ekran an: tèks bouton an, oswa etikèt chan an. */
function nameOf(e) {
  const l = e.labels?.[0], own = l && ([...l.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()) || l.querySelector('span'));
  const legend = e.matches('fieldset') && e.querySelector('legend');
  return ((legend ? legend.textContent : l ? (own || l).textContent : e.innerText) || e.getAttribute('aria-label') || '').trim().split('\n')[0];
}

export function createTour({ state }) {
  let spot = null, last = null, lit = null, off = false, away = 0, typed = 0, timer, frame = 0;
  const busy = (e) => e === document.activeElement && e.tagName !== 'SELECT' && Date.now() - typed < 1200;
  // sou yon paj ki sèlman montre, × la vle di « mwen konprann »; pou yon etap obligatwa li fèmen limyè a jiska pwochen ouvèti
  function close() { const ok = document.querySelector('[data-guide^="seen:"]'); if (ok) ok.click(); else off = true; soon(); }
  const guard = (e) => {
    if (!lit || !spot || !e.isTrusted || lit.contains(e.target) || spot.contains(e.target) || lit.closest('label')?.contains(e.target)) return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  for (const k of ['pointerdown', 'mousedown', 'click']) addEventListener(k, guard, true);
  setInterval(() => { const r = lit?.isConnected && lit.getBoundingClientRect(); away = r && (r.bottom < 0 || r.top > innerHeight) ? away + 1 : 0; if (away > 2) { away = 0; lit.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 500);
  function draw() {
    frame = 0;
    const step = off || state.auth || state.admin || document.body.classList.contains('auth-mode') || document.querySelector('dialog[open]') ? null : activeStep(state);
    const el = step && target(step, busy);
    lit = el;
    if (!el) { spot?.remove(); spot = last = null; return; }
    if (!spot) { spot = document.createElement('div'); spot.className = 'gd-spot'; const b = document.createElement('b'), s = document.createElement('span'), x = document.createElement('button');
      s.setAttribute('role', 'status'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', t('guide.close')); x.onclick = close; s.append(document.createElement('strong'), document.createElement('small')); b.append(s, x); spot.append(b); document.body.append(spot); }
    const id = `${location.hash}|${el.name || el.getAttribute('href') || el.textContent}`;
    if (id !== last) { last = id; el.scrollIntoView({ block: 'center' }); }
    const r = el.getBoundingClientRect(), pad = 5;
    Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
    const press = el.matches('a,button');   // yon chan: etikèt la adwat, pou l pa kache non chan an
    const tip = spot.firstChild, right = !press || r.left > innerWidth / 2;
    const kind = el.matches('form button') ? 'save' : press ? 'press' : el.matches('select,fieldset') ? 'pick' : 'write';
    const put = (e, v) => { if (e.textContent !== v) e.textContent = v; };
    put(tip.querySelector('strong'), t(`guide.${kind}`, { x: nameOf(el) })); put(tip.querySelector('small'), kind === 'press' ? t(`guide.${step.id}.why`) : '');
    const h = tip.offsetHeight + 55, below = r.bottom + h < innerHeight, above = r.top > h;
    spot.classList.toggle('up', press ? !below : above || !below); spot.classList.toggle('right', right);
    const at = right ? r.right + 5 - tip.offsetWidth : r.left - 5; tip.style.left = `${Math.max(8, Math.min(at, innerWidth - tip.offsetWidth - 8)) - r.left + 2}px`;
  }
  const soon = () => { frame ||= requestAnimationFrame(draw); };
  document.addEventListener('input', () => { typed = Date.now(); clearTimeout(timer); timer = setTimeout(soon, 1250); soon(); });
  for (const e of ['change', 'focusout', 'click']) document.addEventListener(e, () => setTimeout(soon, 60));
  for (const e of ['animationend', 'transitionend']) document.addEventListener(e, (x) => { if (!x.target.classList?.contains('gd-spot')) soon(); });   // paj la fin glise: remete ankadreman an
  addEventListener('scroll', soon, { passive: true, capture: true }); addEventListener('resize', soon);
  new MutationObserver(soon).observe(document.querySelector('#main'), { childList: true, subtree: true });
}
