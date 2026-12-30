import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuadTspl,
  createStickerSheets,
  formatStickerSerial,
} from '../src/modules/repair/qr-sticker.util';

test('chunks sticker count into sheets of four unique sequential codes', () => {
  const sheets = createStickerSheets(1n, 2, 'REP', 10);

  assert.deepEqual(sheets, [
    ['REP-0000000001', 'REP-0000000002', 'REP-0000000003', 'REP-0000000004'],
    ['REP-0000000005', 'REP-0000000006', 'REP-0000000007', 'REP-0000000008'],
  ]);
});

test('formats serial with prefix and padding', () => {
  assert.equal(formatStickerSerial('REP', 42n, 10), 'REP-0000000042');
});

test('supports a custom number of QR codes per physical sticker', () => {
  const sheets = createStickerSheets(9n, 3, 'REP', 10, 6);
  assert.equal(sheets.length, 3);
  assert.equal(sheets[0].length, 6);
  assert.equal(sheets[2][5], 'REP-0000000026');
});

test('builds 41x32mm TSPL with four QR blocks and print command', () => {
  const tspl = buildQuadTspl([
    'REP-0000000001',
    'REP-0000000002',
    'REP-0000000003',
    'REP-0000000004',
  ], { widthMm: 41, heightMm: 32 });

  assert.match(tspl, /SIZE 41 mm,32 mm/);
  assert.match(tspl, /GAP 2 mm,0 mm/);
  assert.equal((tspl.match(/QRCODE /g) ?? []).length, 4);
  assert.equal((tspl.match(/SAGARA MOBILE/g) ?? []).length, 4);
  assert.match(tspl, /PRINT 1,1/);
});
