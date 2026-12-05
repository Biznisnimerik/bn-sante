// Lojik panèl admin lan, apa de main.js. Sèvè a verifye chak aksyon ankò.
import { paid } from './admin.js';
import { planAmount, monthPrice, DEFAULT_PLANS } from '../core/plans.js';

export function createAdminController({ getBackend, state, render }) {
  let request = 0;
  const api = () => getBackend().admin;
  const fresh = (email) => ({ email, sec: 'dash', menu: false, plans: DEFAULT_PLANS.map((p) => ({ ...p })), stats: null, loadingAll: false,
    filter: 'all', search: '', offset: 0, rows: [], loading: false, selected: null, detail: null,
    payments: [], quote: null, confirmState: null, draft: { plan: 'basic', cycle: 'month', method: 'moncash', reference: '' },
    payStatus: 'pending', reqs: null, review: null, proofUrl: '', proofError: false, rejecting: false,
    inbox: null, thread: null, settings: null, admins: null, confirmRemove: null, journal: null, journalEnd: false,
    busy: false, error: '', info: '' });

  const fail = (a, err) => { a.error = err?.key || 'error.generic'; };
  async function loadPlans(a) {
    try { a.plans = await getBackend().plans(); } catch (err) { fail(a, err); }
  }
  async function loadStats(a) {
    try { a.stats = await api().stats(); } catch (err) { fail(a, err); }
  }
  async function loadList() {
    const a = state.admin, mine = ++request;
    a.loading = true; render();
    try {
      const rows = await getBackend().adminList(a.filter, a.search, a.offset);
      if (mine !== request || state.admin !== a) return; // yon repons ki an reta
      a.rows = rows;
    } catch (err) { if (mine !== request) return; a.rows = []; fail(a, err); }
    a.loading = false; render();
  }
  async function refreshSelected(a) {
    const rows = await getBackend().adminList('all', a.selected.owner_email || a.selected.name, 0);
    a.selected = rows.find((r) => r.id === a.selected.id) || a.selected;
    [a.payments, a.detail] = await Promise.all([getBackend().adminPayments(a.selected.id), api().detail(a.selected.id)]);
  }
  // Chaje done seksyon an (lè admin lan antre ladan oswa peze "Rafrechi")
  async function loadSection() {
    const a = state.admin;
    if (!a) return;
    try {
      if (a.sec === 'pay') a.reqs = await api().requests(a.payStatus);
      else if (a.sec === 'est') { if (a.selected) await refreshSelected(a); else return loadList(); }
      else if (a.sec === 'inbox') { if (a.thread) a.thread = await api().thread(a.thread.establishment.id); a.inbox = await api().inbox(); }
      else if (a.sec === 'plans') await loadPlans(a);
      else if (a.sec === 'methods') a.settings = await api().settings();
      else if (a.sec === 'admins') a.admins = await api().admins();
      else if (a.sec === 'journal') { a.journal = await api().journal(); a.journalEnd = a.journal.length < 100; }
    } catch (err) { fail(a, err); }
    if (state.admin === a) render();
    return undefined;
  }
  async function refreshAll() {
    const a = state.admin;
    a.loadingAll = true; render();
    await loadStats(a);
    a.loadingAll = false;
    await loadSection();
  }
  async function run(work) {
    const a = state.admin;
    if (a.busy) return;
    a.busy = true; a.error = ''; a.info = ''; render();
    try { await work(a); }
    catch (err) { fail(a, err); }
    a.busy = false;
    if (state.admin === a) render();
  }
  const firstPlan = (a) => paid(a)[0]?.code || '';
  async function openEstablishment(a, id) {
    let row = a.rows.find((r) => r.id === id);
    const detail = await api().detail(id);
    if (!row) row = (await getBackend().adminList('all', detail.name, 0)).find((r) => r.id === id) || { ...detail, owner_email: detail.members?.find((m) => m.role === 'owner')?.email || '' };
    const payments = await getBackend().adminPayments(id);
    Object.assign(a, { sec: 'est', selected: row, detail, payments, quote: null, confirmState: null, draft: fresh().draft, review: null, thread: null });
    await loadPlans(a); a.draft.plan = firstPlan(a);
  }
  const paymentArgs = (a) => {
    const plan = a.plans.find((p) => p.code === a.draft.plan);
    return { id: a.selected.id, ...a.draft, amount: planAmount(monthPrice(plan), a.draft.cycle) };
  };
  const scrollTop = () => globalThis.scrollTo?.(0, 0);
  const reloadRequests = async (a) => { a.reqs = await api().requests(a.payStatus); await loadStats(a); };

  const actions = {
    menu: () => { state.admin.menu = !state.admin.menu; render(); },
    refresh: () => refreshAll(),
    go: (v) => {
      const a = state.admin, [sec, filter] = String(v).split(':');
      Object.assign(a, { sec, menu: false, error: '', info: '', selected: null, detail: null, review: null, thread: null, rejecting: false, confirmRemove: null });
      if (filter) Object.assign(a, { filter, offset: 0, search: '' });
      render(); scrollTop(); loadSection();
    },
    // prèv peman
    payStatus: (v) => { Object.assign(state.admin, { payStatus: v, reqs: null }); render(); loadSection(); },
    review: async (id) => {
      const a = state.admin, r = a.reqs?.find((x) => x.id === id);
      if (!r) return;
      Object.assign(a, { review: r, proofUrl: '', proofError: false, rejecting: false, error: '', info: '' }); render(); scrollTop();
      try { a.proofUrl = await api().proofUrl(r.proof_path); if (!a.proofUrl) a.proofError = true; } catch { a.proofError = true; }
      if (state.admin === a && a.review === r) render();
    },
    closeReview: () => { Object.assign(state.admin, { review: null, rejecting: false }); render(); },
    reject: () => { state.admin.rejecting = true; render(); },
    cancelReject: () => { state.admin.rejecting = false; render(); },
    approve: () => run(async (a) => {
      await api().review(a.review.id, true, null);
      Object.assign(a, { review: null, info: 'adm.p.approvedOk' });
      await reloadRequests(a);
    }),
    // etablisman
    filter: (v) => { Object.assign(state.admin, { filter: v, offset: 0, error: '', info: '' }); loadList(); },
    page: (v) => { state.admin.offset = Math.max(0, Number(v)); loadList(); },
    back: () => { Object.assign(state.admin, { selected: null, detail: null, quote: null, confirmState: null, error: '', info: '' }); loadList(); },
    open: (id) => run(async (a) => { await openEstablishment(a, id); scrollTop(); }),
    openEst: (id) => run(async (a) => { await openEstablishment(a, id); scrollTop(); }),
    askState: (v) => { state.admin.confirmState = v; render(); },
    cancelState: () => { state.admin.confirmState = null; render(); },
    applyState: () => run(async (a) => {
      await getBackend().adminSetVerification(a.selected.id, a.confirmState);
      a.confirmState = null; a.info = 'admin.saved';
      await refreshSelected(a);
    }),
    editPayment: () => { state.admin.quote = null; render(); },
    confirmPayment: () => run(async (a) => {
      if (!a.quote) return;
      await getBackend().adminRecord(paymentArgs(a));
      a.quote = null; a.draft = { ...fresh().draft, plan: firstPlan(a) }; a.info = 'admin.paymentSaved';
      await refreshSelected(a);
    }),
    // mesaj
    openThread: (id) => run(async (a) => {
      Object.assign(a, { sec: 'inbox', selected: null, detail: null, review: null, thread: await api().thread(id) });
      scrollTop(); await loadStats(a);
    }),
    closeThread: () => { state.admin.thread = null; render(); loadSection(); },
    // admin yo
    askRemove: (id) => { state.admin.confirmRemove = id; render(); },
    cancelRemove: () => { state.admin.confirmRemove = null; render(); },
    removeAdmin: (id) => run(async (a) => { a.admins = await api().removeAdmin(id); a.confirmRemove = null; a.info = 'adm.adminRemoved'; }),
    moreJournal: () => run(async (a) => {
      const more = await api().journal(a.journal[a.journal.length - 1]?.at);
      a.journal = [...a.journal, ...more]; a.journalEnd = more.length < 100;
    }),
  };

  const forms = {
    adminMfaReset: (data) => run(async (a) => { await getBackend().adminResetMfa(data.email.trim()); a.info = 'admin.mfaResetDone'; }),
    adminSearch: (data) => { Object.assign(state.admin, { search: data.q.trim(), offset: 0, error: '' }); return loadList(); },
    adminQuote: (data) => run(async (a) => {
      a.draft = { plan: data.plan, cycle: data.cycle, method: data.method, reference: data.reference.trim() };
      a.quote = await getBackend().adminQuote(paymentArgs(a));
    }),
    adminReject: (data) => run(async (a) => {
      await api().review(a.review.id, false, data.note.trim());
      Object.assign(a, { review: null, rejecting: false, info: 'adm.p.rejectedOk' });
      await reloadRequests(a);
    }),
    adminGift: (data) => run(async (a) => {
      await api().grantDays(a.selected.id, Number(data.days), data.reason.trim());
      a.info = 'adm.giftDone';
      await refreshSelected(a);
    }),
    adminBanner: (data) => run(async (a) => {
      await api().setBanner(a.selected.id, data.clear ? '' : data.text.trim());
      a.info = 'admin.saved'; a.detail = await api().detail(a.selected.id);
    }),
    adminNote: (data) => run(async (a) => {
      await api().setNote(a.selected.id, data.note.trim());
      a.info = 'admin.saved'; a.detail = await api().detail(a.selected.id);
    }),
    adminReply: (data) => run(async (a) => { a.thread = await api().send(a.thread.establishment.id, data.body.trim()); }),
    adminRate: (data) => run(async (a) => {
      await api().setRate(Number(data.rate), data.date);
      a.settings = await api().settings(); a.info = 'adm.rateSaved'; await loadStats(a);
    }),
    adminAddAdmin: (data) => run(async (a) => { a.admins = await api().addAdmin(data.email.trim()); a.info = 'adm.adminAdded'; }),
  };

  return {
    open(email) {
      state.admin = fresh(email);
      render();
      refreshAll();
    },
    qrUrl: (path) => getBackend().admin?.qrUrl?.(path) || '',
    click: (name, value) => actions[name]?.(value),
    submit(kind, data) {
      if (forms[kind]) return forms[kind](data);
      if (kind.startsWith('adminMethod:')) {
        const code = kind.slice('adminMethod:'.length);
        return run(async (a) => {
          await api().setMethod({ code, kind: data.kind, number: data.number.trim(), name: data.name.trim(), instructions: data.instructions.trim(), link: data.link.trim(), active: data.active === 'on' });
          a.settings = await api().settings(); a.info = 'adm.m.saved';
        });
      }
      if (kind.startsWith('adminQr:')) {
        const code = kind.slice('adminQr:'.length);
        return run(async (a) => {
          const file = data.qr && typeof data.qr === 'object' && data.qr.size ? data.qr : null;
          if (!data.remove && !file) { a.error = 'adm.m.qrPick'; return; }
          if (file && file.size > 1048576) { a.error = 'adm.m.qrTooBig'; return; }
          await api().setQr(code, data.remove ? null : file);
          a.settings = await api().settings(); a.info = 'adm.m.saved';
        });
      }
      if (kind.startsWith('adminPlan:')) {
        const code = kind.slice('adminPlan:'.length);
        return run(async (a) => {
          const plan = a.plans.find((p) => p.code === code);
          if (!plan) return;
          await getBackend().adminUpdatePlan({ code, name: data.name.trim(),
            month: plan.tier === 'free' || plan.tier === 'custom' ? null : Math.round(Number(data.month) * 100),
            max: plan.tier === 'custom' ? null : Number(data.max), active: plan.tier === 'free' ? true : data.active === 'on' });
          await loadPlans(a); a.info = 'admin.planSaved';
        });
      }
      return undefined;
    },
  };
}
