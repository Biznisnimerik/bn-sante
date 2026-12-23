import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { code128, modules } from '../src/core/code128.js';
import { labelOf } from '../src/modules/labels.js';

test('kòd ba: yon vrè lektè (ZXing) li menm tèks la', () => {
  vm.runInThisContext(readFileSync(new URL('../public/vendor/zxing-library-0.21.3.js', import.meta.url), 'utf8'));
  const Z = globalThis.ZXing;
  for (const text of ['PARA1', '7401234567890', '12345678', 'BN-a.b_9', '123']) {
    const widths = code128(text), row = Array(20).fill(255);
    widths.forEach((w, i) => { for (let k = 0; k < w * 2; k++) row.push(i % 2 ? 255 : 0); });
    row.push(...Array(20).fill(255));
    const h = 40, data = new Uint8ClampedArray(row.length * h);
    for (let y = 0; y < h; y++) data.set(row, y * row.length);
    const bmp = new Z.BinaryBitmap(new Z.GlobalHistogramBinarizer(new Z.RGBLuminanceSource(data, row.length, h)));
    assert.equal(new Z.Code128Reader().decode(bmp).getText(), text);
  }
  assert.equal(code128('é'), null); assert.equal(code128(''), null);
});
test('etikèt: kantite limite, kòd ki twò long pa enprime', () => {
  const p = (barcode) => ({ units: [{ level: 'base', barcode }], lots: [] });
  assert.equal(labelOf(p('A'), { copies: '999' }).copies, 100); assert.equal(labelOf(p('A'), { copies: 'x' }).copies, 1);
  assert.equal(labelOf(p('A'.repeat(30))).tooLong, true); assert.equal(labelOf(p('A'.repeat(30))).bars, null);
  assert.equal(labelOf(p(null)).bars, null); assert.ok(modules(code128('7401234567890')) < 130);
});
