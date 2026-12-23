import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMES, writeTimes, readTimes } from '../src/core/dose-times.js';

test('lè medikaman: ale-retou nan 3 lang, pi long lan antre nan 60 karaktè', () => {
  for (const lang of [0, 1, 2]) for (let m = 1; m < 16; m++) {
    const picked = TIMES.filter((_, i) => m & (1 << i));
    assert.deepEqual(readTimes(writeTimes(picked, '', lang)), picked); assert.deepEqual(readTimes(writeTimes(picked, '3 fwa pa jou', lang)), picked);
    assert.ok(writeTimes(picked, '3 fwa pa jou', lang).length <= 60);
  }
});
test('yon fraz lib pa janm koche yon kaz', () => {
  for (const x of ['pa pran l aswè', '1 fwa nan maten', '3 fwa pa jou', 'maten, si gen doulè', 'aswè, maten', 'chak 8è (si lafyèv)', '', null]) assert.deepEqual(readTimes(x), []);
});
