import { setInsidePharmacy } from './core/permissions.js';
import { html } from './core/html.js';
import { t, setLang, getLang } from './core/i18n.js';
import { CURRENCIES } from './core/money.js';
import { openDatabase, getSetting, setSetting } from './data/db.js';
import { listOperations, summarize } from './data/outbox.js';
import { icon } from './design/icons.js';
import * as views from './modules/views.js';
import { stockScreen } from './modules/stock-views.js';
import { createStockController } from './modules/stock-controller.js';
import { closeScanner } from './modules/scanner.js';
import { salesScreen } from './modules/sales-views.js';
import { createSalesController } from './modules/sales-controller.js';
import { buyScreen } from './modules/buy-views.js';
import { createBuyController } from './modules/buy-controller.js';
import { createScanController } from './modules/scan-controller.js';
import { createTour } from './modules/tour.js';
import { guideScreen, guideBar, createGuideController } from './modules/guide.js';
import { v360Screen, createV360Controller } from './modules/v360.js';
import { finScreen, finPerms } from './modules/fin-views.js';
import { createFinController } from './modules/fin-controller.js';
import { intelScreen } from './modules/intel-views.js';
import { createIntelController } from './modules/intel-controller.js';
import { direction, transition, playEnter, flyToCart, animateCounts } from './design/motion.js';
import { syncPill } from './modules/ui.js';
import { initTheme, toggleTheme } from './design/theme.js';
import { authScreen, cityOptions, team, plans } from './modules/account.js';
import { adminScreen } from './modules/admin.js';
import { createAdminController } from './modules/admin-controller.js';
import { loadContext, clearContext } from './data/session.js';
import { patientsScreen, servicesScreen } from './modules/clinic-views.js';
import { queueScreen, appointmentsScreen } from './modules/care-views.js';
import { saveChronic, scopeOf } from './data/offline-sales.js';
import { createClinicController } from './modules/clinic-controller.js';
import { mountCaptcha, captchaToken, resetCaptcha } from './modules/captcha.js';
import { legalScreen } from './modules/legal-views.js';
import { LEGAL_VERSION } from './core/legal.js';
import { securityScreen, createSecurityController } from './modules/security.js';
import { iaScreen, createIaController } from './modules/ia.js';
import { billingScreen, createBillingController } from './modules/billing.js';
import { rxScreen } from './modules/meds-views.js';
import { labScreen } from './modules/lab-views.js';
import { vaxScreen, reportScreen } from './modules/vax-views.js';
import { chronicScreen } from './modules/chronic-views.js';
import { rxCodeScreen } from './modules/rx-code.js';
import { patientLinkScreen, createPatientLink } from './modules/patient-link.js';
import { finderScreen, createFinder } from './modules/finder.js';
import { menu } from './modules/menu.js';
import { placesScreen, createPlacesController } from './modules/places.js';
import { updateLabel, printLabel } from './modules/labels.js';
import { offVisitScreen, createOffVisitController } from './modules/offvisit.js';
import { letterheadScreen, createLetterheadController } from './modules/sheet.js';
import { controlsScreen, createControlsController } from './modules/controls.js';
import { publicScreen, createPublicController } from './modules/public-profile.js';
import { healthScreen } from './modules/health-views.js';
import { bnSplash } from './splash/bn-splash.js';
import { supportScreen, feedbackScreen, createSubscribeController } from './modules/subscribe.js';

const ROUTES = { home: 'home', guide: 'guide', v360: 'v360', controls: 'controls', letterhead: 'letterhead', offvisit: 'offvisit', stock: 'stock', sell: 'sell', buy: 'buy', fin: 'fin', intel: 'intel', more: 'more', team: 'team', plans: 'plans', patients: 'patients', services: 'services', queue: 'queue', appointments: 'appointments', security: 'security', billing: 'billing', support: 'support', feedback: 'feedback', rx: 'rx', rxcode: 'rxcode', lab: 'lab', vax: 'vax', chronic: 'chronic', report: 'report', health: 'health', public: 'public', places: 'places', konekte: 'konekte' };
const SCREENS = { ...views, konekte: iaScreen, guide: guideScreen, v360: v360Screen, controls: controlsScreen, letterhead: letterheadScreen, offvisit: offVisitScreen, stock: stockScreen, sell: salesScreen, buy: buyScreen, fin: finScreen, intel: intelScreen, team, plans, patients: patientsScreen, services: servicesScreen, queue: queueScreen, appointments: appointmentsScreen, security: securityScreen, billing: billingScreen, support: supportScreen, feedback: feedbackScreen, rx: rxScreen, lab: labScreen, vax: vaxScreen, chronic: chronicScreen, rxcode: rxCodeScreen, report: reportScreen, health: healthScreen, public: publicScreen, places: placesScreen };
const freshAuth = (view, extra = {}) => ({ view, error: '', info: '', busy: false, email: '', cities: [], invitations: [], establishmentName: '', user: null, ...extra });
const NAV_PHARMACY = [['home', 'home'], ['stock', 'stock'], ['sell', 'cart'], ['buy', 'receipt'], ['more', 'more']];
// Klinik: pasyan an premye. Kès la vini nan S6.
const NAV_CLINIC = [['home', 'home'], ['queue', 'clock'], ['patients', 'users'], ['appointments', 'calendar'], ['more', 'more']];
const NAV_LAB = [['home', 'flask'], ['patients', 'users'], ['stock', 'stock'], ['billing', 'wallet'], ['more', 'more']];
const $ = (sel) => document.querySelector(sel);
const state = {
  products: [], sub: [], cart: new Map(), currency: 'HTG', rates: {}, query: '', category: 'all', onlyLow: false,
  online: navigator.onLine, queue: { pending: 0, review: 0 }, canInstall: false,
  // auth !== null: nou sou yon ekran kont. account === null: mòd demonstrasyon.
  auth: freshAuth('loading'), admin: null, user: null, account: null, team: [], pending: [], teamError: '', planList: null,
};
let db = null;
let installEvent = null;
let toastTimer;

const segments = () => location.hash.replace('#/', '').split('/');
const route = () => ROUTES[segments()[0]] || 'home';
function toast(message, action, kind) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('ok', kind === 'ok');
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label; b.onclick = action.run; el.append(b);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}
function renderNav() {
  const kind = state.account?.establishment.kind;
  const items = kind === 'clinic' ? NAV_CLINIC : kind === 'laboratory' ? NAV_LAB : NAV_PHARMACY;
  // Paj ki pa nan ba a (Fakti, Sèvis, Ekip, Plan, Mesaj...) soti nan "Plis": se li ki rete aktif
  const current = items.some(([r]) => r === route()) ? route() : 'more';
  $('#nav').setAttribute('aria-label', t('nav.main'));
  const groups = menu(state), inMenu = groups.some((g) => g.items.some((x) => x.route === route()));
  const here = (on) => (on ? html`aria-current="page"` : '');
  const top = $('#nav').scrollTop;
  $('#nav').innerHTML = String(html`<span class="brand"><img src="public/icons/icon-64.png" alt="">BN Santé</span>
    <div class="full-set">${groups.map((g) => html`<h2>${g.title}</h2>${g.items.map((x) => html`<a href="#/${x.route}" ${here(x.route === route())}>${icon(x.icon)}<span>${x.label}</span></a>`)}`)}<a href="#/more" ${here(!inMenu)}>${icon('more')}<span>${t('menu.settings')}</span></a></div>
    <div class="phone-set">${items.map(([r, i]) => html`<a href="#/${r}" class="${r === 'sell' ? 'sell' : ''}" ${r === current ? html`aria-current="page"` : ''}>
      ${r === current && r !== 'sell' ? html`<i class="navpill" aria-hidden="true"></i>` : ''}${r === 'sell' ? html`<span class="orb">${icon(i)}</span>` : icon(i)}<span>${t(`nav.${r}`)}</span></a>`)}</div>`);
  $('#nav').scrollTop = top;
  $('#nav .full-set [aria-current]')?.scrollIntoView({ block: 'nearest' });
}
// Re-desine paj la san pèdi kote itilizatè a te ye ak klavye a
function render() {
  state.sub = segments().slice(1);
  const el = document.activeElement;
  const key = el && ['add', 'dec', 'cat', 'lang', 'currency', 'stk', 'sale', 'qty', 'unit', 'requote', 'draft', 'exempt', 'buy', 'scan', 'fin', 'intel', 'cl', 'sec'].find((k) => el.dataset?.[k]);
  const selector = key ? `#main [data-${key}="${el.dataset[key]}"]` : null;
  const x = $('.rail-scroll')?.scrollLeft;
  // Paj legal yo piblik: yo parèt menm si moun nan poko konekte
  if (segments()[0] === 'legal') {
    document.body.classList.add('auth-mode');
    $('#main').innerHTML = String(legalScreen(state.sub[0]));
    $('#nav').innerHTML = '';
    document.title = `BN Santé: ${t('legal.title')}`;
    return;
  }
  // "Jwenn swen" piblik tou: nenpòt moun ka chèche yon lopital san kont
  if (segments()[0] === 'jwenn') {
    document.body.classList.add('auth-mode');
    $('#main').innerHTML = String(finderScreen());
    $('#nav').innerHTML = '';
    document.title = `BN Santé: ${t('find.title')}`;
    finder.load();
    return;
  }
  // Dosye pasyan an sou telefòn li: lyen pèsonèl + kòd, san kont
  if (segments()[0] === 'pasyan') {
    document.body.classList.add('auth-mode');
    $('#main').innerHTML = String(patientLinkScreen(segments()[1]));
    $('#nav').innerHTML = '';
    document.title = `BN Santé: ${t('plk.mine')}`;
    return;
  }
  document.body.classList.toggle('auth-mode', Boolean(state.auth || state.admin));
  if (state.admin && !state.auth) {
    $('#main').innerHTML = String(adminScreen(state.admin, backend.preview, admin.qrUrl));
    $('#nav').innerHTML = '';
    if (selector) $(selector)?.focus({ preventScroll: true });
    $('.skip').textContent = t('skip');
    document.title = `BN Santé: ${t('admin.title')}`;
    return;
  }
  if (state.auth) {
    $('#main').innerHTML = String(authScreen(state.auth, backend.preview));
    mountCaptcha($('#main'));
    $('#nav').innerHTML = '';
    if (selector) $(selector)?.focus({ preventScroll: true });
    document.title = 'BN Santé';
    return;
  }
  const wasLoading = Boolean($('#main .skeleton'));
  $('#main').innerHTML = String(SCREENS[route()](state));
  if (route() !== 'konekte') $('#main .content')?.insertAdjacentHTML('afterbegin', String(guideBar(state)));
  animateCounts($('#main'));
  if (wasLoading && !$('#main .skeleton')) playEnter($('#main'));
  if (x && $('.rail-scroll')) $('.rail-scroll').scrollLeft = x;
  if (selector) $(selector)?.focus({ preventScroll: true });
  renderNav();
  $('.skip').textContent = t('skip');
  document.title = `BN Santé: ${route() === 'home' ? t('nav.home') : $('#main h1')?.textContent.trim() || ''}`;
}
let backend = null;
let shownHash = location.hash;
const patientLink = createPatientLink(() => render(), () => backend);
const finder = createFinder(() => render(), () => backend, (...a) => toast(...a));
let legalFrom = false;

const stock = createStockController({ state, getBackend: () => backend, render, toast });
const sales = createSalesController({ state, getBackend: () => backend, stock, render, toast });
const buy = createBuyController({ state, getBackend: () => backend, stock, render, toast });
const scan = createScanController({ state, buy, stock, render });
const fin = createFinController({ state, getBackend: () => backend, stock, sales, render, toast });
const intel = createIntelController({ state, getBackend: () => backend, stock, sales, render });
const clinic = createClinicController({ addUnit: (key) => sales.addUnit(key), queued: async () => { await sales.refreshQueue(); await sales.sync(); }, state, getBackend: () => backend, render, toast, t });
const security = createSecurityController({ state, getBackend: () => backend, render, toast });
const ia = createIaController({ state, getBackend: () => backend, render, toast, requestId: () => segments()[1] || '' });
const billing = createBillingController({ state, getBackend: () => backend, render, toast, clinicApi: () => clinic.api() });
const publicProfile = createPublicController({ state, getBackend: () => backend, render, toast });
const places = createPlacesController({ state, getBackend: () => backend, stock, enter: (id) => enter(id), addPlace: () => showOnboarding(true), render, toast });
const letterhead = createLetterheadController({ state, getBackend: () => backend, render, toast });
const controls = createControlsController({ state, getBackend: () => backend, render, toast, queued: () => sales.refreshQueue() });
const offvisit = createOffVisitController({ state, render, toast, queued: async () => { await sales.refreshQueue(); await sales.sync(); } });
const guide = createGuideController({ state, render, remember: (g) => backend.rememberGuide(g) });
createTour({ state });
const v360 = createV360Controller({ state, getBackend: () => backend, demo: () => ({ inventory: stock.repo(), sales: sales.repo(), finance: fin.repo(), purchasing: buy.repo() }), render });
const entered = () => { if (route() === 'v360') { v360.entered(); controls.entered(true); } if (route() === 'offvisit') offvisit.entered(); if (route() === 'controls') controls.entered(); if (route() === 'home') controls.entered(true); subscribe.entered(route()); if (route() === 'places') places.entered(); if (route() === 'public') publicProfile.entered(); if (route() === 'security') { security.entered(); ia.list(); } if (route() === 'konekte') ia.entered(); if (route() === 'billing') billing.entered(); if (route() === 'plans') loadPlans(); if (route() === 'stock') stock.entered(); if (route() === 'sell') sales.entered(); if (route() === 'buy') buy.entered(); if (route() === 'fin') fin.entered(); if (route() === 'home' && !['clinic', 'laboratory'].includes(state.account?.establishment.kind) && finPerms(state).see) fin.home(); if (route() === 'intel') intel.entered(); if (['patients', 'services', 'queue', 'appointments', 'rx', 'lab', 'vax', 'report', 'chronic', 'rxcode'].includes(route()) || (route() === 'home' && ['clinic', 'laboratory'].includes(state.account?.establishment.kind))) clinic.entered(); };
// Chaje stock la ak vant yo (famasi ki konekte a, oswa done demonstrasyon yo)
function openStock() {
  setInsidePharmacy(state.account?.pharmacy);
  state.controls = {}; stock.reset(); sales.reset(); buy.reset(); scan.reset(); fin.reset(); v360.reset(); intel.reset(); clinic.reset();
  state.sub = segments().slice(1);
  Promise.all([stock.load(), sales.load()]).then(entered);
}
// Pri yo soti nan baz la (admin ka chanje yo). San koneksyon: valè enstalasyon yo (core/plans.js).
async function loadPlans() {
  if (!backend?.plans) return;
  try { state.planList = await backend.plans(); if (route() === 'plans' && !state.auth) render(); } catch (err) { console.warn(err); }
}
const admin = createAdminController({ getBackend: () => backend, state, render });
const subscribe = createSubscribeController({ state, getBackend: () => backend, render, toast });
async function showAuth(view, extra) {
  const changed = state.auth?.view !== view;
  state.admin = null; state.auth = freshAuth(view, extra); render(); mountCaptcha($('#main'));
  if (changed) { window.scrollTo(0, 0); playEnter($('#main')); }
}

async function showOnboarding(adding = false) {
  try {
    const [cities, invitations] = await Promise.all([backend.cities(), backend.myInvitations()]);
    return showAuth('onboarding', { user: state.user, cities, invitations, adding });
  } catch (err) { return showAuth('onboarding', { user: state.user, error: err.key || 'error.generic', adding }); }
}
async function enter(prefer) {
  state.user = await backend.currentUser();
  if (!state.user) { state.account = null; return showAuth('login'); }
  // 2 etap: san entènèt nou pa ka verifye; done lokal yo rete sou aparèy la, sèvè a ap refize sync la.
  const sec = navigator.onLine ? await backend.securityStatus().catch(() => null) : null;
  if (sec?.need_code) { state.account = null; return showAuth('mfaCode', { user: state.user }); }
  if (sec?.need_enroll) {
    state.account = null;
    try { return showAuth('mfaEnroll', { user: state.user, ...(await backend.mfaEnroll()) }); }
    catch (err) { return showAuth('mfaEnroll', { user: state.user, error: err.key || 'error.generic' }); }
  }
  // Panèl admin lan mache ak entènèt sèlman. Si apèl la echwe, nou kontinye kòm itilizatè òdinè.
  if (await backend.isAdmin().catch(() => false)) {
    state.account = null; state.auth = null; admin.open(state.user.email);
    return;
  }
  state.admin = null;
  const ctx = await loadContext(backend, state.user, Date.now(), prefer);
  if (ctx.screen === 'app') {
    state.account = ctx; state.auth = null; state.cart.clear(); state.team = []; state.pending = []; state.off = null; letterhead.load(); offvisit.load().then(() => sales.refreshQueue());
    openStock();
    sales.refreshQueue();
    render();
    subscribe.refreshStatus().then(render);
    if (route() === 'team') refreshTeam();
    if (route() === 'konekte') ia.entered();   // IA a louvri paj sa a dirèkteman
    if (route() === 'security') { security.entered(); ia.list(); }
    return;
  }
  state.account = null;
  if (ctx.screen === 'offline-blocked') return showAuth('blocked', { reason: ctx.reason });
  if (ctx.screen === 'error') return showAuth('blocked', { reason: 'never_synced', error: ctx.key });
  return showOnboarding();
}

async function refreshTeam() {
  const a = state.account;
  if (!a || a.role !== 'owner' || a.offline) return;
  try {
    [state.team, state.pending, a.entitlement] = await Promise.all([backend.team(a.establishment.id), backend.invitations(a.establishment.id), backend.entitlement(a.establishment.id)]);
  } catch (err) { state.teamError = err.key || 'error.generic'; }
  if (!state.auth && route() === 'team') render();
}

async function teamAction(work, done) {
  state.teamError = '';
  try { await work(state.account.establishment.id); if (done) toast(t(done)); }
  catch (err) { state.teamError = err.key || 'error.generic'; render(); }
  await refreshTeam();
}

async function authAction(action) {
  if (action === 'demo') { state.admin = null; state.auth = null; state.account = null; state.cart.clear(); location.hash = '#/home'; openStock(); render(); window.scrollTo(0, 0); return playEnter($('#main')); }
  if (action === 'retry') return enter();
  if (action === 'logout') {
    // Nou pa efase baz famasi a: li ka gen operasyon ki poko senkronize.
    try { await backend.signOut(); } catch (err) { console.warn(err); }
    await clearContext().catch(() => {});
    if (state.account && state.user) await saveChronic(scopeOf(state), null).catch((e) => console.warn(e));
    if (state.account && state.user) await stock.forget(state.account.establishment.id, state.user.id);
    closeScanner(); sales.forget(); stock.reset(); sales.reset(); buy.reset(); scan.reset(); fin.reset(); v360.reset(); intel.reset();
    state.bn = null; state.pay = null; state.support = null; state.feedback = null;
    state.user = null; state.account = null; state.cart.clear(); state.team = []; state.pending = [];
    location.hash = '#/home';
    return showAuth('login');
  }
  return showAuth(action);
}

const FORMS = {
  google: async () => { await backend.signInGoogle(); },
  login: async (d, f) => { await backend.signIn(d.email.trim(), d.password, captchaToken(f)); await enter(); },
  signup: async (d, f) => {
    const result = await backend.signUp(d.email.trim(), d.password, captchaToken(f), { terms_version: LEGAL_VERSION });
    if (result?.session) await enter(); else await showAuth('login', { info: 'auth.checkEmail', email: d.email });
  },
  forgot: async (d, f) => { await backend.resetPassword(d.email.trim(), captchaToken(f)); await showAuth('login', { info: 'auth.resetSent', email: d.email }); },
  password: async (d) => { await backend.updatePassword(d.password); await enter(); toast(t('auth.passwordSaved')); },
  mfaCode: async (d) => { await backend.mfaVerify(null, d.code); await enter(); },
  mfaEnroll: async (d) => { await backend.mfaVerify(state.auth.factorId, d.code); await enter(); toast(t('mfa.enabled'), null, 'ok'); },
  establishment: async (d) => { const id = await backend.createEstablishment(d.name.trim(), Number(d.city), d.locality?.trim(), d.kind || 'pharmacy'); await enter(id); },
};

async function submitForm(form, submitter) {
  const data = Object.fromEntries(new FormData(form));
  if (submitter?.name) data[submitter.name] = submitter.value;
  if (!form.reportValidity()) return;
  if (form.dataset.form.startsWith('stk:')) return submitModule(stock, form, data);
  if (form.dataset.form.startsWith('sale:')) return submitModule(sales, form, data);
  if (form.dataset.form.startsWith('buy:')) return submitModule(buy, form, data);
  if (form.dataset.form.startsWith('fin:')) return submitModule(fin, form, data);
  if (form.dataset.form.startsWith('cl:')) return submitModule(clinic, form, data);
  if (form.dataset.form.startsWith('sec:')) return submitModule(security, form, data);
  if (form.dataset.form.startsWith('ia:')) return submitModule(ia, form, data);
  if (form.dataset.form.startsWith('off:')) return submitModule(offvisit, form, data);
  if (form.dataset.form.startsWith('sheet:')) return submitModule(letterhead, form, data);
  if (form.dataset.form === 'lbl:print') return printLabel(state, data, render);
  if (form.dataset.form.startsWith('ctl:')) return submitModule(controls, form, data);
  if (form.dataset.form.startsWith('place:')) return submitModule(places, form, data);
  if (form.dataset.form.startsWith('pub:')) return submitModule(publicProfile, form, data);
  if (form.dataset.form.startsWith('link:')) return submitModule(patientLink, form, data);
  if (form.dataset.form.startsWith('care:')) return submitModule(finder, form, data);
  if (form.dataset.form.startsWith('bill:')) return submitModule(billing, form, data);
  if (form.dataset.form.startsWith('sub:')) return submitModule(subscribe, form, data);
  if (form.dataset.form.startsWith('admin')) return admin.submit(form.dataset.form, data);
  if (form.dataset.form === 'invite') {
    return teamAction((id) => backend.invite(id, data.email.trim(), data.role), 'team.invited');
  }
  if (state.auth.busy) return;
  state.auth.busy = true; state.auth.error = '';
  const button = form.querySelector('button.btn');
  if (button) button.disabled = true;
  try { await FORMS[form.dataset.form](data, form); }
  catch (err) {
    resetCaptcha(form);
    // pa efase sa moun nan te ekri a: nou ajoute mesaj erè a sèlman
    state.auth.busy = false;
    if (button) button.disabled = false;
    let box = form.querySelector('[data-error]');
    if (!box) { box = document.createElement('p'); box.className = 'notice danger'; box.dataset.error = ''; box.setAttribute('role', 'alert'); form.prepend(box); }
    box.textContent = t(err.key || 'error.generic');
  }
}

function formMessage(form, message) {
  let box = form.querySelector('[data-error]');
  if (!box) {
    box = document.createElement('p'); box.className = 'notice danger'; box.dataset.error = ''; box.setAttribute('role', 'alert');
    const anchor = form.querySelector('.submitbar, .btnrow, button.btn.block');
    if (anchor) anchor.before(box); else form.append(box);
  }
  box.textContent = message;
  box.scrollIntoView({ block: 'nearest' });
}
// Fòm stock ak vant: bouton yo bloke pandan demann lan, pou yon moun pa voye l de fwa
async function submitModule(controller, form, data) {
  if (form.dataset.busy) return;
  form.dataset.busy = '1';
  const buttons = [...form.querySelectorAll('button:not([type=button]):not(:disabled)')];
  for (const b of buttons) b.disabled = true;
  form.querySelector('[data-error]')?.remove();
  try { await controller.submit(form.dataset.form.slice(form.dataset.form.indexOf(':') + 1), data); }
  catch (err) { console.warn(err); formMessage(form, t(err.key || 'error.generic')); }
  delete form.dataset.busy;
  for (const b of buttons) b.disabled = false;
}

async function persist(key, value) {
  if (!db) return;
  try { await setSetting(db, key, value); } catch { toast(t('err.storage')); }
}

// Panno anba (telefòn): peze deyò li fèmen l, san klike sou sa ki dèyè a
document.addEventListener('click', (e) => {
  const sh = document.querySelector('details.sheet[open]');
  if (sh && !sh.contains(e.target) && matchMedia('(max-width:959px)').matches) { e.preventDefault(); e.stopPropagation(); sh.open = false; }
}, true);
// yon chan ki pa bon nan yon pati fèmen: louvri pati a pou moun nan wè l
document.addEventListener('invalid', (e) => { const d = e.target.closest('details'); if (d) d.open = true; }, true);
document.addEventListener('click', (event) => {
  const off = event.target.closest('[data-off]'); if (off) return offvisit.action(off.dataset.off, off.dataset.value);
  const el = event.target.closest('[data-guide],[data-v360],[data-stk],[data-sale],[data-buy],[data-scan],[data-fin],[data-intel],[data-cl],[data-sec],[data-pub],[data-place],[data-ctl],[data-print],[data-bill],[data-sub],[data-darkmode],[data-admin],[data-auth],[data-accept],[data-member],[data-revoke],[data-add],[data-dec],[data-clear],[data-cat],[data-low],[data-lang],[data-currency],[data-install],[data-legal-back],[data-reveal],.skip');
  if (!el) return;
  const d = el.dataset;
  if ('reveal' in d) { const i = el.previousElementSibling, show = i.type === 'password'; i.type = show ? 'text' : 'password'; el.setAttribute('aria-pressed', String(show)); return; }
  if (el.classList.contains('skip')) { event.preventDefault(); $('#main').focus(); return; }
  if ('legalBack' in d) { if (legalFrom) history.back(); else location.hash = '#/'; return; }
  if (d.guide) { guide.click(d.guide); return; }
  if (d.v360) { v360.click(d.v360); return; }
  if (d.stk) { stock.click(d.stk, d.value); return; }
  if (d.sale) { sales.click(d.sale, d.value); return; }
  if (d.buy) { buy.click(d.buy, d.value); return; }
  if (d.scan) { scan.click(d.scan); return; }
  if (d.fin) { fin.click(d.fin, d.value); return; }
  if (d.intel) { intel.click(d.intel, d.value); return; }
  if (d.cl) { clinic.click(d.cl, d.value); return; }
  if (d.sec) { security.click(d.sec); return; }
  if (d.ia) { ia.click(d.ia, d.value); return; }
  if ('print' in d) { window.print(); return; }
  if (d.ctl) { controls.click(d); return; }
  if (d.place) { places.click(d); return; }
  if (d.pub) { publicProfile.click(d); return; }
  if (d.bill) { billing.click(d.bill, d.value); return; }
  if ('darkmode' in d) { toggleTheme(); render(); $('[data-darkmode]')?.focus({ preventScroll: true }); return; }
  if (d.admin) { admin.click(d.admin, d.value); return; }
  if (d.sub) { subscribe.click(d.sub, d.value); return; }
  if (d.auth) { authAction(d.auth); return; }
  if (d.accept) {
    el.disabled = true;
    backend.accept(d.accept).then(enter).catch((err) => { state.auth.error = err.key || 'error.generic'; render(); });
    return;
  }
  if (d.revoke) { el.disabled = true; teamAction(() => backend.revoke(d.revoke)); return; }
  if (d.member) {
    const m = state.team.find((x) => x.user_id === d.member);
    if (m) { el.disabled = true; teamAction((id) => backend.setMember(id, m.user_id, m.role, !m.is_active)); }
    return;
  }
  if (d.add) {
    const from = el.getBoundingClientRect();
    const name = sales.addUnit(d.add);
    if (!name) return;
    render(); toast(t('sell.added', { name }), null, 'ok'); flyToCart(from); $('.badge')?.classList.add('bump');
  } else if (d.dec) {
    const n = (state.cart.get(d.dec) || 0) - 1;
    if (n > 0) state.cart.set(d.dec, n); else state.cart.delete(d.dec);
    render();
  } else if ('clear' in d) { state.cart.clear(); render(); }
  else if (d.cat) {
    state.category = d.cat; state.onlyLow = false; state.query = '';
    if (route() !== 'stock') location.hash = '#/stock'; else render();
  } else if ('low' in d) { state.category = 'all'; state.query = ''; state.onlyLow = true; }
  else if (d.lang) { setLang(d.lang); persist('lang', getLang()); render(); }
  else if (d.currency) { state.currency = d.currency; persist('currency', d.currency); render(); }
  else if ('install' in d && installEvent) { installEvent.prompt(); installEvent = null; state.canInstall = false; render(); }
});
document.addEventListener('input', (e) => {
  e.target.closest?.('[data-form^="stk:"], [data-form^="buy:"], [data-form^="fin:"], [data-form^="sale:"]:not([data-form="sale:find"]), [data-form="cl:rx"], [data-form="cl:chronicCheck"], [data-form="off:visit"]')?.setAttribute('data-dirty', '');
  // Chèche nan yon lis kaz (tès lab): kache sa ki pa koresponn, san re-desine
  if (e.target.matches?.('[data-filter]')) { const q = e.target.value.trim().toLowerCase(); e.target.closest('fieldset').querySelectorAll('label.check').forEach((l) => { l.hidden = Boolean(q) && !l.textContent.toLowerCase().includes(q) && !l.querySelector('input').checked; }); }
  stock.input(e.target);
  sales.input(e.target);
  buy.input(e.target);
});
// Depatman → komin → (si se "Lòt zòn") non lokalite a. Nou pa re-desine fòm nan, pou pa efase sa ki ekri.
document.addEventListener('change', (e) => {
  updateLabel(state, e.target);
  stock.change(e.target);
  sales.change(e.target);
  buy.change(e.target);
  scan.change(e.target);
  if (e.target.matches?.('[data-fin-account]')) fin.account(e.target.value);
  subscribe.change(e.target);
  const form = e.target.closest?.('[data-form=establishment]');
  if (!form) return;
  const { department, city, locality } = form.elements;
  if (e.target === department) {
    city.innerHTML = String(cityOptions(state.auth.cities, department.value));
    city.disabled = !department.value;
  }
  if (e.target === department || e.target === city) {
    const other = Boolean(city.selectedOptions[0]?.hasAttribute('data-other'));
    form.querySelector('[data-locality]').hidden = !other;
    locality.disabled = !other;
    locality.required = other;
  }
});
document.addEventListener('submit', (e) => {
  if (e.target.dataset.form) { e.preventDefault(); submitForm(e.target, e.submitter); }
});

window.addEventListener('hashchange', () => {
  // Lyen konfimasyon Supabase yo itilize # tou; nou pa melanje yo ak wout app la
  if (location.hash && !location.hash.startsWith('#/')) return;
  closeScanner();
  // Bouton "Retounen" paj legal yo: istorik la sèlman si moun nan te deja nan app la
  if (location.hash.startsWith('#/legal') && !shownHash.startsWith('#/legal')) legalFrom = Boolean(shownHash) || legalFrom;
  if (!location.hash.startsWith('#/legal')) legalFrom = false;
  const kind = direction(shownHash, location.hash);
  shownHash = location.hash;
  transition(() => {
    render(); entered();
    window.scrollTo(0, 0); $('#main h1')?.focus({ preventScroll: true });
    playEnter($('#main'));
    if (route() === 'team') { state.teamError = ''; refreshTeam(); }
  }, kind);
});
for (const type of ['online', 'offline']) window.addEventListener(type, () => {
  state.online = navigator.onLine;
  const el = $('#sync'); if (el) el.innerHTML = String(syncPill(state));
  if (!state.auth && !state.admin) { stock.load(); sales.load().then(() => sales.sync()); }
});
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); installEvent = e; state.canInstall = true; if (route() === 'more') render();
});

export async function start(makeBackend, { preview = false } = {}) {
  initTheme();
  let storageFailed = false;
  try { await loadLocalData(); }
  catch (err) { console.error(err); storageFailed = true; }
  const splash = bnSplash({ name: 'BN Santé', colors: ['#175941', '#75e8be', '#1db17b'], lang: getLang(), quick: /^#\/(jwenn|pasyan)/.test(location.hash) });
  backend = { ...makeBackend(), preview };
  backend.onAuth((event) => {
    if (event === 'PASSWORD_RECOVERY') showAuth('password');
    else if (state.account || state.admin) authAction('logout');
  });
  try { await enter(); }
  catch (err) { console.error(err); await showAuth('login', { error: 'error.generic' }); }
  $('#splash').classList.add('done');
  splash.done(() => playEnter($('#main')));
  if (storageFailed) toast(t('err.storage'));
  if (!preview) registerServiceWorker().catch((e) => console.warn('Service worker', e));
}
for (const type of ['online']) window.addEventListener(type, () => {
  if (state.account?.offline || state.auth?.view === 'blocked') enter();
});

async function loadLocalData() {
  // Espas demonstrasyon an. Depi Faz 3, id la ap soti nan kont famasi ki konekte a.
  db = await openDatabase('demo');
  setLang((await getSetting(db, 'lang')) || 'ht');
  const currency = await getSetting(db, 'currency');
  if (Object.hasOwn(CURRENCIES, currency)) state.currency = currency;
  state.queue = summarize(await listOperations(db));
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  const reg = await navigator.serviceWorker.register('sw.js');
  const offerUpdate = (worker) => toast(t('pwa.update'), { label: t('pwa.reload'), run: () => worker.postMessage('SKIP_WAITING') });
  if (reg.waiting && hadController) offerUpdate(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(w);
      if (w.state === 'activated' && !hadController) toast(t('pwa.ready'));
    });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloading) { reloading = true; location.reload(); }
  });
}

