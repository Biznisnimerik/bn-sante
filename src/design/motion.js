// Tout mouvman ki bezwen JavaScript. Chak animasyon montre yon chanjman; okenn pa bloke yon aksyon.
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const depth = (hash) => hash.replace(/^#\/?/, '').split('/').filter(Boolean).length;

/** Antre pi fon → paj la soti adwat; tounen → li soti agoch; chanje onglè → li parèt sou plas. */
export const direction = (from, to) => (depth(to) > depth(from) ? 'forward' : depth(to) < depth(from) ? 'back' : 'tab');

let enterTimer;
/** Eleman yo antre youn apre lòt, SÈLMAN lè paj la chanje (pa chak fwa nou re-desine). */
export function playEnter(el) {
  if (reducedMotion()) return;
  clearTimeout(enterTimer);
  el.classList.remove('enter');
  void el.offsetWidth;
  el.classList.add('enter');
  enterTimer = setTimeout(() => el.classList.remove('enter'), 800);
}

export function transition(update, kind) {
  if (!document.startViewTransition || reducedMotion()) { update(); return; }
  document.documentElement.dataset.nav = kind;
  const vt = document.startViewTransition(update);
  // si yon lòt paj louvri anvan animasyon an fini, navigatè a sote l: sa nòmal
  vt.ready.catch(() => {});
  vt.finished.catch(() => {});
}

/** Yon ti boul sòti sou bouton "Ajoute" a epi li ale nan panye a. */
export function flyToCart(from) {
  if (reducedMotion() || !from) return;
  const target = [...document.querySelectorAll('.nav a.sell, .cartlink')].find((el) => {
    const r = el.getBoundingClientRect();
    return r.width && r.bottom > 0 && r.top < innerHeight;
  });
  if (!target?.animate) return;
  const to = target.getBoundingClientRect();
  const dot = document.createElement('span');
  dot.className = 'fly';
  dot.setAttribute('aria-hidden', 'true');
  const x0 = from.left + from.width / 2 - 9, y0 = from.top + from.height / 2 - 9;
  const x1 = to.left + to.width / 2 - 9, y1 = to.top + to.height / 2 - 9;
  document.body.append(dot);
  const at = (x, y, s) => `translate(${x}px, ${y}px) scale(${s})`;
  dot.animate([{ transform: at(x0, y0, 1) }, { transform: at((x0 + x1) / 2, Math.min(y0, y1) - 70, 1.15), offset: 0.45 }, { transform: at(x1, y1, 0.4) }],
    { duration: 520, easing: 'cubic-bezier(.45,.05,.55,.95)' })
    .finished.catch(() => {}).then(() => {
      dot.remove();
      target.animate?.([{ scale: 1 }, { scale: 1.14 }, { scale: 1 }], { duration: 260, easing: 'ease-out' });
    });
}

// Chif yo monte dousman lè yo parèt oswa lè yo chanje (pa chak fwa paj la re-desine).
const shownCounts = new Map();
export function animateCounts(root) {
  for (const el of root.querySelectorAll('[data-count]')) {
    const [key, raw] = el.dataset.count.split(':');
    const to = Number(raw);
    const from = shownCounts.get(key);
    shownCounts.set(key, to);
    if (!Number.isFinite(to) || from === to || reducedMotion() || to === 0) continue;
    const start = Number.isFinite(from) ? from : 0, t0 = performance.now(), dur = 700;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
      if (el.isConnected) el.textContent = String(Math.round(start + (to - start) * e));
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
