// Li fichye CSV ak Excel (.xlsx) san okenn bibliyotèk. Retounen yon tablo liy, chak selil se yon tèks.
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_UNZIPPED = 12 * 1024 * 1024; // pwoteksyon kont yon fichye ki gonfle lè l dekonprese
export class SheetError extends Error { constructor(key) { super(key); this.key = key; } }

export function parseCsv(text) {
  const clean = text.replace(/^﻿/, '');
  const head = clean.split(/\r?\n/, 1)[0];
  // Excel an fransè itilize ";": nou chwazi separatè ki parèt plis nan premye liy lan
  const delimiter = [';', ',', '\t'].map((d) => [d, head.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw new SheetError('import.badFile');
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_UNZIPPED) { await reader.cancel(); throw new SheetError('import.tooBig'); }
    parts.push(value);
  }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}
function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new SheetError('import.badFile');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new SheetError('import.badFile');
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    entries.set(name, async () => {
      const data = bytes.subarray(start, start + size);
      if (method === 0) return new TextDecoder().decode(data);
      if (method === 8) return inflate(data);
      throw new SheetError('import.badFile');
    });
    at += 46 + nameLength + extra + comment;
  }
  return entries;
}
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (m, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? m;
  const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : m;
});
const attr = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const texts = (xml) => decode([...xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => m[1]).join(''));
const columnIndex = (ref) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export async function readXlsx(bytes) {
  const zip = zipEntries(bytes);
  const read = async (name) => (zip.has(name) ? zip.get(name)() : null);
  const book = await read('xl/workbook.xml');
  if (!book) throw new SheetError('import.badFile');
  if (/date1904="(1|true)"/.test(book)) throw new SheetError('import.badFile');
  // premye fèy la, selon lòd klasè a
  const rid = /<(?:\w+:)?sheet\s[^>]*?r:id="([^"]+)"/.exec(book)?.[1];
  const rels = (await read('xl/_rels/workbook.xml.rels')) || '';
  const rel = [...rels.matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((tag) => attr(tag, 'Id') === rid);
  const target = rel ? attr(rel, 'Target').replace(/^\//, '') : 'worksheets/sheet1.xml';
  const sheet = await read(target.startsWith('xl/') ? target : `xl/${target}`);
  if (!sheet) throw new SheetError('import.badFile');
  const shared = [...((await read('xl/sharedStrings.xml')) || '').matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texts(m[1]));
  const rows = [];
  for (const [, body] of sheet.matchAll(/<(?:\w+:)?row\b[^>]*?(?<!\/)>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const row = [];
    for (const m of body.matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const [, attributes, inner = ''] = m;
      const ref = attr(attributes, 'r');
      const type = attr(attributes, 't');
      const value = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1] ?? '';
      let text;
      if (type === 's') text = shared[Number(value)] ?? '';
      else if (type === 'inlineStr') text = texts(inner);
      else if (type === 'str' || type === 'e' || type === 'b') text = decode(value);
      else {
        // Excel ka ekri yon gwo nimewo tankou 7.501E+12
        const n = Number(value);
        text = value && /e/i.test(value) && Number.isSafeInteger(n) ? String(n) : value;
      }
      const index = ref ? columnIndex(ref) : row.length;
      if (index > 200) continue;
      while (row.length < index) row.push('');
      row[index] = text;
    }
    rows.push(row);
    if (rows.length > 2000) throw new SheetError('import.tooBig');
  }
  return rows;
}

export async function readSheet(file) {
  if (file.size > MAX_BYTES) throw new SheetError('import.tooBig');
  if (/\.xlsx$/i.test(file.name)) return readXlsx(new Uint8Array(await file.arrayBuffer()));
  if (/\.(csv|txt|tsv)$/i.test(file.name)) {
    const bytes = await file.arrayBuffer();
    try { return parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch (err) {
      if (err instanceof SheetError) throw err;
      return parseCsv(new TextDecoder('windows-1252').decode(bytes)); // ansyen CSV Excel sou Windows
    }
  }
  throw new SheetError('import.badType');
}
