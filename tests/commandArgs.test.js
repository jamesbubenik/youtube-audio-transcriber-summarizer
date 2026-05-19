import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTitleArgs,
  buildMetadataArgs,
  buildDownloadArgs,
  buildOutputTemplate,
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

test('ytDlpTemplate escapes percent placeholders for Windows batch shims', () => {
  assert.equal(ytDlpTemplate('title'), '%%(title)s');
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
  assert.deepEqual(calls, [{ command: 'python', args: ['-m', 'yt_dlp', '--version'] }]);
});
