import test from 'node:test';
import assert from 'node:assert/strict';
import { getYoutubeVideoKey } from '../src/utils/youtubeVideoKey.js';

test('getYoutubeVideoKey normalizes common YouTube URL forms to video id', () => {
  assert.equal(getYoutubeVideoKey('https://www.youtube.com/watch?v=abc123&t=30s'), 'abc123');
  assert.equal(getYoutubeVideoKey('https://youtu.be/abc123?si=value'), 'abc123');
  assert.equal(getYoutubeVideoKey('https://www.youtube.com/shorts/abc123'), 'abc123');
  assert.equal(getYoutubeVideoKey('https://www.youtube.com/embed/abc123'), 'abc123');
});

test('getYoutubeVideoKey falls back for unknown or invalid values', () => {
  assert.equal(getYoutubeVideoKey('not a url'), 'not a url');
});
