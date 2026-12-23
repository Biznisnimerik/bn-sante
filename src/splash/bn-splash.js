// BizNimerik splash, shared by every app. Source: Desktop/BizNimerik Splash. Change it there, then copy.
const BODY = 'M0.00 660.00L0.00 0.00L118.00 0.00L118.00 335.86C194.14 236.15 335.05 225.74 424.00 314.80C443.52 295.26 466.34 279.50 491.95 269.00C595.87 226.39 713.35 277.78 755.55 381.17C773.57 425.32 771.00 461.70 771.00 508.00C771.00 558.67 771.00 609.33 771.00 660.00L653.00 660.00C653.00 616.00 653.00 572.00 653.00 528.00C653.00 513.33 653.00 498.67 653.00 484.00C653.00 461.56 654.06 441.72 644.40 420.98C618.20 364.75 543.96 353.29 503.85 401.61C491.67 416.28 484.48 434.79 483.21 453.79C482.47 464.85 482.70 475.85 481.26 486.89C477.80 513.60 469.12 539.59 455.80 563.00C401.91 657.72 283.02 693.84 186.27 642.72C159.31 628.48 136.45 608.31 118.00 584.14L118.00 660.00L0.00 660.00ZM364.97 462.33C365.14 448.57 362.65 434.99 357.04 422.39C352.37 411.91 345.71 402.33 337.43 394.38C282.42 341.61 196.88 383.60 195.03 457.67C193.17 532.15 277.26 578.59 334.64 528.18C343.24 520.62 350.30 511.35 355.40 501.10C361.42 488.99 364.47 475.81 364.97 462.33Z';
const DOT = 'M334.00 460.00C333.85 468.24 332.16 476.25 328.53 483.69C303.58 534.79 226.00 516.87 226.00 460.00C226.00 403.13 303.58 385.21 328.53 436.31C332.16 443.75 333.85 451.76 334.00 460.00Z';
const VB = 'viewBox="-40 -40 851 746" aria-hidden="true"';
const SLOGAN = { ht: 'Lavni biznis ou kòmanse la', fr: 'L’avenir de votre entreprise commence ici', en: 'The future of your business starts here' };
/** colors: [background, accent (the dot), rings]. Full show once per session, the short one after that. done() opens the app out of the dot, never before `min` ms.
 * A tap or a key skips the rest of the show; `quick` asks for the short one.
 * @param {{name:string,colors:string[],lang?:string,host?:HTMLElement,key?:string,quick?:boolean}} o
 * @returns {{el:HTMLElement,done:(then?:()=>void)=>void,min:number}} */
export function bnSplash({ name, colors, lang = 'ht', host = document.body, key = 'bn_splash', quick = false }) {
  let seen = false; try { seen = !!sessionStorage.getItem(key); sessionStorage.setItem(key, '1'); } catch { /* private mode */ }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, short = seen || still || quick;
  const el = document.createElement('div'); el.className = 'bns no-tr' + (short ? ' short' : ''); el.setAttribute('role', 'status'); el.setAttribute('aria-label', name);
  ['--b', '--a', '--c'].forEach((v, i) => el.style.setProperty(v, colors[i]));
  el.innerHTML = `<div class="stage"><i class="r r3"></i><i class="r r2"></i><i class="r r1"></i></div><div class="stage"><div class="obj">${Array.from({ length: 12 }, (_, i) => `<svg class="side" style="--z:${i - 12}" ${VB}><use href="#bnp"/></svg>`).join('')}<svg class="front" ${VB}><defs><path id="bnp" fill-rule="evenodd" d="${BODY}"/><mask id="bnm" maskUnits="userSpaceOnUse" x="-40" y="-40" width="851" height="746"><g fill="none" stroke="#fff" stroke-width="150"><path class="s1" pathLength="1" d="M59 -10V670"/><path class="s2" pathLength="1" d="M136 461A144 144 0 1 0 424 461A144 144 0 1 0 136 461"/><path class="s3" pathLength="1" d="M424 461A144 144 0 0 1 712 461V670"/></g><rect class="all" x="-40" y="-40" width="851" height="746" fill="#fff"/></mask><linearGradient id="bng"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="var(--a)" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="bnc"><use href="#bnp"/></clipPath></defs><use class="bn" mask="url(#bnm)" href="#bnp"/><g clip-path="url(#bnc)"><rect class="light" x="-420" y="-60" width="260" height="800" fill="url(#bng)"/></g><path class="dot" d="${DOT}"/></svg></div></div><h1 aria-hidden="true"></h1><p></p>`;
  [...name].forEach((c, i) => { const s = document.createElement('span'); s.textContent = c === ' ' ? '\u00a0' : c; s.style.setProperty('--i', i); el.querySelector('h1').append(s); });
  el.querySelector('p').textContent = SLOGAN[lang] || SLOGAN.ht;
  host.append(el);
  const t0 = performance.now(), min = short ? 500 : 3700; let closed = false, open = null, skip = false;
  const done = (then) => { if (closed) return; closed = true; let timer = 0; open = () => {
    clearTimeout(timer); open = null; then?.();
    const d = el.querySelector('.dot').getBoundingClientRect(), p = el.getBoundingClientRect();
    el.style.setProperty('--cx', d.x + d.width / 2 - p.x + 'px'); el.style.setProperty('--cy', d.y + d.height / 2 - p.y + 'px');
    el.classList.add('off'); el.style.pointerEvents = 'none'; removeEventListener('keydown', hurry); setTimeout(() => el.remove(), 900);
  }; timer = setTimeout(() => open?.(), skip ? 0 : Math.max(0, min - (performance.now() - t0))); };
  const hurry = () => { skip = true; open?.(); };
  el.addEventListener('pointerdown', hurry); addEventListener('keydown', hurry);
  setTimeout(() => done(), 9000); // never trap someone behind the splash
  return { el, done, min };
}
