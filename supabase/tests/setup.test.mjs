import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const read = (f) => readFile(new URL(`../${f}`, import.meta.url), 'utf8');
const U = '00000000-0000-4000-8000-000000000001';

// Imite yon pwojè Supabase, ak dwa laj li bay pa defo
async function fresh() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${U}', 'a@test.ht', now());`);
  return db;
}
// Foto tout sekirite a: dwa, politik, fonksyon, trigger
const snapshot = async (db) => JSON.stringify((await db.query(`
  select 'grant' k, table_schema || '.' || table_name || ' ' || grantee || ' ' || privilege_type v from information_schema.role_table_grants where table_schema in ('public','private') and grantee in ('anon','authenticated','PUBLIC')
  union all select 'col', table_name || ' ' || column_name || ' ' || grantee || ' ' || privilege_type from information_schema.role_column_grants where table_schema = 'public' and grantee in ('anon','authenticated')
  union all select 'policy', tablename || ' ' || policyname || ' ' || coalesce(qual,'') || ' ' || coalesce(with_check,'') from pg_policies
  union all select 'fn', p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text,'') || ' ' || md5(p.prosrc) from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'trigger', tgrelid::regclass::text || ' ' || tgname from pg_trigger where not tgisinternal
  union all select 'city', id || ' ' || department || ' ' || name from public.cities
  order by 1, 2`)).rows);
async function addData(db) {
  await db.query(`select set_config('test.uid', $1, false)`, [U]);
  const city = (await db.query('select id from public.cities order by id limit 1')).rows[0].id;
  const id = (await db.query(`select create_establishment('Famasi Tès', $1) id`, [city])).rows[0].id;
  await db.query('insert into private.platform_admins values ($1) on conflict do nothing', [U]);
  await db.query(`select admin_record_payment($1,'basic','month',50000,'cash','KEEP-1')`, [id]);
}
const kept = async (db) => (await db.query(`select ph.id, ph.name, ph.city_id, ph.trial_ends_at, sp.reference, sp.period_end
  from public.establishments ph join public.subscription_payments sp on sp.establishment_id = ph.id`)).rows;

test('setup.sql ajou ak preflight la ak migrasyon yo', async () => {
  const setup = await read('setup.sql');
  for (const f of ['preflight.sql', 'migrations/0001_foundation.sql', 'migrations/0002_plans.sql', 'migrations/0003_team_and_credit.sql', 'migrations/0004_locations.sql', 'migrations/0005_admin.sql', 'migrations/0006_inventory.sql', 'migrations/0007_sales.sql', 'migrations/0008_purchasing.sql', 'migrations/0009_finance.sql', 'migrations/0010_intelligence.sql', 'migrations/0011_offline.sql', 'migrations/0012_sante_foundation.sql', 'migrations/0013_mfa.sql', 'migrations/0014_hardening.sql', 'migrations/0015_clinic_foundation.sql', 'migrations/0016_direct_sales.sql', 'migrations/0017_clinic_visits.sql', 'migrations/0018_mfa_optional.sql', 'migrations/0019_clinic_billing.sql', 'migrations/0020_admin_console.sql', 'migrations/0021_clinic_prescriptions.sql', 'migrations/0022_clinic_lab.sql', 'migrations/0023_clinic_referrals_docs.sql', 'migrations/0024_laboratory_kind.sql', 'migrations/0025_vaccination_health_center.sql', 'migrations/0026_vaccine_source.sql', 'migrations/0027_drop_kapital_leftovers.sql'])
    assert.ok(setup.includes(await read(f)), f);
});
test('setup.sql kouri 3 fwa: menm sekirite, menm done', async () => {
  const setup = await read('setup.sql'), db = await fresh();
  await db.exec(setup);
  await addData(db);
  const state = await snapshot(db), data = await kept(db);
  await db.exec(setup); await db.exec(setup);
  assert.equal(await snapshot(db), state);
  assert.deepEqual(await kept(db), data);
  assert.equal((await db.query('select count(*)::int n from public.plans')).rows[0].n, 25);   // 5 famasi + 5 klinik + 5 laboratwa (S7) + 5 dispansè + 5 sant sante (S8)
});
test('mizajou depi v0.16 (baz ki an liy lan): done yo rete, nouvo wòl klinik yo mache', async () => {
  const db = await fresh();
  await db.exec(await read('tests/fixtures/setup-v0.16.sql'));
  await addData(db);
  const data = await kept(db);
  await db.exec(await read('setup.sql'));
  assert.deepEqual(await kept(db), data);
  assert.equal((await db.query(`select count(*)::int n from public.role_permissions where role = 'doctor'`)).rows[0].n, 17);   // 11 (S3) + invoice.view, invoice.edit (S5) + lab.view (S6b) + vaccine.view, vaccine.give, report.health (S8)
  await db.exec(await read('setup.sql'));
});
test('tablo yon lòt app: script la kanpe san chanje anyen', async () => {
  for (const sql of ['create table public.plans (id int, title text)', 'create table public.cities (id int, department text, name text)',
    'create table public.memberships (user_id uuid, role text)']) {
    const db = await fresh();
    await db.exec(sql);
    await assert.rejects(db.exec(await read('setup.sql')), /BN Santé KANPE/);
    await db.exec('rollback');
    assert.equal((await db.query(`select count(*)::int n from pg_tables where schemaname in ('public','private')`)).rows[0].n, 1, sql);
  }
});
test('lòt tablo nan menm pwojè a pa manyen', async () => {
  const db = await fresh();
  await db.exec(`create table public.subscriptions (id serial primary key, note text); insert into public.subscriptions (note) values ('lòt app');
    create sequence public.lot_seq;`);
  await db.exec(await read('setup.sql'));
  assert.equal((await db.query('select count(*)::int n from public.subscriptions')).rows[0].n, 1);
  assert.equal((await db.query(`select has_sequence_privilege('authenticated','public.lot_seq','usage') and
    has_table_privilege('authenticated','public.subscriptions','insert') ok`)).rows[0].ok, true);
});
