import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimestamp } from '../src/utils/timestamp.js';

test('createTimestamp returns YYYYMMDDHH24MISS format', () => {
  const timestamp = createTimestamp(new Date(2026, 4, 18, 14, 31, 22));
  assert.equal(timestamp, '20260518143122');
});
