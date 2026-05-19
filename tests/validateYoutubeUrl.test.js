import test from 'node:test';
import assert from 'node:assert/strict';
import { validateYoutubeUrl } from '../src/utils/validateYoutubeUrl.js';

test('validateYoutubeUrl accepts common YouTube URLs', () => {
  assert.equal(validateYoutubeUrl('https://www.youtube.com/watch?v=abc123'), true);
  assert.equal(validateYoutubeUrl('https://youtu.be/abc123'), true);
  assert.equal(validateYoutubeUrl('https://music.youtube.com/watch?v=abc123'), true);
});

test('validateYoutubeUrl rejects non-YouTube and invalid URLs', () => {
  assert.equal(validateYoutubeUrl('https://example.com/watch?v=abc123'), false);
  assert.equal(validateYoutubeUrl('not a url'), false);
  assert.equal(validateYoutubeUrl('ftp://youtube.com/watch?v=abc123'), false);
});
