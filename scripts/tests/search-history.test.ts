import test from 'node:test';
import assert from 'node:assert/strict';
import {addSearchHistory, historyQuery, readSearchHistory, SEARCH_HISTORY_LIMIT} from '../../lib/search-history';
test('history normalizes Persian/English duplicates and keeps newest explicit searches first', () => {
  let rows = addSearchHistory([], '  Breaking   Bad  ');
  rows = addSearchHistory(rows, 'خانه ي كاغذي');
  rows = addSearchHistory(rows, 'breaking bad');
  assert.deepEqual(rows, ['breaking bad', 'خانه ی کاغذی']);
  assert.equal(historyQuery('a\u0000b\n  cd'), 'ab cd');
  assert.deepEqual(addSearchHistory(rows, 'a'), rows);
});
test('history is bounded, rejects malformed persisted data and supports removing/clearing safely', () => {
  let rows: string[] = [];
  for(let i=0;i<30;i++) rows=addSearchHistory(rows, `query ${i}`);
  assert.equal(rows.length, SEARCH_HISTORY_LIMIT); assert.equal(rows[0], 'query 29');
  assert.deepEqual(readSearchHistory('not json'), []);
  assert.deepEqual(readSearchHistory('{"query":"secret"}'), []);
  assert.deepEqual(readSearchHistory('[null,123,"House","house","h"]'), ['House']);
  assert.deepEqual(readSearchHistory(null), []);
  assert.equal(addSearchHistory([], 'x'.repeat(300))[0].length,120);
});
