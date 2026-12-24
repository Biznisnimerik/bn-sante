// Prepare dosye dist/ pou deplwaman (esbuild nan devDependencies).
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const item of ['index.html', 'manifest.webmanifest', 'robots.txt', 'public', 'src', '.well-known']) await cp(join(root, item), join(dist, item), { recursive: true });
const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true }))
  .map((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])))).flat();
// tout kòd app la nan yon sèl fichye konprese: yon rezo dousman pa tann 97 ti fichye youn dèyè lòt
for (const f of await walk(join(dist, 'src'))) if (f.endsWith('.js')) await rm(f);
await build({ entryPoints: [join(root, 'src/boot.js')], outfile: join(dist, 'src/boot.js'), bundle: true, minify: true, format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'none', logLevel: 'warning' });
const files = (await walk(dist)).sort();
const hash = createHash('sha256');
const template = await readFile(join(root, 'sw.template.js'), 'utf8');
hash.update(template);
for (const f of files) hash.update(relative(dist, f)).update(await readFile(f));
const list = ['./', ...files.map((f) => './' + relative(dist, f).split(sep).join('/')).filter((f) => !f.endsWith('.txt') && !f.startsWith('./public/vendor/ocr/'))]   // OCR (8 MB) telechaje sèlman lè yo itilize l; sw.js mete l nan yon cache apa;
const version = hash.digest('hex').slice(0, 12);
await writeFile(join(dist, 'sw.js'), template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(list)));
console.log(`dist/ prè: ${list.length} fichye, vèsyon ${version}`);
