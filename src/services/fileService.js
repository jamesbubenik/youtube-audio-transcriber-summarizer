import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

export async function ensureOutputFolders() {
  await Promise.all([
    fs.mkdir(config.folders.channels, { recursive: true }),
    ensureChannelFolders(individualVideosFolderName()),
    fs.mkdir(path.dirname(config.historyFilePath), { recursive: true }),
    fs.mkdir(path.dirname(config.summaryConfigFilePath), { recursive: true }),
    fs.mkdir(path.dirname(config.outputTemplatesFilePath), { recursive: true })
  ]);
}

export function individualVideosFolderName() {
  return 'Individual Videos';
}

export async function ensureIndividualVideoFolders() {
  return ensureChannelFolders(individualVideosFolderName());
}

export async function ensureChannelFolders(channelFolderName) {
  const channelRoot = path.join(config.folders.channels, channelFolderName);
  const folders = {
    root: channelRoot,
    mp3: path.join(channelRoot, 'MP3'),
    transcription: path.join(channelRoot, 'TRANSCRIPTION'),
    summary: path.join(channelRoot, 'SUMMARY')
  };

  await Promise.all([
    fs.mkdir(folders.mp3, { recursive: true }),
    fs.mkdir(folders.transcription, { recursive: true }),
    fs.mkdir(folders.summary, { recursive: true })
  ]);

  return folders;
}

export async function writeTextFile(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

export async function deleteFiles(filePaths) {
  await Promise.all(
    filePaths.filter(Boolean).map(async (filePath) => {
      try {
        await fs.unlink(filePath);
      } catch (error) {
        if (error?.code !== 'ENOENT') {
          throw error;
        }
      }
    })
  );
}
