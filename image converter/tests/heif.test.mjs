import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkHeifImageExtents } from '../src/utils/heifBounds.mjs';

function fixture() {
  const bytes = Buffer.from(readFileSync(new URL('fixtures/two-colors.heic.b64', import.meta.url), 'utf8'), 'base64');
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
}
test('reads HEIF still-image extents and rejects oversized canvas dimensions', () => {
  assert.ok(checkHeifImageExtents(fixture()) >= 1);
  const invalid = fixture(), buffer = Buffer.from(invalid);
  const ispe = buffer.indexOf('ispe');
  assert.ok(ispe > 0);
  buffer.writeUInt32BE(8193, ispe + 8);
  assert.throws(() => checkHeifImageExtents(invalid), /8,192 px/);
});
test('rejects truncated HEIF data and missing spatial properties', () => {
  assert.throws(() => checkHeifImageExtents(fixture().slice(0, -10)), /Invalid HEIC\/HEIF box size/);
  assert.throws(() => checkHeifImageExtents(new ArrayBuffer(0)), /No HEIC\/HEIF/);
});
