// BN Klinik: dosye pasyan (S3), fil datant, triyaj, ijans, konsiltasyon ak randevou (S4).
// Sèvè a (0015_clinic_foundation.sql, 0017_clinic_visits.sql) verifye tout dwa yo.
import { rxNeed } from './meds-views.js';
import { cartKey } from './ui.js';
import { linkUrl } from './patient-link.js';
import { checkFrom, withPending } from '../core/chronic.js';
import { scopeOf, listQueue, queueCheck, saveChronic, readChronic, reopenOp, discardOp } from '../data/offline-sales.js';
import { patientFrom, vitalsFrom, rxLinesFrom } from './clinic-forms.js';
import { addDays } from '../core/finance.js';
import { reminderLists } from '../core/reminders.js';
import { createMemoryClinic } from '../data/memory-clinic.js';
import { openScanner } from './scanner.js';
import { can, isClinicLike, setInsidePharmacy } from '../core/permissions.js';
import { reportCsv } from './vax-views.js';
import { MAX_DOC, DOC_TYPES } from './records-views.js';

const TZ = 'America/Port-au-Prince';
const haitiDay = (d = new Date()) => d.toLocaleString('en-CA', { timeZone: TZ }).slice(0, 10);
// Dat + lè Ayiti → ISO (Ayiti chanje lè an ete: nou kalkile dekalaj la pou dat sa a)
export function haitiToIso(date, time) {
  const guess = Date.parse(`${date}T${time}:00Z`);
  const wall = (tz) => {
    const x = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(guess).map((q) => [q.type, q.value]));
    return Date.UTC(x.year, x.month - 1, x.day, x.hour, x.minute, x.second);
  };
  return new Date(guess - (wall(TZ) - wall('UTC'))).toISOString();
}
const fresh = () => ({ query: '', results: null, file: null, dupes: null, draft: null, op: null, setup: null, error: '', loading: false,
  queue: null, visit: null, balance: 0, history: null, historyFor: null, clinicians: null, amend: null, appts: null,
  meds: null, medsFor: null, rxLines: 1, rxConflict: null, rxOpen: false, printRx: null, rxq: null, rxCode: null, rxOp: null,
  labs: null, labsFor: null, labCat: null, labList: null, labTab: null, labOp: null, visitTab: null,
  records: null, recordsFor: null, printRef: null, refOp: null, printLab: null,
  link: null, linkFor: null, chronic: null, chronicFor: null, chronicOp: null, chronicList: null, chronicOps: [], chronicForm: null, chronicPick: null, printChronic: null, preg: null, pregFor: null, pregOp: null, printPreg: null, vax: null, vaxFor: null, vaxCat: null, vaxDue: null, vaxTab: null, vaxEarly: null, vaxOp: null, printVax: null, report: null, reportMonth: null });

export function createClinicController({ addUnit, queued, state, getBackend, render, toast, t }) {
  state.clinic = fresh();
  let request = 0, timer = null;
  const c = () => state.clinic;
  const pid = () => state.account?.establishment.id || 'demo';
  let demo = null;
  const api = () => (state.account ? getBackend().clinic : (demo ||= createMemoryClinic()));
  const clinicHome = () => state.account?.establishment.kind === 'clinic' && /^(#\/?(home)?)?$/.test(location.hash);
  const labHome = () => state.account?.establishment.kind === 'laboratory' && /^(#\/?(home)?)?$/.test(location.hash);
  const onClinic = () => !state.auth && !state.admin && (/^#\/(patients|services|queue|appointments|rx|lab|vax|report|chronic)/.test(location.hash) || clinicHome() || labHome());
  const sub = () => location.hash.replace('#/', '').split('/');
  const fail = (err) => { c().error = err.key || 'error.generic'; c().loading = false; if (onClinic()) render(); };
  const redraw = () => { if (onClinic()) render(); };
  // Vizit san entènèt yo antre: lis pasyan ak fil la dwe montre yo
  window.addEventListener('bn:synced', () => { c().results = null; if (/^#\/patients$/.test(location.hash)) search(''); else if (/^#\/queue$/.test(location.hash)) loadQueue(); });
  const canInvoice = () => !state.account || ['owner', 'manager', 'receptionist', 'cashier', 'doctor', 'nurse'].includes(state.account.role);
  const may = (perm) => can(state.account?.role || 'owner', perm, Boolean(state.account?.clinician), state.account?.establishment.kind);
  const clinicalOk = () => ['doctor', 'nurse'].includes(state.account?.role) || Boolean(state.account?.clinician);

  function pickRx(line, product) {
    const r = c().rxCode.data;
    if (state.cart.size && state.rxSale?.code !== r.code) return toast(t('sale.finishFirst'));
    const name = addUnit(`${product}|base`);
    if (!name) return toast(t('inv.err.stock_insufficient'));
    state.rxSale ||= { code: r.code, name: `${r.patient.last_name.toUpperCase()} ${r.patient.first_name}`, lines: {} };
    state.rxSale.lines[line] = product;
    toast(t('sell.added', { name }), null, 'ok'); redraw();
  }
  async function openRxCode(code) {
    c().error = '';
    try { const data = await api().rxCodeOpen(pid(), code); c().rxCode = { code: data.code || code.replace(/[^0-9a-z]/gi, '').toUpperCase(), data }; redraw(); } catch (err) { c().rxCode = { code: '', data: null }; fail(err); }
  }
  async function search(q = c().query) {
    const mine = ++request;
    c().query = q; c().loading = true; c().error = '';
    try {
      const rows = await api().search(pid(), q);
      if (mine !== request) return;
      c().results = rows; c().loading = false;
      redraw();
    } catch (err) { fail(err); }
  }
  async function loadHistory(patientId, force = false) {
    if (!force && c().historyFor === patientId && c().history) return;
    c().historyFor = patientId; c().history = null;
    try { c().history = await api().clinical(pid(), patientId); redraw(); } catch (err) { fail(err); }
  }
  // Alèji ak preskripsyon (0021): sèlman pou moun ki gen clinical.view
  async function loadMeds(patientId, force = false) {
    if (!force && c().medsFor === patientId && c().meds) return;
    if (c().medsFor !== patientId) { c().meds = null; c().rxLines = 1; c().rxConflict = null; }
    c().medsFor = patientId;
    try { c().meds = await api().meds(pid(), patientId); redraw(); } catch (err) { fail(err); }
  }
  // Laboratwa (0022): rezilta pasyan an, katalòg la, lis travay teknisyen an
  async function loadLabs(patientId, force = false) {
    if (!force && c().labsFor === patientId && c().labs) return;
    if (c().labsFor !== patientId) c().labs = null;
    c().labsFor = patientId;
    try { c().labs = await api().patientLabs(pid(), patientId); redraw(); } catch (err) { fail(err); }
  }
  async function loadLabCat() {
    try { c().labCat = await api().labCatalog(pid()); redraw(); } catch (err) { c().labCat = []; fail(err); }
  }
  // Referans ak dokiman (0023)
  async function loadRecords(patientId, force = false) {
    if (!force && c().recordsFor === patientId && c().records) return;
    if (c().recordsFor !== patientId) c().records = null;
    c().recordsFor = patientId;
    try { c().records = await api().records(pid(), patientId); redraw(); } catch (err) { fail(err); }
  }
  // Vaksinasyon ak rapò (0025, 0026)
  async function loadVax(patientId, force = false) {
    if (!force && c().vaxFor === patientId && c().vax) return;
    if (c().vaxFor !== patientId) { c().vax = null; c().vaxEarly = null; }
    c().vaxFor = patientId;
    try { c().vax = await api().patientVaccines(pid(), patientId); redraw(); } catch (err) { fail(err); }
  }
  async function loadPreg(patientId) {
    if (c().pregFor !== patientId) { c().preg = null; c().pregOp = null; }
    c().pregFor = patientId;
    try { const x = await api().pregnancies(pid(), patientId); if (c().pregFor === patientId) { c().preg = x; redraw(); } } catch (err) {
      // Rès dosye a dwe rete itilizab; si baz done a poko gen fonksyon an, seksyon an pa parèt
      if (c().pregFor === patientId) { c().preg = { error: /could not find the function/i.test(err.message) ? '' : err.key || 'error.generic' }; redraw(); }
    }
  }
  async function loadLink(patientId) {
    if (c().linkFor !== patientId) c().link = null;
    c().linkFor = patientId;
    let x;
    try { x = await api().link(pid(), patientId); } catch (err) { x = { error: /could not find the function/i.test(err.message) ? '' : err.key || 'error.generic' }; }
    if (c().linkFor === patientId) { c().link = x; redraw(); }
  }
  const linked = () => navigator.onLine !== false && !state.account?.offline;
  const loadChecks = async () => { c().chronicOps = (await listQueue(scopeOf(state)).catch(() => [])).filter((o) => o.type === 'chronic'); };
  /** Lis swivi a: sèvè a, oswa dènye kopi a si pa gen rezo. */
  async function loadChronicList() {
    const at = pid(), scope = scopeOf(state);
    let q = null;
    try { if (linked()) q = await api().chronicList(at); } catch (err) { if (err.key !== 'error.network') return fail(err); }
    if (q) await saveChronic(scope, q).catch((e) => console.warn(e));
    else { const r = await readChronic(scope).catch(() => null); q = r && { ...r.data, today: haitiDay(), savedAt: r.savedAt }; }
    await loadChecks();
    if (pid() !== at || sub()[0] !== 'chronic') return;
    if (!q) return fail({ key: 'chr.noCopy' });
    c().error = ''; c().chronicList = { ...q, items: withPending(q.items, c().chronicOps) };
    if (!document.querySelector('#main form[data-dirty]')) redraw();
  }
  for (const type of ['online', 'offline', 'bn:synced']) window.addEventListener(type, () => {
    if (state.auth || state.admin) return;
    if (/^#\/chronic/.test(location.hash)) loadChronicList(); else if (type === 'bn:synced' && /^#\/patients\/p\//.test(location.hash) && c().chronicFor && !document.querySelector('#main form[data-dirty]')) loadChronic(c().chronicFor);
  });
  /** Voye vizit la; si pa gen rezo, kenbe l sou aparèy la ak menm nimewo a. Li pa janm di « anrejistre » si sèvè a pa reponn. */
  async function saveCheck(data) {
    const x = c(), check = checkFrom(data, haitiDay()), op = (x.chronicOp ||= crypto.randomUUID());
    if (linked()) {
      try { await api().addChronicCheck(pid(), op, data.file, check); x.chronicOp = null; return 'ctl.saved'; }
      catch (err) { if (err.key?.startsWith('inv.err.')) x.chronicOp = null; if (err.key !== 'error.network') throw err; }
    }
    if (state.account?.entitlement && !state.account.entitlement.can_write) throw Object.assign(new Error('read_only'), { key: 'inv.err.read_only' });
    const p = x.chronicList?.items.find((f) => f.id === data.file)?.patient || x.file.patient;
    await queueCheck(scopeOf(state), op, { file: data.file, patient: { id: p.id, last_name: p.last_name, first_name: p.first_name }, check });
    x.chronicOp = null; return 'chr.kept';
  }
  async function loadChronic(patientId) {
    if (c().chronicFor !== patientId) { c().chronic = null; c().chronicOp = null; }
    c().chronicFor = patientId;
    loadChecks().then(redraw);
    try { const x = await api().chronic(pid(), patientId); if (c().chronicFor === patientId) { c().chronic = x; redraw(); } } catch (err) {
      if (c().chronicFor === patientId) { c().chronic = { error: /could not find the function/i.test(err.message) ? '' : err.key || 'error.generic' }; redraw(); }
    }
  }
  const vaxTab = () => (may('vaccine.view') ? c().vaxTab || 'due' : 'catalog');
  async function loadVaxScreen() {
    if (vaxTab() === 'catalog') { try { c().vaxCat = await api().vaccineCatalog(pid()); redraw(); } catch (err) { c().vaxCat = []; fail(err); } return; }
    c().vaxDue = null; redraw();
    try { c().vaxDue = await api().vaccineDue(pid()); redraw(); } catch (err) { fail(err); }
  }
  async function loadReport() {
    const m = c().reportMonth ||= haitiDay().slice(0, 7);
    c().report = null; redraw();
    try { c().report = await api().healthReport(pid(), `${m}-01`); redraw(); } catch (err) { fail(err); }
  }
  // Eskane yon tib: sèlman demann sa a rete sou ekran an, pou rezilta pa tonbe sou yon lòt pasyan
  async function findSample(code) {
    const key = (v) => String(v).toUpperCase().replace(/[^A-Z0-9]/g, ''), want = key(code), hit = (l) => l?.find((o) => key(o.order_no) === want);
    try {
      let o = hit(c().labList);
      if (!o) {
        const done = labTab() !== 'done', list = await api().labWorklist(pid(), done);
        o = hit(list); if (o) Object.assign(c(), { labTab: done ? 'done' : 'todo', labList: list });
      }
      if (!o) return toast(t('lab.sampleMissing', { no: String(code).slice(0, 40) }));
      c().labFocus = o.id; redraw();
    } catch (err) { fail(err); }
  }
  const labTab = () => (may('lab.write') ? c().labTab || 'todo' : 'catalog');
  async function loadLab() {
    if (labTab() === 'catalog') return loadLabCat();
    c().labList = null; redraw();
    try { c().labList = await api().labWorklist(pid(), labTab() === 'done'); redraw(); } catch (err) { fail(err); }
  }
  async function loadRxQueue() {
    try { c().rxq = await api().rxQueue(pid()); redraw(); } catch (err) { fail(err); }
  }
  // Re-desine san pèdi sa doktè a te tape nan fòm preskripsyon an
  function keepRxForm(change, name = 'rx') {
    const form = document.querySelector(`#main form[data-form="cl:${name}"]`);
    const before = form ? Object.fromEntries(new FormData(form)) : {};
    change();
    render();
    const again = document.querySelector(`#main form[data-form="cl:${name}"]`);
    if (!again) return;
    for (const [k, v] of Object.entries(before)) { const el = again.elements[k]; if (el?.type === 'checkbox') el.checked = true; else if (el && el.type !== 'hidden') el.value = v; }
    again.setAttribute('data-dirty', '');
  }
  async function loadSetup() {
    try { c().setup = await api().setup(pid()); redraw(); } catch (err) { fail(err); }
  }
  async function openFile(id) {
    if (c().file?.patient.id !== id) {
      c().file = null; c().balance = 0; c().loading = true;
      try { c().file = await api().file(pid(), id); c().loading = false; redraw(); } catch (err) { return fail(err); }
    }
    loadBalance(id);
    if (!c().setup) loadSetup();
    if (may('vaccine.view') && isClinicLike(state.account?.establishment.kind)) loadVax(id, true);
    if (c().file?.clinical_access && c().file.patient.sex !== 'M' && isClinicLike(state.account?.establishment.kind)) loadPreg(id);
    if (c().file?.clinical_access && isClinicLike(state.account?.establishment.kind)) loadChronic(id);
    if (c().file?.clinical_access && isClinicLike(state.account?.establishment.kind)) loadLink(id);
    if (c().file?.clinical_access) { loadHistory(id, true); loadMeds(id, true); loadLabs(id, true); loadRecords(id, true); }
    else if (state.account?.establishment.kind === 'laboratory' && (may('lab.order') || may('lab.manage'))) { loadLabs(id, true); loadLabCat(); }
  }
  async function loadClinicians() {
    if (c().clinicians) return;
    try { c().clinicians = await api().clinicians(pid()); redraw(); } catch { c().clinicians = []; }
  }
  async function loadQueue() {
    try { c().queue = await api().queue(pid()); redraw(); } catch (err) { fail(err); }
  }
  // Mak "louvri" yo rete sou aparèy sa a sèlman, pou jounen an
  // shortcut: yon lòt aparèy pa wè mak la, mete l nan baz done a si plizyè moun fè rapèl ansanm
  const SENT = 'bnpharma:remind';
  async function loadRemind() {
    const today = haitiDay(); let sent = [];
    try { const x = JSON.parse(localStorage.getItem(SENT) || '{}'); if (x.day === today) sent = x.ids; } catch { /* pa grav */ }
    c().remind = { today, sent, lists: null }; c().error = ''; redraw();
    try {
      const days = await Promise.all([-7, -6, -5, -4, -3, -2, -1, 0, 1].map((n) => api().appointments(pid(), addDays(today, n))));
      c().remind.lists = reminderLists(days.flat(), today, addDays(today, 1)); redraw();
    } catch (err) { fail(err); }
  }
  async function loadAppts(day) {
    const today = haitiDay();
    c().appts = { today, day: day || c().appts?.day || today, list: null };
    redraw();
    try { c().appts.list = await api().appointments(pid(), c().appts.day); redraw(); } catch (err) { fail(err); }
  }
  // Fil la rafrechi chak 20 segonn pandan ekran an louvri (pa gen Realtime: mwens done, mache sou rezo fèb)
  function poll() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!/^#\/queue/.test(location.hash) || state.auth) { clearInterval(timer); timer = null; return; }
      if (document.visibilityState === 'visible' && !document.activeElement?.closest?.('form') && !document.querySelector('#main form[data-dirty]')) loadQueue();
    }, 20000);
  }
  // Balans pasyan an (avètisman resepsyon, 0019). Yon erè isit la pa janm bloke dosye a.
  async function loadBalance(id) {
    if (!canInvoice()) return;
    try {
      const x = await (state.account ? getBackend().billing : api().billing).patient(pid(), id);
      if (c().file?.patient.id === id) { c().balance = x.balance; redraw(); }
    } catch (err) { console.warn(err); }
  }
  async function openVisit(id) {
    if (!c().queue?.visits.some((x) => x.id === id)) await loadQueue();
    const v = c().queue?.visits.find((x) => x.id === id);
    if (!v) return;
    c().visit = v;
    if (clinicalOk()) { loadHistory(v.patient.id, true); loadMeds(v.patient.id); loadLabs(v.patient.id, true); loadRecords(v.patient.id, true); if (may('clinical.write')) loadLabCat(); }
  }

  const bad = (key) => Object.assign(new Error(key), { key });
  async function save(patient, force) {
    const x = c();
    x.op ||= crypto.randomUUID();
    const r = await api().save(pid(), x.op, patient, force);
    if (r.status === 'possible_duplicate') { x.draft = patient; x.dupes = r.candidates; render(); return; }
    x.op = null; x.draft = null; x.dupes = null; x.results = null; x.file = null;   // openFile rechaje dosye a ak dwa medikal yo (clinical_access)
    toast(t(patient.id ? 'clinic.updated' : 'clinic.created', { no: r.patient.record_no }), null, 'ok');
    location.hash = `#/patients/p/${r.patient.id}`;
  }
  // Apre yon chanjman sou yon vizit: mete fil la ak istwa a ajou
  async function afterVisit(message) {
    if (message) toast(t(message), null, 'ok');
    await loadQueue();
    const v = c().visit && c().queue?.visits.find((x) => x.id === c().visit.id);
    if (v) { c().visit = v; if (clinicalOk()) await loadHistory(v.patient.id, true); }
    redraw();
  }
  async function checkIn(patient, extra, message) {
    const r = await api().checkIn(pid(), crypto.randomUUID(), patient, extra);
    toast(t(r.status === 'already_open' ? 'care.alreadyOpen' : message, { n: r.visit.ticket_no }), null, 'ok');
    c().queue = null;
    location.hash = `#/queue/v/${r.visit.id}`;
  }
  const visitAction = (run, message) => async (id) => {
    try { await run(id); await afterVisit(message); } catch (err) { fail(err); }
  };

  const actions = {
    reminded: (id) => {
      const r = c().remind; if (!r.sent.includes(id)) r.sent.push(id);
      try { localStorage.setItem(SENT, JSON.stringify({ day: r.today, ids: r.sent })); } catch { /* pa grav */ }
      setTimeout(redraw);   // kite navigatè a louvri lyen an anvan
    },
    retry: () => { c().error = ''; search(); },
    keepNew: () => save(c().draft, true),
    cancelDupes: () => { c().dupes = null; render(); },
    pharmacy: async (userId) => {
      const m = state.team.find((x) => x.user_id === userId); if (!m) return;
      try {
        await api().setPharmacy(pid(), userId, !m.in_pharmacy); m.in_pharmacy = !m.in_pharmacy;
        if (userId === state.user?.id) { state.account.pharmacy = m.in_pharmacy; setInsidePharmacy(m.in_pharmacy); }
        render(); toast(t(m.in_pharmacy ? 'team.pharmacyDone' : 'team.pharmacyGone'), null, 'ok');
      } catch (err) { state.teamError = err.key || 'error.generic'; render(); }
    },
    clinician: async (userId) => {
      const m = state.team.find((x) => x.user_id === userId);
      if (!m) return;
      try { await api().setClinician(pid(), userId, !m.is_clinician); m.is_clinician = !m.is_clinician; render(); }
      catch (err) { state.teamError = err.key || 'error.generic'; render(); }
    },
    flag: visitAction((id) => api().flag(pid(), id), 'care.flagged'),
    start: visitAction((id) => api().setStatus(pid(), id, 'in_consult'), 'care.started'),
    done: visitAction((id) => api().setStatus(pid(), id, 'done'), 'care.finished'),
    left: visitAction((id) => api().setStatus(pid(), id, 'left'), 'care.saved'),
    cancel: visitAction((id) => api().setStatus(pid(), id, 'cancelled'), 'care.saved'),
    amend: (noteId) => { c().amend = noteId || null; render(); },
    emergencyIn: async (patient) => { try { await checkIn(patient, { emergency: true }, 'care.emergencyCreated'); } catch (err) { fail(err); } },
    day: (delta) => {
      const a = c().appts; if (!a) return;
      loadAppts(Number(delta) === 0 ? a.today : haitiDay(new Date(Date.parse(`${a.day}T15:00:00Z`) + Number(delta) * 864e5)));
    },
    arrive: async (id) => {
      const x = c().appts?.list?.find((y) => y.id === id); if (!x) return;
      try { await checkIn(x.patient.id, { appointment: id, service: x.service_id }, 'care.checkedIn'); } catch (err) { fail(err); }
    },
    noShow: async (id) => { try { await api().setAppointment(pid(), id, 'no_show'); loadAppts(); } catch (err) { fail(err); } },
    rxMore: () => keepRxForm(() => { c().rxLines = Math.min(20, (c().rxLines || 1) + 1); c().rxOpen = true; }),
    rxLess: () => keepRxForm(() => { c().rxLines = Math.max(1, (c().rxLines || 1) - 1); c().rxOpen = true; }),
    printRx: (id) => { Object.assign(c(), { printRx: id, printRef: null, printLab: null, printVax: null, printPreg: null, printChronic: null }); render(); window.print(); },
    printRef: (id) => { Object.assign(c(), { printRef: id, printRx: null, printLab: null, printVax: null, printPreg: null, printChronic: null }); render(); window.print(); },
    printLab: (id) => { Object.assign(c(), { printLab: id, printRx: null, printRef: null, printVax: null, printPreg: null, printChronic: null }); render(); window.print(); },
    printVax: (id) => { Object.assign(c(), { printVax: id, printRx: null, printRef: null, printLab: null, printPreg: null, printChronic: null }); render(); window.print(); },
    printChronic: (id) => { Object.assign(c(), { printChronic: id, printRx: null, printRef: null, printLab: null, printVax: null, printPreg: null }); render(); window.print(); },
    rxPick: (v) => { const [line, product] = v.split('|'); pickRx(line, product); },
    rxScan: () => openScanner((code) => openRxCode(code)),
    linkMake: async () => {
      if (c().linkBusy) return;
      const id = c().linkFor; c().linkBusy = true;
      // Lyen an ak kòd la rete nan memwa paj la sèlman: sèvè a pa ka montre yo ankò
      try { const made = await api().linkMake(pid(), id); if (c().linkFor === id) { c().link = { state: 'open', made }; redraw(); } } catch (err) { toast(t(err.key || 'error.generic')); }
      finally { c().linkBusy = false; }
    },
    linkCopy: () => navigator.clipboard?.writeText(linkUrl(c().link.made.token)).then(() => toast(t('plk.copied'), null, 'ok'), () => {}),
    linkClose: async () => { const id = c().linkFor; try { await api().linkClose(pid(), id); toast(t('plk.closed'), null, 'ok'); } catch (err) { return toast(t(err.key || 'error.generic')); } return loadLink(id); },
    chronicForm: (id) => { c().chronicForm = c().chronicForm === id ? null : id; c().chronicOp = null; redraw(); },
    chronicPick: (k) => { c().chronicPick = k; redraw(); },
    printPreg: (id) => { Object.assign(c(), { printPreg: id, printRx: null, printRef: null, printLab: null, printVax: null, printChronic: null }); render(); window.print(); },
    printReport: () => window.print(),
    csvReport: () => {
      const r = c().report; if (!r) return;
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([reportCsv(r)], { type: 'text/csv;charset=utf-8' })), download: `rapo-${r.month}.csv` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    vaxTab: (k) => { c().vaxTab = k; loadVaxScreen(); },
    openDoc: async (id) => {
      const w = window.open('', '_blank');   // louvri fenèt la touswit (anvan await) pou navigatè a pa bloke l
      try {
        const url = await api().openDoc(pid(), id);
        if (w) w.location.href = url; else location.assign(url);
      } catch (err) { w?.close(); fail(err); }
    },
    // Òdonans klinik la nan panye famasi entèn lan: vant lan bese stock la epi make òdonans lan "bay"
    rxToCart: (id) => {
      const r = c().rxq?.find((x) => x.id === id); if (!r) return;
      if (state.cart.size && state.rxSale?.id !== id) return toast(t('sale.finishFirst'));
      state.cart.clear(); state.rxSale = null;
      const x = { id, name: `${r.patient.last_name.toUpperCase()} ${r.patient.first_name}`, lines: {}, need: {}, total: r.lines.length }; let short = 0;
      r.lines.forEach((l, i) => {
        const n = rxNeed(state, l); if (n.take < n.ask) short++;
        if (!n.take || !addUnit(`${n.p.id}|base`)) return;
        const k = cartKey(n.p.id); if (state.cart.has(k)) state.cart.set(k, Math.min(n.have, state.cart.get(k) - 1 + n.take));
        x.lines[i] = n.p.id; x.need[n.p.id] = (x.need[n.p.id] || 0) + n.ask;
      });
      state.rxSale = x; location.hash = '#/sell'; toast(t(short ? 'rx.cartShort' : 'rx.cartReady', { n: short }), null, short ? undefined : 'ok');
    },
    openPharmacy: async () => {
      try {
        await api().setPharmacy(pid(), state.user.id, true); state.account.pharmacy = true; setInsidePharmacy(true);
        render(); toast(t('inside.opened'), null, 'ok'); loadRxQueue();
      } catch (err) { fail(err); }
    },
    dispense: async (id) => {
      try { await api().dispense(pid(), id); toast(t('rx.dispensedOk'), null, 'ok'); await loadRxQueue(); } catch (err) { fail(err); }
    },
    labTab: (k) => { c().labTab = k; c().labFocus = null; loadLab(); },
    labAll: () => { c().labFocus = null; redraw(); },
    labScan: () => openScanner(findSample),
    // San re-desine: sa moun nan te ekri nan lòt onglè yo pa efase
    visitTab: (k) => {
      c().visitTab = { id: location.hash.split('/').pop(), tab: k };
      document.querySelector('.vtabs')?.setAttribute('data-on', k);
      document.querySelectorAll('.vtabbar button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === k)));
      const top = (document.querySelector('.vtabs')?.getBoundingClientRect().top || 0) + window.scrollY - 70; // onglè a tounen anlè, pa nan mitan
      if (window.scrollY > top) window.scrollTo({ top });
    },
    labSeed: async () => {
      try { const n = await api().seedLab(pid()); toast(t('lab.seeded', { n }), null, 'ok'); await loadLabCat(); } catch (err) { fail(err); }
    },
    apptCancel: async (id) => { try { await api().setAppointment(pid(), id, 'cancelled'); loadAppts(); } catch (err) { fail(err); } },
  };
  return {
    api,
    reset() { request++; clearInterval(timer); timer = null; state.clinic = fresh(); },
    async entered() {
      const [route, kind, id] = sub();
      c().error = '';
      if (route === 'services') return loadSetup();
      if (route === 'rx') return loadRxQueue();
      if (route === 'rxcode') { c().rxCode = null; return redraw(); }
      if (route === 'lab' || labHome()) return loadLab();
      if (route === 'vax') return loadVaxScreen();
      if (route === 'chronic') { c().chronicList = null; c().chronicForm = null; return loadChronicList(); }
      if (route === 'report') return loadReport();
      if (route === 'queue') {
        poll(); loadClinicians();
        if (kind === 'v') { c().amend = null; return openVisit(id); }
        return loadQueue();
      }
      if (route === 'appointments') {
        loadClinicians(); if (!c().setup) loadSetup();
        if (kind === 'new') { c().appts ||= { today: haitiDay(), day: haitiDay(), list: null }; return openFile(id); }
        if (kind === 'remind') return loadRemind();
        return loadAppts();
      }
      if (kind === 'p' || kind === 'edit') return openFile(id);
      if (kind === 'new') { c().op = null; c().dupes = null; return render(); }
      if (!c().results) search('');
      // Akèy: endikatè jounen an (fil datant + randevou jodi a)
      if (clinicHome() && state.account) { loadQueue(); loadAppts(haitiDay()); }
    },
    click: (name, value) => actions[name]?.(value),
    async submit(kind, data) {
      const x = c();
      if (kind === 'search') return search(data.q.trim());
      if (kind === 'rxCode') return openRxCode(data.code);
      if (kind === 'rxFind') {
        const p = (state.inv.data?.products || []).find((y) => y.status === 'active' && y.name === data.product.trim());
        return p ? pickRx(data.line, p.id) : toast(t('rxc.noProduct'));
      }
      if (kind === 'rxGive' || kind === 'rxUndo') {
        const code = x.rxCode.data.code, ids = Object.keys(data).filter((k) => k.startsWith('line_')).map((k) => Number(data[k]));
        if (kind === 'rxGive' && !ids.length) return toast(t('rxc.pick'));
        x.rxCode = { code, data: kind === 'rxGive' ? await api().rxCodeGive(pid(), code, ids) : await api().rxCodeUndo(pid(), code, Number(data.line), data.reason.trim()) };
        toast(t('ctl.saved'), null, 'ok'); return redraw();
      }
      if (kind === 'patient') return save(patientFrom(data), false);
      if (kind === 'department') { await api().saveDepartment(pid(), { name: data.name.trim(), active: true }); toast(t('clinic.saved'), null, 'ok'); return loadSetup(); }
      if (kind === 'service') {
        await api().saveService(pid(), { name: data.name.trim(), department: data.department || null, price: Math.round(Number(data.price || 0) * 100), currency: data.currency || 'HTG', active: true });
        toast(t('clinic.saved'), null, 'ok'); return loadSetup();
      }
      if (kind === 'checkin') return checkIn(data.patient, { service: data.service || null }, 'care.checkedIn');
      if (kind === 'triage' || kind === 'vitals') {
        const v = vitalsFrom(data);
        if (('bp_sys' in v) !== ('bp_dia' in v)) throw bad('care.bpBoth');
        if (kind === 'vitals' && !Object.keys(v).length) throw bad('inv.err.vitals_empty');
        if (kind === 'triage') await api().triage(pid(), crypto.randomUUID(), data.visit, data.priority, (data.reason || '').trim(), v);
        else await api().vitals(pid(), crypto.randomUUID(), data.visit, v);
        return afterVisit(kind === 'triage' ? 'care.triaged' : 'care.saved');
      }
      if (kind === 'note') {
        const note = Object.fromEntries(['subjective', 'objective', 'assessment', 'plan', 'diagnosis', 'icd10', 'amends', 'amend_reason'].map((k) => [k, (data[k] || '').trim()]));
        await api().saveNote(pid(), crypto.randomUUID(), x.visit.id, note);
        x.amend = null;
        return afterVisit('care.noteSaved');
      }
      if (kind === 'allergy') {
        await api().saveAllergy(pid(), crypto.randomUUID(), data.patient, { substance: data.substance.trim(), reaction: (data.reaction || '').trim(), severity: data.severity });
        toast(t('rx.allergySaved'), null, 'ok'); return loadMeds(data.patient, true);
      }
      if (kind === 'allergyRemove') { await api().removeAllergy(pid(), data.id, data.reason.trim()); toast(t('care.saved'), null, 'ok'); return loadMeds(x.medsFor, true); }
      if (kind === 'rxCancel') { await api().cancelRx(pid(), data.id, data.reason.trim()); toast(t('care.saved'), null, 'ok'); return loadMeds(x.medsFor, true); }
      if (kind === 'rx') {
        const lines = rxLinesFrom(data, x.rxLines || 1, state.products);
        x.rxOp ||= crypto.randomUUID();
        try {
          await api().prescribe(pid(), x.rxOp, data.visit, lines, (data.override || '').trim());
        } catch (err) {
          x.rxOp = null;   // yon lòt esè (ak rezon an oswa korije) se yon lòt operasyon
          if (err.key !== 'inv.err.allergy_conflict') throw err;
          let hits = []; try { hits = JSON.parse(err.details || '[]'); } catch { /* lis la pa obligatwa pou montre avètisman an */ }
          return keepRxForm(() => { x.rxConflict = hits; x.rxOpen = true; });
        }
        Object.assign(x, { rxOp: null, rxConflict: null, rxLines: 1, rxOpen: false });
        toast(t('rx.saved'), null, 'ok');
        return loadMeds(x.medsFor, true);
      }
      if (kind === 'labOrder') {
        const tests = [...document.querySelectorAll('#main form[data-form="cl:labOrder"] input[name="test"]:checked')].map((el) => el.value);
        if (!tests.length) throw bad('lab.pickOne');
        x.labOp ||= crypto.randomUUID();
        try { await api().orderLab(pid(), x.labOp, data.visit, tests, data.urgent === '1', (data.note || '').trim()); } finally { x.labOp = null; }
        toast(t('lab.sent'), null, 'ok'); return loadLabs(x.labsFor, true);
      }
      if (kind === 'labWalkIn') {
        const tests = [...document.querySelectorAll('#main form[data-form="cl:labWalkIn"] input[name="test"]:checked')].map((el) => el.value);
        if (!tests.length) throw bad('lab.pickOne');
        x.labOp ||= crypto.randomUUID();
        try { await api().labWalkIn(pid(), x.labOp, data.patient, tests, data.urgent === '1', (data.note || '').trim(), (data.prescriber || '').trim()); } finally { x.labOp = null; }
        toast(t('lab.sent'), null, 'ok'); return loadLabs(data.patient, true);
      }
      if (kind === 'labLabel') {
        Object.assign(x, { printLab: null, printSample: { id: data.id, format: data.format === 'letter' ? 'letter' : 'roll', copies: Math.min(20, Math.max(1, Math.trunc(Number(data.copies)) || 1)) } });
        render(); window.print(); return;
      }
      if (kind === 'labCancel') { await api().cancelLab(pid(), data.id, data.reason.trim()); toast(t('care.saved'), null, 'ok'); return loadLabs(x.labsFor, true); }
      if (kind === 'labResult') {
        const r = await api().labResult(pid(), crypto.randomUUID(), data.item, data.value.trim(), (data.reason || '').trim());
        toast(t(/^critical/.test(r.flag) ? 'lab.savedCritical' : 'lab.saved'), null, /^critical/.test(r.flag) ? undefined : 'ok');
        return loadLab();
      }
      if (kind === 'labTest') {
        const n = (k) => String(data[k] ?? '').trim().replace(',', '.');
        await api().saveLabTest(pid(), { id: data.id || null, name: data.name.trim(), kind: data.kind, unit: (data.unit || '').trim(), ref_low: n('ref_low'), ref_high: n('ref_high'),
          ref_low_f: n('ref_low_f'), ref_high_f: n('ref_high_f'), crit_low: n('crit_low'), crit_high: n('crit_high'), normal_text: (data.normal_text || '').trim(),
          price_minor: Math.round(Number(n('price') || 0) * 100), currency: data.currency || 'HTG', is_active: data.id ? data.is_active === '1' : true })
          .catch((err) => { throw err.key === 'inv.err.duplicate_name' ? bad('lab.duplicate') : err; });
        toast(t('clinic.saved'), null, 'ok'); return loadLabCat();
      }
      if (kind === 'ref') {
        const ref = Object.fromEntries(['to_facility', 'to_service', 'urgency', 'reason', 'summary'].map((k) => [k, (data[k] || '').trim()]));
        x.refOp ||= crypto.randomUUID();
        try { await api().refer(pid(), x.refOp, data.visit, ref); } finally { x.refOp = null; }
        toast(t('ref.saved'), null, 'ok'); return loadRecords(x.recordsFor, true);
      }
      if (kind === 'refClose') { await api().closeRef(pid(), data.id, data.status, data.outcome.trim()); toast(t('care.saved'), null, 'ok'); return loadRecords(x.recordsFor, true); }
      if (kind === 'doc') {
        const file = data.file;
        if (!file?.size) throw bad('doc.pick');
        if (!DOC_TYPES.includes(file.type)) throw bad('doc.badType');
        if (file.size > MAX_DOC) throw bad('doc.tooBig');
        await api().uploadDoc(pid(), crypto.randomUUID(), data.patient, x.visit?.patient.id === data.patient ? x.visit.id : null, file, { title: data.title.trim(), kind: data.kind });
        toast(t('doc.saved'), null, 'ok'); return loadRecords(data.patient, true);
      }
      if (kind === 'docRemove') { await api().removeDoc(pid(), data.id, data.reason.trim()); toast(t('care.saved'), null, 'ok'); return loadRecords(x.recordsFor, true); }
      if (kind === 'vaxGive') {
        const away = data.elsewhere === '1', lot = (data.lot || '').trim();
        if (!away && (!lot || !data.site)) throw bad('vax.needLot');
        const dose = { vaccine_id: data.vaccine_id, given_on: data.given_on, elsewhere: away, lot: away ? lot || null : lot, site: data.site || null, expires_on: data.expires_on || null };
        x.vaxOp ||= crypto.randomUUID();
        try {
          await api().giveVaccine(pid(), x.vaxOp, data.patient, dose, (data.override || '').trim());
        } catch (err) {
          x.vaxOp = null;   // ak rezon an, se yon lòt operasyon
          if (err.key !== 'inv.err.vaccine_early') throw err;
          let min = null; try { min = JSON.parse(err.details || '{}').min_on; } catch { /* dat la pa obligatwa */ }
          return keepRxForm(() => { x.vaxEarly = { min_on: min, vaccine_id: data.vaccine_id }; }, 'vaxGive');
        }
        x.vaxEarly = null; x.vaxOp = null;
        toast(t('vax.saved'), null, 'ok'); return loadVax(data.patient, true);
      }
      if (kind === 'vaxVoid') { await api().voidVaccination(pid(), Number(data.id), data.reason.trim()); toast(t('care.saved'), null, 'ok'); return loadVax(x.vaxFor, true); }
      if (kind === 'vaccine') {
        const f = { week: 7, month: 30.4375, day: 1 }[data.unit] || 1;
        const d = (k, mul = f) => (String(data[k] ?? '').trim() === '' ? null : Math.round(Number(data[k]) * mul));
        await api().saveVaccine(pid(), { id: data.id || null, series: (data.series || '').trim(), dose_no: data.dose_no === undefined ? undefined : Number(data.dose_no), target: data.target,
          age_days: d('age_days'), min_age_days: d('min_age_days'), max_age_days: d('max_age_days'), min_interval_days: d('min_interval_days', 1),
          source: (data.source || '').trim(), verified_on: data.verified_on || null, is_active: data.id ? data.is_active === '1' : true })
          .catch((err) => { throw err.key === 'inv.err.duplicate_name' ? bad('vax.duplicate') : err; });
        toast(t('clinic.saved'), null, 'ok'); return loadVaxScreen();
      }
      if (kind === 'chronic') {
        await api().saveChronic(pid(), data.patient, { ...data, conditions: Object.keys(data).filter((k) => k.startsWith('c_')).map((k) => k.slice(2)), other: data.other.trim(), notes: data.notes.trim() });
        toast(t('ctl.saved'), null, 'ok'); return loadChronic(data.patient);
      }
      if (kind === 'chronicCheck') {
        const msg = await saveCheck(data);
        document.querySelector('#main form[data-dirty]')?.removeAttribute('data-dirty'); x.chronicForm = null; toast(t(msg), null, 'ok');
        if (msg === 'chr.kept') await queued();
        return sub()[0] === 'chronic' ? loadChronicList() : loadChronic(x.chronicFor);
      }
      if (kind === 'chronicFix' || kind === 'chronicDrop') {
        const old = x.chronicOps.find((o) => o.seq === Number(data.seq));
        if (kind === 'chronicDrop') await discardOp(scopeOf(state), old.seq, data.reason.trim());
        else await reopenOp(scopeOf(state), old.seq, { check: checkFrom({ ...old.payload.check, next_on: data.next_on }, haitiDay()) });
        await queued(); return loadChronicList();
      }
      if (kind === 'chronicVoid') { await api().voidChronicCheck(pid(), data.id, data.reason.trim()); toast(t('ctl.saved'), null, 'ok'); return loadChronic(x.chronicFor); }
      if (kind === 'pregnancy') { await api().savePregnancy(pid(), data.patient, { ...data, history: (data.history || '').trim() }); toast(t('ctl.saved'), null, 'ok'); return loadPreg(data.patient); }
      if (kind === 'prenatal') {
        x.pregOp ||= crypto.randomUUID();
        try { await api().addPrenatal(pid(), x.pregOp, data.pregnancy, { ...data, notes: data.notes.trim() }); } catch (err) { if (err.key?.startsWith('inv.err.')) x.pregOp = null; throw err; }
        x.pregOp = null; toast(t('ctl.saved'), null, 'ok'); return loadPreg(x.pregFor);
      }
      if (kind === 'prenatalVoid') { await api().voidPrenatal(pid(), data.id, data.reason.trim()); toast(t('ctl.saved'), null, 'ok'); return loadPreg(x.pregFor); }
      if (kind === 'prenatalPlan') { await api().savePrenatalPlan(pid(), data.weeks.split(/[^0-9]+/).filter(Boolean).map(Number)); toast(t('ctl.saved'), null, 'ok'); return loadPreg(x.pregFor); }
      if (kind === 'report') { c().reportMonth = data.month; return loadReport(); }
      if (kind === 'assign') { await api().assign(pid(), data.visit, data.user || null); return afterVisit('care.saved'); }
      if (kind === 'downgrade') { await api().downgrade(pid(), data.visit, data.reason.trim()); return afterVisit('care.downgraded'); }
      if (kind === 'appt') {
        await api().saveAppointment(pid(), crypto.randomUUID(), { patient_id: data.patient_id, starts_at: haitiToIso(data.date, data.time),
          service_id: data.service_id || null, clinician_id: data.clinician_id || null, note: (data.note || '').trim() });
        toast(t('care.booked'), null, 'ok');
        c().appts = { today: haitiDay(), day: data.date, list: null };
        location.hash = '#/appointments';
      }
      return undefined;
    },
  };
}
