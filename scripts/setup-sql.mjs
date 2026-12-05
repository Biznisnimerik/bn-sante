// Rekonstwi supabase/setup.sql apati preflight + tout migrasyon yo.
import { readFile, readdir, writeFile } from 'node:fs/promises';
const root = new URL('../supabase/', import.meta.url);
const read = (f) => readFile(new URL(f, root), 'utf8');
const files = (await readdir(new URL('migrations/', root))).filter((f) => f.endsWith('.sql')).sort();
let out = `-- BN Santé: enstalasyon AK mizajou. Ou ka kouri fichye sa a plizyè fwa.
-- Toujou kouri fichye sa a nèt (pa yon migrasyon pou kont li). Si gen yon erè, anyen pa anrejistre
-- (sof nouvo valè enum yo, ki pa chanje okenn done).

-- ===== enums.sql =====
${await read('enums.sql')}
commit;

begin;

-- ===== preflight.sql =====
${await read('preflight.sql')}`;
for (const f of files) out += `\n-- ===== migrations/${f} =====\n${await read(`migrations/${f}`)}`;
out += `
commit;

notify pgrst, 'reload schema';
select 'BN Santé pare' as rezilta,
  (select count(*) from public.cities) as komin_ak_zon,
  (select count(*) from public.plans) as plan,
  (select count(*) from public.establishments) as famasi;
`;
await writeFile(new URL('setup.sql', root), out);
console.log(`setup.sql: ${files.length} migrasyon`);
