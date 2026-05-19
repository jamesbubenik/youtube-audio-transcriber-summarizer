import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeFilename } from '../src/utils/sanitizeFilename.js';

test('sanitizeFilename creates lowercase filesystem-safe kebab case', () => {
  assert.equal(
    sanitizeFilename('How to Build: A Node.js App? <2026>'),
    'how-to-build-a-node-js-app-2026'
  );
});

test('sanitizeFilename handles empty and reserved Windows names', () => {
  assert.equal(sanitizeFilename(''), 'youtube-video');
  assert.equal(sanitizeFilename('CON'), 'con-video');
});

test('sanitizeFilename limits length', () => {
  assert.equal(sanitizeFilename('a'.repeat(100)).length, 80);
});
