// Lojik panèl admin lan, apa de main.js. Sèvè a verifye chak aksyon ankò.
import { paid } from './admin.js';
import { planAmount, monthPrice, DEFAULT_PLANS } from '../core/plans.js';

export function createAdminController({ getBackend, state, render }) {
  let request = 0;
  const fresh = (email) => ({ email, plans: DEFAULT_PLANS.map((p) => ({ ...p })), filter: 'all', search: '', offset: 0, rows: [], loading: false, selected: null,
    payments: [], quote: null, confirmState: null, busy: false, error: '', info: '',
    draft: { plan: 'basic', cycle: 'month', method: 'moncash', reference: '' } });

  async function loadPlans(a) {
    try { a.plans = await getBackend().plans(); } catch (err) { a.error = err.key || 'error.generic'; }
  }
  async function load() {
    const a = state.admin, mine = ++request;
    if (a.filter === 'plans') { await loadPlans(a); render(); return; }
    a.loading = true; render();
    try {
      const rows = await getBackend().adminList(a.filter, a.search, a.offset);
      if (mine !== request || state.admin !== a) return; // yon repons ki an reta
      a.rows = rows;
    } catch (err) { if (mine !== request) return; a.rows = []; a.error = err.key || 'error.generic'; }
    a.loading = false; render();
  }
  async function run(work) {
    const a = state.admin;
    if (a.busy) return;
    a.busy = true; a.error = ''; a.info = ''; render();
    try { await work(a); }
    catch (err) { a.error = err.key || 'error.generic'; }
    a.busy = false;
    if (state.admin === a) render();
  }
  async function refreshSelected(a) {
    const rows = await getBackend().adminList('all', a.selected.owner_email || a.selected.name, 0);
    a.selected = rows.find((r) => r.id === a.selected.id) || a.selected;
    a.payments = await getBackend().adminPayments(a.selected.id);
  }
  const paymentArgs = (a) => {
    const plan = a.plans.find((p) => p.code === a.draft.plan);
    return { id: a.selected.id, ...a.draft, amount: planAmount(monthPrice(plan), a.draft.cycle) };
  };
  const firstPlan = (a) => paid(a)[0]?.code || '';

  const actions = {
    filter: (v) => { Object.assign(state.admin, { filter: v, offset: 0, error: '', info: '' }); load(); },
    page: (v) => { state.admin.offset = Math.max(0, Number(v)); load(); },
    back: () => { Object.assign(state.admin, { selected: null, quote: null, confirmState: null, error: '', info: '' }); load(); },
    open: (id) => run(async (a) => {
      const row = a.rows.find((r) => r.id === id);
      if (!row) return;
      const payments = await getBackend().adminPayments(id);
      Object.assign(a, { selected: row, payments, quote: null, confirmState: null, draft: fresh().draft });
      await loadPlans(a); a.draft.plan = firstPlan(a);
    }),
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
  };
  return {
    open(email) { state.admin = fresh(email); load(); },
    click: (name, value) => actions[name]?.(value),
    submit(kind, data) {
      if (kind === 'adminMfaReset') {
        return run(async (a) => { await getBackend().adminResetMfa(data.email.trim()); a.info = 'admin.mfaResetDone'; });
      }
      if (kind === 'adminSearch') { Object.assign(state.admin, { search: data.q.trim(), offset: 0, error: '' }); return load(); }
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
      return run(async (a) => {
        a.draft = { plan: data.plan, cycle: data.cycle, method: data.method, reference: data.reference.trim() };
        a.quote = await getBackend().adminQuote(paymentArgs(a));
      });
    },
  };
}
