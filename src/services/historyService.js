import fs from 'node:fs/promises';
import path from 'node:path';
import { config, relativeToProject } from '../config.js';
import { deleteFiles } from './fileService.js';
import { getYoutubeVideoKey } from '../utils/youtubeVideoKey.js';
import { logger } from '../utils/logger.js';

export async function readHistory() {
  try {
    const content = await fs.readFile(config.historyFilePath, 'utf8');
    const parsed = JSON.parse(content);
    return Array.isArray(parsed.entries) ? parsed.entries : [];
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

export async function writeHistory(entries) {
  await fs.mkdir(path.dirname(config.historyFilePath), { recursive: true });
  await fs.writeFile(
    config.historyFilePath,
    JSON.stringify({ entries }, null, 2),
    'utf8'
  );
}

export async function findHistoryByUrl(url) {
  const videoKey = getYoutubeVideoKey(url);
  const entries = await readHistory();
  return entries.find((entry) => entry.videoKey === videoKey) || null;
}

export async function saveHistoryEntry(entry) {
  const entries = await readHistory();
  const nextEntries = [
    entry,
    ...entries.filter((existing) => existing.videoKey !== entry.videoKey)
  ];
  await writeHistory(nextEntries);
  return entry;
}

export async function updateHistoryEntry(id, patch) {
  const entries = await readHistory();
  const entryIndex = entries.findIndex((entry) => entry.id === id);

  if (entryIndex === -1) {
    return null;
  }

  const entry = {
    ...entries[entryIndex],
    ...patch,
    updatedAt: new Date().toISOString()
  };
  const nextEntries = [...entries];
  nextEntries[entryIndex] = entry;
  await writeHistory(nextEntries);
  return entry;
}

export async function getHistoryEntry(id) {
  const entries = await readHistory();
  return entries.find((entry) => entry.id === id) || null;
}

export async function deleteHistoryEntry(id) {
  const entries = await readHistory();
  const entry = entries.find((existing) => existing.id === id);

  if (!entry) {
    return null;
  }

  await deleteHistoryEntryFiles(entry);
  await writeHistory(entries.filter((existing) => existing.id !== id));
  logger.info('Deleted history entry', {
    id,
    videoTitle: entry.videoTitle,
    url: entry.url
  });
  return entry;
}

export async function setHistoryEntryFavorite(id, favorite) {
  const entries = await readHistory();
  const entryIndex = entries.findIndex((entry) => entry.id === id);

  if (entryIndex === -1) {
    return null;
  }

  const entry = {
    ...entries[entryIndex],
    favorite: Boolean(favorite)
  };
  const nextEntries = [...entries];
  nextEntries[entryIndex] = entry;
  await writeHistory(nextEntries);
  logger.info('Updated history favorite', {
    id,
    favorite: entry.favorite,
    videoTitle: entry.videoTitle
  });
  return entry;
}

export async function deleteHistoryEntryFiles(entry) {
  if (!entry?.files) {
    return;
  }

  const files = Object.values(entry.files)
    .map((file) => resolveProjectFile(file.path))
    .filter(Boolean);
  logger.info('Deleting files for overwritten history entry', {
    id: entry.id,
    files: files.map(relativeToProject)
  });
  await deleteFiles(files);
}

export function toPublicEntry(entry) {
  return {
    id: entry.id,
    url: entry.url,
    videoKey: entry.videoKey,
    videoTitle: entry.videoTitle,
    channelName: entry.channelName || '',
    favorite: Boolean(entry.favorite),
    timestamp: entry.timestamp,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    files: mapPublicFiles(entry.files)
  };
}

export async function toPublicEntryWithContent(entry) {
  const publicEntry = toPublicEntry(entry);
  return {
    ...publicEntry,
    summary: await readFileContent(entry.files?.summary?.path),
    transcription: await readFileContent(entry.files?.transcription?.path)
  };
}

function mapPublicFiles(files = {}) {
  return Object.fromEntries(
    Object.entries(files).map(([kind, file]) => [
      kind,
      {
        name: file.name,
        url: `/api/files/${kind}/${encodeURIComponent(file.name)}`
      }
    ])
  );
}

async function readFileContent(relativePath) {
  if (!relativePath) {
    return '';
  }

  const filePath = resolveProjectFile(relativePath);
  if (!filePath) {
    return '';
  }

  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return '';
    }

    throw error;
  }
}

export function resolveProjectFile(relativePath) {
  const resolved = path.resolve(config.projectRoot, relativePath);
  const projectRoot = path.resolve(config.projectRoot);
  return resolved.startsWith(`${projectRoot}${path.sep}`) ? resolved : null;
}
