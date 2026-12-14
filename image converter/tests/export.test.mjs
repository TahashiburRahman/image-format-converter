import assert from 'node:assert/strict';
import test from 'node:test';
import { safeFilename, uniqueArchiveName } from '../src/utils/outputNames.mjs';
import { validateImageDimensions } from '../src/utils/imageLimits.mjs';

test('batch exports do not overwrite an existing or previously generated name', () => {
  const names = new Set();
  const outputs = ['photo.png', 'photo (2).png', 'photo.png', 'PHOTO.PNG']
    .map(name => uniqueArchiveName(names, name));
  assert.deepEqual(outputs, ['photo.png', 'photo (2).png', 'photo (3).png', 'PHOTO (4).PNG']);
});

test('export names are flat and portable', () => {
  assert.doesNotMatch(safeFilename('../sets\\foo:bar.jpg'), /[/\\:]/);
  assert.equal(safeFilename('CON.png'), '_CON.png');
  assert.equal(safeFilename('e\u0301.png'), 'é.png');
  assert.equal(safeFilename('...'), 'image');
});

test('dimension budget rejects large, non-finite, and degenerate canvases', () => {
  assert.doesNotThrow(() => validateImageDimensions(8000, 5000, 'image'));
  for (const [w,h] of [[0, 1], [Infinity, 9], [8193, 1], [8000, 5001], [1.5, 2]]) {
    assert.throws(() => validateImageDimensions(w, h, 'image'), /40 megapixels/);
  }
});
