import path from 'node:path';
import { config } from '../config.js';
import { runCommand } from './commandRunner.js';
import { logger } from '../utils/logger.js';

export function buildTitleArgs(url) {
  return ['--print', 'title', '--no-playlist', url];
}

export function buildMetadataArgs(url) {
  return ['--print', ytDlpTemplate('title'), '--print', ytDlpTemplate('channel'), '--no-playlist', url];
}

export function buildDownloadArgs(url, outputTemplate) {
  return ['-x', '--audio-format', 'mp3', '--no-playlist', '-o', outputTemplate, url];
}

export function buildOutputTemplate(baseFilename) {
  const extensionTemplate = ytDlpTemplate('ext');
  return path.join(config.folders.mp3, `${baseFilename}.${extensionTemplate}`);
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

export async function downloadMp3({ url, baseFilename }, runner = runCommand) {
  const outputTemplate = buildOutputTemplate(baseFilename);
  logger.debug('Downloading YouTube audio', { url, outputTemplate });
  await runYtDlp(buildDownloadArgs(url, outputTemplate), runner);
  return path.join(config.folders.mp3, `${baseFilename}.mp3`);
}

export async function runYtDlp(args, runner = runCommand) {
  if (process.platform === 'win32') {
    logger.debug('Running yt-dlp through Python module on Windows', { args });
    return runner('python', ['-m', 'yt_dlp', ...args], { cwd: config.projectRoot });
  }

  try {
    return await runner('yt-dlp', args, { cwd: config.projectRoot });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    if (!message.includes('not found on PATH')) {
      throw error;
    }

    logger.warn('yt-dlp executable not found; falling back to Python module', { args });
    return runner('python', ['-m', 'yt_dlp', ...args], { cwd: config.projectRoot });
  }
}
