// Klinik an memwa pou vèsyon demonstrasyon an (menm repons ak RPC 0015_clinic_foundation.sql yo).
export function createMemoryClinic() {
  const patients = [], departments = [], services = [], ops = new Map();
  let seq = 0;
  const year = () => new Date().getFullYear();
  const low = (x) => String(x || '').toLowerCase();
  const digits = (x) => String(x || '').replace(/\D/g, '');
  const copy = (x) => JSON.parse(JSON.stringify(x));
  return {
    async search(_id, q) {
      const s = low(q).trim(), d = digits(q);
      return copy(patients.filter((p) => !s || p.record_no === q.trim() || low(`${p.last_name} ${p.first_name}`).includes(s)
        || low(`${p.first_name} ${p.last_name}`).includes(s) || (d.length >= 6 && digits(p.phone).includes(d))).slice(0, 30));
    },
    async file(_id, pid) {
      const p = patients.find((x) => x.id === pid);
      if (!p) throw Object.assign(new Error('not found'), { key: 'inv.err.not_found' });
      return { patient: copy(p), clinical_access: false };
    },
    async save(_id, op, patient, force) {
      if (ops.has(op)) return copy(ops.get(op));
      if (!patient.id && !force) {
        const dup = patients.filter((p) => low(p.first_name) === low(patient.first_name) && low(p.last_name) === low(patient.last_name)
          && ((patient.birth_date && p.birth_date === patient.birth_date) || (patient.phone && digits(p.phone) === digits(patient.phone))));
        if (dup.length) return { status: 'possible_duplicate', candidates: copy(dup) };
      }
      let p;
      if (patient.id) { p = patients.find((x) => x.id === patient.id); Object.assign(p, patient); }
      else {
        p = { ...patient, id: crypto.randomUUID(), record_no: `${year()}-${String(++seq).padStart(6, '0')}`, is_active: true, created_at: new Date().toISOString() };
        patients.unshift(p);
      }
      const r = { status: 'saved', patient: copy(p) };
      ops.set(op, r);
      return r;
    },
    async setup() { return { departments: copy(departments), services: copy(services) }; },
    async saveDepartment(_id, x) { const d = { id: crypto.randomUUID(), name: x.name, is_active: true }; departments.push(d); return d.id; },
    async saveService(_id, x) { const v = { id: crypto.randomUUID(), name: x.name, department_id: x.department, price_minor: x.price, currency: x.currency, is_active: true }; services.push(v); return v.id; },
    async setClinician() {},
  };
}
