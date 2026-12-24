// Kontwòl (0033): dwa, limit, istwa tanperati, lisans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const U = { alice: '00000000-0000-4000-8000-000000000001', bob: '00000000-0000-4000-8000-000000000002', admin: '00000000-0000-4000-8000-000000000005' };
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema extensions; create extension pgcrypto schema extensions;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', 'aal2') $$;
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null);
  grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;`);
const dir = new URL('../migrations/', import.meta.url);
for (const f of (await readdir(dir)).filter((x) => x.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(f, dir), 'utf8'));
for (const [n, id] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2, now())', [id, `${n}@test.ht`]);
await db.query('insert into private.platform_admins values ($1)', [U.admin]);

async function as(user, sql, params = [], role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [user ? U[user] : '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
}
const est = async (who, n) => (await as(who, 'select create_establishment($1, 1) id', [n]))[0].id;
const code = (p, c) => assert.rejects(p, (e) => e.code === c || new RegExp(c).test(e.message));
const A = await est('alice', 'Famasi Alis'), C = await est('bob', 'Famasi Bòb');
await db.query("update public.establishments set trial_ends_at = now() + interval '9 days'");
const snap = async (w, e) => (await as(w, 'select controls_snapshot($1) s', [e]))[0].s;
const save = async (w, e, k, p) => (await as(w, 'select save_control($1, $2, $3) id', [e, k, JSON.stringify(p)]))[0].id;
const read = (w, e, pt, v, op = crypto.randomUUID(), at = null) => as(w, 'select add_cold_reading($1, $2, $3, $4, null, $5)', [e, op, pt, v, at]);

test('frijidè: limit kopye, doub klik yon sèl liy, lòt etablisman pa ka touche', async () => {
  const p = await save('alice', A, 'point', { name: 'Frijidè 1', min_c: 2, max_c: 8 }), op = crypto.randomUUID();
  await read('alice', A, p, 9.5, op); await read('alice', A, p, 9.5, op);
  await save('alice', A, 'point', { id: p, name: 'Frijidè 1', min_c: 2, max_c: 10 });
  const s = await snap('alice', A);
  assert.equal(s.readings.length, 1); assert.equal(Number(s.readings[0].max_c), 8); assert.equal(Number(s.points[0].max_c), 10);
  await code(read('bob', A, p, 5), '42501'); await code(read('bob', C, p, 5), 'P0002'); await code(snap('bob', A), '42501');
  await code(save('bob', C, 'point', { id: p, name: 'x', min_c: 1, max_c: 2 }), 'P0002');
  await code(save('alice', A, 'point', { name: 'x', min_c: 8, max_c: 2 }), '23514');
  await code(as(null, 'select controls_snapshot($1)', [A], 'anon'), '42501'); await code(as('alice', 'select * from cold_readings'), '42501');
});
test('san entènèt: vrè lè a rete, lè ki pa posib refize', async () => {
  const p = await save('alice', A, 'point', { name: 'Chanm', min_c: 10, max_c: 25 }), at = (h) => new Date(Date.now() + h * 36e5).toISOString(), t = at(-5);
  await read('alice', A, p, 20, crypto.randomUUID(), t);
  assert.equal(new Date((await snap('alice', A)).readings.find((r) => r.point_id === p).read_at).toISOString(), t);
  await code(read('alice', A, p, 20, crypto.randomUUID(), at(2)), '22023'); await code(read('alice', A, p, 20, crypto.randomUUID(), at(-24 * 31)), '22023');
  await save('alice', A, 'point', { id: p, remove: true });
  await read('alice', A, p, 21, crypto.randomUUID(), at(-1)); await code(read('alice', A, p, 21), 'P0002');
});
test('lisans: ajoute, renouvle, retire', async () => {
  const id = await save('alice', A, 'licence', { name: 'Lisans egzanp', number: '', expires_on: '2027-01-10', remind_days: 60 });
  await save('alice', A, 'licence', { id, name: 'Lisans egzanp', number: 'A1', expires_on: '2028-01-10', remind_days: 30 });
  assert.deepEqual((await snap('alice', A)).licences.map((l) => [l.number, l.expires_on, l.remind_days]), [['A1', '2028-01-10', 30]]);
  await save('alice', A, 'licence', { id, remove: true });
  assert.deepEqual((await snap('alice', A)).licences, []);
});
test('non pou enprime: chak moun mete pa l, lòt etablisman pa wè l', async () => {
  const K = (await as('alice', "select create_establishment('Klinik Alis', 1, null, 'clinic') id"))[0].id;
  await db.query("update public.establishments set trial_ends_at = now() + interval '9 days' where id = $1", [K]);
  await as('alice', 'select set_my_print_name($1, $2)', [K, ' Dr Alis Egzanp ']);
  assert.deepEqual((await as('alice', 'select print_names($1) n', [K]))[0].n, { 'alice@test.ht': 'Dr Alis Egzanp' });
  await code(as('bob', 'select print_names($1)', [K]), '42501'); await code(as('bob', "select set_my_print_name($1, 'Dr Bob')", [K]), '42501');
  await code(as('alice', "select set_my_print_name($1, ' ')", [K]), '23514'); await code(as(null, 'select print_names($1)', [K], 'anon'), '42501');
  await code(as('alice', 'select * from public.print_names'), '42501');
});
test('dosye gwosès: dat, yon sèl louvri, doub klik, koreksyon, lòt klinik', async () => {
  const K = (await as('alice', "select create_establishment('Klinik Swivi', 1, null, 'clinic') id"))[0].id;
  await db.query("update public.establishments set trial_ends_at = now() + interval '9 days' where id = $1", [K]);
  const own = "update public.memberships set is_clinician = true where establishment_id = $1";
  await db.query(own, [K]);
  const P = (await db.query("insert into public.patients (establishment_id, record_no, first_name, last_name, sex, birth_date) values ($1, 'T-1', 'Tès', 'Egzanp', 'F', '1995-01-01') returning id", [K])).rows[0].id;
  const day = async (n) => (await db.query('select (private.haiti_today() + $1::int)::text d', [n])).rows[0].d;
  const put = async (x, w = 'alice') => (await as(w, 'select save_pregnancy($1, $2, $3) id', [K, P, JSON.stringify(x)]))[0].id;
  const file = async () => (await as('alice', 'select patient_pregnancies($1, $2) f', [K, P]))[0].f;
  await code(put({ lmp: await day(3), gravida: 1 }), 'pregnancy_dates'); await code(put({ gravida: 1 }), 'pregnancy_dates');
  await code(put({ lmp: await day(-70), gravida: 2, para: 1, losses: 1 }), 'pregnancy_invalid');
  const g = await put({ lmp: await day(-70), gravida: 2, para: 1, living: 1 });
  await code(put({ lmp: await day(-60), gravida: 2 }), 'pregnancy_open'); await code(put({ lmp: await day(-70), gravida: 1 }, 'bob'), '42501');
  const seen = async (x, op = crypto.randomUUID()) => as('alice', 'select add_prenatal_visit($1, $2, $3, $4)', [K, op, g, JSON.stringify(x)]);
  const op = crypto.randomUUID(); await seen({ weight_kg: '61.5', bp_sys: '110', bp_dia: '70' }, op); await seen({ weight_kg: '61.5', bp_sys: '110', bp_dia: '70' }, op);
  await code(seen({ bp_sys: '110' }), 'pregnancy_invalid'); await code(seen({ bp_sys: '70', bp_dia: '110' }), 'pregnancy_invalid'); await code(seen({}), 'pregnancy_invalid');
  await code(seen({ seen_on: await day(1), weight_kg: '60' }), 'pregnancy_dates');
  await as('alice', 'select save_prenatal_plan($1, $2)', [K, [20, 12, 12]]); await code(as('alice', 'select save_prenatal_plan($1, $2)', [K, [50]]), 'pregnancy_invalid');
  let f = await file();
  assert.equal(f.items.length, 1); assert.equal(f.items[0].due_on, await day(210)); assert.equal(f.items[0].visits.length, 1); assert.deepEqual(f.weeks, [12, 20]);
  await code(as('alice', "select void_prenatal_visit($1, $2, '')", [K, f.items[0].visits[0].id]), 'reason_required');
  await as('alice', "select void_prenatal_visit($1, $2, 'move moun')", [K, f.items[0].visits[0].id]); assert.equal((await file()).items[0].visits[0].void_reason, 'move moun');
  await put({ id: g, due_on: await day(200), gravida: 2, para: 1, outcome: 'transferred' }); f = await file();
  assert.equal(f.items[0].status, 'closed'); assert.equal(f.items[0].due_source, 'scan'); await code(seen({ weight_kg: '60' }), 'not_found');
  await code(as('bob', 'select patient_pregnancies($1, $2)', [K, P]), '42501'); await code(as('alice', 'select * from public.pregnancies'), '42501');
});
test('yon miss (enfimyè) ka travay san doktè: òdonans, gwosès, non li ak wòl li sou papye a', async () => {
  const K = (await as('alice', "select create_establishment('Dispansè Egzanp', 1, null, 'clinic') id"))[0].id;
  await db.query("update public.establishments set trial_ends_at = now() + interval '9 days' where id = $1", [K]);
  await as('bob', 'select accept_invitation($1)', [(await as('alice', "select invite_member($1, 'bob@test.ht', 'nurse') id", [K]))[0].id]);
  await as('bob', "select set_my_print_name($1, 'Miss Egzanp')", [K]);
  assert.deepEqual((await as('alice', 'select print_signers($1) s', [K]))[0].s, { 'bob@test.ht': { name: 'Miss Egzanp', role: 'nurse' } });
  const P = (await db.query("insert into public.patients (establishment_id, record_no, first_name, last_name, sex, birth_date) values ($1, 'T-1', 'Tès', 'Egzanp', 'F', '1995-01-01') returning id", [K])).rows[0].id;
  const q = (await as('bob', 'select check_in($1, $2, $3, null, null, false) r', [K, crypto.randomUUID(), P]))[0].r, v = q.visit?.id || q.id;
  const line = [{ drug: 'Paracetamol 500 mg', dose: 1, dose_unit: 'tab', route: 'po', frequency: 'maten, aswè' }];
  const r = (await as('bob', 'select create_prescription($1, $2, $3, $4::jsonb, null) r', [K, crypto.randomUUID(), v, JSON.stringify(line)]))[0].r;
  assert.equal(r.prescription.prescriber, 'bob@test.ht'); assert.equal(r.prescription.lines[0].frequency, 'maten, aswè');
  assert.ok((await as('bob', "select save_pregnancy($1, $2, jsonb_build_object('lmp', private_day, 'gravida', 1)) id from (select (now() - interval '80 days')::date private_day) x", [K, P]))[0].id);
  await code(as('admin', 'select print_signers($1)', [K]), '42501');
});
test('vizit san entènèt: tout antre ansanm ak dat li fèt la, yon sèl fwa, epi alèji ak doub yo tounen pou revizyon', async () => {
  const K = (await as('alice', "select create_establishment('Klinik San Rezo', 1, null, 'clinic') id"))[0].id;
  await db.query("update public.establishments set trial_ends_at = now() + interval '9 days' where id = $1", [K]);
  await as('bob', 'select accept_invitation($1)', [(await as('alice', "select invite_member($1, 'bob@test.ht', 'nurse') id", [K]))[0].id]);
  const at = new Date(Date.now() - 2 * 864e5).toISOString();
  const x = { at, record_no: '', patient: { first_name: 'Tès', last_name: 'Egzanp', sex: 'F', birth_date: '1995-01-01', birth_year_estimated: false }, allergies: ['Penisilin'],
    reason: 'Lafyèv', vitals: { temp_c: 38.5 }, note: { subjective: 'Lafyèv depi yè', objective: '', diagnosis: '', plan: '' }, override: '',
    lines: [{ product_id: null, drug: 'Paracetamol 500 mg', dose: 1, dose_unit: 'tab', route: 'po', frequency: 'maten, aswè', duration_days: 3, quantity: null, instructions: '' }] };
  const send = (who, op, v) => as(who, 'select sync_offline_visit($1, $2, $3::jsonb) r', [K, op, JSON.stringify(v)]);
  const op = crypto.randomUUID(), one = (await send('bob', op, x))[0].r;
  assert.deepEqual((await send('bob', op, x))[0].r, one);
  const row = (await db.query(`select v.status, v.visit_date::text d, (n.created_at = $2::timestamptz) note_at, (p.created_at = $2::timestamptz) rx_at, (s.at = $2::timestamptz) vital_at,
    (select count(*)::int from public.visits where establishment_id = $1) n from public.visits v join public.clinical_notes n on n.visit_id = v.id join public.prescriptions p on p.visit_id = v.id
    join public.vitals s on s.visit_id = v.id where v.establishment_id = $1`, [K, at])).rows;
  assert.deepEqual(row, [{ status: 'done', d: new Date(at).toLocaleDateString('en-CA', { timeZone: 'America/Port-au-Prince' }), note_at: true, rx_at: true, vital_at: true, n: 1 }]);
  const no = (await db.query('select record_no from public.patients where establishment_id = $1', [K])).rows[0].record_no;
  await assert.rejects(send('bob', crypto.randomUUID(), x), /offline_duplicate/);
  await assert.rejects(send('bob', crypto.randomUUID(), { ...x, record_no: no, patient: { ...x.patient, last_name: 'Lòt' } }), /record_mismatch/);
  const risky = { ...x, record_no: no, allergies: [], lines: [{ ...x.lines[0], drug: 'Penisilin V' }] };
  await assert.rejects(send('bob', crypto.randomUUID(), risky), /allergy_conflict/);
  assert.equal((await db.query('select count(*)::int n from public.visits where establishment_id = $1', [K])).rows[0].n, 1);   // anyen pa antre a mwatye
  assert.equal((await send('bob', crypto.randomUUID(), { ...risky, override: 'Pa gen lòt medikaman' }))[0].r.status, 'saved');
  await assert.rejects(send('bob', crypto.randomUUID(), { ...x, record_no: no, at: '2020-01-01T00:00:00Z' }), /offline_date/);
  await code(send('admin', crypto.randomUUID(), x), '42501');
});
test('swivi kwonik: objektif, triyaj, doub klik, pwochen vizit, lis, koreksyon, lòt klinik', async () => {
  const K = (await as('bob', "select create_establishment('Klinik Kwonik', 1, null, 'clinic') id"))[0].id;
  await db.query("update public.establishments set trial_ends_at = now() + interval '9 days' where id = $1", [K]);
  await as('alice', 'select accept_invitation($1)', [(await as('bob', "select invite_member($1, 'alice@test.ht', 'nurse') id", [K]))[0].id]);
  const P = (await db.query("insert into public.patients (establishment_id, record_no, first_name, last_name, sex, birth_date) values ($1, 'T-1', 'Tès', 'Egzanp', 'M', '1960-01-01') returning id", [K])).rows[0].id;
  const day = async (n) => (await db.query('select (private.haiti_today() + $1::int)::text d', [n])).rows[0].d;
  const put = async (x, w = 'alice') => (await as(w, 'select save_chronic_file($1, $2, $3) id', [K, P, JSON.stringify(x)]))[0].id;
  const file = async () => (await as('alice', 'select patient_chronic($1, $2) f', [K, P]))[0].f, list = async () => (await as('alice', 'select chronic_list($1) l', [K]))[0].l;
  const base = { conditions: ['hypertension', 'diabetes'], bp_sys_max: '140', bp_dia_max: '90', glucose_max: '130' };
  await code(put({ ...base, conditions: [] }), 'chronic_invalid'); await code(put({ ...base, conditions: ['flu'] }), 'chronic_invalid'); await code(put({ ...base, conditions: ['other'] }), 'chronic_invalid');
  await code(put({ ...base, bp_dia_max: '' }), 'chronic_invalid'); await code(put({ ...base, next_on: await day(-1) }), 'chronic_dates');
  const f = await put({ ...base, next_on: await day(5) }); await code(put(base), 'chronic_open'); await code(put(base, 'admin'), '42501');
  const seen = (x, op = crypto.randomUUID()) => as('alice', 'select add_chronic_check($1, $2, $3, $4) r', [K, op, f, JSON.stringify(x)]);
  await code(seen({}), 'chronic_invalid'); await code(seen({ bp_sys: '150' }), 'chronic_invalid'); await code(seen({ seen_on: await day(1), weight_kg: '60' }), 'chronic_dates'); await code(seen({ weight_kg: '60', next_on: await day(0) }), 'chronic_dates');
  await seen({ seen_on: await day(-30), bp_sys: '160', bp_dia: '100', glucose: '120', glucose_when: 'fasting' }); assert.equal((await list()).items[0].next_on, await day(5));
  const op = crypto.randomUUID(), x = { bp_sys: '135', bp_dia: '85', glucose: '220', glucose_when: 'other', meds: 'yes', next_on: await day(30) }; await seen(x, op); await seen(x, op);
  let l = await list(); assert.equal(l.total, 1); assert.deepEqual([l.items[0].bp_sys, l.items[0].glucose, l.items[0].last_on, l.items[0].next_on], [135, 120, await day(0), await day(30)]);
  let g = await file(); assert.equal(g.items[0].checks.length, 2); assert.equal(g.triage, null);
  const q = (await as('alice', 'select check_in($1, $2, $3, null, null, false) r', [K, crypto.randomUUID(), P]))[0].r;
  await as('alice', 'select record_vitals($1, $2, $3, $4)', [K, crypto.randomUUID(), q.visit?.id || q.id, JSON.stringify({ bp_sys: 142, bp_dia: 88, weight_kg: 70 })]);
  assert.equal((await file()).triage.bp_sys, 142);
  await code(as('alice', "select void_chronic_check($1, $2, ' ')", [K, g.items[0].checks[1].id]), 'reason_required'); await as('alice', "select void_chronic_check($1, $2, 'move moun')", [K, g.items[0].checks[1].id]);
  assert.equal((await list()).items[0].bp_sys, 160);
  await put({ ...base, id: f, closed_reason: 'moved' }); l = await list(); assert.equal(l.total, 0); await code(seen({ weight_kg: '60' }), 'not_found'); await put(base);
  await code(as('admin', 'select patient_chronic($1, $2)', [K, P]), '42501'); await code(as('admin', 'select chronic_list($1)', [K]), '42501'); await code(as('alice', 'select * from public.chronic_files'), '42501'); await code(as(null, 'select chronic_list($1)', [K], 'anon'), '42501');
});
test('kòd òdonans: famasi a wè sèlman sa l bezwen, chak medikaman yon sèl fwa, koreksyon, limit esè', async () => {
  const add = async (who, name, kind) => { const id = (await db.query("insert into public.establishments (name, kind, city_id, trial_ends_at, created_by) select $1, $2, 1, now() + interval '9 days', id from auth.users where email = $3 returning id", [name, kind, `${who}@test.ht`])).rows[0].id;
    await db.query("insert into public.memberships (establishment_id, user_id, role) select $1, id, 'owner' from auth.users where email = $2", [id, `${who}@test.ht`]); return id; };
  const K = await add('bob', 'Klinik Kòd', 'clinic'), F1 = await add('alice', 'Famasi A', 'pharmacy'), F2 = await add('admin', 'Famasi B', 'pharmacy');
  const P = (await db.query("insert into public.patients (establishment_id, record_no, first_name, last_name, sex, birth_date, phone) values ($1, 'K-77', 'Tès', 'Egzanp', 'M', '1960-01-01', '37000001') returning id", [K])).rows[0].id;
  const bob = (await db.query("select id from auth.users where email = 'bob@test.ht'")).rows[0].id;
  const V = (await db.query("insert into public.visits (establishment_id, patient_id, ticket_no, visit_date) values ($1, $2, 1, current_date) returning id", [K, P])).rows[0].id;
  const X = (await db.query("insert into public.prescriptions (establishment_id, rx_no, visit_id, patient_id, prescriber_id) values ($1, '2026-000001', $2, $3, $4) returning id, code", [K, V, P, bob])).rows[0];
  for (const d of ['Amoksisilin', 'Parasetamòl']) await db.query("insert into public.prescription_lines (establishment_id, prescription_id, drug, dose, dose_unit, route, frequency) values ($1, $2, $3, 500, 'mg', 'po', '3 fwa')", [K, X.id, d]);
  assert.match(X.code, /^[0-9A-HJKMNP-TV-Z]{10}$/);
  const open = async (w, f, c) => (await as(w, 'select rx_code_open($1, $2) r', [f, c]))[0].r, give = async (w, f, l) => (await as(w, 'select rx_code_give($1, $2, $3) r', [f, X.code, l]))[0].r;
  let r = await open('alice', F1, ` ${X.code.slice(0, 5).toLowerCase()}-${X.code.slice(5)} `); const [a, b] = r.lines.map((l) => l.id);
  assert.equal(r.patient.last_name, 'Egzanp'); assert.equal(r.lines.length, 2); assert.doesNotMatch(JSON.stringify(r), /37000001|K-77|1960|allerg|bob@/);
  await code(open('alice', K, X.code), '42501'); await code(open('bob', K, X.code), '42501'); await code(open('bob', F1, X.code), '42501');
  await give('alice', F1, [a]); r = await give('alice', F1, [a]); assert.equal(r.lines[0].given.here, true);
  assert.equal((await db.query('select count(*)::int n from public.rx_fills where prescription_id = $1', [X.id])).rows[0].n, 1);
  assert.equal((await open('admin', F2, X.code)).lines[0].given.here, false);
  await code(give('admin', F2, [a, b]), 'rx_given'); await code(give('admin', F2, []), 'rx_invalid'); await code(give('admin', F2, [999999]), 'rx_invalid');
  await code(as('admin', "select rx_code_undo($1, $2, $3, 'pa mwen')", [F2, X.code, a]), 'not_found'); await code(as('alice', "select rx_code_undo($1, $2, $3, ' ')", [F1, X.code, a]), 'reason_required');
  await as('alice', "select rx_code_undo($1, $2, $3, 'move liy')", [F1, X.code, a]); r = await give('admin', F2, [a, b]); assert.ok(r.lines.every((l) => l.given.here));
  const seen = (await db.query('select private.rx_json(x) j from public.prescriptions x where id = $1', [X.id])).rows[0].j; assert.equal(seen.lines[1].given.by, 'Famasi B');
  await code(db.query("update public.prescriptions set code = 'AAAAAAAAAA' where id = $1", [X.id]), 'append_only');
  await code(as('alice', 'select * from public.rx_fills'), '42501');
  for (let i = 0; i < 20; i++) assert.equal((await open('alice', F1, `NOPE${i}`)).status, 'not_found');
  await code(open('alice', F1, X.code), 'rx_code_wait'); assert.equal((await open('admin', F2, X.code)).status, 'active');
});
test('lyen pasyan an: doktè/enfimyè sèlman kreye l, pasyan an wè sèlman sa ki pwomèt, 5 move kòd bloke l', async () => {
  const uid = async (n) => (await db.query('select id from auth.users where email = $1', [`${n}@test.ht`])).rows[0].id, bob = await uid('bob');
  const K = (await db.query("insert into public.establishments (name, kind, city_id, trial_ends_at, created_by, phone) values ('Klinik Lyen', 'clinic', 1, now() + interval '9 days', $1, '37009999') returning id", [bob])).rows[0].id;
  await db.query("select set_config('test.uid', $1, false)", [bob]);   // pwopriyetè a kreye pwòp klinik li
  await db.query("insert into public.memberships (establishment_id, user_id, role) values ($1, $2, 'owner')", [K, bob]);
  const inv = (await as('bob', "select invite_member($1, 'alice@test.ht', 'receptionist') id", [K]))[0].id; await as('alice', 'select accept_invitation($1)', [inv]);
  const P = (await db.query("insert into public.patients (establishment_id, record_no, first_name, last_name, sex, birth_date, phone, nif, address) values ($1, 'L-1', 'Tès', 'Egzanp', 'F', '1960-01-01', '37000002', '123456789', 'Ri sekrè') returning id", [K])).rows[0].id;
  const V = (await db.query('insert into public.visits (establishment_id, patient_id, ticket_no, visit_date) values ($1, $2, 1, current_date) returning id', [K, P])).rows[0].id;
  await db.query("insert into public.appointments (establishment_id, patient_id, starts_at, note, status) values ($1, $2, now() + interval '3 days', 'nòt anndan', 'booked'), ($1, $2, now() + interval '4 days', null, 'cancelled'), ($1, $2, now() - interval '4 days', null, 'booked')", [K, P]);
  const rx = async (no) => (await db.query("insert into public.prescriptions (establishment_id, rx_no, visit_id, patient_id, prescriber_id, allergy_override) values ($1, $2, $3, $4, $5, 'rezon alèji') returning id", [K, no, V, P, bob])).rows[0].id;
  for (const id of [await rx('A1'), await rx('A2')]) await db.query("insert into public.prescription_lines (establishment_id, prescription_id, drug, dose, dose_unit, route, frequency) values ($1, $2, 'Parasetamòl', 500, 'mg', 'po', '3 fwa')", [K, id]);
  await db.query("update public.prescriptions set status = 'cancelled', cancel_reason = 'move moun' where establishment_id = $1 and rx_no = 'A2'", [K]);
  const make = async (w) => (await as(w, 'select patient_link_make($1, $2) r', [K, P]))[0].r, open = async (t, p) => (await as(null, 'select patient_link_open($1, $2) r', [t, p], 'anon'))[0].r;
  const status = async () => (await as('bob', 'select patient_link_status($1, $2) r', [K, P]))[0].r;
  await code(make('bob'), '42501');   // yon pwopriyetè ki pa klinisyen pa ka kreye l
  await db.query('update public.memberships set is_clinician = true where establishment_id = $1 and user_id = $2', [K, bob]);
  await code(make('alice'), '42501'); await code(as('alice', 'select patient_link_status($1, $2)', [K, P]), '42501'); await code(as('alice', 'select patient_link_close($1, $2)', [K, P]), '42501');
  await code(as(null, 'select patient_link_make($1, $2)', [K, P], 'anon'), '42501'); await code(as(null, 'select * from public.patient_links', [], 'anon'), '42501'); await code(as('bob', 'select * from public.patient_links'), '42501');
  assert.equal((await status()).state, 'none');
  const a = await make('bob'); assert.match(a.token, /^[0-9A-HJKMNP-TV-Z]{20}$/); assert.match(a.pin, /^\d{6}$/);
  assert.ok(!JSON.stringify((await db.query("select l.*, encode(token_hash, 'escape') e from public.patient_links l")).rows).includes(a.pin));
  const wrong = a.pin === '000000' ? '111111' : '000000';
  assert.deepEqual(await open('NOPE', a.pin), { status: 'closed' }); assert.deepEqual(await open(a.token, wrong), { status: 'wrong', left: 4 });
  const r = await open(a.token, a.pin); assert.equal(r.status, 'ok'); assert.equal(r.appointments.length, 1); assert.equal(r.prescriptions.length, 1); assert.equal(r.prescriptions[0].lines[0].drug, 'Parasetamòl');
  assert.doesNotMatch(JSON.stringify(r), /37000002|123456789|sekrè|1960|nòt anndan|rezon alèji|bob@|A2/);
  assert.equal((await status()).opens, 1);
  assert.equal((await open(a.token, wrong)).left, 4);   // bon kòd la te remete kontè a a zewo
  for (let i = 0; i < 3; i++) await open(a.token, wrong); assert.equal((await open(a.token, null)).status, 'blocked');
  assert.equal((await open(a.token, a.pin)).status, 'blocked'); assert.equal((await status()).state, 'blocked');
  const b = await make('bob'); assert.equal((await open(a.token, a.pin)).status, 'closed'); assert.equal((await open(b.token, b.pin)).status, 'ok');
  await db.query("update public.patient_links set expires_at = now() where establishment_id = $1", [K]); assert.equal((await open(b.token, b.pin)).status, 'closed');
  const d = await make('bob'); await as('bob', 'select patient_link_close($1, $2)', [K, P]); assert.equal((await open(d.token, d.pin)).status, 'closed');
});
