import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTitleArgs,
  buildChannelVideosArgs,
  buildMetadataArgs,
  buildDownloadArgs,
  buildOutputTemplate,
  buildYtDlpRuntimeArgs,
  downloadMp3,
  fetchChannelVideos,
  isMembersOnlyVideo,
  isMembersOnlyVideoError,
  isRetryableYtDlpError,
  runYtDlp,
  ytDlpTemplate
} from '../src/services/youtubeService.js';
import { buildWhisperArgs } from '../src/services/whisperService.js';

test('yt-dlp title args are shell-free argument arrays', () => {
  assert.deepEqual(buildTitleArgs('https://youtu.be/abc123'), [
    '--print',
    'title',
    '--no-playlist',
    'https://youtu.be/abc123'
  ]);
});

test('yt-dlp metadata args print title and channel', () => {
  assert.deepEqual(buildMetadataArgs('https://youtu.be/abc123'), [
    '--print',
    '%%(title)s',
    '--print',
    '%%(channel)s',
    '--no-playlist',
    'https://youtu.be/abc123'
  ]);
});

test('yt-dlp channel args enumerate channel videos oldest to newest', () => {
  assert.deepEqual(buildChannelVideosArgs('https://www.youtube.com/@People'), [
    '--dump-json',
    '--flat-playlist',
    '--playlist-reverse',
    '--compat-options',
    'no-youtube-unavailable-videos',
    'https://www.youtube.com/@People'
  ]);
});

test('yt-dlp collection discovery retains playlist and source-channel metadata', async () => {
  const runner = async () => ({
    stdout: `${JSON.stringify({
      id: 'video-1',
      title: 'First video',
      url: 'https://www.youtube.com/watch?v=video-1',
      channel: 'Source Channel',
      channel_id: 'UCsource',
      playlist_title: 'Research Queue',
      playlist_id: 'PLresearch',
      playlist_webpage_url: 'https://www.youtube.com/playlist?list=PLresearch'
    })}\n`,
    stderr: ''
  });

  const videos = await fetchChannelVideos(
    'https://www.youtube.com/playlist?list=PLresearch',
    runner
  );

  assert.deepEqual(videos, [{
    id: 'video-1',
    title: 'First video',
    url: 'https://www.youtube.com/watch?v=video-1',
    channelName: 'Source Channel',
    channelId: 'UCsource',
    channelUrl: '',
    playlistName: 'Research Queue',
    playlistId: 'PLresearch',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLresearch',
    availability: ''
  }]);
});

test('collection discovery excludes subscriber-only videos', async () => {
  const runner = async () => ({
    stdout: [
      JSON.stringify({
        id: 'members-video',
        title: 'Members update',
        availability: 'subscriber_only'
      }),
      JSON.stringify({
        id: 'public-video',
        title: 'Public update',
        availability: 'public'
      })
    ].join('\n'),
    stderr: ''
  });

  const videos = await fetchChannelVideos(
    'https://www.youtube.com/@People/videos',
    runner
  );

  assert.deepEqual(videos.map((video) => video.id), ['public-video']);
  assert.equal(isMembersOnlyVideo({ availability: 'subscriber_only' }), true);
  assert.equal(isMembersOnlyVideo({ availability: 'needs_auth' }), false);
});

test('members-only download errors are distinguishable from bot checks', () => {
  assert.equal(
    isMembersOnlyVideoError(new Error('Join this channel to get access to members-only content')),
    true
  );
  assert.equal(
    isMembersOnlyVideoError(new Error('Sign in to confirm you are not a bot')),
    false
  );
});

test('ytDlpTemplate escapes percent placeholders for Windows batch shims', () => {
  assert.equal(ytDlpTemplate('title'), '%%(title)s');
});

test('yt-dlp enables the installed Node runtime when its version is supported', () => {
  assert.deepEqual(buildYtDlpRuntimeArgs('22.19.0'), ['--js-runtimes', 'node']);
  assert.deepEqual(buildYtDlpRuntimeArgs('20.18.0'), []);
});

test('yt-dlp download args include mp3 extraction output template', () => {
  assert.deepEqual(buildDownloadArgs('https://youtu.be/abc123', 'MP3/video.%(ext)s'), [
    '-x',
    '--audio-format',
    'mp3',
    '--no-playlist',
    '-o',
    'MP3/video.%(ext)s',
    'https://youtu.be/abc123'
  ]);
});

test('buildOutputTemplate escapes yt-dlp extension placeholder for Windows batch shims', () => {
  assert.match(buildOutputTemplate('video'), /video\.%%\(ext\)s$/);
});

test('whisper args include model, text output, and output directory', () => {
  assert.deepEqual(buildWhisperArgs('MP3/video.mp3', 'base', 'TRANSCRIPTION'), [
    'MP3/video.mp3',
    '--model',
    'base',
    '--output_format',
    'txt',
    '--output_dir',
    'TRANSCRIPTION',
    '--verbose',
    'False'
  ]);
});

test('runYtDlp uses python module on Windows', async () => {
  const calls = [];
  const runner = async (command, args) => {
    calls.push({ command, args });
    return { stdout: 'ok', stderr: '' };
  };

  const result = await runYtDlp(['--version'], runner);

  assert.equal(result.stdout, 'ok');
  assert.deepEqual(calls, [{
    command: 'python',
    args: ['-m', 'yt_dlp', '--js-runtimes', 'node', '--version']
  }]);
});

test('downloadMp3 retries a transient 403 by rerunning the complete extraction', async () => {
  let attempts = 0;
  const delays = [];
  const runner = async () => {
    attempts += 1;
    if (attempts < 3) {
      throw new Error('python failed: ERROR: unable to download video data: HTTP Error 403: Forbidden');
    }
    return { stdout: '', stderr: '' };
  };

  const mp3Path = await downloadMp3(
    {
      url: 'https://www.youtube.com/watch?v=retry-me',
      baseFilename: 'retry-me',
      outputDir: 'MP3'
    },
    runner,
    {
      retryDelaysMs: [5, 15],
      delay: async (ms) => delays.push(ms)
    }
  );

  assert.equal(attempts, 3);
  assert.deepEqual(delays, [5, 15]);
  assert.match(mp3Path, /MP3[\\/]retry-me\.mp3$/);
});

test('downloadMp3 does not retry a permanent unavailable-video error', async () => {
  let attempts = 0;
  const runner = async () => {
    attempts += 1;
    throw new Error('python failed: ERROR: [youtube] private: Private video');
  };

  await assert.rejects(
    downloadMp3(
      {
        url: 'https://www.youtube.com/watch?v=private',
        baseFilename: 'private',
        outputDir: 'MP3'
      },
      runner,
      { retryDelaysMs: [], delay: async () => {} }
    ),
    /Private video/
  );
  assert.equal(attempts, 1);
});

test('isRetryableYtDlpError distinguishes transient transport failures', () => {
  assert.equal(isRetryableYtDlpError(new Error('HTTP Error 403: Forbidden')), true);
  assert.equal(isRetryableYtDlpError(new Error('getaddrinfo failed')), true);
  assert.equal(isRetryableYtDlpError(new Error('Private video')), false);
});
