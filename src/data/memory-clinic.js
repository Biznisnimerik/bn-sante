import { dueFrom } from '../core/pregnancy.js';
import { latest } from '../core/chronic.js';
import { createMemoryBilling } from './memory-billing.js';
import { allergyHits, isHighAlert, medKey, DOSE_UNITS, ROUTES } from '../core/meds.js';
import { labFlag, LAB_SEED } from '../core/lab.js';

// Klinik an memwa pou vèsyon demonstrasyon an (menm repons ak RPC 0015_clinic_foundation.sql ak 0017_clinic_visits.sql yo).
export function createMemoryClinic({ clinical = false } = {}) {
  const patients = [], departments = [], services = [], ops = new Map();
  let pregWeeks = [];
  const links = new Map();
  const chronics = [], pregs = [], visits = [], appts = [], allergies = [], rxs = [], labTests = [], labOrders = [], refs = [], docs = [], vaccines = [], vaxDoses = [];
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
  // Dat 'YYYY-MM-DD' + n jou; laj an ane konplè (menm jan ak age() Postgres)
  const plus = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const yearsAt = (b, on) => { let y = Number(on.slice(0, 4)) - Number(b.slice(0, 4)); if (on.slice(5) < b.slice(5)) y -= 1; return y; };
  const live = (pid) => vaxDoses.filter((d) => d.patient_id === pid && !d.void);
  const prevOn = (pid, c) => live(pid).filter((d) => { const v = vaccines.find((y) => y.id === d.vaccine_id); return low(v.series) === low(c.series) && v.dose_no < c.dose_no; })
    .map((d) => d.given_on).sort().pop() || null;
  // Menm kalkil ak private.vaccine_plan (0025)
  function vaxPlan(pid) {
    const p = pat(pid), t0 = today(), mine = live(pid);
    return vaccines.filter((c) => c.is_active || mine.some((d) => d.vaccine_id === c.id))
      .sort((a, b) => a.target.localeCompare(b.target) || (a.age_days || 0) - (b.age_days || 0) || low(a.series).localeCompare(low(b.series)) || a.dose_no - b.dose_no)
      .map((c) => {
        const g = mine.filter((d) => d.vaccine_id === c.id).sort((a, b) => b.given_on.localeCompare(a.given_on) || b.id - a.id)[0];
        const prev = prevOn(pid, c);
        let due = null;
        if (c.target === 'child' && p.birth_date) { due = plus(p.birth_date, c.age_days); const iv = prev ? plus(prev, c.min_interval_days || 0) : null; if (iv && iv > due) due = iv; }
        const status = g ? 'given' : c.target !== 'child' ? 'manual' : !due ? 'unknown' : c.max_age_days != null && t0 > plus(p.birth_date, c.max_age_days) ? 'missed'
          : t0 < due ? 'upcoming' : t0 <= plus(due, 28) ? 'due' : 'overdue';
        return { vaccine: copy(c), due_on: due, status, dose: g ? { id: g.id, given_on: g.given_on, elsewhere: g.elsewhere, lot: g.lot, site: g.site, early_reason: g.early_reason, visit_id: g.visit_id, by: g.by } : null };
      });
  }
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
    async setPharmacy() {},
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
    async syncVisit(id, op, x) {
      const r = await this.save(id, op, x.patient, Boolean(x.is_new));
      if (r.status === 'possible_duplicate') throw Object.assign(new Error('dup'), { key: 'inv.err.offline_duplicate', details: JSON.stringify(r.candidates) });
      for (const substance of x.allergies) await this.saveAllergy(id, crypto.randomUUID(), r.patient.id, { substance, severity: 'unknown' });
      const { visit } = await this.checkIn(id, crypto.randomUUID(), r.patient.id);
      if (Object.keys(x.vitals).length) await this.vitals(id, crypto.randomUUID(), visit.id, x.vitals);
      if (x.lines.length) await this.prescribe(id, crypto.randomUUID(), visit.id, x.lines, x.override);
      return { status: 'saved', visit: visit.id };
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
          lines: lines.map((l) => ({ ...l, drug: l.drug.trim(), dose: Number(l.dose), high_alert: isHighAlert(l.drug), id: ++seq, given: null })),
          code: Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[b & 31]).join('') };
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
    // Kòd òdonans (0040): nan demo a klinik la ak famasi a pataje menm memwa a
    async rxCodeOpen(_id, code) {
      const r = rxs.find((x) => x.code === String(code).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'));
      if (!r) return { status: 'not_found' };
      const p = pat(r.patient_id);
      return copy({ status: r.status, code: r.code, rx_no: r.rx_no, at: r.at, clinic: { name: 'Klinik Egzanp', phone: '' }, patient: { first_name: p.first_name, last_name: p.last_name }, lines: r.lines.map((l) => ({ ...l, given: l.given && { at: l.given.at, here: true } })) });
    },
    async rxCodeGive(id, code, ids) {
      const r = rxs.find((x) => x.code === code) || fail('not_found');
      if (r.status !== 'active') fail('rx_state');
      if (!ids.length) fail('rx_invalid');
      for (const l of r.lines) if (ids.includes(l.id)) l.given ||= { at: now(), by: 'Famasi Egzanp' };
      return this.rxCodeOpen(id, code);
    },
    async rxCodeUndo(id, code, line) { rxs.find((x) => x.code === code).lines.find((l) => l.id === line).given = null; return this.rxCodeOpen(id, code); },
    async rxQueue() {
      return copy(rxs.filter((r) => r.status === 'active').map((r) => ({ ...r, patient: pat(r.patient_id),
        allergies: allergies.filter((a) => a.patient_id === r.patient_id && a.is_active).map((a) => a.substance).sort() })));
    },
    async dispense(_id, rid) {
      const r = rxs.find((y) => y.id === rid && y.status === 'active') || fail('rx_state');
      Object.assign(r, { status: 'dispensed', closed_at: now() });
      return copy(r);
    },
    // Laboratwa (menm repons ak 0022_clinic_lab.sql)
    async labCatalog() { return copy([...labTests].sort((a, b) => b.is_active - a.is_active || a.name.localeCompare(b.name))); },
    async seedLab() {
      const add = LAB_SEED.filter((x) => !labTests.some((y) => low(y.name) === low(x.name)));
      labTests.push(...add.map((x) => ({ ...x, id: crypto.randomUUID(), price_minor: 0, currency: 'HTG', is_active: true })));
      return add.length;
    },
    async saveLabTest(_id, x) {
      const name = String(x.name || '').trim();
      if (name.length < 2) fail('lab_test_invalid');
      if (labTests.some((y) => y.id !== x.id && low(y.name) === low(name))) fail('duplicate_name');
      const num = (k) => (x[k] === '' || x[k] == null ? null : Number(x[k]));
      const row = { name, kind: x.kind || 'numeric', unit: x.unit || null, ref_low: num('ref_low'), ref_high: num('ref_high'), ref_low_f: num('ref_low_f'),
        ref_high_f: num('ref_high_f'), crit_low: num('crit_low'), crit_high: num('crit_high'), normal_text: x.normal_text || null,
        price_minor: Number(x.price_minor || 0), currency: x.currency || 'HTG', is_active: x.is_active !== false };
      let t = x.id ? labTests.find((y) => y.id === x.id) || fail('not_found') : null;
      if (t) Object.assign(t, row); else { t = { ...row, id: crypto.randomUUID() }; labTests.push(t); }
      return copy(t);
    },
    async orderLab(_id, op, vid, tests, urgent, note) {
      return once(op, () => {
        const v = visit(vid);
        if (!tests?.length || tests.length > 30 || new Set(tests).size !== tests.length) fail('lab_invalid');
        if (v.status === 'cancelled') fail('visit_closed');
        const picked = tests.map((id) => labTests.find((x) => x.id === id && x.is_active) || fail('not_found'));
        const female = pat(v.patient_id)?.sex === 'F';
        const o = { id: crypto.randomUUID(), order_no: `L${year()}-${String(labOrders.length + 1).padStart(6, '0')}`, visit_id: vid, patient_id: v.patient_id,
          urgent: Boolean(urgent), note: String(note || '').trim() || null, status: 'ordered', cancel_reason: null, at: now(), by: me,
          items: picked.map((x) => ({ id: crypto.randomUUID(), name: x.name, kind: x.kind, unit: x.unit, ref_low: female && x.ref_low_f != null ? x.ref_low_f : x.ref_low,
            ref_high: female && x.ref_high_f != null ? x.ref_high_f : x.ref_high, crit_low: x.crit_low, crit_high: x.crit_high, normal_text: x.normal_text, result: null }))
            .sort((a, b) => a.name.localeCompare(b.name)) };
        labOrders.push(o);
        return { status: 'saved', order: o };
      });
    },
    async labWalkIn(_id, op, pid, tests, urgent, note, prescriber) {
      if (ops.has(op)) return copy(ops.get(op));
      const v = { id: crypto.randomUUID(), patient_id: pid, visit_date: today(), ticket_no: ++ticket, status: 'done', priority: null, is_emergency: false, reason: 'Laboratoire',
        service_id: null, clinician_id: null, arrived_at: now(), triaged_at: null, started_at: now(), ended_at: now(), vitals: [], notes: [], events: [] };
      visits.push(v);
      billing.ensure(v.id);
      const r = await this.orderLab(_id, crypto.randomUUID(), v.id, tests, urgent, note);
      const o = labOrders.find((y) => y.id === r.order.id);
      o.prescriber_name = String(prescriber || '').trim() || null;
      const out = { status: 'saved', order: { ...copy(o), patient: copy(pat(pid)) } };
      ops.set(op, out);
      return copy(out);
    },
    async cancelLab(_id, oid, reason) {
      if (String(reason || '').trim().length < 3) fail('reason_required');
      const o = labOrders.find((y) => y.id === oid) || fail('not_found');
      if (o.items.some((i) => i.result)) fail('lab_has_results');
      if (!['ordered', 'in_progress'].includes(o.status)) fail('lab_state');
      Object.assign(o, { status: 'cancelled', cancel_reason: reason.trim() });
      return copy(o);
    },
    async labWorklist(_id, done) {
      const day = Date.now() - 864e5;
      return copy(labOrders.filter((o) => (done ? o.status === 'done' && Date.parse(o.done_at) > day : ['ordered', 'in_progress'].includes(o.status)))
        .sort((a, b) => b.urgent - a.urgent || a.at.localeCompare(b.at)).map((o) => ({ ...o, patient: pat(o.patient_id) })));
    },
    async labResult(_id, op, iid, value, reason) {
      return once(op, () => {
        const o = labOrders.find((y) => y.items.some((i) => i.id === iid)) || fail('not_found');
        const i = o.items.find((y) => y.id === iid);
        if (o.status === 'cancelled') fail('lab_state');
        const txt = String(value ?? '').trim();
        if (!txt) fail('lab_value');
        const num = i.kind === 'numeric' ? Number(txt.replace(',', '.')) : null;
        if (i.kind === 'numeric' && !Number.isFinite(num)) fail('lab_value');
        if (i.result && String(reason || '').trim().length < 3) fail('reason_required');
        const flag = labFlag(i, txt);
        i.result = { id: Date.now(), value_num: num, value_text: i.kind === 'numeric' ? null : txt, flag, at: now(), corrected: Boolean(i.result), reason: i.result ? reason.trim() : null, by: me };
        if (o.status !== 'done') { o.status = o.items.every((y) => y.result) ? 'done' : 'in_progress'; if (o.status === 'done') o.done_at = now(); }
        return { status: 'saved', flag, order: { ...o, patient: pat(o.patient_id) } };
      });
    },
    async patientLabs(_id, pid) { return copy(labOrders.filter((o) => o.patient_id === pid).sort((a, b) => b.at.localeCompare(a.at))); },
    // Referans ak dokiman (menm repons ak 0023_clinic_referrals_docs.sql)
    async records(_id, pid) {
      return copy({ referrals: refs.filter((r) => r.patient_id === pid).sort((a, b) => b.at.localeCompare(a.at)),
        documents: docs.filter((d) => d.patient_id === pid).sort((a, b) => b.is_active - a.is_active || b.at.localeCompare(a.at)).map(({ url, ...d }) => d) });
    },
    async refer(_id, op, vid, x) {
      return once(op, () => {
        const v = visit(vid);
        if (v.status === 'cancelled') fail('visit_closed');
        const s = (k) => String(x[k] || '').trim();
        if (s('to_facility').length < 2 || s('reason').length < 3 || !['routine', 'urgent', 'emergency'].includes(x.urgency || 'routine')) fail('referral_invalid');
        const r = { id: crypto.randomUUID(), ref_no: `R${year()}-${String(refs.length + 1).padStart(6, '0')}`, visit_id: vid, patient_id: v.patient_id,
          to_facility: s('to_facility'), to_service: s('to_service') || null, urgency: x.urgency || 'routine', reason: s('reason'), summary: s('summary') || null,
          status: 'open', outcome: null, at: now(), closed_at: null, by: me };
        refs.push(r);
        return { status: 'saved', referral: r };
      });
    },
    async closeRef(_id, rid, status, outcome) {
      if (String(outcome || '').trim().length < 3) fail('reason_required');
      const r = refs.find((y) => y.id === rid && y.status === 'open') || fail('referral_state');
      Object.assign(r, { status, outcome: outcome.trim(), closed_at: now() });
      return copy(r);
    },
    async uploadDoc(_id, op, pid, vid, file, meta) {
      return once(op, () => {
        const d = { id: crypto.randomUUID(), patient_id: pid, visit_id: vid || null, kind: meta.kind || 'other', title: String(meta.title || '').trim(), mime: file.type,
          size: file.size, is_active: true, removed_reason: null, at: now(), by: me, url: URL.createObjectURL(file) };
        if (d.title.length < 2) fail('document_invalid');
        docs.push(d);
        return { status: 'saved', document: { ...d, url: undefined } };
      });
    },
    async removeDoc(_id, did, reason) {
      if (String(reason || '').trim().length < 3) fail('reason_required');
      const d = docs.find((y) => y.id === did && y.is_active) || fail('not_found');
      Object.assign(d, { is_active: false, removed_reason: reason.trim() });
      return copy({ ...d, url: undefined });
    },
    async openDoc(_id, did) { return (docs.find((y) => y.id === did) || fail('not_found')).url; },
    // Swivi kwonik (menm repons ak 0039_chronic_care.sql)
    async chronic(_id, patient) {
      const v = visits.filter((y) => y.patient_id === patient && y.visit_date === today()).flatMap((y) => y.vitals || []).filter((y) => y.bp_sys || y.weight_kg).at(-1);
      return copy({ today: today(), triage: v ? { bp_sys: v.bp_sys, bp_dia: v.bp_dia, weight_kg: v.weight_kg } : null, items: chronics.filter((f) => f.patient_id === patient).sort((a, b) => b.status.localeCompare(a.status)) });
    },
    async saveChronic(_id, patient, x) {
      const v = (k) => (x[k] ? Number(x[k]) : null), old = chronics.find((f) => f.id === x.id);
      if (!x.conditions.length || x.conditions.includes('other') !== Boolean(x.conditions.includes('other') && x.other) || Boolean(x.bp_sys_max) !== Boolean(x.bp_dia_max) || (x.bp_sys_max && v('bp_sys_max') <= v('bp_dia_max')) || (x.glucose_min && x.glucose_max && v('glucose_max') <= v('glucose_min'))) fail('chronic_invalid');
      if (x.next_on && x.next_on < today() && x.next_on !== old?.next_on) fail('chronic_dates');
      if (!old && chronics.some((f) => f.patient_id === patient && f.status === 'open')) fail('chronic_open');
      const f = old || { id: crypto.randomUUID(), patient_id: patient, checks: [] };
      Object.assign(f, { conditions: x.conditions, other: x.conditions.includes('other') ? x.other : null, notes: x.notes || null, next_on: x.next_on || null, status: x.closed_reason ? 'closed' : 'open', closed_reason: x.closed_reason || null, closed_on: x.closed_reason ? today() : null });
      for (const k of ['bp_sys_max', 'bp_dia_max', 'glucose_min', 'glucose_max', 'hba1c_max']) f[k] = v(k);
      if (!old) chronics.push(f); return f.id;
    },
    async addChronicCheck(_id, op, id, x) {
      return once(op, () => {
        const f = chronics.find((y) => y.id === id && y.status === 'open') || fail('not_found'), v = (k) => (x[k] ? Number(x[k]) : null), d = x.seen_on || today();
        if (d > today() || (x.next_on && x.next_on <= today())) fail('chronic_dates');
        if (Boolean(x.bp_sys) !== Boolean(x.bp_dia) || (x.bp_sys && v('bp_sys') <= v('bp_dia')) || !(x.bp_sys || x.glucose || x.hba1c || x.weight_kg || x.meds || x.notes)) fail('chronic_invalid');
        f.checks.push({ id: ++seq, seen_on: d, bp_sys: v('bp_sys'), bp_dia: v('bp_dia'), glucose: v('glucose'), glucose_when: x.glucose ? x.glucose_when || 'other' : null, hba1c: v('hba1c'), weight_kg: v('weight_kg'), meds: x.meds || null, notes: x.notes || null, void_reason: null, by: me });
        f.checks.sort((a, b) => a.seen_on.localeCompare(b.seen_on) || a.id - b.id);
        f.next_on = x.next_on || (d >= f.next_on ? null : f.next_on); return { id: seq };
      });
    },
    async voidChronicCheck(_id, id, reason) { const k = chronics.flatMap((f) => f.checks).find((y) => y.id === Number(id) && !y.void_reason) || fail('not_found'); k.void_reason = reason; },
    async chronicList() {
      const items = chronics.filter((f) => f.status === 'open').map((f) => ({ ...f, checks: undefined, patient: pat(f.patient_id), ...latest(f.checks) })).sort((a, b) => (a.next_on || '').localeCompare(b.next_on || ''));
      return copy({ today: today(), total: items.length, items });
    },
    // Gwosès (menm repons ak 0036_pregnancies.sql)
    async pregnancies(_id, patient) { return copy({ today: today(), weeks: pregWeeks, items: pregs.filter((g) => g.patient_id === patient).sort((a, b) => b.status.localeCompare(a.status)) }); },
    async savePregnancy(_id, patient, x) {
      const due = x.due_on || (x.lmp ? dueFrom(x.lmp) : ''), int = (v) => Number(v || 0);
      if (!due || x.lmp > today() || x.closed_on > today()) fail('pregnancy_dates');
      if (int(x.para) + int(x.losses) >= int(x.gravida)) fail('pregnancy_invalid');
      let g = pregs.find((y) => y.id === x.id);
      if (!g && (Date.parse(due) < Date.now() - 36 * 864e5 || Date.parse(due) > Date.now() + 291 * 864e5)) fail('pregnancy_dates');
      if (!g && pregs.some((y) => y.patient_id === patient && y.status === 'open')) fail('pregnancy_open');
      if (!g) pregs.push(g = { id: crypto.randomUUID(), patient_id: patient, visits: [] });
      Object.assign(g, { lmp: x.lmp || null, due_on: due, due_source: x.due_on ? 'scan' : 'lmp', gravida: int(x.gravida), para: int(x.para), losses: int(x.losses), living: int(x.living), history: x.history || null,
        status: x.outcome ? 'closed' : 'open', outcome: x.outcome || null, closed_on: x.outcome ? x.closed_on || today() : null });
      return g.id;
    },
    async addPrenatal(_id, op, id, x) {
      return once(op, () => {
        const g = pregs.find((y) => y.id === id && y.status === 'open') || fail('not_found'), v = (k) => (x[k] ? Number(x[k]) : null);
        if (x.seen_on > today()) fail('pregnancy_dates');
        if (Boolean(x.bp_sys) !== Boolean(x.bp_dia) || (x.bp_sys && v('bp_sys') <= v('bp_dia')) || !(x.weight_kg || x.bp_sys || x.fundal_cm || x.fetal_hr || x.notes)) fail('pregnancy_invalid');
        g.visits.push({ id: Date.now(), seen_on: x.seen_on || today(), weight_kg: v('weight_kg'), bp_sys: v('bp_sys'), bp_dia: v('bp_dia'), fundal_cm: v('fundal_cm'), fetal_hr: v('fetal_hr'), notes: x.notes || null, void_reason: null, by: me });
        g.visits.sort((a, b) => a.seen_on.localeCompare(b.seen_on) || a.id - b.id); return { id: g.visits.length };
      });
    },
    async voidPrenatal(_id, id, reason) { const v = pregs.flatMap((g) => g.visits).find((y) => y.id === Number(id) && !y.void_reason) || fail('not_found'); v.void_reason = reason; },
    async savePrenatalPlan(_id, weeks) { if (weeks.some((w) => !(w >= 1 && w <= 42)) || weeks.length > 20) fail('pregnancy_invalid'); pregWeeks = [...new Set(weeks)].sort((a, b) => a - b); },
    // Vaksinasyon (menm repons ak 0025_vaccination_health_center.sql + 0026)
    async vaccineCatalog() {
      return copy([...vaccines].sort((a, b) => b.is_active - a.is_active || a.target.localeCompare(b.target) || (a.age_days || 0) - (b.age_days || 0) || low(a.series).localeCompare(low(b.series)) || a.dose_no - b.dose_no));
    },
    async saveVaccine(_id, x) {
      const n = (k) => (x[k] === '' || x[k] == null ? null : Number(x[k]));
      const row = { target: x.target || 'child', age_days: n('age_days'), min_age_days: n('min_age_days'), min_interval_days: n('min_interval_days'), max_age_days: n('max_age_days'),
        source: String(x.source || '').trim() || null, verified_on: x.verified_on || null };
      if ((row.target === 'child' && row.age_days == null) || (row.verified_on && row.verified_on > today())
        || (row.min_age_days != null && row.age_days != null && row.min_age_days > row.age_days) || (row.max_age_days != null && row.age_days != null && row.max_age_days < row.age_days)) fail('vaccine_invalid');
      if (x.id) {
        const v = vaccines.find((y) => y.id === x.id) || fail('not_found');
        return copy(Object.assign(v, row, { is_active: x.is_active ?? v.is_active }));
      }
      const series = String(x.series || '').trim(), dose_no = Number(x.dose_no);
      if (series.length < 2 || !(dose_no >= 0 && dose_no <= 10)) fail('vaccine_invalid');
      if (vaccines.some((y) => low(y.series) === low(series) && y.dose_no === dose_no)) fail('duplicate_name');
      const v = { id: crypto.randomUUID(), series, dose_no, ...row, is_active: true };
      vaccines.push(v);
      return copy(v);
    },
    // Lyen pasyan an (menm repons ak 0041_patient_link.sql)
    async link(_id, pid) { const l = links.get(pid); return l ? { ...l, token: undefined, pin: undefined, state: l.misses >= 5 ? 'blocked' : 'open' } : { state: 'none' }; },
    async linkMake(_id, pid) {
      const r = crypto.getRandomValues(new Uint32Array(1))[0], token = crypto.randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase(), pin = String(r % 1e6).padStart(6, '0');
      links.set(pid, { token, pin, misses: 0, opens: 0, last_opened_at: null, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 365 * 864e5).toISOString() });
      return { token, pin };
    },
    async linkClose(_id, pid) { links.delete(pid); },
    async linkOpen(token, pin) {
      const [pid, l] = [...links].find(([, x]) => x.token === token) || [], p = pat(pid);
      if (!l) return { status: 'closed' };
      if (l.misses >= 5) return { status: 'blocked' };
      if (pin !== l.pin) { l.misses += 1; return l.misses >= 5 ? { status: 'blocked' } : { status: 'wrong', left: 5 - l.misses }; }
      Object.assign(l, { misses: 0, opens: l.opens + 1, last_opened_at: new Date().toISOString() });
      return copy({ status: 'ok', today: today(), patient: { first_name: p.first_name, last_name: p.last_name, record_no: p.record_no }, clinic: { name: 'Klinik Egzanp', phone: '3700 0000' },
        appointments: appts.filter((a) => a.patient_id === pid && a.status === 'booked' && Date.parse(a.starts_at) > Date.now() - 72e5).map((a) => ({ at: a.starts_at })).sort((a, b) => a.at.localeCompare(b.at)),
        prescriptions: rxs.filter((r2) => r2.patient_id === pid && r2.status !== 'cancelled').sort((a, b) => b.at.localeCompare(a.at)).map((r2) => ({ rx_no: r2.rx_no, at: r2.at, status: r2.status, code: r2.code, lines: r2.lines.map((i) => ({ ...i, given: Boolean(i.given) })) })),
        vaccines: vaxDoses.filter((d) => d.patient_id === pid && !d.void).map((d) => { const v = vaccines.find((y) => y.id === d.vaccine_id); return { series: v.series, dose_no: v.dose_no, on: d.given_on }; }).sort((a, b) => b.on.localeCompare(a.on)) });
    },
    async patientVaccines(_id, pid) {
      pat(pid) || fail('not_found');
      return copy({ today: today(), plan: vaxPlan(pid), voided: vaxDoses.filter((d) => d.patient_id === pid && d.void).map((d) => ({ id: d.id, vaccine_id: d.vaccine_id, given_on: d.given_on, ...d.void })) });
    },
    async giveVaccine(_id, op, pid, x, override) {
      return once(op, () => {
        const p = pat(pid) || fail('not_found'), c = vaccines.find((y) => y.id === x.vaccine_id && y.is_active) || fail('not_found');
        const on = x.given_on || today(), away = Boolean(x.elsewhere);
        if (on > today() || (p.birth_date && on < p.birth_date)) fail('vaccine_date');
        if (vaxDoses.some((d) => d.patient_id === pid && d.vaccine_id === c.id && !d.void)) fail('vaccine_duplicate');
        let early = null;
        if (!away) {
          const prev = prevOn(pid, c);
          const min = [p.birth_date && c.min_age_days != null ? plus(p.birth_date, c.min_age_days) : null, prev && c.min_interval_days != null ? plus(prev, c.min_interval_days) : null].filter(Boolean).sort().pop();
          if (min && on < min) {
            early = String(override || '').trim();
            if (early.length < 3) throw Object.assign(new Error('vaccine_early'), { key: 'inv.err.vaccine_early', details: JSON.stringify({ min_on: min }) });
          }
          if (!String(x.lot || '').trim() || !x.site) fail('vaccine_invalid');
          if (x.expires_on && x.expires_on < on) fail('vaccine_expired');
        }
        const d = { id: vaxDoses.length + 1, patient_id: pid, vaccine_id: c.id, given_on: on, elsewhere: away, lot: String(x.lot || '').trim() || null, expires_on: x.expires_on || null,
          site: x.site || null, early_reason: early, visit_id: x.visit_id || null, by: me, void: null };
        vaxDoses.push(d);
        return { status: 'saved', id: d.id };
      });
    },
    async voidVaccination(_id, did, reason) {
      if (String(reason || '').trim().length < 3) fail('reason_required');
      const d = vaxDoses.find((y) => y.id === did) || fail('not_found');
      if (d.void) fail('vaccine_state');
      d.void = { reason: reason.trim(), at: now(), by: me };
    },
    async vaccineDue() {
      const six = plus(today(), -6 * 365);
      return copy(patients.filter((p) => p.is_active !== false && p.birth_date && p.birth_date > six).map((p) => {
        const late = vaxPlan(p.id).filter((e) => e.status === 'overdue');
        return { patient: { id: p.id, first_name: p.first_name, last_name: p.last_name, record_no: p.record_no, phone: p.phone, birth_date: p.birth_date, guardian_name: p.guardian_name },
          overdue: late.map((e) => e.vaccine), oldest: late.map((e) => e.due_on).sort()[0] };
      }).filter((x) => x.overdue.length).sort((a, b) => a.oldest.localeCompare(b.oldest)));
    },
    async healthReport(_id, month) {
      const m = month.slice(0, 7), sex = (p) => p.sex || 'unknown';
      const grp = (p, on) => { if (!p.birth_date) return 'unknown'; const y = yearsAt(p.birth_date, on); return y < 1 ? 'a0' : y < 5 ? 'a1_4' : y < 15 ? 'a5_14' : y < 50 ? 'a15_49' : 'a50'; };
      const vs = visits.filter((v) => v.visit_date.startsWith(m) && v.status !== 'cancelled').map((v) => { const p = pat(v.patient_id); return { k: `${grp(p, v.visit_date)}_${sex(p)}`, icd10: v.notes.at(-1)?.icd10 || null, em: v.is_emergency }; });
      const tally = (rows, key, group) => { const out = new Map(); for (const r of rows) { const o = out.get(key(r)) || { total: 0, groups: {} }; o.total += 1; o.groups[group(r)] = (o.groups[group(r)] || 0) + 1; out.set(key(r), o); } return out; };
      const by_group = {}; for (const v of vs) by_group[v.k] = (by_group[v.k] || 0) + 1;
      const dx = [...tally(vs.filter((v) => v.icd10), (v) => v.icd10, (v) => v.k)].map(([icd10, o]) => ({ icd10, ...o })).sort((a, b) => b.total - a.total || a.icd10.localeCompare(b.icd10));
      const ds = vaxDoses.filter((d) => !d.elsewhere && !d.void && d.given_on.startsWith(m)).map((d) => {
        const p = pat(d.patient_id), c = vaccines.find((y) => y.id === d.vaccine_id), y = p.birth_date ? yearsAt(p.birth_date, d.given_on) : null;
        return { s: c.series, n: c.dose_no, g: y == null ? 'unknown' : y < 1 ? 'm0_11' : y < 2 ? 'm12_23' : 'y2' };
      });
      const doses = [...tally(ds, (d) => `${d.s}\u0000${d.n}`, (d) => d.g)].map(([k, o]) => { const [series, n] = k.split('\u0000'); return { series, dose_no: Number(n), ...o }; })
        .sort((a, b) => low(a.series).localeCompare(low(b.series)) || a.dose_no - b.dose_no);
      return { month: m, visits: vs.length, emergencies: vs.filter((v) => v.em).length, no_code: vs.filter((v) => !v.icd10).length, by_group, diagnoses: dx, doses };
    },
    async setAppointment(_id, aid, status) {
      const a = appts.find((y) => y.id === aid && y.status === 'booked') || fail('appointment_state');
      a.status = status;
      return ajson(a);
    },
  };
}
