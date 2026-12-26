// Tout apèl sèvè yo pase isit la. preview-backend.js gen menm fonksyon yo.
export class BackendError extends Error {
  constructor(key, detail) { super(detail || key); this.key = key; }
}
// Nou pa montre mesaj teknik bay itilizatè a: nou tradui yo an yon kle tradiksyon.
export function errorKey(error) {
  const m = `${error?.code || ''} ${error?.message || ''}`.toLowerCase();
  const has = (...w) => w.some((x) => m.includes(x));
  if (has('unit_barcode_per_establishment')) return 'inv.err.barcode_taken';
  if (has('products_name_per_establishment')) return 'inv.err.duplicate_name';
  if (has('mobile_reference_once')) return 'inv.err.reference_used';
  if (has('sales_offline_ref_once')) return 'inv.err.duplicate_offline';
  const bn = /bn:([a-z_]+)/.exec(m)?.[1];
  if (bn === 'forbidden') return 'error.denied';
  if (bn === 'read_only') return 'error.readOnly';
  if (bn) return `inv.err.${bn}`;
  if (has('failed to fetch', 'networkerror', 'load failed', 'network request')) return 'error.network';
  if (has('invalid login', 'invalid_credentials')) return 'error.credentials';
  if (has('email not confirmed', 'email_not_confirmed')) return 'error.unconfirmed';
  if (has('rate limit', 'rate_limit', 'too many')) return 'error.rate';
  if (has('captcha')) return 'error.captcha';
  if (has('mfa_verification_failed', 'invalid totp', 'mfa_challenge_expired')) return 'error.mfaCode';
  if (has('pa gen kont ak imèl')) return 'error.noAccount';
  if (has('weak_password', 'password should')) return 'error.weak';
  if (has('23505') && has('subscription_payments')) return 'error.duplicateReference';
  if (has('limit itilizatè')) return 'error.memberLimit';
  if (has('lekti sèlman', 'pa kite yon nouvo')) return 'error.readOnly';
  if (has('deja nan ekip')) return 'error.alreadyMember';
  if (has('pa valab ankò')) return 'error.invitation';
  if (has('yon pwopriyetè')) return 'error.lastOwner';
  if (has('limit kantite etablisman')) return 'error.establishmentLimit';
  if (has('pa mache pou kalite')) return 'error.roleKind';
  if (has('pgrst202', 'pgrst205', '42p01', 'could not find the')) return 'error.notInstalled';
  if (has('bn:too_many')) return 'care.err.many';
  if (has('bn:not_available')) return 'care.err.closed';
  if (has('42501')) return 'error.denied';
  return 'error.generic';
}
export function toError(error) {
  // Erè enpòtasyon: "BN:row:3:BN:duplicate_name" → nimewo liy lan + rezon an
  const row = /BN:row:(\d+):(.*)$/s.exec(error.message || '');
  // details: konfli alèji (BN:allergy_conflict) vini ak lis medikaman yo an JSON
  if (!row) return Object.assign(new BackendError(errorKey(error), error.message), { details: error.details });
  return Object.assign(new BackendError('inv.err.row', error.message), { row: Number(row[1]), inner: errorKey({ code: error.code, message: row[2] }) });
}
const check = ({ data, error }) => {
  if (error) throw toError(error);
  return data;
};

export function createBackend(client) {
  const rpc = async (name, args) => check(await client.rpc(name, args));
  const auth = async (promise) => check(await promise);
  const randomName = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
  // Foto prèv yo prive: yon lyen ki dire 10 minit
  const signed = async (path) => check(await client.storage.from('payment-proofs').createSignedUrl(path, 600)).signedUrl;
  return {
    async currentUser() {
      const { data } = await client.auth.getSession(); // li sesyon lokal la, menm san entènèt
      const u = data?.session?.user;
      return u ? { id: u.id, email: u.email, made: u.created_at, guide: u.user_metadata?.bn_guide } : null;
    },
    /** Gid la fèt yon sèl fwa pa kont: li sonje sou kont lan, pou l pa rekòmanse sou yon lòt telefòn. */
    rememberGuide: async (guide) => { await client.auth.updateUser({ data: { bn_guide: guide } }); },
    onAuth(callback) {
      client.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_OUT') setTimeout(() => callback(event), 0);
      });
    },
    signUp: (email, password, captchaToken, data) => auth(client.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname, captchaToken, data } })),
    // Google: Supabase voye moun nan sou Google epi l retounen isit (detectSessionInUrl)
    signInGoogle: () => auth(client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } })),
    signIn: (email, password, captchaToken) => auth(client.auth.signInWithPassword({ email, password, options: { captchaToken } })),
    resetPassword: (email, captchaToken) => auth(client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname, captchaToken })),
    updatePassword: (password) => auth(client.auth.updateUser({ password })),
    signOut: () => auth(client.auth.signOut({ scope: 'local' })),
    // 2 etap (TOTP). Sèvè a refize done yo si sesyon an pa fini 2 etap (0013_mfa.sql).
    securityStatus: () => rpc('security_status'),
    // IA ki konekte (0048_ai.sql): pwopriyetè a sèlman
    ia: {
      request: (id, req) => rpc('ai_request_get', { p_establishment: id, p_id: req }),
      approve: (id, req, scopes) => rpc('ai_approve', { p_establishment: id, p_id: req, p_scopes: scopes }),
      list: (id) => rpc('ai_connection_list', { p_establishment: id }),
      cut: (id, con) => rpc('ai_disconnect', { p_establishment: id, p_id: con }),
    },
    // Vitrin piblik ak demann randevou (0030_public_care.sql); directory ak request mache san kont
    controls: {
      snapshot: (id) => rpc('controls_snapshot', { p_establishment: id }),
      read: (id, op, x) => rpc('add_cold_reading', { p_establishment: id, p_op: op, p_point: x.point, p_temp: x.temp, p_note: x.note || null, p_read_at: x.at || null }),
      save: (id, kind, p) => rpc('save_control', { p_establishment: id, p_kind: kind, p }),
    },
    transfers: {
      snapshot: (id) => rpc('transfers_snapshot', { p_establishment: id }),
      send: (id, op, x) => rpc('send_transfer', { p_establishment: id, p_op: op, p_to: x.to, p_lot: x.lot, p_quantity: x.quantity, p_note: x.note || null }),
      receive: (id, op, transfer) => rpc('receive_transfer', { p_establishment: id, p_op: op, p_transfer: transfer }),
      cancel: (id, op, transfer) => rpc('cancel_transfer', { p_establishment: id, p_op: op, p_transfer: transfer }),
    },
    care: {
      directory: () => rpc('public_directory'),
      request: (id, x) => rpc('request_appointment', { p_establishment: id, p_name: x.name, p_phone: x.phone, p_day: x.day, p_need: x.need || null }),
      openLink: (token, pin) => rpc('patient_link_open', { p_token: token, p_pin: pin }),
      profile: (id) => rpc('get_public_profile', { p_establishment: id }),
      saveProfile: (id, p) => rpc('save_public_profile', { p_establishment: id, p_profile: p }),
      inbox: (id) => rpc('appointment_requests_inbox', { p_establishment: id }),
      answer: (id, req, accept) => rpc('answer_appointment_request', { p_establishment: id, p_id: req, p_accept: accept }),
    },
    async mfaEnroll() {
      // yon tantativ ki pa t fini bloke yon lòt: nou efase l anvan
      const { data: list } = await client.auth.mfa.listFactors();
      for (const f of list?.all ?? []) if (f.status !== 'verified') await client.auth.mfa.unenroll({ factorId: f.id });
      const data = await auth(client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `BN Santé ${new Date().toISOString().slice(0, 10)}` }));
      return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
    },
    async mfaVerify(factorId, code) {
      if (!factorId) {
        const { data } = await client.auth.mfa.listFactors();
        factorId = (data?.totp ?? []).find((f) => f.status === 'verified')?.id;
      }
      await auth(client.auth.mfa.challengeAndVerify({ factorId, code: String(code).replace(/\D/g, '').slice(0, 6) }));
    },
    // Dezaktive 2 etap (Paramèt). Supabase mande yon sesyon aal2: mfaVerify fèt anvan.
    async mfaDisable() {
      const { data } = await client.auth.mfa.listFactors();
      for (const f of data?.all ?? []) await auth(client.auth.mfa.unenroll({ factorId: f.id }));
      await client.auth.refreshSession().catch(() => {});
    },
    async memberships(userId) {
      return check(await client.from('memberships').select('role, is_clinician, in_pharmacy, establishment:establishments(id,name,kind,verification,address,phone,city:cities(name))')
        .eq('user_id', userId).eq('is_active', true));
    },
    inventory: {
      snapshot: (id) => rpc('inventory_snapshot', { p_establishment: id }),
      saveProduct: (id, product) => rpc('save_product', { p_establishment: id, p_product: product }),
      stockIn: (id, op, entry) => rpc('stock_in', { p_establishment: id, p_op: op, p_entry: entry }),
      stockOut: (id, op, x) => rpc('stock_out', { p_establishment: id, p_op: op, p_lot: x.lot, p_level: x.level, p_quantity: x.quantity, p_reason: x.reason, p_note: x.note || null }),
      stockAdjust: (id, op, x) => rpc('stock_adjust', { p_establishment: id, p_op: op, p_lot: x.lot, p_expected: x.expected, p_new: x.next, p_note: x.note }),
      importProducts: (id, op, rows) => rpc('import_products', { p_establishment: id, p_op: op, p_rows: rows }),
      countStart: (id) => rpc('count_start', { p_establishment: id }),
      countSet: (id, session, lot, counted) => rpc('count_set', { p_establishment: id, p_session: session, p_lot: lot, p_counted: counted }),
      countClose: (id, session, approve) => rpc('count_close', { p_establishment: id, p_session: session, p_approve: approve }),
      history: (id, product, before) => rpc('stock_history', { p_establishment: id, p_product: product, p_before: before || null }),
    },
    sales: {
      snapshot: (id) => rpc('sales_snapshot', { p_establishment: id }),
      saveSettings: (id, settings) => rpc('save_sales_settings', { p_establishment: id, p_settings: settings }),
      setCashMode: (id, mode) => rpc('set_cash_mode', { p_establishment: id, p_mode: mode }),
      setProductTax: (id, product, exempt) => rpc('set_product_tax', { p_establishment: id, p_product: product, p_exempt: exempt }),
      saveCustomer: (id, customer) => rpc('save_customer', { p_establishment: id, p_customer: customer }),
      openCash: (id, op, opening) => rpc('open_cash', { p_establishment: id, p_op: op, p_opening: opening }),
      closeCash: (id, op, session, counted, note) => rpc('close_cash', { p_establishment: id, p_op: op, p_session: session, p_counted: counted, p_note: note || null }),
      quote: (id, sale) => rpc('quote_sale', { p_establishment: id, p_sale: sale }),
      requestApproval: (id, request, sale) => rpc('request_approval', { p_establishment: id, p_id: request, p_sale: sale }),
      decideApproval: (id, request, approve) => rpc('decide_approval', { p_establishment: id, p_id: request, p_approve: approve }),
      create: (id, op, sale) => rpc('create_sale', { p_establishment: id, p_op: op, p_sale: sale }),
      syncOffline: (id, op, sale) => rpc('sync_offline_sale', { p_establishment: id, p_op: op, p_sale: sale }),
      conflicts: (id, openOnly = true) => rpc('list_sync_conflicts', { p_establishment: id, p_open_only: openOnly }),
      resolveConflict: (id, op, conflict, note) => rpc('resolve_sync_conflict', { p_establishment: id, p_op: op, p_conflict: conflict, p_note: note }),
      voidSale: (id, op, sale, reason) => rpc('void_sale', { p_establishment: id, p_op: op, p_sale: sale, p_reason: reason }),
      returnSale: (id, op, x) => rpc('return_sale', { p_establishment: id, p_op: op, p_sale: x.sale, p_lines: x.lines, p_reason: x.reason, p_method: x.method || null }),
      decideReturn: (id, op, line, decision, note) => rpc('decide_return', { p_establishment: id, p_op: op, p_return_line: line, p_decision: decision, p_note: note || null }),
      debtPayment: (id, op, customer, payment) => rpc('record_debt_payment', { p_establishment: id, p_op: op, p_customer: customer, p_payment: payment }),
      list: (id, before, receipt) => rpc('sales_list', { p_establishment: id, p_before: before || null, p_receipt: receipt || null }),
      detail: (id, sale) => rpc('sale_detail', { p_establishment: id, p_sale: sale }),
    },
    purchasing: {
      snapshot: (id) => rpc('purchasing_snapshot', { p_establishment: id }),
      saveSupplier: (id, supplier) => rpc('save_supplier', { p_establishment: id, p_supplier: supplier }),
      savePo: (id, po) => rpc('save_po', { p_establishment: id, p_po: po }),
      orderPo: (id, po) => rpc('order_po', { p_establishment: id, p_po: po }),
      cancelPo: (id, po, reason) => rpc('cancel_po', { p_establishment: id, p_po: po, p_reason: reason || null }),
      closePo: (id, po, reason) => rpc('close_po', { p_establishment: id, p_po: po, p_reason: reason || null }),
      receive: (id, op, receipt) => rpc('receive_goods', { p_establishment: id, p_op: op, p_receipt: receipt }),
      paySupplier: (id, op, payment) => rpc('pay_supplier', { p_establishment: id, p_op: op, p_payment: payment }),
      poDetail: (id, po) => rpc('purchase_detail', { p_establishment: id, p_po: po }),
      receiptDetail: (id, receipt) => rpc('receipt_detail', { p_establishment: id, p_receipt: receipt }),
      ledger: (id, supplier) => rpc('supplier_ledger', { p_establishment: id, p_supplier: supplier }),
      costHistory: (id, product) => rpc('product_cost_history', { p_establishment: id, p_product: product }),
    },
    finance: {
      addExpense: (id, op, expense) => rpc('add_expense', { p_establishment: id, p_op: op, p_expense: expense }),
      voidExpense: (id, op, expense, reason) => rpc('void_expense', { p_establishment: id, p_op: op, p_expense: expense, p_reason: reason }),
      listExpenses: (id, from, to) => rpc('list_expenses', { p_establishment: id, p_from: from, p_to: to }),
      report: (id, from, to) => rpc('finance_report', { p_establishment: id, p_from: from, p_to: to }),
      accounting: {
        overview: (id, from, to) => rpc('acc_overview', { p_establishment: id, p_from: from, p_to: to }),
        journal: (id, from, to, account = null, offset = 0, limit = 100) => rpc('acc_journal', { p_establishment: id, p_from: from, p_to: to, p_account: account, p_offset: offset, p_limit: limit }),
        addEntry: (id, op, entry) => rpc('acc_add_entry', { p_establishment: id, p_op: op, p_entry: entry }),
        reverseEntry: (id, op, entry, reason) => rpc('acc_reverse_entry', { p_establishment: id, p_op: op, p_entry: entry, p_reason: reason }),
        saveAccount: (id, a) => rpc('acc_save_account', { p_establishment: id, p_key: a.key, p_code: a.code, p_name: a.name, p_type: a.type }),
        saveYear: (id, month) => rpc('acc_save_year', { p_establishment: id, p_month: month }),
        close: (id, closing, to) => rpc('acc_close', { p_establishment: id, p_id: closing, p_to: to }),
        reopen: (id, closing, reason) => rpc('acc_reopen', { p_establishment: id, p_id: closing, p_reason: reason }),
      },
    },
    intelligence: {
      history: (id, days) => rpc('demand_history', { p_establishment: id, p_days: days }),
    },
    clinic: {
      search: (id, q) => rpc('search_patients', { p_establishment: id, p_query: q, p_limit: 30 }),
      file: (id, patient) => rpc('patient_file', { p_establishment: id, p_patient: patient }),
      save: (id, op, patient, force) => rpc('save_patient', { p_establishment: id, p_op: op, p_patient: patient, p_force: force }),
      setup: (id) => rpc('clinic_setup', { p_establishment: id }),
      saveDepartment: (id, x) => rpc('save_department', { p_establishment: id, p_id: x.id || null, p_name: x.name, p_active: x.active }),
      saveService: (id, x) => rpc('save_service', { p_establishment: id, p_id: x.id || null, p_name: x.name, p_department: x.department, p_price_minor: x.price, p_currency: x.currency, p_active: x.active }),
      setPharmacy: (id, user, on) => rpc('set_pharmacy_member', { p_establishment: id, p_user: user, p_on: on }),
      setClinician: (id, user, on) => rpc('set_clinician', { p_establishment: id, p_user: user, p_on: on }),
      queue: (id) => rpc('queue_today', { p_establishment: id }),
      checkIn: (id, op, patient, x = {}) => rpc('check_in', { p_establishment: id, p_op: op, p_patient: patient, p_service: x.service || null, p_appointment: x.appointment || null, p_emergency: Boolean(x.emergency) }),
      triage: (id, op, visit, priority, reason, vitals) => rpc('triage_visit', { p_establishment: id, p_op: op, p_visit: visit, p_priority: priority, p_reason: reason, p_vitals: vitals }),
      vitals: (id, op, visit, vitals) => rpc('record_vitals', { p_establishment: id, p_op: op, p_visit: visit, p_vitals: vitals }),
      flag: (id, visit) => rpc('flag_emergency', { p_establishment: id, p_visit: visit }),
      downgrade: (id, visit, reason) => rpc('downgrade_emergency', { p_establishment: id, p_visit: visit, p_reason: reason }),
      setStatus: (id, visit, status) => rpc('set_visit_status', { p_establishment: id, p_visit: visit, p_status: status }),
      assign: (id, visit, user) => rpc('assign_visit', { p_establishment: id, p_visit: visit, p_clinician: user || null }),
      clinicians: (id) => rpc('clinic_clinicians', { p_establishment: id }),
      syncVisit: (id, op, x) => rpc('sync_offline_visit', { p_establishment: id, p_op: op, p_visit: x }),
      saveNote: (id, op, visit, note) => rpc('save_note', { p_establishment: id, p_op: op, p_visit: visit, p_note: note }),
      clinical: (id, patient) => rpc('patient_clinical', { p_establishment: id, p_patient: patient }),
      appointments: (id, day) => rpc('appointments_day', { p_establishment: id, p_day: day }),
      saveAppointment: (id, op, appt) => rpc('save_appointment', { p_establishment: id, p_op: op, p_appt: appt }),
      setAppointment: (id, appt, status) => rpc('set_appointment_status', { p_establishment: id, p_id: appt, p_status: status }),
      // Alèji ak preskripsyon (0021_clinic_prescriptions.sql)
      meds: (id, patient) => rpc('patient_meds', { p_establishment: id, p_patient: patient }),
      saveAllergy: (id, op, patient, x) => rpc('save_allergy', { p_establishment: id, p_op: op, p_patient: patient, p_allergy: x }),
      removeAllergy: (id, allergy, reason) => rpc('remove_allergy', { p_establishment: id, p_id: allergy, p_reason: reason }),
      prescribe: (id, op, visit, lines, override) => rpc('create_prescription', { p_establishment: id, p_op: op, p_visit: visit, p_lines: lines, p_override: override || null }),
      cancelRx: (id, rx, reason) => rpc('cancel_prescription', { p_establishment: id, p_id: rx, p_reason: reason }),
      rxQueue: (id) => rpc('rx_to_dispense', { p_establishment: id }),
      rxCodeOpen: (id, code) => rpc('rx_code_open', { p_establishment: id, p_code: code }),
      rxCodeGive: (id, code, lines) => rpc('rx_code_give', { p_establishment: id, p_code: code, p_lines: lines }),
      rxCodeUndo: (id, code, line, reason) => rpc('rx_code_undo', { p_establishment: id, p_code: code, p_line: line, p_reason: reason }),
      dispense: (id, rx) => rpc('dispense_prescription', { p_establishment: id, p_id: rx }),
      // Laboratwa (0022_clinic_lab.sql)
      labCatalog: (id) => rpc('lab_catalog', { p_establishment: id }),
      saveLabTest: (id, x) => rpc('save_lab_test', { p_establishment: id, p_test: x }),
      seedLab: (id) => rpc('seed_lab_catalog', { p_establishment: id }),
      orderLab: (id, op, visit, tests, urgent, note) => rpc('order_lab', { p_establishment: id, p_op: op, p_visit: visit, p_tests: tests, p_urgent: urgent, p_note: note || null }),
      labWalkIn: (id, op, patient, tests, urgent, note, prescriber) => rpc('lab_walk_in', { p_establishment: id, p_op: op, p_patient: patient, p_tests: tests, p_urgent: urgent, p_note: note || null, p_prescriber: prescriber || null }),
      cancelLab: (id, order, reason) => rpc('cancel_lab_order', { p_establishment: id, p_id: order, p_reason: reason }),
      labWorklist: (id, done) => rpc('lab_worklist', { p_establishment: id, p_done: done }),
      labResult: (id, op, item, value, reason) => rpc('record_lab_result', { p_establishment: id, p_op: op, p_item: item, p_value: value, p_reason: reason || null }),
      patientLabs: (id, patient) => rpc('patient_labs', { p_establishment: id, p_patient: patient }),
      // Vaksinasyon ak rapò chak mwa (0025, 0026)
      link: (id, patient) => rpc('patient_link_status', { p_establishment: id, p_patient: patient }),
      linkMake: (id, patient) => rpc('patient_link_make', { p_establishment: id, p_patient: patient }),
      linkClose: (id, patient) => rpc('patient_link_close', { p_establishment: id, p_patient: patient }),
      chronic: (id, patient) => rpc('patient_chronic', { p_establishment: id, p_patient: patient }),
      saveChronic: (id, patient, x) => rpc('save_chronic_file', { p_establishment: id, p_patient: patient, p_x: x }),
      addChronicCheck: (id, op, file, x) => rpc('add_chronic_check', { p_establishment: id, p_op: op, p_file: file, p_x: x }),
      voidChronicCheck: (id, check, reason) => rpc('void_chronic_check', { p_establishment: id, p_id: check, p_reason: reason }),
      chronicList: (id) => rpc('chronic_list', { p_establishment: id }),
      pregnancies: (id, patient) => rpc('patient_pregnancies', { p_establishment: id, p_patient: patient }),
      savePregnancy: (id, patient, x) => rpc('save_pregnancy', { p_establishment: id, p_patient: patient, p_x: x }),
      addPrenatal: (id, op, preg, x) => rpc('add_prenatal_visit', { p_establishment: id, p_op: op, p_pregnancy: preg, p_x: x }),
      voidPrenatal: (id, visit, reason) => rpc('void_prenatal_visit', { p_establishment: id, p_id: visit, p_reason: reason }),
      savePrenatalPlan: (id, weeks) => rpc('save_prenatal_plan', { p_establishment: id, p_weeks: weeks }),
      vaccineCatalog: (id) => rpc('vaccine_catalog', { p_establishment: id }),
      saveVaccine: (id, x) => rpc('save_vaccine', { p_establishment: id, p_vaccine: x }),
      patientVaccines: (id, patient) => rpc('patient_vaccines', { p_establishment: id, p_patient: patient }),
      giveVaccine: (id, op, patient, dose, override) => rpc('give_vaccine', { p_establishment: id, p_op: op, p_patient: patient, p_dose: dose, p_override: override || null }),
      voidVaccination: (id, dose, reason) => rpc('void_vaccination', { p_establishment: id, p_id: dose, p_reason: reason }),
      vaccineDue: (id) => rpc('vaccine_due_list', { p_establishment: id }),
      healthReport: (id, month) => rpc('health_report', { p_establishment: id, p_month: month }),
      // Referans ak dokiman (0023_clinic_referrals_docs.sql)
      records: (id, patient) => rpc('patient_records', { p_establishment: id, p_patient: patient }),
      refer: (id, op, visit, ref) => rpc('create_referral', { p_establishment: id, p_op: op, p_visit: visit, p_ref: ref }),
      closeRef: (id, ref, status, outcome) => rpc('close_referral', { p_establishment: id, p_id: ref, p_status: status, p_outcome: outcome }),
      async uploadDoc(id, op, patient, visit, file, meta) {
        const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type] || 'bin';
        const path = `${id}/${patient}/${op}.${ext}`;   // menm op = menm chemen: yon dezyèm esè pa double fichye a
        const up = await client.storage.from('patient-docs').upload(path, file, { contentType: file.type, upsert: false });
        if (up.error && !/exist|duplicate/i.test(up.error.message || '')) throw toError(up.error);
        return rpc('add_document', { p_establishment: id, p_op: op, p_patient: patient, p_visit: visit || null,
          p_doc: { ...meta, path, mime: file.type, size: file.size } });
      },
      removeDoc: (id, doc, reason) => rpc('remove_document', { p_establishment: id, p_id: doc, p_reason: reason }),
      async openDoc(id, doc) {
        const path = await rpc('open_document', { p_establishment: id, p_id: doc });
        return check(await client.storage.from('patient-docs').createSignedUrl(path, 600)).signedUrl;
      },
    },
    // Fakti klinik (0019_clinic_billing.sql)
    billing: {
      setup: (id) => rpc('billing_setup', { p_establishment: id }),
      saveInsurer: (id, x) => rpc('save_insurer', { p_establishment: id, p_id: x.id || null, p_name: x.name, p_coverage_bp: x.coverage_bp, p_active: x.active !== false }),
      patient: (id, patient) => rpc('patient_billing', { p_establishment: id, p_patient: patient }),
      setCoverage: (id, patient, insurer, member) => rpc('set_patient_coverage', { p_establishment: id, p_patient: patient, p_insurer: insurer || null, p_member_no: member || null }),
      detail: (id, invoice) => rpc('invoice_detail', { p_establishment: id, p_invoice: invoice }),
      forVisit: (id, visit) => rpc('visit_invoice', { p_establishment: id, p_visit: visit }),
      addLine: (id, op, invoice, line) => rpc('add_invoice_line', { p_establishment: id, p_op: op, p_invoice: invoice, p_line: line }),
      cancelLine: (id, op, line, reason) => rpc('cancel_invoice_line', { p_establishment: id, p_op: op, p_line: line, p_reason: reason }),
      discount: (id, op, invoice, amount, reason) => rpc('request_discount', { p_establishment: id, p_op: op, p_invoice: invoice, p_amount_htg: amount, p_reason: reason }),
      decideDiscount: (id, discount, approve) => rpc('decide_discount', { p_establishment: id, p_discount: discount, p_approve: approve }),
      pay: (id, op, invoice, payments) => rpc('pay_invoice', { p_establishment: id, p_op: op, p_invoice: invoice, p_payments: payments }),
      setInsurer: (id, invoice, status, note) => rpc('set_insurer_status', { p_establishment: id, p_invoice: invoice, p_status: status, p_note: note || null }),
      voidInvoice: (id, invoice, reason) => rpc('void_invoice', { p_establishment: id, p_invoice: invoice, p_reason: reason }),
      board: (id, filter) => rpc('billing_board', { p_establishment: id, p_filter: filter || 'unpaid' }),
    },
    // Abònman BN ak mesaj sipò (0020_admin_console.sql). Foto yo ale nan Supabase Storage.
    bn: {
      options: (id) => rpc('subscription_options', { p_establishment: id }),
      async submit(id, x, file) {
        const path = `${id}/${Date.now().toString(36)}-${randomName()}.jpg`;
        check(await client.storage.from('payment-proofs').upload(path, file, { contentType: 'image/jpeg', upsert: false }));
        return rpc('submit_payment', { p_establishment: id, p_plan_code: x.plan, p_cycle: x.cycle, p_method: x.method, p_sender: x.sender, p_reference: x.reference || '', p_proof: path });
      },
      proofUrl: (path) => signed(path),
      qrUrl: (path) => (path ? client.storage.from('pay-qr').getPublicUrl(path).data.publicUrl : ''),
      status: (id) => rpc('support_status', { p_establishment: id }),
      thread: (id) => rpc('support_thread', { p_establishment: id }),
      feedback: (id, kind, body) => rpc('feedback_send', { p_establishment: id, p_kind: kind, p_body: body }),
      send: (id, body) => rpc('support_send', { p_establishment: id, p_body: body }),
    },
    admin: {
      stats: () => rpc('admin_stats'),
      requests: (status) => rpc('admin_payment_requests', { p_status: status }),
      review: (id, approve, note) => rpc('admin_review_payment', { p_id: id, p_approve: approve, p_note: note || null }),
      proofUrl: (path) => signed(path),
      settings: () => rpc('admin_payment_settings'),
      setMethod: (x) => rpc('admin_set_payment_method', { p_code: x.code, p_kind: x.kind, p_number: x.number, p_name: x.name, p_instructions: x.instructions, p_link: x.link, p_active: x.active }),
      async setQr(code, file) {
        let path = '';
        if (file) {
          path = `${code}/qr-${Date.now().toString(36)}-${randomName()}.${file.type === 'image/png' ? 'png' : 'jpg'}`;
          check(await client.storage.from('pay-qr').upload(path, file, { contentType: file.type, upsert: false }));
        }
        return rpc('admin_set_payment_qr', { p_code: code, p_path: path });
      },
      qrUrl: (path) => (path ? client.storage.from('pay-qr').getPublicUrl(path).data.publicUrl : ''),
      setRate: (rate, date) => rpc('admin_set_usd_rate', { p_rate: rate, p_date: date }),
      detail: (id) => rpc('admin_establishment_detail', { p_establishment: id }),
      grantDays: (id, days, reason) => rpc('admin_grant_days', { p_establishment: id, p_days: days, p_reason: reason }),
      setBanner: (id, text) => rpc('admin_set_banner', { p_establishment: id, p_text: text }),
      setNote: (id, text) => rpc('admin_set_note', { p_establishment: id, p_note: text }),
      admins: () => rpc('admin_list_admins'),
      addAdmin: (email) => rpc('admin_add_admin', { p_email: email }),
      removeAdmin: (user) => rpc('admin_remove_admin', { p_user: user }),
      journal: (before) => rpc('admin_journal', { p_before: before || null, p_limit: 100 }),
      inbox: () => rpc('admin_inbox'),
      thread: (id) => rpc('admin_thread', { p_establishment: id }),
      send: (id, body) => rpc('admin_msg_send', { p_establishment: id, p_body: body }),
    },
    isAdmin: () => rpc('am_i_admin'),
    adminResetMfa: (email) => rpc('admin_reset_mfa', { p_email: email }),
    adminList: (filter, search, offset) => rpc('admin_list_establishments', { p_filter: filter, p_search: search, p_offset: offset }),
    adminPayments: (id) => rpc('admin_payments', { p_establishment: id }),
    adminSetVerification: (id, value) => rpc('admin_set_verification', { p_establishment: id, p_state: value }),
    adminQuote: (x) => rpc('admin_quote_payment', { p_establishment: x.id, p_plan_code: x.plan, p_cycle: x.cycle, p_amount_minor: x.amount, p_method: x.method, p_reference: x.reference }),
    adminRecord: (x) => rpc('admin_record_payment', { p_establishment: x.id, p_plan_code: x.plan, p_cycle: x.cycle, p_amount_minor: x.amount, p_method: x.method, p_reference: x.reference }),
    cities: async () => check(await client.from('cities').select('id,department,name,is_other').order('department').order('name').limit(1000)),
    printSigners: (id) => rpc('print_signers', { p_establishment: id }),
    setPrintName: (id, name) => rpc('set_my_print_name', { p_establishment: id, p_name: name }),
    async saveLetterhead(id, x) {
      const rows = check(await client.from('establishments').update(x).eq('id', id).select('id'));
      if (!rows?.length) throw new BackendError('error.denied');   // RLS: 0 liy = pa gen dwa
    },
    createEstablishment: (name, cityId, locality, kind = 'pharmacy') => rpc('create_establishment', { p_name: name, p_city_id: cityId, p_locality: locality || null, p_kind: kind }),
    plans: async () => check(await client.from('plans').select('code,name,kind,tier,prices,max_members,features,is_active').order('kind')),
    adminUpdatePlan: (x) => rpc('admin_update_plan', { p_code: x.code, p_name: x.name, p_month_minor: x.month, p_max_members: x.max, p_is_active: x.active }),
    entitlement: (id) => rpc('my_entitlement', { p_establishment: id }),
    team: (id) => rpc('list_team', { p_establishment: id }),
    invitations: async (id) => check(await client.from('member_invitations').select('id,email,role,expires_at')
      .eq('establishment_id', id).is('accepted_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString())),
    invite: (id, email, role) => rpc('invite_member', { p_establishment: id, p_email: email, p_role: role }),
    revoke: (id) => rpc('revoke_invitation', { p_invitation: id }),
    myInvitations: () => rpc('my_invitations'),
    accept: (id) => rpc('accept_invitation', { p_invitation: id }),
    setMember: (id, userId, role, active) => rpc('set_member', { p_establishment: id, p_user: userId, p_role: role, p_active: active }),
  };
}
