// BN Stock Intelligence: li istwa vant, apre sa app la kalkile estimasyon yo (core/intelligence.js).
import { LEAD_OPTIONS, COVER_OPTIONS, TABS } from '../core/intelligence.js';
import { createMemoryIntelligence } from '../data/memory-intelligence.js';

const WINDOW_DAYS = 90;
const fresh = () => ({ lead: 7, cover: 30, tab: 'risk', history: null, loadError: '' });

export function createIntelController({ state, getBackend, stock, sales, render }) {
  let demo = null, request = 0;
  state.intel = fresh();
  const account = () => state.account;
  const pid = () => account()?.establishment.id || 'demo';
  const repo = () => (account() ? getBackend().intelligence : (demo ||= createMemoryIntelligence(sales.repo(), stock.repo())));
  const onIntel = () => !state.auth && !state.admin && location.hash.startsWith('#/intel');

  async function load() {
    const mine = ++request, i = state.intel;
    try {
      if (!state.inv.data) await stock.load();
      const history = await repo().history(pid(), WINDOW_DAYS);
      if (mine !== request) return;
      i.history = history; i.loadError = '';
    } catch (err) {
      if (mine !== request) return;
      if (!i.history) i.loadError = err.key || 'error.generic';
    }
    if (onIntel()) render();
  }
  const actions = {
    reload: () => { state.intel.loadError = ''; render(); load(); },
    tab: (v) => { if (TABS.includes(v)) { state.intel.tab = v; render(); } },
    lead: (v) => { const n = Number(v); if (LEAD_OPTIONS.includes(n)) { state.intel.lead = n; render(); } },
    cover: (v) => { const n = Number(v); if (COVER_OPTIONS.includes(n)) { state.intel.cover = n; render(); } },
  };
  return {
    load,
    reset() { request++; state.intel = fresh(); },
    entered() { load(); },
    click: (name, value) => actions[name]?.(value),
  };
}
