import test from 'node:test';
import assert from 'node:assert/strict';
import { parseResults } from '../research-old-iranian-youtube.mjs';

test('a missing runtime never inherits the next search result’s feature duration', () => {
  const row = (videoId, seconds) => ({ videoRenderer: {
    videoId, title: { runs: [{ text: 'فیلم' }] }, padding: 'x'.repeat(1800),
    lengthText: seconds ? { simpleText: seconds } : undefined,
  } });
  const rows = parseResults(JSON.stringify([row('short123456'), row('full1234567', '1:24:30')]));
  assert.deepEqual(rows.map(row => row.length), [null, '1:24:30']);
});
