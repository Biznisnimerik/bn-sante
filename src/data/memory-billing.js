// Fakti klinik an memwa pou vèsyon demonstrasyon an (menm repons ak RPC 0019_clinic_billing.sql yo).
// Moun demo a se pwopriyetè: li apwouve rabè yo touswit. Kès la toujou "dirèk" (louvri otomatikman).
export function createMemoryBilling({ visit, patient, service }) {
  const invoices = [], insurers = [], coverage = new Map(), ops = new Map();
  let seq = 0;
  const me = 'demo';
  const now = () => new Date().toISOString();
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const fail = (code) => { throw Object.assign(new Error(code), { key: `inv.err.${code}` }); };
  const once = (op, run) => { if (ops.has(op)) return copy(ops.get(op)); const r = run(); ops.set(op, r); return copy(r); };
  const find = (id) => invoices.find((x) => x.id === id) || fail('not_found');
  const today = () => new Date().toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10);
  const dayOf = (iso) => new Date(iso).toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10);
  const totals = (x) => {
    const gross = x.lines.reduce((a, l) => a + l.amount_htg, 0);
    const discount = Math.min(gross, x.discounts.filter((d) => d.status === 'approved').reduce((a, d) => a + d.amount_htg, 0));
    const net = gross - discount;
    const insurer = ['pending', 'paid'].includes(x.insurer_status) ? Math.round((net * x.coverage_bp) / 10000) : 0;
    const paid = x.payments.reduce((a, m) => a + m.htg_minor, 0);
    return { gross, discount, net, pending_discount: x.discounts.filter((d) => d.status === 'pending').reduce((a, d) => a + d.amount_htg, 0),
      insurer, patient: net - insurer, paid, due: x.status === 'void' ? 0 : net - insurer - paid };
  };
  const json = (x, detail = true) => {
    const ins = insurers.find((i) => i.id === x.insurer_id);
    const base = { id: x.id, invoice_no: x.invoice_no, visit_id: x.visit_id, status: x.status, void_reason: x.void_reason, patient: copy(patient(x.patient_id)),
      insurer: ins ? { id: ins.id, name: ins.name } : null, coverage_bp: x.coverage_bp, member_no: x.member_no, insurer_status: x.insurer_status,
      insurer_note: x.insurer_note, created_at: x.created_at, totals: totals(x) };
    if (!detail) return copy(base);
    return copy({ ...base, lines: x.lines.map((l) => ({ ...l, cancelled: x.lines.some((c) => c.cancels === l.id) })), discounts: x.discounts, payments: x.payments });
  };
  const applyCoverage = (x) => {
    const cv = coverage.get(x.patient_id), ins = cv && insurers.find((i) => i.id === cv.insurer_id && i.is_active);
    Object.assign(x, { insurer_id: ins?.id || null, coverage_bp: ins?.coverage_bp || 0, member_no: ins ? cv.member_no : null,
      insurer_status: ins?.coverage_bp ? 'pending' : 'none' });
  };
  const line = (svc, qty, unit, label) => ({ id: crypto.randomUUID(), service_id: svc?.id || null, label, qty, unit_minor: unit, currency: 'HTG', rate: 1e6,
    amount_htg: unit * qty, cancels: null, reason: null, created_at: now() });

  function ensure(visitId) {
    const had = invoices.find((x) => x.visit_id === visitId);
    if (had) return had;
    const v = visit(visitId);
    const yr = today().slice(0, 4);
    const x = { id: crypto.randomUUID(), invoice_no: `${yr}-${String(++seq).padStart(6, '0')}`, visit_id: v.id, patient_id: v.patient_id, status: 'open', void_reason: null,
      insurer_note: null, created_at: now(), lines: [], discounts: [], payments: [] };
    applyCoverage(x);
    const svc = v.service_id && service(v.service_id);
    if (svc?.price_minor > 0 && svc.currency === 'HTG') x.lines.push(line(svc, 1, svc.price_minor, svc.name));
    invoices.unshift(x);
    return x;
  }
  const overpaid = (x) => { if (totals(x).due < 0) fail('invoice_overpaid'); };
  return {
    ensure,
    async setup() {
      return { insurers: copy(insurers), usd_rate: null, cash_mode: 'direct', approver: true, collector: true };
    },
    async saveInsurer(_id, x) {
      if (insurers.some((i) => i.id !== x.id && i.name.toLowerCase() === x.name.trim().toLowerCase())) fail('duplicate_name');
      const i = insurers.find((y) => y.id === x.id);
      if (i) Object.assign(i, { name: x.name.trim(), coverage_bp: x.coverage_bp, is_active: x.active !== false });
      else insurers.push({ id: crypto.randomUUID(), name: x.name.trim(), coverage_bp: x.coverage_bp, is_active: true });
      insurers.sort((a, b) => a.name.localeCompare(b.name));
    },
    async patient(_id, pid) {
      const cv = coverage.get(pid), ins = cv && insurers.find((i) => i.id === cv.insurer_id);
      const list = invoices.filter((x) => x.patient_id === pid);
      return { coverage: ins ? { insurer_id: ins.id, name: ins.name, coverage_bp: ins.coverage_bp, member_no: cv.member_no } : null,
        balance: list.filter((x) => x.status === 'open').reduce((a, x) => a + totals(x).due, 0), invoices: list.slice(0, 20).map((x) => json(x, false)) };
    },
    async setCoverage(id, pid, insurer, member) {
      if (insurer) coverage.set(pid, { insurer_id: insurer, member_no: member?.trim() || null }); else coverage.delete(pid);
      invoices.filter((x) => x.patient_id === pid && x.status === 'open' && ['none', 'pending'].includes(x.insurer_status) && !x.payments.length).forEach(applyCoverage);
      return this.patient(id, pid);
    },
    async detail(_id, inv) { return json(find(inv)); },
    async forVisit(_id, vid) { return json(ensure(vid)); },
    async addLine(_id, op, inv, x) {
      return once(op, () => {
        const v = find(inv);
        if (v.status !== 'open') fail('invoice_closed');
        const svc = x.service_id ? service(x.service_id) : null;
        const unit = x.unit_minor ?? svc?.price_minor;
        if (!(svc?.name || x.label) || unit == null || unit < 0) fail('invalid_line');
        v.lines.push(line(svc, Number(x.qty) || 1, unit, svc?.name || x.label));
        return json(v);
      });
    },
    async cancelLine(_id, op, lineId, reason) {
      return once(op, () => {
        if (String(reason || '').trim().length < 3) fail('reason_required');
        const v = invoices.find((x) => x.lines.some((l) => l.id === lineId)) || fail('not_found');
        const l = v.lines.find((y) => y.id === lineId);
        if (l.cancels || v.lines.some((y) => y.cancels === l.id)) fail('line_cancelled');
        v.lines.push({ ...l, id: crypto.randomUUID(), amount_htg: -l.amount_htg, cancels: l.id, reason: reason.trim(), created_at: now() });
        if (totals(v).due < 0) { v.lines.pop(); fail('invoice_overpaid'); }
        return json(v);
      });
    },
    async discount(_id, op, inv, amount, reason) {
      return once(op, () => {
        if (String(reason || '').trim().length < 3) fail('reason_required');
        const v = find(inv);
        if (!(amount >= 1) || amount > totals(v).net) fail('discount_amount');
        v.discounts.push({ id: crypto.randomUUID(), amount_htg: amount, reason: reason.trim(), status: 'approved', requested_at: now(), requested_by: me, decided_by: me });
        if (totals(v).due < 0) { v.discounts.pop(); fail('invoice_overpaid'); }
        return json(v);
      });
    },
    async decideDiscount(_id, did, approve) {
      const v = invoices.find((x) => x.discounts.some((d) => d.id === did)) || fail('not_found');
      const d = v.discounts.find((y) => y.id === did);
      if (d.status !== 'pending') fail('discount_state');
      d.status = approve ? 'approved' : 'rejected'; d.decided_by = me;
      overpaid(v);
      return json(v);
    },
    async pay(_id, op, inv, payments) {
      return once(op, () => {
        const v = find(inv);
        if (v.status !== 'open') fail('invoice_closed');
        const due = totals(v).due;
        if (due <= 0) fail('invoice_settled');
        let cash = 0, mobile = 0;
        for (const p of payments) {
          if (!(p.amount_minor >= 1) || (p.currency || 'HTG') !== 'HTG') fail('invalid_payment');
          if (p.method !== 'cash' && String(p.reference || '').trim().length < 3) fail('reference_required');
          if (p.method === 'cash') cash += p.amount_minor; else mobile += p.amount_minor;
        }
        const change = Math.max(0, cash + mobile - due);
        if (mobile > due || change > cash) fail('payment_over');
        for (const p of payments) v.payments.push({ id: crypto.randomUUID(), kind: 'invoice_payment', method: p.method, currency: 'HTG', amount_minor: p.amount_minor, htg_minor: p.amount_minor, reference: p.reference || null, created_at: now(), by: me });
        if (change) v.payments.push({ id: crypto.randomUUID(), kind: 'invoice_change', method: 'cash', currency: 'HTG', amount_minor: -change, htg_minor: -change, reference: null, created_at: now(), by: me });
        return { status: 'saved', change, invoice: json(v) };
      });
    },
    async setInsurer(_id, inv, status, note) {
      const v = find(inv);
      if (!v.insurer_id || !v.coverage_bp || v.status !== 'open') fail('invoice_state');
      const before = { s: v.insurer_status, n: v.insurer_note };
      Object.assign(v, { insurer_status: status, insurer_note: note?.trim() || null });
      if (totals(v).due < 0) { Object.assign(v, { insurer_status: before.s, insurer_note: before.n }); fail('invoice_overpaid'); }
      return json(v);
    },
    async voidInvoice(_id, inv, reason) {
      const v = find(inv);
      if (String(reason || '').trim().length < 3) fail('reason_required');
      if (v.payments.length) fail('invoice_has_payments');
      Object.assign(v, { status: 'void', void_reason: reason.trim() });
      return json(v);
    },
    async board(_id, filter = 'unpaid') {
      const open = invoices.filter((x) => x.status === 'open'), d = today();
      const pick = { today: (x) => dayOf(x.created_at) === d, insurance: (x) => x.status === 'open' && x.insurer_status === 'pending',
        discounts: (x) => x.status === 'open' && totals(x).pending_discount > 0 }[filter] || ((x) => x.status === 'open' && totals(x).due > 0);
      const collected = invoices.flatMap((x) => x.payments).filter((m) => dayOf(m.created_at) === d).reduce((a, m) => a + m.htg_minor, 0);
      return { today: d,
        summary: { open_count: open.filter((x) => totals(x).due > 0).length, unpaid_total: open.reduce((a, x) => a + Math.max(0, totals(x).due), 0),
          insurer_pending: open.filter((x) => x.insurer_status === 'pending').reduce((a, x) => a + totals(x).insurer, 0),
          pending_discounts: open.filter((x) => totals(x).pending_discount > 0).length, collected_today: collected },
        invoices: invoices.filter(pick).slice(0, 60).map((x) => json(x, false)),
        cash: { can_own: true, mode: 'direct', last_counted: null, session: null } };
    },
  };
}
