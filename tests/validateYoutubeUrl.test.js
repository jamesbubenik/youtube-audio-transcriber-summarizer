import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyYoutubeUrl,
  isYoutubePlaylistUrl,
  validateYoutubeChannelUrl,
  validateYoutubeUrl
} from '../src/utils/validateYoutubeUrl.js';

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

test('validateYoutubeChannelUrl accepts channel URL forms', () => {
  assert.equal(validateYoutubeChannelUrl('https://www.youtube.com/@People'), true);
  assert.equal(validateYoutubeChannelUrl('https://www.youtube.com/channel/UCabc123'), true);
  assert.equal(validateYoutubeChannelUrl('https://www.youtube.com/c/People'), true);
});

test('validateYoutubeChannelUrl rejects individual video URLs', () => {
  assert.equal(validateYoutubeChannelUrl('https://www.youtube.com/watch?v=abc123'), false);
  assert.equal(validateYoutubeChannelUrl('https://youtu.be/abc123'), false);
});

test('classifyYoutubeUrl routes supported workflow URL shapes', () => {
  assert.equal(classifyYoutubeUrl('https://www.youtube.com/watch?v=abc123'), 'video');
  assert.equal(classifyYoutubeUrl('https://www.youtube.com/playlist?list=PLabc123'), 'playlist');
  assert.equal(
    classifyYoutubeUrl('https://www.youtube.com/watch?v=abc123&list=PLabc123'),
    'playlist'
  );
  assert.equal(classifyYoutubeUrl('https://www.youtube.com/@People'), 'channel');
  assert.equal(classifyYoutubeUrl('https://example.com/watch?v=abc123'), 'invalid');
});

test('isYoutubePlaylistUrl requires a YouTube URL with a non-empty list parameter', () => {
  assert.equal(isYoutubePlaylistUrl('https://youtu.be/abc123?list=PLabc123'), true);
  assert.equal(isYoutubePlaylistUrl('https://music.youtube.com/playlist?list=PLabc123'), true);
  assert.equal(isYoutubePlaylistUrl('https://www.youtube.com/playlist?list='), false);
  assert.equal(isYoutubePlaylistUrl('https://example.com/playlist?list=PLabc123'), false);
});
