import { createMemoryBilling } from './memory-billing.js';
import { allergyHits, isHighAlert, medKey, DOSE_UNITS, ROUTES } from '../core/meds.js';

// Klinik an memwa pou vèsyon demonstrasyon an (menm repons ak RPC 0015_clinic_foundation.sql ak 0017_clinic_visits.sql yo).
export function createMemoryClinic({ clinical = false } = {}) {
  const patients = [], departments = [], services = [], ops = new Map();
  const visits = [], appts = [], allergies = [], rxs = [];
  let seq = 0, ticket = 0;
  const me = 'demo@bn-sante.ht';
  const fail = (code) => { throw Object.assign(new Error(code), { key: `inv.err.${code}` }); };
  const OPEN = ['waiting', 'triaged', 'in_consult'];
  const RANK = { red: 1, orange: 2, yellow: 3, green: 4 };
  const today = () => new Date().toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10);
  const pat = (id) => patients.find((p) => p.id === id);
  const svc = (id) => services.find((x) => x.id === id)?.name || null;
  const vjson = (v) => ({ id: v.id, patient: copy(pat(v.patient_id)), ticket_no: v.ticket_no, visit_date: v.visit_date, status: v.status, priority: v.priority,
    is_emergency: v.is_emergency, reason: v.reason, service: svc(v.service_id), clinician_id: v.clinician_id, clinician: v.clinician_id ? me : null,
    arrived_at: v.arrived_at, triaged_at: v.triaged_at, started_at: v.started_at, ended_at: v.ended_at });
  const visit = (id) => visits.find((v) => v.id === id) || fail('not_found');
  const once = (op, run) => { if (ops.has(op)) return copy(ops.get(op)); const r = run(); ops.set(op, r); return copy(r); };
  const now = () => new Date().toISOString();
  const ajson = (a) => ({ ...copy(a), patient: copy(pat(a.patient_id)), service: svc(a.service_id), clinician: a.clinician_id ? me : null });
  const year = () => new Date().getFullYear();
  const low = (x) => String(x || '').toLowerCase();
  const digits = (x) => String(x || '').replace(/\D/g, '');
  const copy = (x) => JSON.parse(JSON.stringify(x));
  // Fakti otomatik nan check-in (0019_clinic_billing.sql)
  const billing = createMemoryBilling({ visit, patient: pat, service: (id) => services.find((x) => x.id === id) });
  return {
    billing,
    async search(_id, q) {
      const s = low(q).trim(), d = digits(q);
      return copy(patients.filter((p) => !s || p.record_no === q.trim() || low(`${p.last_name} ${p.first_name}`).includes(s)
        || low(`${p.first_name} ${p.last_name}`).includes(s) || (d.length >= 6 && digits(p.phone).includes(d))).slice(0, 30));
    },
    async file(_id, pid) {
      const p = patients.find((x) => x.id === pid);
      if (!p) throw Object.assign(new Error('not found'), { key: 'inv.err.not_found' });
      return { patient: copy(p), clinical_access: clinical };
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
    async queue() {
      const d = today();
      const list = visits.filter((v) => v.visit_date === d || OPEN.includes(v.status)).sort((a, b) =>
        (!OPEN.includes(a.status)) - (!OPEN.includes(b.status)) || b.is_emergency - a.is_emergency || (RANK[a.priority] || 5) - (RANK[b.priority] || 5) || a.arrived_at.localeCompare(b.arrived_at));
      return { today: d, visits: list.map(vjson) };
    },
    async checkIn(_id, op, pid, x = {}) {
      return once(op, () => {
        const open = visits.find((v) => v.patient_id === pid && OPEN.includes(v.status));
        if (open) { if (x.emergency && !open.is_emergency) { open.is_emergency = true; open.events.push({ action: 'flag', at: now(), by: me }); } return { status: 'already_open', visit: vjson(open) }; }
        const a = x.appointment ? appts.find((y) => y.id === x.appointment && y.status === 'booked') || fail('appointment_state') : null;
        if (a) a.status = 'arrived';
        const v = { id: crypto.randomUUID(), patient_id: pid, visit_date: today(), ticket_no: ++ticket, status: 'waiting', priority: null, is_emergency: Boolean(x.emergency),
          reason: null, service_id: x.service || null, clinician_id: a?.clinician_id || null, arrived_at: now(), triaged_at: null, started_at: null, ended_at: null,
          vitals: [], notes: [], events: x.emergency ? [{ action: 'flag', at: now(), by: me }] : [] };
        visits.push(v);
        billing.ensure(v.id);
        return { status: 'saved', visit: vjson(v) };
      });
    },
    async triage(_id, op, vid, priority, reason, vitals) {
      return once(op, () => {
        const v = visit(vid);
        if (!RANK[priority]) fail('priority');
        if (vitals && Object.values(vitals).some((x) => x !== '' && x != null)) v.vitals.push({ ...vitals, at: now(), by: me });
        if (priority === 'red' && !v.is_emergency) v.events.push({ action: 'flag', reason: 'triage', at: now(), by: me });
        Object.assign(v, { priority, reason: reason?.trim() || v.reason, status: v.status === 'waiting' ? 'triaged' : v.status, triaged_at: v.triaged_at || now(), is_emergency: v.is_emergency || priority === 'red' });
        return { status: 'saved', visit: vjson(v) };
      });
    },
    async vitals(_id, op, vid, vitals) { return once(op, () => { visit(vid).vitals.push({ ...vitals, at: now(), by: me }); return { status: 'saved' }; }); },
    async flag(_id, vid) { const v = visit(vid); if (!v.is_emergency) { v.is_emergency = true; v.events.push({ action: 'flag', at: now(), by: me }); } return vjson(v); },
    async downgrade(_id, vid, reason) {
      const v = visit(vid);
      if (String(reason || '').trim().length < 3) fail('reason_required');
      Object.assign(v, { is_emergency: false, priority: v.priority === 'red' ? 'orange' : v.priority });
      v.events.push({ action: 'downgrade', reason, at: now(), by: me });
      return vjson(v);
    },
    async setStatus(_id, vid, status) {
      const v = visit(vid);
      if (status === 'in_consult' && ['waiting', 'triaged'].includes(v.status)) Object.assign(v, { status, started_at: now() });
      else if (status === 'done' && OPEN.includes(v.status)) Object.assign(v, { status, ended_at: now(), started_at: v.started_at || now() });
      else if (['left', 'cancelled'].includes(status) && ['waiting', 'triaged'].includes(v.status)) Object.assign(v, { status, ended_at: now() });
      else fail('visit_state');
      return vjson(v);
    },
    async assign(_id, vid, user) { const v = visit(vid); v.clinician_id = user || null; return vjson(v); },
    async clinicians() { return []; },
    async saveNote(_id, op, vid, note) {
      return once(op, () => {
        const v = visit(vid);
        if (!['subjective', 'objective', 'assessment', 'plan', 'diagnosis'].some((k) => String(note[k] || '').trim())) fail('note_invalid');
        if (note.amends && String(note.amend_reason || '').trim().length < 3) fail('note_invalid');
        const n = { ...note, icd10: note.icd10 ? note.icd10.toUpperCase() : null, id: crypto.randomUUID(), at: now(), author: me };
        v.notes.push(n);
        return { status: 'saved', id: n.id };
      });
    },
    async clinical(_id, pid) {
      return copy(visits.filter((v) => v.patient_id === pid).sort((a, b) => b.arrived_at.localeCompare(a.arrived_at))
        .map((v) => ({ ...vjson(v), vitals: v.vitals, notes: v.notes, emergency: v.events })));
    },
    async appointments(_id, day) {
      return appts.filter((a) => new Date(a.starts_at).toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10) === day)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map(ajson);
    },
    async saveAppointment(_id, op, x) {
      return once(op, () => {
        if (!x.starts_at || Number.isNaN(Date.parse(x.starts_at))) fail('appointment_time');
        let a = x.id ? appts.find((y) => y.id === x.id && y.status === 'booked') || fail('appointment_state') : null;
        if (a) Object.assign(a, x);
        else { a = { duration_min: 15, ...x, id: crypto.randomUUID(), status: 'booked' }; appts.push(a); }
        return { status: 'saved', appointment: ajson(a) };
      });
    },
    // Alèji ak preskripsyon (menm repons ak 0021_clinic_prescriptions.sql)
    async meds(_id, pid) {
      return copy({ allergies: allergies.filter((a) => a.patient_id === pid).sort((a, b) => b.is_active - a.is_active || b.at.localeCompare(a.at)),
        prescriptions: rxs.filter((r) => r.patient_id === pid).sort((a, b) => b.at.localeCompare(a.at)) });
    },
    async saveAllergy(_id, op, pid, x) {
      return once(op, () => {
        const s = String(x.substance || '').trim();
        if (s.length < 2) fail('allergy_invalid');
        if (allergies.some((a) => a.patient_id === pid && a.is_active && medKey(a.substance) === medKey(s))) fail('allergy_exists');
        const a = { id: crypto.randomUUID(), patient_id: pid, substance: s, reaction: x.reaction || null, severity: x.severity || 'unknown', is_active: true, removed_reason: null, at: now(), removed_at: null };
        allergies.push(a);
        return { status: 'saved', allergy: a };
      });
    },
    async removeAllergy(_id, aid, reason) {
      if (String(reason || '').trim().length < 3) fail('reason_required');
      const a = allergies.find((y) => y.id === aid && y.is_active) || fail('not_found');
      Object.assign(a, { is_active: false, removed_reason: reason.trim(), removed_at: now() });
      return copy(a);
    },
    async prescribe(_id, op, vid, lines, override) {
      return once(op, () => {
        const v = visit(vid);
        if (!Array.isArray(lines) || !lines.length || lines.length > 20) fail('rx_invalid');
        for (const l of lines) if (String(l.drug || '').trim().length < 2 || !(Number(l.dose) > 0) || !DOSE_UNITS.includes(l.dose_unit) || !ROUTES.includes(l.route) || !String(l.frequency || '').trim()) fail('rx_invalid');
        const mine = allergies.filter((a) => a.patient_id === v.patient_id);
        const hits = lines.map((l) => ({ drug: l.drug.trim(), allergies: allergyHits(mine, l.drug) })).filter((h) => h.allergies.length);
        if (hits.length && String(override || '').trim().length < 3) throw Object.assign(new Error('allergy_conflict'), { key: 'inv.err.allergy_conflict', details: JSON.stringify(hits) });
        const n = rxs.length + 1;
        const r = { id: crypto.randomUUID(), rx_no: `${year()}-${String(n).padStart(6, '0')}`, visit_id: vid, patient_id: v.patient_id, status: 'active',
          allergy_override: hits.length ? override.trim() : null, cancel_reason: null, at: now(), closed_at: null, prescriber: me,
          lines: lines.map((l) => ({ ...l, drug: l.drug.trim(), dose: Number(l.dose), high_alert: isHighAlert(l.drug) })) };
        rxs.push(r);
        return { status: 'saved', prescription: r, conflicts: hits };
      });
    },
    async cancelRx(_id, rid, reason) {
      if (String(reason || '').trim().length < 3) fail('reason_required');
      const r = rxs.find((y) => y.id === rid && y.status === 'active') || fail('rx_state');
      Object.assign(r, { status: 'cancelled', cancel_reason: reason.trim(), closed_at: now() });
      return copy(r);
    },
    async rxQueue() {
      return copy(rxs.filter((r) => r.status === 'active').map((r) => ({ ...r, patient: pat(r.patient_id),
        allergies: allergies.filter((a) => a.patient_id === r.patient_id && a.is_active).map((a) => a.substance).sort() })));
    },
    async dispense(_id, rid) {
      const r = rxs.find((y) => y.id === rid && y.status === 'active') || fail('rx_state');
      Object.assign(r, { status: 'dispensed', closed_at: now() });
      return copy(r);
    },
    async setAppointment(_id, aid, status) {
      const a = appts.find((y) => y.id === aid && y.status === 'booked') || fail('appointment_state');
      a.status = status;
      return ajson(a);
    },
  };
}
