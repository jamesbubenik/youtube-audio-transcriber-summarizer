import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isCollectionVideoEntry,
  isIndividualVideoEntry
} from '../src/services/historyService.js';

test('collection video identity is scoped to its playlist or channel', () => {
  const entry = {
    videoKey: 'shared-video',
    channelKey: 'playlist-first'
  };

  assert.equal(isCollectionVideoEntry(entry, 'playlist-first', 'shared-video'), true);
  assert.equal(isCollectionVideoEntry(entry, 'playlist-second', 'shared-video'), false);
});

test('collection entries do not block separate individual-video processing', () => {
  const playlistEntry = {
    videoKey: 'shared-video',
    channelKey: 'playlist-first'
  };
  const individualEntry = {
    videoKey: 'shared-video',
    channelKey: 'individual-videos'
  };

  assert.equal(isIndividualVideoEntry(playlistEntry, 'shared-video'), false);
  assert.equal(isIndividualVideoEntry(individualEntry, 'shared-video'), true);
});
