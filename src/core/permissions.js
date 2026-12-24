// Sa a sèvi pou entèfas la sèlman. Vrè sekirite a se règ RLS yo sou sèvè a
// (supabase/migrations). Yon tès verifye de lis yo rete menm jan.
export const ROLES = Object.freeze(['owner', 'manager', 'pharmacist', 'cashier', 'stock', 'purchaser', 'doctor', 'nurse', 'receptionist', 'lab_tech']);
// Wòl yon etablisman ka bay (menm lis ak private.role_fits nan 0015_clinic_foundation.sql)
export const ROLES_FOR = Object.freeze({
  pharmacy: ['owner', 'manager', 'pharmacist', 'cashier', 'stock', 'purchaser'],
  clinic: ['owner', 'manager', 'doctor', 'nurse', 'receptionist', 'cashier', 'lab_tech', 'pharmacist', 'stock', 'purchaser'],
  laboratory: ['owner', 'manager', 'lab_tech', 'receptionist', 'cashier'],
  // Dispansè ak sant sante (0025): menm ekip ak klinik la
  dispensary: ['owner', 'manager', 'doctor', 'nurse', 'receptionist', 'cashier', 'lab_tech', 'pharmacist', 'stock', 'purchaser'],
  health_center: ['owner', 'manager', 'doctor', 'nurse', 'receptionist', 'cashier', 'lab_tech', 'pharmacist', 'stock', 'purchaser'],
});
const CLINIC_ADMIN = ['patient.view', 'patient.edit', 'queue.manage', 'emergency.flag', 'services.manage', 'invoice.view', 'invoice.edit', 'invoice.collect', 'invoice.approve', 'lab.manage', 'vaccine.manage', 'report.health'];
// Abònman BN ak mesaj sipò (0020_admin_console.sql): pwopriyetè ak manadjè
const BN_ACCOUNT = ['subscription.pay', 'support.chat'];
export const ROLE_PERMISSIONS = Object.freeze({
  owner: ['establishment.manage','members.manage','billing.view','audit.view','catalog.view','catalog.edit','stock.view','stock.move','stock.adjust.approve','sales.create','sales.approve','cash.own','reports.finance','purchasing.manage','scan.draft','costs.view','stock.regulated','returns.decide', ...CLINIC_ADMIN, ...BN_ACCOUNT],
  manager: ['audit.view','catalog.view','catalog.edit','stock.view','stock.move','stock.adjust.approve','sales.create','sales.approve','cash.own','reports.finance','purchasing.manage','scan.draft','costs.view','stock.regulated','returns.decide', ...CLINIC_ADMIN, ...BN_ACCOUNT],
  pharmacist: ['catalog.view','catalog.edit','stock.view','stock.move','sales.create','cash.own','scan.draft','stock.regulated','returns.decide','rx.dispense'],
  cashier: ['catalog.view','stock.view','sales.create','cash.own','patient.view','emergency.flag','invoice.view','invoice.edit','invoice.collect'],
  stock: ['catalog.view','stock.view','stock.move','scan.draft'],
  purchaser: ['catalog.view','stock.view','purchasing.manage','scan.draft','costs.view'],
  doctor: ['catalog.view','stock.view','patient.view','patient.edit','clinical.view','clinical.write','vitals.write','queue.manage','emergency.flag','emergency.downgrade','lab.write','invoice.view','invoice.edit','lab.view','vaccine.view','vaccine.give','report.health'],
  nurse: ['catalog.view','stock.view','patient.view','patient.edit','clinical.view','clinical.write','vitals.write','queue.manage','emergency.flag','emergency.downgrade','invoice.view','invoice.edit','lab.view','vaccine.view','vaccine.give'],
  receptionist: ['patient.view','patient.edit','queue.manage','emergency.flag','invoice.view','invoice.edit','invoice.collect','cash.own','lab.order','vaccine.view'],
  lab_tech: ['patient.view','lab.write','emergency.flag','lab.manage','lab.view','lab.order','catalog.view','stock.view','stock.use'],
});
// Famasi entèn (0046): mèt klinik la ka bay nenpòt manm dwa famasyen an anplis wòl li. Yon sèl moun konekte alafwa, kidonk yon sèl valè.
let insidePharmacy = false;
export const setInsidePharmacy = (on) => { insidePharmacy = Boolean(on); };
// Menm règ ak private.has_permission (0015, 0024, 0046): pwopriyetè/manadjè "klinisyen" = dwa doktè; nan yon lab = dwa teknisyen.
export const can = (role, permission, clinician = false, kind = null) => Boolean(ROLE_PERMISSIONS[role]?.includes(permission)
  || (insidePharmacy && ROLE_PERMISSIONS.pharmacist.includes(permission))
  || (clinician && ['owner', 'manager'].includes(role) && ROLE_PERMISSIONS.doctor.includes(permission))
  || (kind === 'laboratory' && ['owner', 'manager'].includes(role) && ROLE_PERMISSIONS.lab_tech.includes(permission)));
export const isCare = (kind) => ['clinic', 'laboratory', 'dispensary', 'health_center'].includes(kind);
// Swen konplè (vizit, dosye medikal, vaksen): tout sa ki pa yon lab sèlman
export const isClinicLike = (kind) => ['clinic', 'dispensary', 'health_center'].includes(kind);
