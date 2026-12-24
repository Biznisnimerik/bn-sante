// Meni konplè a, pa sèvis. Yon sèl sous: kolòn laptop la ak paj "Plis" sou telefòn.
import { seesOffVisit } from './offvisit.js';
import { can } from '../core/permissions.js';
import { t } from '../core/i18n.js';
import { canClinic } from './clinic-views.js';
import { seesPlaces } from './places.js';
import { seesLetterhead } from './sheet.js';
import { seesControls } from './controls.js';
import { seesChronic } from './chronic-views.js';
import { seesRxCode } from './rx-code.js';
import { seesPublic } from './public-profile.js';
import { sees360 } from './v360.js';

export function menu(s) {
  const kind = s.account?.establishment.kind, role = s.account?.role || 'owner';
  const clinic = kind === 'clinic', lab = kind === 'laboratory', care = clinic || lab, may = (p) => can(role, p), cl = (p) => canClinic(s, p);
  const item = (show, route, icon, label, help) => (show ? [{ route, icon, label: t(label), help: help ? t(help) : '' }] : []);
  return [
    { title: t(clinic ? 'menu.care' : lab ? 'menu.lab' : 'menu.pharmacy'), items: [
      ...item(true, 'home', lab ? 'flask' : 'home', 'nav.home'),
      ...item(sees360(s), 'v360', 'chart', 'v360.title', 'v360.tile'),
      ...item(clinic && cl('patient.view'), 'queue', 'clock', 'nav.queue'),
      ...item(care && cl('patient.view'), 'patients', 'users', 'nav.patients'),
      ...item(seesOffVisit(s), 'offvisit', 'note', 'off.title', 'off.tile'),
      ...item(clinic && cl('patient.view'), 'appointments', 'calendar', 'nav.appointments'),
      ...item(clinic && seesChronic(s), 'chronic', 'pulse', 'chr.title', 'chr.tile'),
      ...item(clinic && (cl('lab.write') || cl('lab.manage')), 'lab', 'flask', 'lab.screen', 'lab.moreHelp'),
      ...item(clinic && (cl('vaccine.view') || cl('vaccine.manage')), 'vax', 'syringe', 'vax.screen', 'vax.moreHelp'),
      ...item(!care, 'sell', 'cart', 'nav.sell'),
      ...item(seesRxCode(s), 'rxcode', 'rx', 'rxc.title', 'rxc.tile')] },
    // Famasi ki anndan klinik la: òdonans doktè yo, vant dirèk, menm stock ak menm kontablite
    { title: t('menu.inside'), items: clinic ? [
      ...item(cl('rx.dispense') || cl('members.manage'), 'rx', 'rx', 'rx.queue', 'rx.moreHelp'),
      ...item(may('sales.create'), 'sell', 'cart', 'nav.sell', 'inside.sellHelp')] : [] },
    { title: t('menu.stock'), items: [
      ...item(may('stock.view'), 'stock', 'stock', 'nav.stock', lab ? 'cat.reagent' : clinic ? 'home.qStock' : ''),
      ...item(may('purchasing.manage') && may('costs.view'), 'buy', 'receipt', 'mod.buy', 'more.buyHelp'),
      ...item(may('stock.view'), 'intel', 'chart', 'mod.intel', 'more.intelHelp'),
      ...item(seesControls(s), 'controls', 'shield', 'ctl.title', 'ctl.subtitle')] },
    { title: t('menu.manage'), items: [
      ...item(care && cl('invoice.view'), 'billing', 'wallet', 'bill.title', 'bill.moreHelp'),
      ...item(clinic && cl('services.manage'), 'services', 'layers', 'clinic.services', 'more.servicesHelp'),
      ...item(may('reports.finance') && may('costs.view'), 'fin', 'dollar', 'mod.fin', 'more.finHelp'),
      ...item(clinic && cl('report.health'), 'report', 'chart', 'rep.title', 'rep.moreHelp'),
      ...item(true, 'guide', 'check', 'guide.title', 'guide.tile'),
      ...item(seesPlaces(s), 'places', 'layers', 'places.title', 'places.subtitle'),
      ...item(seesLetterhead(s), 'letterhead', 'receipt', 'sheet.title', 'sheet.subtitle'),
      ...item(seesPublic(s), 'public', 'building', 'pub.title', 'pub.subtitle'),
      ...item(s.account && may('support.chat'), 'support', 'chat', 'sup.title', 'sup.moreHelp'),
      ...item(s.account, 'feedback', 'note', 'fb.title', 'fb.tile'),
      ...item(s.account, 'security', 'lock', 'sec.title', 'sec.moreHelp')] },
    { title: t('menu.public'), items: [
      ...item(true, 'jwenn', 'pin', 'find.title', 'find.lead'),
      ...item(true, 'health', 'care', 'health.title', 'health.moreHelp')] },
  ].filter((g) => g.items.length);
}
