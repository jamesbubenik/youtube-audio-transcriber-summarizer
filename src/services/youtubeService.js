import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { runCommand } from './commandRunner.js';
import { logger } from '../utils/logger.js';

const DEFAULT_DOWNLOAD_RETRY_DELAYS_MS = [5000, 15000];

export function buildTitleArgs(url) {
  return ['--print', 'title', '--no-playlist', url];
}

export function buildMetadataArgs(url) {
  return ['--print', ytDlpTemplate('title'), '--print', ytDlpTemplate('channel'), '--no-playlist', url];
}

export function buildChannelVideosArgs(url) {
  return [
    '--dump-json',
    '--flat-playlist',
    '--playlist-reverse',
    '--compat-options',
    'no-youtube-unavailable-videos',
    url
  ];
}

export function buildDownloadArgs(url, outputTemplate) {
  return ['-x', '--audio-format', 'mp3', '--no-playlist', '-o', outputTemplate, url];
}

export function buildOutputTemplate(baseFilename, outputDir = path.join(config.projectRoot, 'MP3')) {
  const extensionTemplate = ytDlpTemplate('ext');
  return path.join(outputDir, `${baseFilename}.${extensionTemplate}`);
}

export function ytDlpTemplate(fieldName) {
  return process.platform === 'win32' ? `%%(${fieldName})s` : `%(${fieldName})s`;
}

export async function fetchVideoTitle(url, runner = runCommand) {
  logger.debug('Fetching YouTube title', { url });
  const { stdout } = await runYtDlp(buildTitleArgs(url), runner);
  const title = stdout.trim().split(/\r?\n/).filter(Boolean).at(-1);

  if (!title) {
    throw new Error('yt-dlp did not return a video title.');
  }

  return title;
}

export async function fetchVideoMetadata(url, runner = runCommand) {
  logger.debug('Fetching YouTube metadata', { url });
  const { stdout } = await runYtDlp(buildMetadataArgs(url), runner);
  const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
  const title = lines[0];
  const channelName = lines[1] || '';

  if (!title) {
    throw new Error('yt-dlp did not return video metadata.');
  }

  return { title, channelName };
}

export async function fetchChannelVideos(url, runner = runCommand) {
  logger.debug('Fetching YouTube collection videos', { url });
  const { stdout } = await runYtDlp(buildChannelVideosArgs(url), runner);
  const discoveredVideos = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .map((item) => ({
      id: item.id || '',
      title: item.title || item.fulltitle || item.id || 'Untitled video',
      url: item.webpage_url || item.url || (item.id ? `https://www.youtube.com/watch?v=${item.id}` : ''),
      channelName: item.channel || item.uploader || '',
      channelId: item.channel_id || item.uploader_id || '',
      channelUrl: item.channel_url || '',
      playlistName: item.playlist_title || item.playlist || '',
      playlistId: item.playlist_id || '',
      playlistUrl: item.playlist_webpage_url || '',
      availability: item.availability || ''
    }))
    .filter((item) => item.url);
  const membersOnlyVideos = discoveredVideos.filter(isMembersOnlyVideo);
  const videos = discoveredVideos.filter((item) => !isMembersOnlyVideo(item));

  if (membersOnlyVideos.length > 0) {
    logger.info('Skipped members-only videos during collection discovery', {
      url,
      count: membersOnlyVideos.length,
      videos: membersOnlyVideos.map((video) => ({
        id: video.id,
        title: video.title,
        availability: video.availability
      }))
    });
  }

  if (discoveredVideos.length === 0) {
    throw new Error('yt-dlp did not return any videos for this channel or playlist.');
  }

  return videos;
}

export function isMembersOnlyVideo(video) {
  return String(video?.availability || '').toLowerCase() === 'subscriber_only';
}

export function isMembersOnlyVideoError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /members[- ]only|join this channel/i.test(message);
}

export async function downloadMp3(
  { url, baseFilename, outputDir = path.join(config.projectRoot, 'MP3') },
  runner = runCommand,
  { retryDelaysMs = DEFAULT_DOWNLOAD_RETRY_DELAYS_MS, delay = wait } = {}
) {
  const outputTemplate = buildOutputTemplate(baseFilename, outputDir);
  logger.debug('Downloading YouTube audio', { url, outputTemplate });
  const maxAttempts = retryDelaysMs.length + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await runYtDlp(buildDownloadArgs(url, outputTemplate), runner);
      return path.join(outputDir, `${baseFilename}.mp3`);
    } catch (error) {
      const canRetry = isRetryableYtDlpError(error) && attempt < maxAttempts;

      if (canRetry) {
        const delayMs = retryDelaysMs[attempt - 1];
        logger.warn('Transient yt-dlp download failure; retrying extraction', {
          url,
          attempt,
          maxAttempts,
          delayMs,
          error
        });
        await delay(delayMs);
        continue;
      }

      await deletePartialDownloadFiles(outputDir, baseFilename);

      if (isRetryableYtDlpError(error) && attempt === maxAttempts) {
        throw new Error(
          `yt-dlp download failed after ${attempt} attempts. ${error instanceof Error ? error.message : String(error)}`,
          { cause: error }
        );
      }

      throw error;
    }
  }

  throw new Error('yt-dlp download failed unexpectedly.');
}

export function isRetryableYtDlpError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return [
    /HTTP Error (?:403|408|425|429|5\d\d)/i,
    /getaddrinfo failed/i,
    /temporary failure in name resolution/i,
    /timed? out/i,
    /connection (?:reset|aborted|refused)/i,
    /remote end closed connection/i,
    /temporarily unavailable/i
  ].some((pattern) => pattern.test(message));
}

export function buildYtDlpRuntimeArgs(nodeVersion = process.versions.node) {
  const majorVersion = Number.parseInt(String(nodeVersion).split('.')[0], 10);
  return majorVersion >= 22 ? ['--js-runtimes', 'node'] : [];
}

export async function runYtDlp(args, runner = runCommand) {
  const runtimeArgs = buildYtDlpRuntimeArgs();
  const commandArgs = [...runtimeArgs, ...args];

  if (process.platform === 'win32') {
    logger.debug('Running yt-dlp through Python module on Windows', { args: commandArgs });
    return runner('python', ['-m', 'yt_dlp', ...commandArgs], { cwd: config.projectRoot });
  }

  try {
    return await runner('yt-dlp', commandArgs, { cwd: config.projectRoot });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    if (!message.includes('not found on PATH')) {
      throw error;
    }

    logger.warn('yt-dlp executable not found; falling back to Python module', { args: commandArgs });
    return runner('python', ['-m', 'yt_dlp', ...commandArgs], { cwd: config.projectRoot });
  }
}

async function deletePartialDownloadFiles(outputDir, baseFilename) {
  try {
    const entries = await fs.readdir(outputDir, { withFileTypes: true });
    await Promise.all(
      entries
        .filter((entry) => entry.isFile() && entry.name.startsWith(`${baseFilename}.`))
        .map((entry) => fs.rm(path.join(outputDir, entry.name), { force: true }))
    );
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      logger.warn('Could not clean partial yt-dlp files', { outputDir, baseFilename, error });
    }
  }
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
