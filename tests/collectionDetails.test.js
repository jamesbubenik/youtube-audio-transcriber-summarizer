import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveCollectionDetails,
  resolveCollectionSourceChannelName
} from '../src/routes/processRoutes.js';

test('playlist details use playlist metadata for a distinct GUI key and backend folder', () => {
  const details = resolveCollectionDetails({
    url: 'https://www.youtube.com/watch?v=video-1&list=PLresearch',
    collectionType: 'playlist',
    videos: [{
      playlistName: 'Research Queue',
      playlistId: 'PLresearch',
      channelName: 'Source Channel',
      channelId: 'UCsource'
    }]
  });

  assert.deepEqual(details, {
    name: 'Research Queue',
    key: 'playlist-plresearch',
    folder: 'playlist-research-queue-plresearch'
  });
});

test('playlist details fall back to the list parameter when metadata is sparse', () => {
  const details = resolveCollectionDetails({
    url: 'https://www.youtube.com/playlist?list=PLfallback',
    collectionType: 'playlist',
    videos: [{}]
  });

  assert.equal(details.name, 'YouTube Playlist PLfallback');
  assert.equal(details.key, 'playlist-plfallback');
  assert.match(details.folder, /^playlist-youtube-playlist-plfallback-/);
});

test('playlist source channel uses flat-playlist metadata when available', async () => {
  let metadataCalls = 0;
  const channelName = await resolveCollectionSourceChannelName(
    {
      collectionType: 'playlist',
      video: { url: 'https://www.youtube.com/watch?v=known', channelName: 'Known Channel' },
      existingEntry: null
    },
    async () => {
      metadataCalls += 1;
      return { channelName: 'Fetched Channel' };
    }
  );

  assert.equal(channelName, 'Known Channel');
  assert.equal(metadataCalls, 0);
});

test('playlist source channel fetches per-video metadata when the flat listing omits it', async () => {
  const channelName = await resolveCollectionSourceChannelName(
    {
      collectionType: 'playlist',
      video: { url: 'https://www.youtube.com/watch?v=missing', channelName: '' },
      existingEntry: null
    },
    async (url) => {
      assert.equal(url, 'https://www.youtube.com/watch?v=missing');
      return { channelName: 'Fetched Channel' };
    }
  );

  assert.equal(channelName, 'Fetched Channel');
});
