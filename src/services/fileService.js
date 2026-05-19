import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

export async function ensureOutputFolders() {
  await Promise.all([
    fs.mkdir(config.folders.mp3, { recursive: true }),
    fs.mkdir(config.folders.transcription, { recursive: true }),
    fs.mkdir(config.folders.summary, { recursive: true }),
    fs.mkdir(path.dirname(config.historyFilePath), { recursive: true }),
    fs.mkdir(path.dirname(config.summaryConfigFilePath), { recursive: true })
  ]);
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
