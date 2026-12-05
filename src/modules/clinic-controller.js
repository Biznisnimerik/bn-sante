// BN Klinik (S3): dosye pasyan (idantite), sèvis ak depatman. Sèvè a (0015_clinic_foundation.sql) verifye tout dwa yo.
import { createMemoryClinic } from '../data/memory-clinic.js';

const fresh = () => ({ query: '', results: null, file: null, dupes: null, draft: null, op: null, setup: null, error: '', loading: false });

export function createClinicController({ state, getBackend, render, toast, t }) {
  state.clinic = fresh();
  let request = 0;
  const c = () => state.clinic;
  const pid = () => state.account?.establishment.id || 'demo';
  let demo = null;
  const api = () => (state.account ? getBackend().clinic : (demo ||= createMemoryClinic()));
  const clinicHome = () => state.account?.establishment.kind === 'clinic' && /^(#\/?(home)?)?$/.test(location.hash);
  const onClinic = () => !state.auth && !state.admin && (/^#\/(patients|services)/.test(location.hash) || clinicHome());
  const sub = () => location.hash.replace('#/', '').split('/');
  const fail = (err) => { c().error = err.key || 'error.generic'; c().loading = false; if (onClinic()) render(); };

  async function search(q = c().query) {
    const mine = ++request;
    c().query = q; c().loading = true; c().error = '';
    try {
      const rows = await api().search(pid(), q);
      if (mine !== request) return;
      c().results = rows; c().loading = false;
      if (onClinic()) render();
    } catch (err) { fail(err); }
  }
  async function openFile(id) {
    if (c().file?.patient.id === id) return;
    c().file = null; c().loading = true; c().error = '';
    try { c().file = await api().file(pid(), id); c().loading = false; if (onClinic()) render(); }
    catch (err) { fail(err); }
  }
  async function loadSetup() {
    try { c().setup = await api().setup(pid()); if (onClinic()) render(); } catch (err) { fail(err); }
  }

  // Fòm pasyan → objè sèvè a. Si moun nan bay yon laj olye dat, nou estime 1e janvye ane a.
  function patientFrom(d) {
    let birth = d.birth_date || null, estimated = false;
    if (!birth && d.age !== '' && d.age !== undefined) {
      const y = new Date().getFullYear() - Number(d.age);
      if (Number.isFinite(y)) { birth = `${y}-01-01`; estimated = true; }
    }
    const keep = ['first_name', 'last_name', 'sex', 'phone', 'nif', 'cin', 'address', 'emergency_name', 'emergency_phone', 'guardian_name'];
    const p = Object.fromEntries(keep.map((k) => [k, (d[k] || '').trim()]));
    return { ...p, id: d.id || null, birth_date: birth, birth_year_estimated: estimated };
  }
  async function save(patient, force) {
    const x = c();
    x.op ||= crypto.randomUUID();
    const r = await api().save(pid(), x.op, patient, force);
    if (r.status === 'possible_duplicate') { x.draft = patient; x.dupes = r.candidates; render(); return; }
    x.op = null; x.draft = null; x.dupes = null; x.results = null; x.file = { patient: r.patient, clinical_access: x.file?.clinical_access };
    toast(t(patient.id ? 'clinic.updated' : 'clinic.created', { no: r.patient.record_no }), null, 'ok');
    location.hash = `#/patients/p/${r.patient.id}`;
  }

  const actions = {
    retry: () => { c().error = ''; search(); },
    keepNew: () => save(c().draft, true),
    cancelDupes: () => { c().dupes = null; render(); },
    clinician: async (userId) => {
      const m = state.team.find((x) => x.user_id === userId);
      if (!m) return;
      try { await api().setClinician(pid(), userId, !m.is_clinician); m.is_clinician = !m.is_clinician; render(); }
      catch (err) { state.teamError = err.key || 'error.generic'; render(); }
    },
  };
  return {
    reset() { request++; state.clinic = fresh(); },
    entered() {
      const [route, kind, id] = sub();
      if (route === 'services') return loadSetup();
      if (kind === 'p' || kind === 'edit') return openFile(id);
      if (kind === 'new') { c().op = null; c().dupes = null; return render(); }
      if (!c().results) search('');
    },
    click: (name, value) => actions[name]?.(value),
    async submit(kind, data) {
      if (kind === 'search') return search(data.q.trim());
      if (kind === 'patient') return save(patientFrom(data), false);
      if (kind === 'department') { await api().saveDepartment(pid(), { name: data.name.trim(), active: true }); toast(t('clinic.saved'), null, 'ok'); return loadSetup(); }
      if (kind === 'service') {
        await api().saveService(pid(), { name: data.name.trim(), department: data.department || null, price: Math.round(Number(data.price || 0) * 100), currency: data.currency || 'HTG', active: true });
        toast(t('clinic.saved'), null, 'ok'); return loadSetup();
      }
      return undefined;
    },
  };
}
