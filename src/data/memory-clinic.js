import { createMemoryBilling } from './memory-billing.js';
import { allergyHits, isHighAlert, medKey, DOSE_UNITS, ROUTES } from '../core/meds.js';
import { labFlag, LAB_SEED } from '../core/lab.js';

// Klinik an memwa pou vèsyon demonstrasyon an (menm repons ak RPC 0015_clinic_foundation.sql ak 0017_clinic_visits.sql yo).
export function createMemoryClinic({ clinical = false } = {}) {
  const patients = [], departments = [], services = [], ops = new Map();
  const visits = [], appts = [], allergies = [], rxs = [], labTests = [], labOrders = [], refs = [], docs = [];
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
    async setAppointment(_id, aid, status) {
      const a = appts.find((y) => y.id === aid && y.status === 'booked') || fail('appointment_state');
      a.status = status;
      return ajson(a);
    },
  };
}
