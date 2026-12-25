// Teste migrasyon an sou yon vrè Postgres lokal (PGlite). Auth Supabase la simile.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { ROLE_PERMISSIONS } from '../../src/core/permissions.js';

const U = Object.fromEntries(['alice', 'bob', 'cash', 'mgr', 'admin'].map((n, i) => [n, `00000000-0000-4000-8000-00000000000${i + 1}`]));
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  -- 2 etap: sesyon an aal2 pa defo; tès MFA yo chanje test.aal
  create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', coalesce(nullif(current_setting('test.aal', true), ''), 'aal2')) $$;
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null);
  grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  -- imite dwa laj Supabase bay pa defo
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;`);
for (const file of ['0001_foundation.sql', '0002_plans.sql', '0003_team_and_credit.sql', '0004_locations.sql', '0005_admin.sql', '0006_inventory.sql', '0007_sales.sql', '0008_purchasing.sql', '0009_finance.sql', '0010_intelligence.sql', '0011_offline.sql', '0012_sante_foundation.sql', '0013_mfa.sql', '0014_hardening.sql', '0015_clinic_foundation.sql', '0016_direct_sales.sql', '0017_clinic_visits.sql', '0018_mfa_optional.sql', '0019_clinic_billing.sql', '0020_admin_console.sql', '0021_clinic_prescriptions.sql', '0022_clinic_lab.sql', '0023_clinic_referrals_docs.sql', '0024_laboratory_kind.sql', '0025_vaccination_health_center.sql', '0026_vaccine_source.sql', '0027_drop_kapital_leftovers.sql', '0028_bn_enterprise_link.sql', '0029_basic_full_access.sql', '0030_public_care.sql', '0031_stock_transfers.sql', '0032_intelligence_all_plans.sql', '0033_controls.sql', '0034_offline_readings.sql', '0035_print_names.sql', '0036_pregnancies.sql', '0037_signers.sql', '0038_offline_visits.sql', '0039_chronic_care.sql', '0040_rx_code.sql', '0042_reagents.sql', '0043_feedback.sql', '0044_direct_default_categories.sql', '0045_accounting.sql', '0046_inside_pharmacy.sql', '0047_keep_trial_days.sql'])
  await db.exec(await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
for (const [n, id] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2, now())', [id, `${n}@test.ht`]);
await db.query('insert into private.platform_admins values ($1)', [U.admin]);

async function as(user, sql, params = [], role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [user ? U[user] : '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; }
  finally { await db.exec('reset role'); }
}
const denied = (promise) => assert.rejects(promise, (e) => e.code === '42501');
const A = (await as('alice', `select create_establishment('Famasi A', 1) id`))[0].id;
const B = (await as('bob', `select create_establishment('Famasi B', 1) id`))[0].id;
// A sou plan Plus pou tès izolasyon yo
await as('admin', `select admin_record_payment($1,'plus','month',100000,'cash','SETUP-A')`, [A]);
const join = async (owner, pid, name, role) => {
  const iid = (await as(owner, 'select invite_member($1,$2,$3) id', [pid, `${name}@test.ht`, role]))[0].id;
  await as(name, 'select accept_invitation($1)', [iid]);
};
await join('alice', A, 'cash', 'cashier');
await join('alice', A, 'mgr', 'manager');

test('chak famasi wè sèlman pwòp done li', async () => {
  for (const table of ['establishments', 'branches', 'memberships', 'audit_log', 'devices', 'custom_contracts', 'subscription_payments']) {
    const col = table === 'establishments' ? 'id' : 'establishment_id';
    assert.equal((await as('alice', `select * from ${table} where ${col} = $1`, [B])).length, 0, table);
  }
  assert.deepEqual((await as('alice', 'select id from establishments')).map((r) => r.id), [A]);
});
test('yon vizitè pa konekte pa gen aksè', async () => {
  await denied(as(null, 'select * from establishments', [], 'anon'));
  await denied(as(null, `select create_establishment('X Famasi', 1)`, [], 'anon'));
});
test('pèsonn pa ka modifye yon lòt famasi', async () => {
  assert.equal((await as('alice', `update establishments set name='Vòlè' where id=$1 returning id`, [B])).length, 0);
  await denied(as('alice', `insert into branches (establishment_id,name) values ($1,'Fo')`, [B]));
  await denied(as('alice', `select set_member($1,$2,'owner')`, [B, U.alice]));
});
test('moun pa ka bay tèt yo dwa oswa verifikasyon', async () => {
  await denied(as('alice', `update establishments set verification='verified' where id=$1`, [A]));
  await denied(as('alice', `insert into memberships values ($1,$2,'owner')`, [B, U.alice]));
  await denied(as('cash', `update memberships set role='owner' where user_id=$1`, [U.cash]));
  await denied(as('alice', 'select * from private.platform_admins'));
  await denied(as('alice', `select admin_set_verification($1,'verified')`, [A]));
  await denied(as('alice', `select private.audit($1,'fo','x','1')`, [A]));
  await denied(as('mgr', `select set_member($1,$2,'owner')`, [A, U.mgr]));
});
test('kesye a limite', async () => {
  assert.equal((await as('cash', 'select * from audit_log')).length, 0);
  assert.equal((await as('cash', 'select * from memberships')).length, 1);
  assert.equal((await as('cash', `update establishments set name='Lòt' returning id`)).length, 0);
});
test('anplwaye dezaktive pèdi aksè touswit', async () => {
  await as('alice', `select set_member($1,$2,'cashier',false)`, [A, U.cash]);
  assert.equal((await as('cash', 'select * from establishments')).length, 0);
  assert.equal((await as('cash', 'select * from memberships')).length, 0);
});
test('dènye pwopriyetè a pa ka retire', async () => {
  await assert.rejects(as('alice', `select set_member($1,$2,'manager')`, [A, U.alice]), /pwopriyetè/);
});
test('kalite etablisman: famasi ak klinik sèlman; pwopriyetè a pa ka chanje kalite a', async () => {
  const [{ kind }] = await as('alice', 'select kind from establishments where id=$1', [A]);
  assert.equal(kind, 'pharmacy');
  await assert.rejects(as('bob', `select create_establishment('Lopital', 1, null, 'hospital')`), /poko disponib/);
  await denied(as('alice', `update establishments set kind='clinic' where id=$1`, [A]));
});
test('yon sèl kès san entènèt pa famasi', async () => {
  await as('alice', `select set_offline_register($1,'Kès 1')`, [A]);
  await as('alice', `select set_offline_register($1,'Kès 2')`, [A]);
  assert.deepEqual((await as('alice', 'select label from devices where is_offline_register')).map((r) => r.label), ['Kès 2']);
  await assert.rejects(db.query(`insert into devices (establishment_id,label,is_offline_register) values ($1,'Kès 3',true)`, [A]), (e) => e.code === '23505');
});
test('yon aparèy pa ka lye ak siksisal yon lòt famasi', async () => {
  const { rows } = await db.query('select id from branches where establishment_id=$1', [B]);
  await assert.rejects(db.query(`insert into devices (establishment_id,branch_id,label) values ($1,$2,'x')`, [A, rows[0].id]), (e) => e.code === '23503');
});
test('odit ak peman pa ka efase, menm pa mèt baz la', async () => {
  for (const sql of ['delete from audit_log', `update audit_log set action='x'`, 'delete from subscription_payments', 'truncate audit_log'])
    await denied(db.query(sql));
});
test('limit 5 famasi pa itilizatè', async () => {
  for (let i = 0; i < 4; i++) await as('bob', `select create_establishment('Famasi plis', 1)`);
  await assert.rejects(as('bob', `select create_establishment('Twòp', 1)`), /Limit/);
});
test('dwa yo nan SQL ak JavaScript yo menm', async () => {
  const { rows } = await db.query('select role::text, permission from role_permissions');
  const fromSql = rows.map((r) => `${r.role}:${r.permission}`).sort();
  const fromJs = Object.entries(ROLE_PERMISSIONS).flatMap(([r, l]) => l.map((p) => `${r}:${p}`)).sort();
  assert.deepEqual(fromSql, fromJs);
});
test('tout tablo piblik gen RLS', async () => {
  const { rows } = await db.query(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where nspname='public' and relkind='r' and not relrowsecurity`);
  assert.deepEqual(rows, []);
});

// ---------- Plan yo ----------
let seq = 0;
const user = async (name) => {
  U[name] = `10000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
  await db.query('insert into auth.users values ($1, $2, now())', [U[name], `${name}@test.ht`]);
  return name;
};
const shop = async () => {
  const owner = await user(`o${seq}`);
  return { owner, id: (await as(owner, `select create_establishment('Famasi Plan', 1) id`))[0].id };
};
const add = async (s, role = 'cashier') => {
  const n = await user(`e${seq}`);
  await join(s.owner, s.id, n, role);
  return n;
};
const ent = async (s) => (await as(s.owner, 'select my_entitlement($1) e', [s.id]))[0].e;
const PRICE = { basic: 50000, pro: 75000, plus: 100000, 'clinic-basic': 100000 };
const AMOUNT = { month: (m) => m, quarter: (m) => Math.round(m * 3 * 0.95), half: (m) => Math.round(m * 6 * 0.9), year: (m) => m * 10 };
const pay = (s, plan, cycle = 'month', amount = AMOUNT[cycle](PRICE[plan]), who = 'admin') =>
  as(who, `select admin_record_payment($1,$2,$3,$4,'moncash',$5)`, [s.id, plan, cycle, amount, `R-${++seq}`]);
const expire = (s) => db.query(`update establishments set trial_ends_at = now() - interval '1 day' where id=$1`, [s.id]);
// simile tan ki pase: sèlman nan tès, nou retire pwoteksyon an pou yon ti moman
const shift = async (s, interval) => {
  await db.exec('alter table subscription_payments disable trigger payments_append_only');
  await db.query(`update subscription_payments set period_start = period_start - $2::interval, period_end = period_end - $2::interval where establishment_id=$1`, [s.id, interval]);
  await db.exec('alter table subscription_payments enable trigger payments_append_only');
};

test('Free: 15 jou, 3 kont, pa gen san entènèt oswa 2yèm siksisal', async () => {
  const s = await shop();
  const e = await ent(s);
  assert.equal(e.status, 'trial'); assert.equal(e.max_members, 3);
  assert.equal(Math.round((Date.parse(e.valid_until) - Date.parse(e.server_time)) / 864e5), 15);
  await add(s); await add(s);
  await assert.rejects(add(s), /Limit itilizatè/);
  await assert.rejects(as(s.owner, `select set_offline_register($1,'Kès')`, [s.id]), /san entènèt/);
  await denied(as(s.owner, `insert into branches (establishment_id,name) values ($1,'De')`, [s.id]));
});
test('Free fini: lekti wi, chanjman non; men ou ka toujou bloke yon kont', async () => {
  const s = await shop(); const emp = await add(s); await expire(s);
  assert.equal((await ent(s)).status, 'read_only');
  assert.equal((await as(s.owner, 'select * from establishments')).length, 1);
  assert.equal((await as(s.owner, `update establishments set name='Nouvo' returning id`)).length, 0);
  assert.equal((await as(s.owner, `update branches set name='Nouvo' returning id`)).length, 0);
  await assert.rejects(as(s.owner, `select set_member($1,$2,'manager')`, [s.id, U[emp]]), /lekti sèlman/);
  await as(s.owner, `select set_member($1,$2,'owner',false)`, [s.id, U[emp]]);
  const { rows } = await db.query('select role::text, is_active from memberships where user_id=$1', [U[emp]]);
  assert.deepEqual(rows[0], { role: 'cashier', is_active: false });
});
test('yon sèl esè gratis pa kont', async () => {
  const s = await shop();
  const id = (await as(s.owner, `select create_establishment('Dezyèm', 1) id`))[0].id;
  assert.equal((await ent({ ...s, id })).status, 'read_only');
});
test('Basic: 5 kont, tout fonksyon yo', async () => {
  const s = await shop(); await expire(s); await pay(s, 'basic');
  for (let i = 0; i < 4; i++) await add(s);
  await assert.rejects(add(s), /Limit itilizatè/);
  await as(s.owner, `select set_offline_register($1,'Kès')`, [s.id]);
  await as(s.owner, `insert into branches (establishment_id,name) values ($1,'De')`, [s.id]);
  assert.equal((await ent(s)).features.forecast, true);
});
test('Stock Intelligence: plan Free ka li istwa vant yo tou', async () => {
  const s = await shop();
  assert.equal((await ent(s)).plan_code, 'free');
  assert.ok((await as(s.owner, `select demand_history($1) h`, [s.id]))[0].h);
});
test('Plus: egzakteman 20 kont ak plizyè siksisal', async () => {
  const s = await shop(); await pay(s, 'plus');
  for (let i = 0; i < 19; i++) await add(s);
  await assert.rejects(add(s), /Limit itilizatè/);
  await as(s.owner, `insert into branches (establishment_id,name) values ($1,'De')`, [s.id]);
});
test('desann plan: ekriti bloke jiskaske pwopriyetè a chwazi kont yo', async () => {
  const s = await shop(); await pay(s, 'plus');
  const emps = []; for (let i = 0; i < 6; i++) emps.push(await add(s));
  await shift(s, '2 months'); await pay(s, 'basic');
  assert.equal((await ent(s)).can_write, false);
  for (const n of emps.slice(0, 2)) await as(s.owner, `select set_member($1,$2,'cashier',false)`, [s.id, U[n]]);
  assert.equal((await ent(s)).can_write, true);
});
test('7 jou gras, apre sa lekti sèlman', async () => {
  const s = await shop(); await expire(s); await pay(s, 'basic');
  await shift(s, '1 month 3 days'); assert.equal((await ent(s)).status, 'grace');
  assert.equal((await ent(s)).can_write, true);
  await shift(s, '6 days'); assert.equal((await ent(s)).status, 'read_only');
});
test('peman: admin sèlman, pri egzak, referans inik', async () => {
  const s = await shop();
  await denied(pay(s, 'basic', 'month', 50000, s.owner));
  await assert.rejects(pay(s, 'basic', 'month', 100), /pa matche/);
  await assert.rejects(pay(s, 'plus', 'year', 1200000), /pa matche/);
  await assert.rejects(pay(s, 'free', 'month', 1), /pa valid/);
  const same = (ref) => as('admin', `select admin_record_payment($1,'basic','month',50000,'cash',$2)`, [s.id, ref]);
  await same('RESI-9'); await assert.rejects(same(' resi-9 '), (e) => e.code === '23505');
});
test('peye pandan esè a: plan an louvri tousuit, jou gratis yo pa pèdi, epi yo pa konte de fwa', async () => {
  const days = async (s) => Math.round((await db.query('select extract(epoch from (max(period_end) - now()))/86400 d from subscription_payments where establishment_id=$1', [s.id])).rows[0].d);
  const left = (s, d) => db.query('update establishments set trial_ends_at = now() + make_interval(days => $2) where id=$1', [s.id, d]);
  const month = async () => Number((await db.query("select extract(epoch from (now() + private.cycle_interval('month') - now()))/86400 d")).rows[0].d);
  const m = await month();
  const s1 = await shop(); await left(s1, 10); await pay(s1, 'basic');
  assert.equal((await ent(s1)).status, 'active'); assert.equal(await days(s1), m + 10);
  await pay(s1, 'basic'); const two = await days(s1); assert.ok(two >= m + 10 + 28 && two <= m + 10 + 31, 'yon renouvèlman pa ajoute jou gratis yo yon dezyèm fwa');
  const s2 = await shop(); await left(s2, 10); await pay(s2, 'basic'); await pay(s2, 'plus');
  assert.equal((await ent(s2)).plan_code, 'plus'); assert.ok(Math.abs(await days(s2) - (m * 1.5 + 10)) <= 1, 'monte plan pandan esè a kenbe jou gratis yo');
  const s3 = await shop(); await expire(s3); await pay(s3, 'basic'); assert.equal(await days(s3), m);
});
test('renouvèlman davans ajoute tan; monte touswit; desann apre', async () => {
  const s = await shop(); await expire(s);
  const months = async () => (await db.query(`select p.code, round(extract(epoch from (sp.period_start - now()))/86400/30)::int m
    from subscription_payments sp join plans p on p.id=sp.plan_id where establishment_id=$1 order by recorded_at`, [s.id])).rows;
  await pay(s, 'basic'); await pay(s, 'basic');
  assert.deepEqual((await months()).map((r) => r.m), [0, 1]);
  await pay(s, 'plus'); assert.equal((await ent(s)).plan_code, 'plus');
  await pay(s, 'basic');
  assert.ok((await months()).at(-1).m >= 1); assert.equal((await ent(s)).plan_code, 'plus');
});
test('Custom: bezwen yon kontra', async () => {
  const s = await shop();
  const go = () => as('admin', `select admin_record_payment($1,'custom','custom',500000,'bank',$2, now() + interval '3 months')`, [s.id, `C-${++seq}`]);
  await assert.rejects(go(), /kontra/);
  await denied(as(s.owner, `select admin_set_custom_contract($1,999,'{}')`, [s.id]));
  await as('admin', `select admin_set_custom_contract($1,40,'{"offline":true,"multi_branch":true}')`, [s.id]);
  await go();
  assert.equal((await ent(s)).max_members, 40);
});
test('yon lòt famasi pa ka li dwa w yo', async () => {
  const s = await shop(), other = await shop();
  await denied(as(other.owner, 'select my_entitlement($1)', [s.id]));
  await denied(as(other.owner, 'select * from private.entitlement($1)', [s.id]));
});

test('envitasyon: konsantman obligatwa, imèl konfime sèlman', async () => {
  const s = await shop(), x = await user(`x${seq}`), y = await user(`y${seq}`);
  await assert.rejects(as(s.owner, `select set_member($1,$2,'cashier')`, [s.id, U[x]]), /envitasyon/);
  const iid = (await as(s.owner, `select invite_member($1,$2,'cashier') id`, [s.id, `  ${x.toUpperCase()}@TEST.HT `]))[0].id;
  assert.equal((await as(x, 'select * from my_invitations()')).length, 1);
  assert.equal((await as(y, 'select * from my_invitations()')).length, 0);
  await denied(as(y, 'select accept_invitation($1)', [iid]));
  await db.query('update auth.users set email_confirmed_at = null where id=$1', [U[x]]);
  await denied(as(x, 'select accept_invitation($1)', [iid]));
  await db.query('update auth.users set email_confirmed_at = now() where id=$1', [U[x]]);
  await as(x, 'select accept_invitation($1)', [iid]);
  await assert.rejects(as(x, 'select accept_invitation($1)', [iid]), /pa valab/);
  await denied(as(x, 'select * from list_team($1)', [s.id]));
  assert.equal((await as(s.owner, 'select * from list_team($1)', [s.id])).length, 2);
});
test('envitasyon: rezève plas, anile, ekspire, pa gen pwopriyetè', async () => {
  const s = await shop(), x = await user(`x${seq}`);
  const invite = (mail, role = 'cashier') => as(s.owner, 'select invite_member($1,$2,$3) id', [s.id, mail, role]);
  const iid = (await invite(`${x}@test.ht`))[0].id;
  await invite(`plas2-${seq}@test.ht`);   // Free: 3 plas (pwopriyetè + 2)
  await assert.rejects(invite('lot@test.ht'), /Limit itilizatè/);
  await assert.rejects(invite('lot@test.ht', 'owner'), /pwopriyetè/);
  await as(s.owner, 'select revoke_invitation($1)', [iid]);
  await assert.rejects(as(x, 'select accept_invitation($1)', [iid]), /pa valab/);
  const next = (await invite(`${x}@test.ht`))[0].id;
  await db.query(`update member_invitations set expires_at = now() - interval '1 minute' where id=$1`, [next]);
  await assert.rejects(as(x, 'select accept_invitation($1)', [next]), /pa valab/);
  assert.equal((await as('bob', 'select * from member_invitations where establishment_id=$1', [s.id])).length, 0);
});

const days = async (s) => (Date.parse((await ent(s)).valid_until) - Date.now()) / 864e5;
const monthDays = async (n = 1) => Number((await db.query(`select extract(epoch from ((now() + make_interval(months => $1::int)) - now()))/86400 d`, [n])).rows[0].d);
const near = (a, b, tol = 1) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);

test('kredi: valè Basic ki rete a tounen jou Plus', async () => {
  const s = await shop(); await expire(s); await pay(s, 'basic'); await shift(s, '10 days');
  const total = await monthDays(); const left = total - 10;
  await pay(s, 'plus');
  const m = await monthDays();
  near(await days(s), m + m * (50000 * (left / total)) / 100000, 1.5);
  assert.equal((await db.query('select count(*)::int n from subscription_credits where establishment_id=$1', [s.id])).rows[0].n, 1);
});
test('kredi: Basic anyèl + peman davans; pa gen doub benefis', async () => {
  const s = await shop(); await expire(s); await pay(s, 'basic', 'year');
  await pay(s, 'plus');
  const m = await monthDays();
  near(await days(s), m * 6, 3);          // 1 mwa peye + 5 mwa kredi (500000 / 100000)
  await shift(s, '8 months');             // apre Plus fini nèt, Basic ki konvèti a pa retounen
  assert.equal((await ent(s)).status, 'read_only');
});
test('kredi: anchèn, pa gen kredi pou desann oswa pandan esè', async () => {
  const s = await shop(); await pay(s, 'plus');
  const credits = async () => (await db.query('select count(*)::int n from subscription_credits where establishment_id=$1', [s.id])).rows[0].n;
  assert.equal(await credits(), 0);
  await pay(s, 'basic'); assert.equal(await credits(), 0);
  await pay(s, 'plus');  assert.equal(await credits(), 0);   // menm plan: tan ajoute
  assert.equal((await ent(s)).plan_code, 'plus');
  await denied(db.query('delete from subscription_credits'));
});

test('lokalizasyon: 10 depatman, chak gen yon "Lòt zòn"', async () => {
  const { rows } = await db.query('select count(distinct department)::int d, count(*) filter (where is_other)::int o, count(*) filter (where not is_other)::int c from cities');
  assert.deepEqual(rows[0], { d: 10, o: 10, c: 61 });
});
test('Lòt zòn mande non lokalite a; chanje l retire verifikasyon an', async () => {
  const owner = await user(`z${seq}`);
  const id = async (name, other) => (await db.query('select id from cities where department=$1 and is_other=$2 order by id limit 1', [name, other])).rows[0].id;
  const other = await id('Nord', true), town = await id('Nord', false);
  await assert.rejects(as(owner, `select create_establishment('Famasi Andeyò', $1)`, [other]), /non zòn nan/);
  await assert.rejects(as(owner, `select create_establishment('Famasi Andeyò', $1, '  ')`, [other]), /non zòn nan/);
  const pid = (await as(owner, `select create_establishment('Famasi Andeyò', $1, ' Milot ') id`, [other]))[0].id;
  const read = async () => (await db.query('select locality, verification from establishments where id=$1', [pid])).rows[0];
  await as('admin', `select admin_set_verification($1,'verified')`, [pid]);
  await as(owner, `update establishments set locality='Milot' where id=$1`, [pid]);
  assert.equal((await read()).verification, 'verified');
  await as(owner, `update establishments set locality='Dondon' where id=$1`, [pid]);
  assert.deepEqual(await read(), { locality: 'Dondon', verification: 'pending' });
  await as(owner, 'update establishments set city_id=$2 where id=$1', [pid, town]);
  assert.equal((await read()).locality, null);
});

// ---------- Panèl admin ----------
const listShops = (who, filter = 'all', search = '', offset = 0) =>
  as(who, 'select * from admin_list_establishments($1,$2,$3)', [filter, search, offset]);
const quoteSql = `select admin_quote_payment($1,$2,'month',$3,'moncash',$4) q`;

test('panèl admin: yon pwopriyetè pa gen okenn aksè', async () => {
  const s = await shop();
  assert.equal((await as(s.owner, 'select am_i_admin() a'))[0].a, false);
  assert.equal((await as('admin', 'select am_i_admin() a'))[0].a, true);
  await denied(listShops(s.owner));
  await denied(as(s.owner, 'select * from admin_payments($1)', [s.id]));
  await denied(as(s.owner, quoteSql, [s.id, 'basic', 50000, 'Q-X']));
  await denied(as(null, 'select am_i_admin()', [], 'anon'));
});
test('rezime peman: li pa anrejistre anyen, epi li matche ak vrè peman an', async () => {
  const s = await shop(); await pay(s, 'basic'); await shift(s, '10 days');
  const count = async () => (await db.query(`select (select count(*) from subscription_payments)::int p,
    (select count(*) from subscription_credits)::int c, (select count(*) from audit_log)::int a`)).rows[0];
  const before = await count();
  const [{ q }] = await as('admin', quoteSql, [s.id, 'plus', 100000, 'QUOTE-1']);
  assert.deepEqual(await count(), before);
  assert.ok(q.credit_minor > 0);
  assert.equal((await ent(s)).plan_code, 'basic');
  await as('admin', `select admin_record_payment($1,'plus','month',100000,'moncash','QUOTE-1')`, [s.id]);
  const rows = await as('admin', 'select * from admin_payments($1)', [s.id]);
  const real = rows.find((r) => r.reference === 'QUOTE-1');
  assert.ok(Math.abs(real.period_end - Date.parse(q.period_end)) < 60_000);
  assert.equal(rows.filter((r) => r.converted).length, 1);
  await assert.rejects(as('admin', quoteSql, [s.id, 'plus', 100000, 'quote-1']), (e) => e.code === '23505');
  await assert.rejects(as('admin', quoteSql, [s.id, 'plus', 1, 'QUOTE-2']), /pa matche/);
});
test('lis admin: filt, rechèch san wildcard, paj 20', async () => {
  const all = await listShops('admin');
  assert.equal(all.length, 20);
  assert.ok(Number(all[0].total) > 20);
  const second = await listShops('admin', 'all', '', 20);
  assert.ok(second.length > 0 && !second.some((r) => all.some((a) => a.id === r.id)));
  assert.equal((await listShops('admin', 'all', '%')).length, 0);
  assert.ok((await listShops('admin', 'pending')).every((r) => r.verification === 'pending'));
  const s = await shop(); await expire(s); await pay(s, 'basic'); await shift(s, '27 days');
  const found = await listShops('admin', 'expiring', `${s.owner}@test.ht`);
  assert.deepEqual(found.map((r) => r.id), [s.id]);
  assert.equal(found[0].plan_code, 'basic');
  await pay(s, 'basic'); // renouvle: li pa dwe parèt kòm "ap ekspire" ankò
  assert.equal((await listShops('admin', 'expiring', `${s.owner}@test.ht`)).length, 0);
  await assert.rejects(listShops('admin', 'nenpòt'), /Filt/);
});

// ---------- BN Santé: peryòd, plan pa kalite, editè plan ----------
test('peryòd 3/6/12 mwa: rabè 5 %, 10 %, 12 mwa = peye 10', async () => {
  const s = await shop();
  await assert.rejects(pay(s, 'basic', 'quarter', 150000), /pa matche/);
  await pay(s, 'basic', 'quarter');                                // 142 500
  await pay(s, 'basic', 'half');                                   // 270 000
  await pay(s, 'basic', 'year');                                   // 500 000
  const rows = (await db.query(`select cycle, amount_minor::int a, round(extract(epoch from (period_end - period_start))/86400/30)::int m
    from subscription_payments where establishment_id=$1 order by recorded_at`, [s.id])).rows;
  assert.deepEqual(rows, [{ cycle: 'quarter', a: 142500, m: 3 }, { cycle: 'half', a: 270000, m: 6 }, { cycle: 'year', a: 500000, m: 12 }]);
});
test('plan klinik pa ka sèvi pou famasi, ni lekontrè', async () => {
  const s = await shop();
  await assert.rejects(pay(s, 'clinic-basic'), /pa valid/);
  const owner = await user(`c${seq}`);
  const id = (await as(owner, `select create_establishment('Klinik Plan', 1, null, 'clinic') id`))[0].id;
  const c = { owner, id };
  const e = await ent(c);
  assert.equal(e.plan_code, 'clinic-free'); assert.equal(e.status, 'trial'); assert.equal(e.max_members, 5);
  await assert.rejects(pay(c, 'basic'), /pa valid/);
  await pay(c, 'clinic-basic');
  assert.equal((await ent(c)).max_members, 10);
});
test('editè plan: admin sèlman, pri ak limit chanje, jounal kenbe', async () => {
  const s = await shop();
  await denied(as(s.owner, `select admin_update_plan('pro','Pro',80000,12,true)`));
  await assert.rejects(as('admin', `select admin_update_plan('free','Free',1000,3,true)`), /pri fiks/);
  await assert.rejects(as('admin', `select admin_update_plan('free','Free',null,3,false)`), /toujou aktif/);
  await as('admin', `select admin_update_plan('pro','Pro',80000,12,true)`);
  await assert.rejects(pay(s, 'pro', 'month', 75000), /pa matche/);
  await pay(s, 'pro', 'month', 80000);
  assert.equal((await ent(s)).max_members, 12);
  assert.equal((await db.query(`select count(*)::int n from plan_changes where plan_code='pro'`)).rows[0].n, 1);
  await denied(db.query('delete from plan_changes'));
  await as('admin', `select admin_update_plan('pro','Pro',75000,10,true)`);
});
// ---------- 2 etap (0013) ----------
const aal = (level) => db.query(`select set_config('test.aal', $1, false)`, [level]);
test('2 etap: opsyonèl pou pwopriyetè (0018), obligatwa pou admin BN', async () => {
  try {
    await aal('aal1');
    assert.deepEqual((await as('alice', 'select security_status() s'))[0].s, { has_factor: false, required: false, aal2: false, need_code: false, need_enroll: false });
    assert.equal((await as('alice', 'select count(*)::int n from establishments where id=$1', [A]))[0].n, 1);
    assert.equal((await as('admin', 'select security_status() s'))[0].s.need_enroll, true);
    assert.equal((await as('admin', 'select am_i_admin() ok'))[0].ok, false);
    await denied(as('admin', `select admin_update_plan('pro','Pro',75000,10,true)`));
    // manadjè a pa oblije genyen l
    assert.equal((await as('mgr', 'select count(*)::int n from establishments where id=$1', [A]))[0].n, 1);
    // men si l aktive l, li dwe tape kòd la
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [U.mgr]);
    assert.equal((await as('mgr', 'select security_status() s'))[0].s.need_code, true);
    assert.equal((await as('mgr', 'select count(*)::int n from establishments'))[0].n, 0);
    await aal('aal2');
    assert.equal((await as('mgr', 'select count(*)::int n from establishments where id=$1', [A]))[0].n, 1);
    assert.equal((await as('admin', 'select am_i_admin() ok'))[0].ok, true);
  } finally { await aal(''); }
});
test('2 etap: admin efase l pou yon moun ki pèdi telefòn, jounal kenbe', async () => {
  await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [U.cash]);
  await denied(as('alice', `select admin_reset_mfa('cash@test.ht')`));
  assert.equal((await as('admin', `select admin_reset_mfa('CASH@test.ht') n`))[0].n, 1);
  await assert.rejects(as('admin', `select admin_reset_mfa('admin@test.ht')`), /pwòp/);
  await assert.rejects(as('admin', `select admin_reset_mfa('pa-gen@test.ht')`), /Pa gen kont/);
  assert.equal((await db.query(`select count(*)::int n from admin_security_log where action='mfa.reset' and target_user=$1`, [U.cash])).rows[0].n, 1);
  await denied(db.query('delete from admin_security_log'));
  await denied(as('admin', 'select * from admin_security_log'));
});
// ---------- Klinik S3 (0015) ----------
const clinic = async (paid = true, roles = ['doctor', 'nurse', 'receptionist', 'cashier', 'lab_tech']) => {
  const owner = await user(`k${seq}`);
  const c = { owner, id: (await as(owner, `select create_establishment('Klinik Tès', 1, null, 'clinic') id`))[0].id };
  if (paid) await pay(c, 'clinic-basic', 'month', 100000);
  for (const r of roles) c[r] = await add(c, r);
  return c;
};
const P = (x = {}) => JSON.stringify({ first_name: 'Rose', last_name: 'Pierre', sex: 'F', birth_date: '1990-05-01', phone: '3712-0000', ...x });
const op = () => crypto.randomUUID();
test('klinik: wòl yo dwe matche ak kalite etablisman an', async () => {
  const s = await shop();
  await assert.rejects(as(s.owner, `select invite_member($1,'d@test.ht','doctor')`, [s.id]), /pa mache pou kalite/);
  const c = await clinic();
  assert.ok(c.doctor && c.lab_tech);
});
test('klinik: nimewo dosye ANE-000001, doublon detekte, menm op = menm rezilta', async () => {
  const c = await clinic();
  const yr = new Date().toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 4);
  const o = op();
  const r1 = (await as(c.receptionist, 'select save_patient($1,$2,$3) r', [c.id, o, P()]))[0].r;
  assert.equal(r1.status, 'saved'); assert.equal(r1.patient.record_no, `${yr}-000001`);
  assert.deepEqual((await as(c.receptionist, 'select save_patient($1,$2,$3) r', [c.id, o, P()]))[0].r, r1);
  const dup = (await as(c.receptionist, 'select save_patient($1,$2,$3) r', [c.id, op(), P({ phone: '' })]))[0].r;
  assert.equal(dup.status, 'possible_duplicate'); assert.equal(dup.candidates.length, 1);
  const r2 = (await as(c.receptionist, 'select save_patient($1,$2,$3,true) r', [c.id, op(), P({ phone: '' })]))[0].r;
  assert.equal(r2.patient.record_no, `${yr}-000002`);
  // NIF, CIN ak telefòn opsyonèl
  const r3 = (await as(c.nurse, 'select save_patient($1,$2,$3) r', [c.id, op(), JSON.stringify({ first_name: 'Jan', last_name: 'Batis', sex: 'M' })]))[0].r;
  assert.equal(r3.status, 'saved');
  assert.equal((await as(c.cashier, `select jsonb_array_length(search_patients($1,'pierre')) n`, [c.id]))[0].n, 2);
  assert.equal((await as(c.cashier, `select jsonb_array_length(search_patients($1,$2)) n`, [c.id, `${yr}-000001`]))[0].n, 1);
  assert.equal((await as(c.cashier, `select jsonb_array_length(search_patients($1,'37120000')) n`, [c.id]))[0].n, 1);
});
test('klinik: dwa yo (kesye pa ekri, lòt klinik pa wè, famasi pa gen pasyan)', async () => {
  const c = await clinic(), d = await clinic(), s = await shop();
  const pid = (await as(c.receptionist, 'select save_patient($1,$2,$3) r', [c.id, op(), P()]))[0].r.patient.id;
  await denied(as(c.cashier, 'select save_patient($1,$2,$3)', [c.id, op(), P({ first_name: 'Lòt' })]));
  await denied(as(c.lab_tech, 'select save_patient($1,$2,$3)', [c.id, op(), P({ first_name: 'Lòt' })]));
  await denied(as(d.owner, 'select patient_file($1,$2)', [c.id, pid]));
  await denied(as(d.doctor, `select search_patients($1,'')`, [c.id]));
  await assert.rejects(as(s.owner, 'select save_patient($1,$2,$3)', [s.id, op(), P()]), /not_clinic/);
  await denied(as(c.doctor, 'select * from patients'));
  await denied(as(c.doctor, 'select * from patient_access_log'));
});
test('klinik: pwopriyetè pa wè kontni medikal sof si li klinisyen; chak lekti nan jounal', async () => {
  const c = await clinic();
  const pid = (await as(c.receptionist, 'select save_patient($1,$2,$3) r', [c.id, op(), P()]))[0].r.patient.id;
  assert.equal((await as(c.owner, 'select patient_file($1,$2) f', [c.id, pid]))[0].f.clinical_access, false);
  assert.equal((await as(c.doctor, 'select patient_file($1,$2) f', [c.id, pid]))[0].f.clinical_access, true);
  assert.equal((await as(c.cashier, 'select patient_file($1,$2) f', [c.id, pid]))[0].f.clinical_access, false);
  await denied(as(c.doctor, 'select set_clinician($1,$2,true)', [c.id, U[c.owner]]));
  await assert.rejects(as(c.owner, 'select set_clinician($1,$2,true)', [c.id, U[c.nurse]]), /Sèlman pwopriyetè/);
  await as(c.owner, 'select set_clinician($1,$2,true)', [c.id, U[c.owner]]);
  assert.equal((await as(c.owner, 'select patient_file($1,$2) f', [c.id, pid]))[0].f.clinical_access, true);
  const log = (await as(c.owner, 'select patient_access($1,$2) l', [c.id, pid]))[0].l;
  assert.deepEqual(log.map((x) => x.action), ['view', 'view', 'view', 'view', 'create']);
  await denied(as(c.doctor, 'select patient_access($1,$2)', [c.id, pid]));
  await denied(db.query('update patient_access_log set action = $1', ['view']));
});
test('klinik: sèvis ak depatman (admin sèlman, non inik)', async () => {
  const c = await clinic();
  const dep = (await as(c.owner, `select save_department($1,null,'Pedyatri') id`, [c.id]))[0].id;
  await as(c.owner, `select save_service($1,null,'Konsiltasyon jeneral',null,50000)`, [c.id]);
  await as(c.owner, `select save_service($1,null,'Konsiltasyon pedyatri',$2,75000,'HTG')`, [c.id, dep]);
  await assert.rejects(as(c.owner, `select save_service($1,null,'konsiltasyon JENERAL',null,1)`, [c.id]), /duplicate_name/);
  await denied(as(c.doctor, `select save_service($1,null,'X',null,1)`, [c.id]));
  const setup = (await as(c.receptionist, 'select clinic_setup($1) s', [c.id]))[0].s;
  assert.equal(setup.services.length, 2); assert.equal(setup.departments[0].name, 'Pedyatri');
});
// ---------- Klinik S4 (0017): fil datant, triyaj, ijans, nòt, randevou ----------
const patient = async (c, x = {}) => (await as(c.receptionist, 'select save_patient($1,$2,$3,true) r', [c.id, op(), P(x)]))[0].r.patient.id;
const visitOf = async (c, who, pid, emergency = false) =>
  (await as(who, 'select check_in($1,$2,$3,null,null,$4) r', [c.id, op(), pid, emergency]))[0].r;
const queue = async (c, who) => (await as(who, 'select queue_today($1) q', [c.id]))[0].q.visits;
test('klinik S4: arive, tikè, yon sèl vizit ouvè, lòd fil la (ijans, koulè, lè)', async () => {
  const c = await clinic();
  const p1 = await patient(c), p2 = await patient(c, { first_name: 'Jak' }), p3 = await patient(c, { first_name: 'Mari' });
  const o = op();
  const v1 = (await as(c.receptionist, 'select check_in($1,$2,$3) r', [c.id, o, p1]))[0].r;
  assert.equal(v1.status, 'saved'); assert.equal(v1.visit.ticket_no, 1);
  assert.deepEqual((await as(c.receptionist, 'select check_in($1,$2,$3) r', [c.id, o, p1]))[0].r, v1);
  assert.equal((await visitOf(c, c.receptionist, p1)).status, 'already_open');
  const v2 = (await visitOf(c, c.receptionist, p2)).visit, v3 = (await visitOf(c, c.receptionist, p3)).visit;
  assert.equal(v3.ticket_no, 3);
  await as(c.nurse, 'select triage_visit($1,$2,$3,$4,$5,$6)', [c.id, op(), v2.id, 'yellow', 'Tèt fè mal', JSON.stringify({ bp_sys: 130, bp_dia: 85, temp_c: 37.2 })]);
  await as(c.cashier, 'select flag_emergency($1,$2)', [c.id, v3.id]);
  const q = await queue(c, c.receptionist);
  assert.deepEqual(q.map((v) => v.ticket_no), [3, 2, 1]);
  assert.equal(q[1].reason, null);                                     // resepsyonis pa wè motif la
  assert.equal((await queue(c, c.nurse))[1].reason, 'Tèt fè mal');
  await denied(as(c.cashier, 'select check_in($1,$2,$3)', [c.id, op(), p1]));
});
test('klinik S4: ijans pase menm an lekti sèlman; retire l mande enfimyè/doktè + rezon', async () => {
  const c = await clinic(false, ['doctor', 'nurse', 'receptionist', 'lab_tech']); const pid = await patient(c);
  await expire(c);
  assert.equal((await ent(c)).status, 'read_only');
  await assert.rejects(as(c.receptionist, 'select check_in($1,$2,$3)', [c.id, op(), pid]), /read_only/);
  const v = (await visitOf(c, c.lab_tech, pid, true)).visit;
  assert.equal(v.is_emergency, true);
  await denied(as(c.receptionist, `select downgrade_emergency($1,$2,'pa grav')`, [c.id, v.id]));
  await assert.rejects(as(c.nurse, `select downgrade_emergency($1,$2,'')`, [c.id, v.id]), /reason_required/);
  const d = (await as(c.nurse, `select downgrade_emergency($1,$2,'Siy vital nòmal') r`, [c.id, v.id]))[0].r;
  assert.equal(d.is_emergency, false);
  await denied(db.query(`select 1`).then(() => as(c.doctor, 'delete from emergency_events')));
  await assert.rejects(db.query('update emergency_events set reason = null'));
});
test('klinik S4: triyaj wouj = ijans; siy vital kontwole; resepsyonis pa ka anile yon ijans', async () => {
  const c = await clinic(); const pid = await patient(c);
  const v = (await visitOf(c, c.receptionist, pid)).visit;
  await assert.rejects(as(c.nurse, 'select triage_visit($1,$2,$3,$4,null,$5)', [c.id, op(), v.id, 'red', JSON.stringify({ temp_c: 70 })]), /vitals_range/);
  await assert.rejects(as(c.nurse, 'select triage_visit($1,$2,$3,$4,null,$5)', [c.id, op(), v.id, 'red', JSON.stringify({ bp_sys: 120 })]), /vitals_range/);
  await assert.rejects(as(c.nurse, 'select triage_visit($1,$2,$3,$4,null,null)', [c.id, op(), v.id, 'purple']), /priority/);
  await denied(as(c.receptionist, 'select triage_visit($1,$2,$3,$4,null,null)', [c.id, op(), v.id, 'green']));
  const t = (await as(c.nurse, 'select triage_visit($1,$2,$3,$4,null,$5) r', [c.id, op(), v.id, 'red', JSON.stringify({ spo2: 85, pulse: 130 })]))[0].r.visit;
  assert.equal(t.is_emergency, true); assert.equal(t.status, 'triaged');
  await assert.rejects(as(c.receptionist, `select set_visit_status($1,$2,'left')`, [c.id, v.id]), /emergency_open/);
  await denied(as(c.receptionist, `select set_visit_status($1,$2,'in_consult')`, [c.id, v.id]));
  await as(c.doctor, `select set_visit_status($1,$2,'in_consult')`, [c.id, v.id]);
  await assert.rejects(as(c.doctor, `select set_visit_status($1,$2,'in_consult')`, [c.id, v.id]), /visit_state/);
});
test('klinik S4: nòt pa janm chanje, koreksyon ak rezon, dosye medikal ekri nan jounal', async () => {
  const c = await clinic(); const pid = await patient(c);
  const v = (await visitOf(c, c.receptionist, pid)).visit;
  const n1 = (await as(c.doctor, 'select save_note($1,$2,$3,$4) r', [c.id, op(), v.id, JSON.stringify({ subjective: 'Lafyèv 3 jou', diagnosis: 'Malarya', icd10: 'b54' })]))[0].r.id;
  await assert.rejects(as(c.doctor, 'select save_note($1,$2,$3,$4)', [c.id, op(), v.id, JSON.stringify({ subjective: '  ' })]), /note_invalid/);
  await assert.rejects(as(c.doctor, 'select save_note($1,$2,$3,$4)', [c.id, op(), v.id, JSON.stringify({ diagnosis: 'X', amends: n1 })]), /note_invalid/);
  await as(c.doctor, 'select save_note($1,$2,$3,$4)', [c.id, op(), v.id, JSON.stringify({ diagnosis: 'Tifoyid', amends: n1, amend_reason: 'Rezilta laboratwa' })]);
  await denied(as(c.receptionist, 'select save_note($1,$2,$3,$4)', [c.id, op(), v.id, JSON.stringify({ plan: 'x' })]));
  await denied(as(c.owner, 'select patient_clinical($1,$2)', [c.id, pid]));
  await denied(as(c.cashier, 'select patient_clinical($1,$2)', [c.id, pid]));
  const h = (await as(c.nurse, 'select patient_clinical($1,$2) h', [c.id, pid]))[0].h;
  assert.equal(h[0].notes.length, 2); assert.equal(h[0].notes[0].icd10, 'B54'); assert.equal(h[0].notes[1].amends, n1);
  await assert.rejects(db.query(`update clinical_notes set diagnosis = 'X'`));
  await assert.rejects(db.query('delete from vitals'));
  const log = (await as(c.owner, 'select patient_access($1,$2) l', [c.id, pid]))[0].l;
  assert.equal(log[0].action, 'clinical');
  await as(c.doctor, `select set_visit_status($1,$2,'done')`, [c.id, v.id]);
  assert.equal((await visitOf(c, c.receptionist, pid)).status, 'saved');  // nouvo vizit apre l fini
});
test('klinik S4: randevou (klinisyen sèlman, arive = vizit, lòt klinik pa wè)', async () => {
  const c = await clinic(), d = await clinic(); const pid = await patient(c);
  const at = new Date(Date.now() + 864e5).toISOString();
  await assert.rejects(as(c.receptionist, 'select save_appointment($1,$2,$3)', [c.id, op(), JSON.stringify({ patient_id: pid, starts_at: at, clinician_id: U[c.cashier] })]), /not_clinician/);
  const a = (await as(c.receptionist, 'select save_appointment($1,$2,$3) r', [c.id, op(), JSON.stringify({ patient_id: pid, starts_at: at, clinician_id: U[c.doctor], note: 'Kontwòl' })]))[0].r.appointment;
  assert.equal(a.clinician, `${c.doctor}@test.ht`);
  const day = new Date(Date.now() + 864e5).toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 10);
  assert.equal((await as(c.cashier, 'select jsonb_array_length(appointments_day($1,$2)) n', [c.id, day]))[0].n, 1);
  await denied(as(d.owner, 'select appointments_day($1,$2)', [c.id, day]));
  await denied(as(c.cashier, 'select save_appointment($1,$2,$3)', [c.id, op(), JSON.stringify({ patient_id: pid, starts_at: at })]));
  const v = (await as(c.receptionist, 'select check_in($1,$2,$3,null,$4) r', [c.id, op(), pid, a.id]))[0].r.visit;
  assert.equal(v.clinician_id, U[c.doctor]);
  await assert.rejects(as(c.receptionist, `select set_appointment_status($1,$2,'cancelled')`, [c.id, a.id]), /appointment_state/);
  const cl = (await as(c.receptionist, 'select clinic_clinicians($1) l', [c.id]))[0].l;
  assert.deepEqual(cl.map((x) => x.role).sort(), ['doctor', 'nurse']);
});
// ---------- Klinik S5 (0019): fakti, asirans, rabè, kès ----------
const J = (x) => JSON.stringify(x);
const billed = async (c, price = 50000) => {
  const svc = (await as(c.owner, `select save_service($1,null,$2,null,$3) id`, [c.id, `Konsiltasyon ${op().slice(0, 6)}`, price]))[0].id;
  const pid = await patient(c, { first_name: `P${op().slice(0, 5)}` });
  const v = (await as(c.receptionist, 'select check_in($1,$2,$3,$4) r', [c.id, op(), pid, svc]))[0].r.visit;
  const inv = (await as(c.receptionist, 'select visit_invoice($1,$2) i', [c.id, v.id]))[0].i;
  return { svc, pid, v, inv };
};
const payInv = async (c, who, inv, payments) => (await as(who, 'select pay_invoice($1,$2,$3,$4) r', [c.id, op(), inv, J(payments)]))[0].r;
test('klinik S5: fakti otomatik nan check-in, nimewo ANE-000001, kesye pa wè dyagnostik', async () => {
  const c = await clinic();
  const yr = new Date().toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 4);
  const { inv, pid } = await billed(c);
  assert.equal(inv.invoice_no, `${yr}-000001`);
  assert.equal(inv.lines.length, 1); assert.equal(inv.totals.gross, 50000); assert.equal(inv.totals.due, 50000);
  assert.equal((await as(c.cashier, 'select patient_billing($1,$2) b', [c.id, pid]))[0].b.balance, 50000);
  assert.equal(JSON.stringify(inv).includes('diagnosis'), false);
  // lòt klinik ak famasi pa wè anyen
  const d = await clinic();
  await denied(as(d.owner, 'select invoice_detail($1,$2)', [c.id, inv.id]));
  await denied(as(c.doctor, 'select * from invoices'));
  await denied(as(c.lab_tech, 'select billing_board($1)', [c.id]));
});
test('klinik S5: ijans an lekti sèlman pase san fakti; fakti a kreye apre', async () => {
  const c = await clinic(false, ['doctor', 'nurse', 'receptionist', 'lab_tech']); const pid = await patient(c);
  await expire(c);
  const v = (await visitOf(c, c.lab_tech, pid, true)).visit;
  assert.equal(v.is_emergency, true);
  assert.equal((await as(c.receptionist, 'select visit_invoice($1,$2) i', [c.id, v.id]))[0].i, null);
  await pay(c, 'clinic-basic', 'month', 100000);
  assert.equal((await as(c.receptionist, 'select visit_invoice($1,$2) i', [c.id, v.id]))[0].i.status, 'open');
});
test('klinik S5: peman pasyèl ak monnen, mobil ak referans inik, kès obligatwa', async () => {
  const c = await clinic(); const { inv } = await billed(c);
  await as(c.owner, "select set_cash_mode($1,'register')", [c.id]);
  await assert.rejects(payInv(c, c.receptionist, inv.id, [{ method: 'cash', amount_minor: 20000 }]), /cash_closed/);
  await as(c.receptionist, 'select open_cash($1,$2,$3)', [c.id, op(), J({ HTG: 0 })]);
  const r1 = await payInv(c, c.receptionist, inv.id, [{ method: 'cash', amount_minor: 20000 }]);
  assert.equal(r1.invoice.totals.due, 30000);
  await assert.rejects(payInv(c, c.receptionist, inv.id, [{ method: 'moncash', amount_minor: 40000, reference: 'MC123' }]), /payment_over/);
  await assert.rejects(payInv(c, c.receptionist, inv.id, [{ method: 'moncash', amount_minor: 1000 }]), /reference_required/);
  const r2 = await payInv(c, c.receptionist, inv.id, [{ method: 'moncash', amount_minor: 10000, reference: 'MC123' }, { method: 'cash', amount_minor: 25000 }]);
  assert.equal(r2.change, 5000); assert.equal(r2.invoice.totals.due, 0); assert.equal(r2.invoice.totals.paid, 50000);
  await assert.rejects(payInv(c, c.receptionist, inv.id, [{ method: 'cash', amount_minor: 1 }]), /invoice_settled/);
  const other = await billed(c);
  await assert.rejects(payInv(c, c.receptionist, other.inv.id, [{ method: 'moncash', amount_minor: 1000, reference: 'mc123' }]), /reference_used/);
  await denied(as(c.doctor, 'select pay_invoice($1,$2,$3,$4)', [c.id, op(), other.inv.id, J([{ method: 'cash', amount_minor: 1 }])]));
  await assert.rejects(db.query('delete from invoice_lines'));
  // kès la konnen lajan kach la (20000 + 25000 - 5000)
  const b = (await as(c.owner, 'select billing_board($1) b', [c.id]))[0].b;
  assert.equal(b.summary.collected_today, 50000 + 0);
  assert.equal(b.cash.session, null);   // pwopriyetè a pa gen kès li ouvè
  const mine = (await as(c.receptionist, 'select billing_board($1) b', [c.id]))[0].b.cash.session;
  assert.equal(mine.collected, 50000); assert.equal(mine.expected, undefined);
});
test('klinik S5: rabè ak liy pri lib mande pwopriyetè/manadjè, toujou ak rezon', async () => {
  const c = await clinic(); const { inv, svc } = await billed(c);
  await assert.rejects(as(c.receptionist, 'select add_invoice_line($1,$2,$3,$4)', [c.id, op(), inv.id, J({ service_id: svc, unit_minor: 1 })]), /approval_required/);
  await assert.rejects(as(c.receptionist, 'select add_invoice_line($1,$2,$3,$4)', [c.id, op(), inv.id, J({ label: 'Pansman', unit_minor: 5000 })]), /approval_required/);
  const l = (await as(c.nurse, 'select add_invoice_line($1,$2,$3,$4) r', [c.id, op(), inv.id, J({ service_id: svc, qty: 2 })]))[0].r;
  assert.equal(l.totals.gross, 150000);
  await as(c.owner, 'select add_invoice_line($1,$2,$3,$4)', [c.id, op(), inv.id, J({ label: 'Pansman', unit_minor: 5000 })]);
  await assert.rejects(as(c.receptionist, 'select request_discount($1,$2,$3,$4,$5)', [c.id, op(), inv.id, 10000, '']), /reason_required/);
  const d1 = (await as(c.receptionist, 'select request_discount($1,$2,$3,$4,$5) r', [c.id, op(), inv.id, 10000, 'Pasyan pa gen mwayen']))[0].r;
  assert.equal(d1.discounts[0].status, 'pending'); assert.equal(d1.totals.discount, 0); assert.equal(d1.totals.pending_discount, 10000);
  await denied(as(c.receptionist, 'select decide_discount($1,$2,true)', [c.id, d1.discounts[0].id]));
  const ok = (await as(c.owner, 'select decide_discount($1,$2,true) r', [c.id, d1.discounts[0].id]))[0].r;
  assert.equal(ok.totals.discount, 10000); assert.equal(ok.totals.due, 145000);
  const free = (await as(c.owner, 'select request_discount($1,$2,$3,$4,$5) r', [c.id, op(), inv.id, 145000, 'Swen gratis (ka sosyal)']))[0].r;
  assert.equal(free.totals.due, 0); assert.equal(free.discounts[1].status, 'approved');
  await assert.rejects(as(c.owner, 'select request_discount($1,$2,$3,$4,$5)', [c.id, op(), inv.id, 999999, 'Twòp']), /discount_amount/);
});
test('klinik S5: anile liy ak rezon; apre peman sèlman apwobatè; fakti peye pa ka anile', async () => {
  const c = await clinic(); const { inv } = await billed(c);
  const line = inv.lines[0].id;
  await as(c.receptionist, 'select open_cash($1,$2,$3)', [c.id, op(), J({ HTG: 0 })]);
  await payInv(c, c.receptionist, inv.id, [{ method: 'cash', amount_minor: 10000 }]);
  await assert.rejects(as(c.receptionist, 'select cancel_invoice_line($1,$2,$3,$4)', [c.id, op(), line, 'Erè']), /approval_required/);
  await assert.rejects(as(c.owner, 'select cancel_invoice_line($1,$2,$3,$4)', [c.id, op(), line, 'Erè sèvis']), /invoice_overpaid/);
  await assert.rejects(as(c.owner, `select void_invoice($1,$2,'Erè')`, [c.id, inv.id]), /invoice_has_payments/);
  const other = await billed(c);
  await assert.rejects(as(c.receptionist, 'select cancel_invoice_line($1,$2,$3,$4)', [c.id, op(), other.inv.lines[0].id, 'x']), /reason_required/);
  const r = (await as(c.receptionist, 'select cancel_invoice_line($1,$2,$3,$4) r', [c.id, op(), other.inv.lines[0].id, 'Move sèvis']))[0].r;
  assert.equal(r.totals.gross, 0); assert.equal(r.lines[0].cancelled, true);
  await assert.rejects(as(c.receptionist, 'select cancel_invoice_line($1,$2,$3,$4)', [c.id, op(), other.inv.lines[0].id, 'Ankò']), /line_cancelled/);
  await denied(as(c.receptionist, `select void_invoice($1,$2,'Erè')`, [c.id, other.inv.id]));
  assert.equal((await as(c.owner, `select void_invoice($1,$2,'Doub vizit') r`, [c.id, other.inv.id]))[0].r.status, 'void');
});
test('klinik S5: asirans pousantaj; pati asirè peye alamen; rejte = pasyan peye tout', async () => {
  const c = await clinic();
  await denied(as(c.receptionist, `select save_insurer($1,null,'Asirans X',8000)`, [c.id]));
  const ins = (await as(c.owner, `select save_insurer($1,null,'Asirans X',8000) id`, [c.id]))[0].id;
  await assert.rejects(as(c.owner, `select save_insurer($1,null,'asirans x',5000)`, [c.id]), /duplicate_name/);
  const { inv, pid } = await billed(c, 100000);
  const pb = (await as(c.receptionist, `select set_patient_coverage($1,$2,$3,'AX-77') b`, [c.id, pid, ins]))[0].b;
  assert.equal(pb.coverage.coverage_bp, 8000); assert.equal(pb.balance, 20000);   // fakti ouvè a pran asirans lan
  let x = (await as(c.cashier, 'select invoice_detail($1,$2) i', [c.id, inv.id]))[0].i;
  assert.equal(x.insurer_status, 'pending'); assert.equal(x.totals.insurer, 80000); assert.equal(x.totals.patient, 20000);
  await denied(as(c.cashier, `select set_insurer_status($1,$2,'paid')`, [c.id, inv.id]));
  x = (await as(c.owner, `select set_insurer_status($1,$2,'rejected','Kat ekspire') i`, [c.id, inv.id]))[0].i;
  assert.equal(x.totals.due, 100000);
  x = (await as(c.owner, `select set_insurer_status($1,$2,'paid') i`, [c.id, inv.id]))[0].i;
  assert.equal(x.totals.due, 20000);
  const board = (await as(c.owner, `select billing_board($1,'unpaid') b`, [c.id]))[0].b;
  assert.equal(board.invoices.length, 1); assert.equal(board.summary.unpaid_total, 20000);
  // nouvo vizit: asirans lan aplike otomatikman
  await as(c.doctor, `select set_visit_status($1,$2,'done')`, [c.id, inv.visit_id]);
  const v2 = (await as(c.receptionist, 'select check_in($1,$2,$3) r', [c.id, op(), pid]))[0].r.visit;
  const i2 = (await as(c.receptionist, 'select visit_invoice($1,$2) i', [c.id, v2.id]))[0].i;
  assert.equal(i2.coverage_bp, 8000); assert.equal(i2.member_no, 'AX-77');
});

// ---------- Panèl admin (0020): metòd peman, prèv, mesaj, admin yo, jounal ----------
const setMethod = (code, kind, number, name, active = true, link = '') =>
  as('admin', 'select admin_set_payment_method($1,$2,$3,$4,$5,$6,$7) m', [code, kind, number, name, '', link, active]);
const proof = (s) => `${s.id}/resi-${++seq}.jpg`;
const submit = (s, who, method, sender, ref, plan = 'basic', cycle = 'month', path = proof(s)) =>
  as(who, 'select submit_payment($1,$2,$3,$4,$5,$6,$7) r', [s.id, plan, cycle, method, sender, ref, path]).then((r) => r[0].r);

test('admin: metòd peman ak to BRH, sèlman admin', async () => {
  const s = await shop();
  await denied(as(s.owner, `select admin_set_payment_method('moncash','phone','37000000','BN',null,'',true)`));
  await denied(as(s.owner, `select admin_set_usd_rate(130, current_date)`));
  await assert.rejects(setMethod('moncash', 'phone', '12', 'BN'), /invalid_phone/);
  await assert.rejects(setMethod('binance', 'phone', '123456', 'BN'), /invalid_input/);
  await assert.rejects(setMethod('meru', 'email', '', '', true), /invalid_email/);          // ni imèl, ni lyen, ni QR
  await assert.rejects(setMethod('binance', 'pay_id', '123', 'BN', true, 'http://x.y'), /invalid_link/);
  await setMethod('moncash', 'phone', '3700-0000', 'BN Santé');
  await setMethod('meru', 'email', '', '', true, 'https://meru.example/pay/bn');            // lyen sèlman
  await assert.rejects(as('admin', `select admin_set_usd_rate(10, (now() at time zone 'America/Port-au-Prince')::date)`), /invalid_rate/);
  await assert.rejects(as('admin', `select admin_set_usd_rate(130, current_date + 2)`), /invalid_rate/);
  const opts = (await as(s.owner, 'select subscription_options($1) o', [s.id]))[0].o;
  assert.deepEqual(opts.methods.map((m) => m.code), ['moncash', 'meru']);
  assert.equal(opts.usd_rate, null);
  await assert.rejects(submit(s, s.owner, 'meru', 'me@x.ht', 'MERU-1'), /rate_missing/);
  await as('admin', `select admin_set_usd_rate(132.5, current_date - 1)`);
  // kesye a pa ka wè ni voye
  const c = await add(s, 'cashier');
  await denied(as(c, 'select subscription_options($1)', [s.id]));
  await denied(submit(s, c, 'moncash', '37001111', ''));
  const j = (await as('admin', 'select admin_journal() j'))[0].j;
  assert.ok(j.some((x) => x.action === 'settings.usd_rate') && j.some((x) => x.action === 'settings.payment_method'));
});

test('prèv peman: foto sèlman pou goud, ID pou dola, apwouve = abònman', async () => {
  const s = await shop(), mgr = await add(s, 'manager');
  await setMethod('moncash', 'phone', '37000000', 'BN Santé');
  await setMethod('binance', 'pay_id', '12345678', 'BN', true);
  await as('admin', `select admin_set_usd_rate(130, (now() at time zone 'America/Port-au-Prince')::date)`);
  const r1 = await submit(s, mgr, 'moncash', '3711 2222', '');                   // manadjè a ka voye l, san ID
  assert.equal(r1.status, 'pending'); assert.equal(r1.reference, null); assert.equal(r1.amount_htg, 50000); assert.equal(r1.currency, 'HTG');
  await assert.rejects(submit(s, s.owner, 'binance', 'payer', ''), /reference_required/);
  const r2 = await submit(s, s.owner, 'binance', 'payer-77', 'bnb-9988', 'plus', 'quarter');
  assert.equal(r2.currency, 'USD'); assert.equal(r2.amount_htg, 285000); assert.equal(r2.amount_usd_cents, Math.round(285000 / 130));
  await assert.rejects(submit(s, s.owner, 'binance', 'payer-77', 'BNB-9988'), (e) => e.code === '23505');   // menm ID
  await assert.rejects(submit(s, s.owner, 'moncash', '37112222', '', 'basic', 'month', r1.proof_path), (e) => e.code === '23505');   // menm foto
  await assert.rejects(submit(s, s.owner, 'moncash', '37112222', '', 'basic', 'month', `${A}/lot.jpg`), /proof_required/);   // dosye yon lòt
  await assert.rejects(submit(s, s.owner, 'moncash', '12', ''), /invalid_sender/);
  await assert.rejects(submit(s, s.owner, 'moncash', '37112222', '', 'clinic-basic'), /invalid_plan/);
  // yon lòt etablisman pa wè prèv sa yo
  const other = await shop();
  assert.equal((await as(other.owner, 'select subscription_options($1) o', [other.id]))[0].o.requests.length, 0);
  await denied(as(s.owner, `select admin_review_payment($1,true)`, [r1.id]));
  // refize bezwen yon rezon; apwouve aktive plan an
  await assert.rejects(as('admin', 'select admin_review_payment($1,false)', [r2.id]), /reason_required/);
  await as('admin', `select admin_review_payment($1,false,'Foto a pa li')`, [r2.id]);
  await as('admin', 'select admin_review_payment($1,true)', [r1.id]);
  await assert.rejects(as('admin', 'select admin_review_payment($1,true)', [r1.id]), /already_reviewed/);
  const e = await ent(s);
  assert.equal(e.plan_code, 'basic'); assert.equal(e.status, 'active');
  const pending = (await as('admin', `select admin_payment_requests('pending') l`))[0].l;
  assert.ok(!pending.some((x) => x.establishment_id === s.id));
  // etablisman an resevwa mesaj otomatik yo
  const st = (await as(s.owner, 'select support_status($1) s', [s.id]))[0].s;
  assert.equal(st.unread, 2);
  // pri a chanje apre prèv la: apwouve kanmenm ak pri ki te valab la
  const r3 = await submit(s, s.owner, 'moncash', '37112222', '');
  await as('admin', `select admin_update_plan('basic','Basic',60000,3,true)`);
  await as('admin', 'select admin_review_payment($1,true)', [r3.id]);
  await as('admin', `select admin_update_plan('basic','Basic',50000,3,true)`);
  const [{ n }] = await as('admin', `select count(*)::int n from admin_payments($1) where amount_minor = 50000`, [s.id]);
  assert.equal(n, 2);
});

test('detay etablisman: kantite sèlman, kado jou, bannyè, nòt', async () => {
  const s = await shop();
  await denied(as(s.owner, 'select admin_establishment_detail($1)', [s.id]));
  const d = (await as('admin', 'select admin_establishment_detail($1) d', [s.id]))[0].d;
  assert.deepEqual(Object.keys(d.usage).sort(), ['members', 'patients', 'products', 'sales_30d', 'visits_30d']);
  assert.equal(d.members[0].role, 'owner');
  // esè gratis: kado jou a pouse dat fen esè a
  const before = Date.parse((await ent(s)).valid_until);
  await assert.rejects(as('admin', `select admin_grant_days($1,10,'')`, [s.id]), /reason_required/);
  await assert.rejects(as('admin', `select admin_grant_days($1,0,'Dedomajman')`, [s.id]), /invalid_days/);
  await as('admin', `select admin_grant_days($1,10,'Dedomajman')`, [s.id]);
  assert.ok(Date.parse((await ent(s)).valid_until) - before > 9.9 * 864e5);
  // plan peye: kado a ajoute apre fen peman an, san lajan
  await pay(s, 'basic');
  const paidUntil = Date.parse((await ent(s)).valid_until);
  await as('admin', `select admin_grant_days($1,5,'Pann rezo')`, [s.id]);
  // apre fen peman an, kado a kouvri 5 jou anplis (menm plan)
  const later = (await db.query(`select plan_code, status, valid_until from private.entitlement($1, $2::timestamptz)`, [s.id, new Date(paidUntil + 2 * 864e5).toISOString()])).rows[0];
  assert.equal(later.plan_code, 'basic'); assert.equal(later.status, 'active');
  assert.ok(Math.abs(Date.parse(later.valid_until) - paidUntil - 5 * 864e5) < 60e3);
  const stats = (await as('admin', 'select admin_stats() s'))[0].s;
  assert.equal(stats.series.length, 12);
  assert.ok(stats.revenue_month >= 50000);
  // bannyè: tout manm wè l; nòt: admin sèlman
  await as('admin', `select admin_set_banner($1,'Peman ou a an reta')`, [s.id]);
  const c = await add(s, 'cashier');
  assert.equal((await as(c, 'select support_status($1) s', [s.id]))[0].s.banner, 'Peman ou a an reta');
  assert.equal((await as(c, 'select support_status($1) s', [s.id]))[0].s.unread, 0);
  await as('admin', `select admin_set_note($1,'Rele mèt kay la lendi')`, [s.id]);
  assert.equal((await as('admin', 'select admin_establishment_detail($1) d', [s.id]))[0].d.note, 'Rele mèt kay la lendi');
  await denied(as(s.owner, 'select * from establishment_admin_notes'));
  await denied(as(s.owner, `select admin_set_banner($1,'x')`, [s.id]));
});

test('mesaj de bò: etablisman ↔ BN', async () => {
  const s = await shop(), c = await add(s, 'cashier');
  await denied(as(c, `select support_send($1,'alo')`, [s.id]));
  await assert.rejects(as(s.owner, `select support_send($1,'   ')`, [s.id]), /invalid_message/);
  await as(s.owner, `select support_send($1,'Bonjou, mwen bezwen èd')`, [s.id]);
  const inbox = (await as('admin', 'select admin_inbox() i'))[0].i;
  const row = inbox.find((x) => x.establishment_id === s.id);
  assert.equal(row.unread, 1); assert.equal(row.last, 'Bonjou, mwen bezwen èd');
  const t = (await as('admin', 'select admin_msg_send($1,$2) t', [s.id, 'Bonjou! Kisa nou ka fè?']))[0].t;
  assert.equal(t.messages.length, 2); assert.ok(t.messages[0].read_at);
  assert.equal((await as(s.owner, 'select support_status($1) s', [s.id]))[0].s.unread, 1);
  const th = (await as(s.owner, 'select support_thread($1) t', [s.id]))[0].t;
  assert.equal(th.length, 2); assert.equal(th[1].from_bn, true);
  assert.equal((await as(s.owner, 'select support_status($1) s', [s.id]))[0].s.unread, 0);
  const other = await shop();
  await denied(as(other.owner, 'select support_thread($1)', [s.id]));
  await denied(as(s.owner, 'select * from support_messages'));
});

test('admin yo: ajoute, retire, pa tèt ou, jounal pa ka efase', async () => {
  const s = await shop();
  await denied(as(s.owner, 'select admin_list_admins()'));
  await denied(as(s.owner, `select admin_add_admin('alice@test.ht')`));
  await assert.rejects(as('admin', `select admin_add_admin('pa-egziste@test.ht')`), /Pa gen kont/);
  const list = (await as('admin', `select admin_add_admin('bob@test.ht') l`))[0].l;
  assert.ok(list.some((x) => x.email === 'bob@test.ht'));
  await assert.rejects(as('admin', `select admin_add_admin('bob@test.ht')`), /already_admin/);
  assert.equal((await as('bob', 'select am_i_admin() a'))[0].a, true);
  await assert.rejects(as('admin', 'select admin_remove_admin($1)', [U.admin]), /admin_self/);
  await as('bob', 'select admin_remove_admin($1)', [U.admin]);
  await assert.rejects(as('bob', 'select admin_remove_admin($1)', [U.bob]), /admin_self/);
  await db.query('insert into private.platform_admins (user_id) values ($1)', [U.admin]);
  await as('admin', 'select admin_remove_admin($1)', [U.bob]);
  assert.equal((await as('bob', 'select am_i_admin() a'))[0].a, false);
  const j = (await as('admin', 'select admin_journal() j'))[0].j;
  assert.ok(j.some((x) => x.action === 'admin.add' && x.actor === 'admin@test.ht'));
  await assert.rejects(db.query(`delete from platform_audit`));
  await assert.rejects(db.query(`update platform_audit set action = 'x'`));
});

// ---------- Klinik S6a (0021): alèji ak preskripsyon ----------
const RXL = (x = {}) => ({ drug: 'Paracétamol 500 mg', dose: 500, dose_unit: 'mg', route: 'po', frequency: '3 fwa pa jou', duration_days: 3, quantity: 9, ...x });
test('klinik S6a: alèji kwaze bloke preskripsyon an sof ak yon rezon; rezon an rete', async () => {
  const c = await clinic(true, ['doctor', 'nurse', 'receptionist', 'pharmacist']); const pid = await patient(c);
  const v = (await visitOf(c, c.receptionist, pid)).visit;
  await denied(as(c.receptionist, 'select save_allergy($1,$2,$3,$4)', [c.id, op(), pid, J({ substance: 'Pénicilline' })]));
  await as(c.nurse, 'select save_allergy($1,$2,$3,$4)', [c.id, op(), pid, J({ substance: 'Pénicilline', reaction: 'Gratèl', severity: 'severe' })]);
  await assert.rejects(as(c.nurse, 'select save_allergy($1,$2,$3,$4)', [c.id, op(), pid, J({ substance: 'penicilline' })]), /allergy_exists/);
  await assert.rejects(as(c.doctor, 'select create_prescription($1,$2,$3,$4)', [c.id, op(), v.id, J([RXL({ drug: 'Amoxicilline 500 mg' })])]),
    (e) => /allergy_conflict/.test(e.message) && /Amoxicilline/.test(e.detail));
  const ok = (await as(c.doctor, 'select create_prescription($1,$2,$3,$4) r', [c.id, op(), v.id, J([RXL()])]))[0].r;
  assert.equal(ok.conflicts.length, 0); assert.equal(ok.prescription.allergy_override, null);
  const yr = new Date().toLocaleString('en-CA', { timeZone: 'America/Port-au-Prince' }).slice(0, 4);
  assert.equal(ok.prescription.rx_no, `${yr}-000001`);
  const ov = (await as(c.doctor, `select create_prescription($1,$2,$3,$4,'Pa gen lòt opsyon, swiv')  r`, [c.id, op(), v.id, J([RXL({ drug: 'Amoxicilline 500 mg' })])]))[0].r;
  assert.equal(ov.conflicts[0].allergies[0], 'Pénicilline'); assert.equal(ov.prescription.allergy_override, 'Pa gen lòt opsyon, swiv');
  // sulfa ak AINS se fanmi tou; yon medikaman ki pa gen rapò pase
  await as(c.doctor, 'select save_allergy($1,$2,$3,$4)', [c.id, op(), pid, J({ substance: 'AINS' })]);
  await assert.rejects(as(c.doctor, 'select create_prescription($1,$2,$3,$4)', [c.id, op(), v.id, J([RXL({ drug: 'Ibuprofène 400 mg' })])]), /allergy_conflict/);
  await as(c.doctor, 'select create_prescription($1,$2,$3,$4)', [c.id, op(), v.id, J([RXL({ drug: 'Métronidazole' })])]);
  const al = (await as(c.doctor, 'select patient_meds($1,$2) m', [c.id, pid]))[0].m.allergies.find((a) => a.substance === 'AINS');
  await assert.rejects(as(c.doctor, `select remove_allergy($1,$2,'')`, [c.id, al.id]), /reason_required/);
  await as(c.doctor, `select remove_allergy($1,$2,'Erè, se te paracétamol')`, [c.id, al.id]);
  await as(c.doctor, 'select create_prescription($1,$2,$3,$4)', [c.id, op(), v.id, J([RXL({ drug: 'Ibuprofène 400 mg' })])]);
  await assert.rejects(db.query('delete from patient_allergies'));
  await assert.rejects(db.query(`update patient_allergies set substance = 'x'`));
  await assert.rejects(db.query('delete from prescriptions'));
  await assert.rejects(db.query(`update prescriptions set rx_no = 'x'`));
});
test('klinik S6a: done preskripsyon kontwole; gwo risk make; liy pa chanje', async () => {
  const c = await clinic(true, ['doctor', 'receptionist']); const pid = await patient(c);
  const v = (await visitOf(c, c.receptionist, pid)).visit;
  const rx = (lines) => as(c.doctor, 'select create_prescription($1,$2,$3,$4) r', [c.id, op(), v.id, J(lines)]);
  await assert.rejects(rx([]), /rx_invalid/);
  await assert.rejects(rx([RXL({ dose: 0 })]), /rx_invalid/);
  await assert.rejects(rx([RXL({ dose_unit: 'cuillère' })]), /rx_invalid/);
  await assert.rejects(rx([RXL({ route: 'xx' })]), /rx_invalid/);
  await assert.rejects(rx([RXL({ dose: 'abc' })]), /rx_invalid/);
  await assert.rejects(rx(Array.from({ length: 21 }, () => RXL())), /rx_invalid/);
  const r = (await rx([RXL({ drug: 'Insuline rapide', dose: 10, dose_unit: 'iu', route: 'sc' }), RXL()]))[0].r.prescription;
  assert.deepEqual(r.lines.map((l) => l.high_alert), [true, false]);
  await assert.rejects(db.query('update prescription_lines set dose = 100'));
  await denied(as(c.receptionist, 'select patient_meds($1,$2)', [c.id, pid]));
  await denied(as(c.owner, 'select patient_meds($1,$2)', [c.id, pid]));
});
test('klinik S6a: famasyen wè epi bay; pa wè dyagnostik; anile mande rezon', async () => {
  const c = await clinic(true, ['doctor', 'receptionist', 'pharmacist', 'cashier']); const pid = await patient(c);
  const v = (await visitOf(c, c.receptionist, pid)).visit;
  const a = (await as(c.doctor, 'select create_prescription($1,$2,$3,$4) r', [c.id, op(), v.id, J([RXL()])]))[0].r.prescription;
  const b = (await as(c.doctor, 'select create_prescription($1,$2,$3,$4) r', [c.id, op(), v.id, J([RXL({ drug: 'Fer acide folique' })])]))[0].r.prescription;
  await denied(as(c.cashier, 'select rx_to_dispense($1)', [c.id]));
  await denied(as(c.doctor, 'select dispense_prescription($1,$2)', [c.id, a.id]));
  const list = (await as(c.pharmacist, 'select rx_to_dispense($1) l', [c.id]))[0].l;
  assert.equal(list.length, 2); assert.equal(list[0].patient.id, pid); assert.equal(list[0].diagnosis, undefined);
  await denied(as(c.pharmacist, 'select patient_meds($1,$2)', [c.id, pid]));
  assert.equal((await as(c.pharmacist, 'select dispense_prescription($1,$2) r', [c.id, a.id]))[0].r.status, 'dispensed');
  await assert.rejects(as(c.pharmacist, 'select dispense_prescription($1,$2)', [c.id, a.id]), /rx_state/);
  await assert.rejects(as(c.doctor, `select cancel_prescription($1,$2,'')`, [c.id, b.id]), /reason_required/);
  await assert.rejects(as(c.doctor, `select cancel_prescription($1,$2,'Erè doz')`, [c.id, a.id]), /rx_state/);
  assert.equal((await as(c.doctor, `select cancel_prescription($1,$2,'Erè doz')  r`, [c.id, b.id]))[0].r.status, 'cancelled');
  assert.equal((await as(c.pharmacist, 'select rx_to_dispense($1) l', [c.id]))[0].l.length, 0);
  // yon lòt klinik pa ka touche preskripsyon sa a
  const c2 = await clinic(true, ['pharmacist']);
  await assert.rejects(as(c2.pharmacist, 'select dispense_prescription($1,$2)', [c2.id, b.id]), /rx_state/);
  await denied(as(c2.pharmacist, 'select rx_to_dispense($1)', [c.id]));
});

// ---------- Klinik S6b (0022): laboratwa ----------
const labCatalog = async (c) => { await as(c.owner, 'select seed_lab_catalog($1)', [c.id]); return (await as(c.doctor, 'select lab_catalog($1) l', [c.id]))[0].l; };
const testId = (cat, name) => cat.find((x) => x.name === name).id;
test('klinik S6b: katalòg debaz, demann, drapo (fanm, kritik, tèks), fakti otomatik', async () => {
  const c = await clinic(true, ['doctor', 'nurse', 'receptionist', 'lab_tech', 'cashier']);
  await denied(as(c.doctor, 'select seed_lab_catalog($1)', [c.id]));
  const cat = await labCatalog(c);
  assert.equal(cat.length, 20);
  assert.equal((await as(c.owner, 'select seed_lab_catalog($1) n', [c.id]))[0].n, 0);
  await denied(as(c.receptionist, 'select lab_catalog($1)', [c.id]));
  await as(c.lab_tech, 'select save_lab_test($1,$2)', [c.id, J({ id: testId(cat, 'Glycémie'), name: 'Glycémie', kind: 'numeric', unit: 'mg/dL', ref_low: 70, ref_high: 100, crit_low: 40, crit_high: 450, price_minor: 25000 })]);
  await assert.rejects(as(c.lab_tech, 'select save_lab_test($1,$2)', [c.id, J({ name: 'X', ref_low: 10, ref_high: 5 })]), /lab_test_invalid/);
  const pid = await patient(c);   // fanm
  const v = (await visitOf(c, c.receptionist, pid)).visit;
  const tests = [testId(cat, 'Hémoglobine'), testId(cat, 'Glycémie'), testId(cat, 'Paludisme TDR')];
  await denied(as(c.receptionist, 'select order_lab($1,$2,$3,$4)', [c.id, op(), v.id, tests]));
  await assert.rejects(as(c.doctor, 'select order_lab($1,$2,$3,$4)', [c.id, op(), v.id, [tests[0], tests[0]]]), /lab_invalid/);
  const o = (await as(c.doctor, `select order_lab($1,$2,$3,$4,true,'Lafyèv 3 jou') r`, [c.id, op(), v.id, tests]))[0].r.order;
  assert.match(o.order_no, /^L\d{4}-000001$/);
  const hb = o.items.find((i) => i.name === 'Hémoglobine');
  assert.equal(Number(hb.ref_low), 12);   // limit fanm
  const inv = (await as(c.cashier, 'select visit_invoice($1,$2) i', [c.id, v.id]))[0].i;
  assert.ok(JSON.stringify(inv).includes('Lab: Glycémie'));
  const wl = (await as(c.lab_tech, 'select lab_worklist($1) w', [c.id]))[0].w;
  assert.equal(wl[0].urgent, true); assert.equal(wl[0].patient.id, pid);
  await denied(as(c.nurse, 'select lab_worklist($1)', [c.id]));
  const res = (item, val, reason = null) => as(c.lab_tech, 'select record_lab_result($1,$2,$3,$4,$5) r', [c.id, op(), item, val, reason]);
  await assert.rejects(res(hb.id, 'abc'), /lab_value/);
  await assert.rejects(res(hb.id, ' '), /lab_value/);
  assert.equal((await res(hb.id, '6,5'))[0].r.flag, 'critical_low');
  const glu = o.items.find((i) => i.name === 'Glycémie'), mal = o.items.find((i) => i.name === 'Paludisme TDR');
  assert.equal((await res(glu.id, '130'))[0].r.flag, 'high');
  let last = (await res(mal.id, 'Positif'))[0].r;
  assert.equal(last.flag, 'abnormal'); assert.equal(last.order.status, 'done');
  await assert.rejects(res(hb.id, '12.5'), /reason_required/);
  last = (await res(hb.id, '12.5', 'Erè antre, rekonte'))[0].r;
  assert.equal(last.flag, 'normal');
  const labs = (await as(c.doctor, 'select patient_labs($1,$2) l', [c.id, pid]))[0].l;
  const h = labs[0].items.find((i) => i.name === 'Hémoglobine').result;
  assert.equal(h.corrected, true); assert.equal(Number(h.value_num), 12.5);
  await denied(as(c.lab_tech, 'select patient_labs($1,$2)', [c.id, pid]));
  await denied(as(c.owner, 'select patient_labs($1,$2)', [c.id, pid]));
  await assert.rejects(as(c.doctor, `select cancel_lab_order($1,$2,'pa bezwen')`, [c.id, o.id]), /lab_has_results/);
  await assert.rejects(db.query('update lab_results set flag = \'normal\''));
  await assert.rejects(db.query('delete from lab_orders'));
});
test('klinik S6b: anile demann san rezilta; yon lòt klinik pa ka antre rezilta', async () => {
  const c = await clinic(true, ['doctor', 'receptionist', 'lab_tech']); const cat = await labCatalog(c); const pid = await patient(c);
  const v = (await visitOf(c, c.receptionist, pid)).visit;
  const o = (await as(c.doctor, 'select order_lab($1,$2,$3,$4) r', [c.id, op(), v.id, [testId(cat, 'Glycémie')]]))[0].r.order;
  const c2 = await clinic(true, ['lab_tech']);
  await assert.rejects(as(c2.lab_tech, 'select record_lab_result($1,$2,$3,$4)', [c2.id, op(), o.items[0].id, '90']), /not_found/);
  await assert.rejects(as(c.lab_tech, `select cancel_lab_order($1,$2,'')`, [c.id, o.id]), /reason_required/);
  assert.equal((await as(c.lab_tech, `select cancel_lab_order($1,$2,'Echantiyon pèdi') r`, [c.id, o.id]))[0].r.status, 'cancelled');
  await assert.rejects(as(c.lab_tech, 'select record_lab_result($1,$2,$3,$4)', [c.id, op(), o.items[0].id, '90']), /lab_state/);
  assert.equal((await as(c.lab_tech, 'select lab_worklist($1) w', [c.id]))[0].w.length, 0);
});

// ---------- Klinik S6c (0023): referans ak dokiman ----------
test('klinik S6c: referans pa chanje; fèmen yon sèl fwa ak repons; resepsyon pa wè', async () => {
  const c = await clinic(true, ['doctor', 'nurse', 'receptionist']); const pid = await patient(c);
  const v = (await visitOf(c, c.receptionist, pid)).visit;
  const ref = { to_facility: 'HUEH', to_service: 'Chirurgie', urgency: 'urgent', reason: 'Apendisit sispèk', summary: 'Doulè fos iliyak dwat, lafyèv 38,9' };
  await denied(as(c.receptionist, 'select create_referral($1,$2,$3,$4)', [c.id, op(), v.id, J(ref)]));
  await assert.rejects(as(c.doctor, 'select create_referral($1,$2,$3,$4)', [c.id, op(), v.id, J({ ...ref, reason: '' })]), /referral_invalid/);
  await assert.rejects(as(c.doctor, 'select create_referral($1,$2,$3,$4)', [c.id, op(), v.id, J({ ...ref, urgency: 'x' })]), /referral_invalid/);
  const k = op();
  const r = (await as(c.doctor, 'select create_referral($1,$2,$3,$4) r', [c.id, k, v.id, J(ref)]))[0].r.referral;
  assert.match(r.ref_no, /^R\d{4}-000001$/);
  assert.equal((await as(c.doctor, 'select create_referral($1,$2,$3,$4) r', [c.id, k, v.id, J(ref)]))[0].r.referral.id, r.id);   // menm operasyon
  await assert.rejects(as(c.doctor, `select close_referral($1,$2,'completed','')`, [c.id, r.id]), /reason_required/);
  const done = (await as(c.nurse, `select close_referral($1,$2,'completed','Opere, retounen swivi nan 7 jou') r`, [c.id, r.id]))[0].r;
  assert.equal(done.status, 'completed');
  await assert.rejects(as(c.doctor, `select close_referral($1,$2,'cancelled','erè')`, [c.id, r.id]), /referral_state/);
  await assert.rejects(db.query(`update referrals set reason = 'x'`));
  await assert.rejects(db.query('delete from referrals'));
  const rec = (await as(c.doctor, 'select patient_records($1,$2) r', [c.id, pid]))[0].r;
  assert.equal(rec.referrals[0].outcome, 'Opere, retounen swivi nan 7 jou');
  await denied(as(c.receptionist, 'select patient_records($1,$2)', [c.id, pid]));
  await denied(as(c.owner, 'select patient_records($1,$2)', [c.id, pid]));
});
test('klinik S6c: dokiman nan dosye pasyan an, chemen kontwole, retire ak rezon, chak ouvèti nan jounal', async () => {
  const c = await clinic(true, ['doctor', 'receptionist']); const pid = await patient(c);
  const doc = (path, x = {}) => J({ kind: 'imaging', title: 'Radyografi pwatrin', path, mime: 'application/pdf', size: 20480, ...x });
  const good = `${c.id}/${pid}/${op()}.pdf`;
  await denied(as(c.receptionist, 'select add_document($1,$2,$3,null,$4)', [c.id, op(), pid, doc(good)]));
  const c2 = await clinic(true, ['doctor']);
  await assert.rejects(as(c.doctor, 'select add_document($1,$2,$3,null,$4)', [c.id, op(), pid, doc(`${c2.id}/${pid}/x.pdf`)]), /document_invalid/);
  await assert.rejects(as(c.doctor, 'select add_document($1,$2,$3,null,$4)', [c.id, op(), pid, doc(`${c.id}/${pid}/../x.pdf`)]), /document_invalid/);
  await assert.rejects(as(c.doctor, 'select add_document($1,$2,$3,null,$4)', [c.id, op(), pid, doc(good, { mime: 'text/html' })]), /document_invalid/);
  await assert.rejects(as(c.doctor, 'select add_document($1,$2,$3,null,$4)', [c.id, op(), pid, doc(good, { size: 20000000 })]), /document_invalid/);
  const d = (await as(c.doctor, 'select add_document($1,$2,$3,null,$4) r', [c.id, op(), pid, doc(good)]))[0].r.document;
  assert.equal(d.path, undefined);   // chemen an pa soti nan lis la
  const before = (await db.query(`select count(*)::int n from patient_access_log where action = 'document'`)).rows[0].n;
  assert.equal((await as(c.doctor, 'select open_document($1,$2) p', [c.id, d.id]))[0].p, good);
  assert.equal((await db.query(`select count(*)::int n from patient_access_log where action = 'document'`)).rows[0].n, before + 1);
  await denied(as(c.receptionist, 'select open_document($1,$2)', [c.id, d.id]));
  await assert.rejects(as(c2.doctor, 'select open_document($1,$2)', [c2.id, d.id]), /not_found/);
  await assert.rejects(as(c.doctor, `select remove_document($1,$2,'')`, [c.id, d.id]), /reason_required/);
  await as(c.doctor, `select remove_document($1,$2,'Move pasyan')`, [c.id, d.id]);
  const rec = (await as(c.doctor, 'select patient_records($1,$2) r', [c.id, pid]))[0].r;
  assert.equal(rec.documents[0].is_active, false); assert.equal(rec.documents[0].removed_reason, 'Move pasyan');
  await assert.rejects(db.query('delete from patient_documents'));
});

// ---------- S7 (0024): laboratwa endepandan ----------
test('S7 laboratwa: wòl lab sèlman, pasyan dirèk ak preskriptè deyò, fakti, rapò', async () => {
  const owner = await user(`lab${seq}`);
  const l = { owner, id: (await as(owner, `select create_establishment('Lab Tès', 1, null, 'laboratory') id`))[0].id };
  await pay(l, 'laboratory-basic', 'month', 75000);
  for (const r of ['lab_tech', 'receptionist', 'cashier']) l[r] = await add(l, r);
  await assert.rejects(add(l, 'doctor'), /pa mache pou kalite/);
  await assert.rejects(as(l.owner, 'select set_clinician($1,$2,true)', [l.id, U[l.owner]]), /not_clinic/);
  await as(l.owner, 'select seed_lab_catalog($1)', [l.id]);
  const cat = (await as(l.lab_tech, 'select lab_catalog($1) l', [l.id]))[0].l;
  await as(l.owner, 'select save_lab_test($1,$2)', [l.id, J({ id: testId(cat, 'Glycémie'), name: 'Glycémie', kind: 'numeric', unit: 'mg/dL', ref_low: 70, ref_high: 100, price_minor: 30000 })]);
  const pid = (await as(l.receptionist, 'select save_patient($1,$2,$3,true) r', [l.id, op(), P()]))[0].r.patient.id;
  const tests = [testId(cat, 'Glycémie'), testId(cat, 'Hémoglobine')];
  await denied(as(l.cashier, 'select lab_walk_in($1,$2,$3,$4)', [l.id, op(), pid, tests]));
  const k = op();
  const o = (await as(l.receptionist, `select lab_walk_in($1,$2,$3,$4,false,null,'Dr Jean Baptiste') r`, [l.id, k, pid, tests]))[0].r.order;
  assert.equal(o.prescriber_name, 'Dr Jean Baptiste'); assert.equal(o.patient.id, pid);
  assert.equal((await as(l.receptionist, `select lab_walk_in($1,$2,$3,$4,false,null,'Dr Jean Baptiste') r`, [l.id, k, pid, tests]))[0].r.order.id, o.id);
  const o2 = (await as(l.lab_tech, 'select lab_walk_in($1,$2,$3,$4) r', [l.id, op(), pid, [testId(cat, 'Glycémie')]]))[0].r.order;
  assert.notEqual(o2.visit_id, o.visit_id);   // chak demann gen pwòp vizit li (fèmen)
  const inv = (await as(l.cashier, 'select visit_invoice($1,$2) i', [l.id, o.visit_id]))[0].i;
  assert.ok(JSON.stringify(inv).includes('Lab: Glycémie'));
  await as(l.lab_tech, 'select record_lab_result($1,$2,$3,$4)', [l.id, op(), o.items.find((i) => i.name === 'Glycémie').id, '85']);
  const labs = (await as(l.receptionist, 'select patient_labs($1,$2) l', [l.id, pid]))[0].l;
  assert.equal(labs.length, 2); assert.equal(labs[1].items.find((i) => i.name === 'Glycémie').result.flag, 'normal');
  await denied(as(l.cashier, 'select patient_labs($1,$2)', [l.id, pid]));
  assert.equal((await as(l.owner, 'select lab_worklist($1) w', [l.id]))[0].w.length, 2);   // pwopriyetè lab = biyolojis
  const c0 = await clinic(true, []);
  await denied(as(c0.owner, 'select lab_worklist($1)', [c0.id]));   // pwopriyetè klinik: non
  // pa gen dwa medikal nan yon lab
  await denied(as(l.lab_tech, 'select patient_records($1,$2)', [l.id, pid]));
  // yon klinik pa ka sèvi ak lab_walk_in; yon resepsyonis klinik toujou pa ka mande tès
  const c = await clinic(true, ['receptionist']); const cp = await patient(c);
  await assert.rejects(as(c.owner, 'select lab_walk_in($1,$2,$3,$4)', [c.id, op(), cp, tests]), /not_laboratory/);
});

// ---------- S8 (0025): dispansè, sant sante, vaksinasyon, rapò ----------
test('S8 vaksinasyon: katalòg, doz, twò bonè ak rezon, anile, lis an reta, rapò', async () => {
  const owner = await user(`hc${seq}`);
  const h = { owner, id: (await as(owner, `select create_establishment('Sant Sante Tès', 1, null, 'health_center') id`))[0].id };
  await pay(h, 'health_center-basic', 'month', 100000);
  for (const r of ['doctor', 'nurse', 'receptionist', 'cashier']) h[r] = await add(h, r);
  await assert.rejects(as(owner, `select create_establishment('Lopital', 1, null, 'hospital')`), /poko disponib/);
  const d = (await as(owner, `select create_establishment('Dispansè', 1, null, 'dispensary') id`))[0].id;
  assert.ok(d);
  // katalòg: pwopriyetè a sèlman; kòmanse vid
  assert.deepEqual((await as(h.nurse, 'select vaccine_catalog($1) c', [h.id]))[0].c, []);
  const V = (x) => JSON.stringify(x);
  await denied(as(h.nurse, 'select save_vaccine($1,$2)', [h.id, V({ series: 'Penta', dose_no: 1, age_days: 42 })]));
  const p1 = (await as(owner, 'select save_vaccine($1,$2) v', [h.id, V({ series: 'Penta', dose_no: 1, age_days: 42, min_age_days: 42 })]))[0].v;
  const p2 = (await as(owner, 'select save_vaccine($1,$2) v', [h.id, V({ series: 'Penta', dose_no: 2, age_days: 70, min_age_days: 70, min_interval_days: 28 })]))[0].v;
  const td = (await as(owner, 'select save_vaccine($1,$2) v', [h.id, V({ series: 'Td', dose_no: 1, target: 'pregnant' })]))[0].v;
  await assert.rejects(as(owner, 'select save_vaccine($1,$2)', [h.id, V({ series: 'penta', dose_no: 1, age_days: 42 })]), /duplicate_name/);
  await assert.rejects(as(owner, 'select save_vaccine($1,$2)', [h.id, V({ series: 'BCG', dose_no: 0 })]), /vaccine_invalid/);   // timoun san laj
  // sous ak dat verifikasyon (0026): kenbe, epi pa gen dat nan lavni
  const src = (await as(owner, 'select save_vaccine($1,$2) v', [h.id, V({ ...p1, source: 'Kat MSPP', verified_on: '2026-01-05' })]))[0].v;
  assert.equal(src.source, 'Kat MSPP'); assert.equal(src.verified_on, '2026-01-05'); assert.equal(src.series, 'Penta');
  await assert.rejects(as(owner, 'select save_vaccine($1,$2)', [h.id, V({ ...p1, verified_on: '2999-01-01' })]), /vaccine_invalid/);
  // yon timoun ki fèt 100 jou de sa: Penta 1 ak 2 an reta
  const born = (await db.query(`select (private.haiti_today() - 100)::text d`)).rows[0].d;
  const kid = await patient(h, { first_name: 'Ti', last_name: 'Jak', sex: 'M', birth_date: born, guardian_name: 'Manman Jak' });
  let card = (await as(h.nurse, 'select patient_vaccines($1,$2) c', [h.id, kid]))[0].c;
  assert.deepEqual(card.plan.map((x) => x.status), ['overdue', 'overdue', 'manual']);
  const due = (await as(h.receptionist, 'select vaccine_due_list($1) l', [h.id]))[0].l;
  assert.equal(due.length, 1); assert.equal(due[0].patient.guardian_name, 'Manman Jak'); assert.equal(due[0].overdue.length, 2);
  await denied(as(h.cashier, 'select vaccine_due_list($1)', [h.id]));
  await denied(as(h.receptionist, `select give_vaccine($1,$2,$3,$4)`, [h.id, op(), kid, V({ vaccine_id: p1.id, lot: 'A1', site: 'left_thigh' })]));
  // doz isit: lo + kote obligatwa; pa dat nan lavni
  await assert.rejects(as(h.nurse, 'select give_vaccine($1,$2,$3,$4)', [h.id, op(), kid, V({ vaccine_id: p1.id })]), /vaccine_invalid/);
  await assert.rejects(as(h.nurse, 'select give_vaccine($1,$2,$3,$4)', [h.id, op(), kid, V({ vaccine_id: p1.id, lot: 'A1', site: 'left_thigh', expires_on: '2020-01-01' })]), /vaccine_expired/);
  const k = op();
  const g1 = (await as(h.nurse, 'select give_vaccine($1,$2,$3,$4) r', [h.id, k, kid, V({ vaccine_id: p1.id, lot: 'A1', site: 'left_thigh' })]))[0].r;
  assert.equal((await as(h.nurse, 'select give_vaccine($1,$2,$3,$4) r', [h.id, k, kid, V({ vaccine_id: p1.id, lot: 'A1', site: 'left_thigh' })]))[0].r.id, g1.id);   // menm op = menm repons
  await assert.rejects(as(h.nurse, 'select give_vaccine($1,$2,$3,$4)', [h.id, op(), kid, V({ vaccine_id: p1.id, lot: 'A2', site: 'left_thigh' })]), /vaccine_duplicate/);
  // Penta 2 menm jou a: entèval 28 jou pa respekte -> refize sof rezon
  await assert.rejects(as(h.nurse, 'select give_vaccine($1,$2,$3,$4)', [h.id, op(), kid, V({ vaccine_id: p2.id, lot: 'A1', site: 'right_thigh' })]), /vaccine_early/);
  await as(h.nurse, `select give_vaccine($1,$2,$3,$4,'Manman an demenaje, dènye okazyon')`, [h.id, op(), kid, V({ vaccine_id: p2.id, lot: 'A1', site: 'right_thigh' })]);
  card = (await as(h.doctor, 'select patient_vaccines($1,$2) c', [h.id, kid]))[0].c;
  assert.deepEqual(card.plan.map((x) => x.status), ['given', 'given', 'manual']);
  assert.equal(card.plan[1].dose.early_reason, 'Manman an demenaje, dènye okazyon');
  assert.equal((await as(h.receptionist, 'select vaccine_due_list($1) l', [h.id]))[0].l.length, 0);
  // anile ak rezon: doz la vin 'upcoming' (28 jou apre Penta 1 jodi a); done yo pa janm efase
  await assert.rejects(as(h.nurse, `select void_vaccination($1,$2,'')`, [h.id, card.plan[1].dose.id]), /reason_required/);
  await as(h.nurse, `select void_vaccination($1,$2,'Pa bon pasyan')`, [h.id, card.plan[1].dose.id]);
  await assert.rejects(as(h.nurse, `select void_vaccination($1,$2,'Ankò')`, [h.id, card.plan[1].dose.id]), /vaccine_state/);
  card = (await as(h.doctor, 'select patient_vaccines($1,$2) c', [h.id, kid]))[0].c;
  assert.equal(card.plan[1].status, 'upcoming'); assert.equal(card.voided[0].reason, 'Pa bon pasyan');
  await assert.rejects(db.query('delete from vaccinations'));
  // doz ki bay lòt kote (sou kat la): san lo, dat pase, pa konte nan rapò a
  const adult = await patient(h);
  await as(h.nurse, `select give_vaccine($1,$2,$3,$4)`, [h.id, op(), adult, V({ vaccine_id: td.id, elsewhere: true, given_on: '2024-03-01' })]);
  // rapò: vizit ak kòd ICD-10 pa gwoup laj/sèks + doz bay isit
  const v = (await visitOf(h, h.receptionist, adult)).visit;
  await as(h.doctor, 'select save_note($1,$2,$3,$4)', [h.id, op(), v.id, J({ subjective: 'Lafyèv', icd10: 'B54' })]);
  await visitOf(h, h.receptionist, kid);
  const today = (await db.query('select private.haiti_today()::text d')).rows[0].d;
  await denied(as(h.nurse, 'select health_report($1,$2)', [h.id, today]));
  const rep = (await as(h.doctor, 'select health_report($1,$2) r', [h.id, today]))[0].r;
  assert.equal(rep.visits, 2); assert.equal(rep.no_code, 1);
  assert.deepEqual(rep.diagnoses, [{ icd10: 'B54', total: 1, groups: { a15_49_F: 1 } }]);
  assert.deepEqual(rep.by_group, { a15_49_F: 1, a0_M: 1 });
  assert.deepEqual(rep.doses, [{ series: 'Penta', dose_no: 1, total: 1, groups: { m0_11: 1 } }]);
  assert.ok((await as(h.owner, 'select health_report($1,$2) r', [h.id, today]))[0].r);   // pwopriyetè: kantite sèlman
  // yon famasi oswa yon lab pa gen vaksen
  const c = await clinic(true, ['nurse']);
  assert.deepEqual((await as(c.nurse, 'select vaccine_catalog($1) c', [c.id]))[0].c, []);
  await denied(as(h.owner, 'select patient_vaccines($1,$2)', [h.id, kid]));   // pwopriyetè ki pa klinisyen: pa wè kat la
});

test('reyaktif: teknisyen an retire reyaktif sèlman, li pa antre stock ni kreye pwodui', async () => {
  const c = await clinic(false, ['lab_tech', 'nurse', 'receptionist']);
  const make = async (name, category) => {
    const r = (await as(c.owner, 'select save_product($1,$2) r', [c.id, JSON.stringify({ name, category, base_unit: 'tès', currency: 'HTG', min_stock: 5, units: [{ level: 'base', factor: 1 }] })]))[0].r;
    const id = r.product_id || r.id || r;
    await as(c.owner, 'select stock_in($1,$2,$3)', [c.id, op(), JSON.stringify({ product_id: id, lot_number: 'A1', expiry: '2099-01-31', level: 'base', quantity: 50 })]);
    return { id, lot: (await db.query('select id from lots where product_id = $1', [id])).rows[0].id };
  };
  const rea = await make('Bandlèt glisemi', 'reagent'), med = await make('Amoksisilin', 'antibiotic');
  const out = (who, lot, n = 3) => as(who, "select stock_out($1,$2,$3,'base',$4,'used',null)", [c.id, op(), lot, n]);
  await out(c.lab_tech, rea.lot);
  await denied(out(c.lab_tech, med.lot));
  await denied(out(c.nurse, rea.lot)); await denied(out(c.receptionist, rea.lot));
  await denied(as(c.lab_tech, 'select stock_in($1,$2,$3)', [c.id, op(), JSON.stringify({ product_id: rea.id, lot_number: 'A2', level: 'base', quantity: 5 })]));
  await denied(as(c.lab_tech, 'select save_product($1,$2)', [c.id, JSON.stringify({ name: 'Lòt', base_unit: 'tès', currency: 'HTG', units: [{ level: 'base', factor: 1 }] })]));
  const h = (await as(c.owner, 'select demand_history($1) r', [c.id]))[0].r;
  assert.deepEqual(h.products.map((p) => [p.id, p.daily]), [[rea.id, [[0, 3]]]]);
  assert.ok(h.first_sale_day);
});

test('konsèy ak kritik: tout manm ka ekri, moun deyò pa ka, 5 pa moun pa è', async () => {
  const s = await shop(), other = await shop(), c = await add(s, 'cashier');
  const send = (who, body = 'Bouton an twò piti', kind = 'critique') => as(who, 'select feedback_send($1,$2,$3)', [s.id, kind, body]);
  await send(c);
  await denied(send(other.owner)); await denied(as(null, 'select feedback_send($1,$2,$3)', [s.id, 'advice', 'alo'], 'anon'));
  await assert.rejects(send(c, 'x'), /invalid_message/); await assert.rejects(send(c, 'bonjou', 'lòt'), /invalid_message/);
  const th = (await as('admin', 'select admin_thread($1) t', [s.id]))[0].t;
  assert.deepEqual(th.messages.map((m) => m.body), ['BN:feedback_critique\nBouton an twò piti']);
  await denied(as(c, 'select support_thread($1)', [s.id]));
  for (let i = 0; i < 4; i++) await send(c);
  await assert.rejects(send(c), /BN:rate/);
  await as(s.owner, "select support_send($1,'Bonjou')", [s.id]);
});

test('famasi entèn: mèt klinik la ouvri l pou yon mis, li ka retire l, epi pèsonn pa ka bay tèt li l', async () => {
  const c = await clinic(false, ['nurse', 'receptionist']), who = async (u) => (await db.query('select user_id from memberships where establishment_id=$1 and role=$2', [c.id, u])).rows[0].user_id;
  const nurse = await who('nurse');
  await denied(as(c.nurse, 'select rx_to_dispense($1)', [c.id]));
  await denied(as(c.nurse, 'select set_pharmacy_member($1,$2,true)', [c.id, nurse]));
  await as(c.owner, 'select set_pharmacy_member($1,$2,true)', [c.id, nurse]);
  assert.deepEqual((await as(c.nurse, 'select rx_to_dispense($1) l', [c.id]))[0].l, []);
  const can = async (p) => (await as(c.nurse, 'select $1::uuid = any(private.my_establishments($2)) and private.has_permission($1, $2) y', [c.id, p], 'postgres'))[0].y;
  assert.equal(await can('sales.create'), true); assert.equal(await can('members.manage'), false); assert.equal(await can('reports.finance'), false);
  await denied(as(c.nurse, 'select * from list_team($1)', [c.id]));
  await denied(as(c.receptionist, 'select rx_to_dispense($1)', [c.id]));
  assert.equal((await as(c.owner, 'select * from list_team($1)', [c.id])).filter((m) => m.in_pharmacy).length, 1);
  await as(c.owner, 'select set_pharmacy_member($1,$2,false)', [c.id, nurse]);
  await denied(as(c.nurse, 'select rx_to_dispense($1)', [c.id]));
  const s = await shop();
  await assert.rejects(as(s.owner, 'select set_pharmacy_member($1,$2,true)', [s.id, nurse]), /not_clinic/);
});
