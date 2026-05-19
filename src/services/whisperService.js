import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { runCommand } from './commandRunner.js';
import { logger } from '../utils/logger.js';

export function buildWhisperArgs(mp3Path, model, outputDir) {
  return [
    mp3Path,
    '--model',
    model,
    '--output_format',
    'txt',
    '--output_dir',
    outputDir,
    '--verbose',
    'False'
  ];
}

export async function transcribeMp3({ mp3Path, baseFilename }, runner = runCommand) {
  logger.debug('Starting Whisper transcription', {
    mp3Path,
    model: config.whisperModel,
    outputDir: config.folders.transcription
  });

  await runner(
    'whisper',
    buildWhisperArgs(mp3Path, config.whisperModel, config.folders.transcription),
    { cwd: config.projectRoot }
  );

  const whisperOutputPath = path.join(
    config.folders.transcription,
    `${path.basename(mp3Path, path.extname(mp3Path))}.txt`
  );
  const finalPath = path.join(config.folders.transcription, `${baseFilename}.txt`);

  if (whisperOutputPath !== finalPath) {
    logger.debug('Renaming Whisper transcription output', { from: whisperOutputPath, to: finalPath });
    await fs.rename(whisperOutputPath, finalPath);
  }

  return finalPath;
}
