import test from 'node:test';
import assert from 'node:assert/strict';
import {
  moveInOrder,
  orderByPreferredKeys,
  pinKeyFirst,
  pinKeysAfterFirst,
  pinMatchingFirst
} from '../public/libraryOrder.js';

test('orderByPreferredKeys applies saved order and appends new items', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(
    orderByPreferredKeys(items, ['c', 'missing', 'c', 'a'], (item) => item.id),
    [{ id: 'c' }, { id: 'a' }, { id: 'b' }]
  );
});

test('moveInOrder moves a dragged key before or after the target', () => {
  assert.deepEqual(moveInOrder(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
  assert.deepEqual(moveInOrder(['a', 'b', 'c'], 'a', 'b', true), ['b', 'a', 'c']);
});

test('pinKeyFirst keeps Individual Videos at the top', () => {
  const folders = [{ key: 'channel-a' }, { key: 'individual-videos' }, { key: 'playlist-a' }];
  assert.deepEqual(
    pinKeyFirst(folders, 'individual-videos', (folder) => folder.key),
    [{ key: 'individual-videos' }, { key: 'channel-a' }, { key: 'playlist-a' }]
  );
});

test('pinKeysAfterFirst locks pinned folders below Individual Videos', () => {
  const folders = [
    { key: 'channel-a' },
    { key: 'playlist-a' },
    { key: 'individual-videos' },
    { key: 'channel-b' }
  ];

  assert.deepEqual(
    pinKeysAfterFirst(
      folders,
      'individual-videos',
      ['channel-b', 'playlist-a'],
      (folder) => folder.key
    ),
    [
      { key: 'individual-videos' },
      { key: 'channel-b' },
      { key: 'playlist-a' },
      { key: 'channel-a' }
    ]
  );
});

test('pinMatchingFirst keeps starred videos at the top in their existing order', () => {
  const videos = [
    { id: 'video-a', favorite: false },
    { id: 'video-b', favorite: true },
    { id: 'video-c', favorite: true },
    { id: 'video-d', favorite: false }
  ];

  assert.deepEqual(
    pinMatchingFirst(videos, (video) => video.favorite),
    [videos[1], videos[2], videos[0], videos[3]]
  );
});
