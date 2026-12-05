// Sa a sèvi pou entèfas la sèlman. Vrè sekirite a se règ RLS yo sou sèvè a
// (supabase/migrations). Yon tès verifye de lis yo rete menm jan.
export const ROLES = Object.freeze(['owner', 'manager', 'pharmacist', 'cashier', 'stock', 'purchaser']);
export const ROLE_PERMISSIONS = Object.freeze({
  owner: ['establishment.manage','members.manage','billing.view','audit.view','catalog.view','catalog.edit','stock.view','stock.move','stock.adjust.approve','sales.create','sales.approve','cash.own','reports.finance','purchasing.manage','network.request','network.manage','scan.draft','costs.view','stock.regulated','returns.decide'],
  manager: ['audit.view','catalog.view','catalog.edit','stock.view','stock.move','stock.adjust.approve','sales.create','sales.approve','cash.own','reports.finance','purchasing.manage','network.request','network.manage','scan.draft','costs.view','stock.regulated','returns.decide'],
  pharmacist: ['catalog.view','catalog.edit','stock.view','stock.move','sales.create','cash.own','network.request','scan.draft','stock.regulated','returns.decide'],
  cashier: ['catalog.view','stock.view','sales.create','cash.own'],
  stock: ['catalog.view','stock.view','stock.move','scan.draft'],
  purchaser: ['catalog.view','stock.view','purchasing.manage','scan.draft','costs.view'],
});
export const can = (role, permission) => Boolean(ROLE_PERMISSIONS[role]?.includes(permission));
