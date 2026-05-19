import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLogLevel, shouldLog } from '../src/utils/logger.js';

test('normalizeLogLevel defaults unknown values to ERROR', () => {
  assert.equal(normalizeLogLevel('debug'), 'DEBUG');
  assert.equal(normalizeLogLevel('INFO'), 'INFO');
  assert.equal(normalizeLogLevel('bad-value'), 'ERROR');
  assert.equal(normalizeLogLevel(undefined), 'ERROR');
});

test('shouldLog filters by configured severity', () => {
  assert.equal(shouldLog('DEBUG', 'DEBUG'), true);
  assert.equal(shouldLog('INFO', 'DEBUG'), true);
  assert.equal(shouldLog('DEBUG', 'INFO'), false);
  assert.equal(shouldLog('ERROR', 'WARN'), true);
});
