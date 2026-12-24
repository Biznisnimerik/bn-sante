import { fileURLToPath } from 'node:url';
// Fè yon sèl fichye HTML pou verifikasyon vizyèl (bezwen: npm install).
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const root = new URL('..', import.meta.url);
const text = (p) => readFile(new URL(p, root), 'utf8');
const uri = async (p, type) => `data:${type};base64,${(await readFile(new URL(p, root))).toString('base64')}`;
let js = (await build({ entryPoints: [fileURLToPath(new URL('preview/boot.js', root))], bundle: true, format: 'iife', write: false, minify: true, charset: 'utf8' })).outputFiles[0].text;
let css = (await text('src/design/tokens.css')) + (await text('src/design/app.css')) + (await text('src/design/v2.css'));
for (const w of [400, 500, 600, 700]) css = css.replace(`../../public/fonts/poppins-latin-${w}-normal.woff2`, await uri(`public/fonts/poppins-latin-${w}-normal.woff2`, 'font/woff2'));
const index = await text('index.html');
let body = index.slice(index.indexOf('<body>') + 6, index.indexOf('</body>'));
for (const n of [64, 192]) {
  const data = await uri(`public/icons/icon-${n}.png`, 'image/png');
  body = body.replaceAll(`public/icons/icon-${n}.png`, data);
  // nan JavaScript la, adrès yo anndan "template literals"
  js = `var BN_ICON_${n}="${data}";` + js.replaceAll(`public/icons/icon-${n}.png`, `\${BN_ICON_${n}}`);
}
// objè 3D yo: "public/art/${name}.webp" vin yon tablo done anndan paj la
const ART = {};
for (const n of ['famasi', 'klinik', 'sante', 'medikaman', 'laboratwa', 'vaksen', 'pasyan', 'o-lajan', 'o-revey', 'et-bwat-other']) ART[n] = await uri(`public/art/${n}.webp`, 'image/webp');
js = `var BN_ART=${JSON.stringify(ART)};` + js.replace(/public\/art\/\$\{(\w+)\}\.webp/g, '${BN_ART[$1]}');
const APP = {};
for (const n of ['kapital', 'school']) APP[n] = await uri(`public/apps/${n}.webp`, 'image/webp');
js = `var BN_APP=${JSON.stringify(APP)};` + js.replace(/public\/apps\/\$\{(\w+)\}\.webp/g, '${BN_APP[$1]}');
await mkdir(new URL('preview/out/', root), { recursive: true });
await writeFile(new URL('preview/out/bn-sante-apercu.html', root),
  `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>BN Santé Apèsi</title>\n<style>${css}</style>\n${body}\n<script>${js.replaceAll('</script', '<\\/script')}</script>\n`);
console.log('apèsi prè');
