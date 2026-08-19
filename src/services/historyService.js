import fs from 'node:fs/promises';
import path from 'node:path';
import { config, relativeToProject } from '../config.js';
import { deleteFiles } from './fileService.js';
import { getYoutubeVideoKey } from '../utils/youtubeVideoKey.js';
import { logger } from '../utils/logger.js';

const INDIVIDUAL_CHANNEL_KEY = 'individual-videos';
let historyMutationQueue = Promise.resolve();
let historyTempFileSequence = 0;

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
  return queueHistoryMutation(() => writeHistoryFile(entries));
}

async function writeHistoryFile(entries) {
  await fs.mkdir(path.dirname(config.historyFilePath), { recursive: true });
  const tempPath = `${config.historyFilePath}.tmp-${process.pid}-${Date.now()}-${historyTempFileSequence += 1}`;

  try {
    await fs.writeFile(tempPath, JSON.stringify({ entries }, null, 2), 'utf8');
    await fs.rename(tempPath, config.historyFilePath);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

function queueHistoryMutation(operation) {
  const queuedOperation = historyMutationQueue.then(operation, operation);
  historyMutationQueue = queuedOperation.then(
    () => undefined,
    () => undefined
  );
  return queuedOperation;
}

export async function findHistoryByUrl(url) {
  const videoKey = getYoutubeVideoKey(url);
  const entries = await readHistory();
  return entries.find((entry) => isIndividualVideoEntry(entry, videoKey)) || null;
}

export async function findCollectionEntryByVideoKey(channelKey, videoKey) {
  const entries = await readHistory();
  return entries.find((entry) => isCollectionVideoEntry(entry, channelKey, videoKey)) || null;
}

export function isIndividualVideoEntry(entry, videoKey) {
  return entry?.videoKey === videoKey && (
    !entry.channelKey || entry.channelKey === INDIVIDUAL_CHANNEL_KEY
  );
}

export function isCollectionVideoEntry(entry, channelKey, videoKey) {
  return entry?.channelKey === channelKey && entry.videoKey === videoKey;
}

export async function findChannelEntries(channelKey) {
  const entries = await readHistory();
  return entries.filter((entry) => entry.channelKey === channelKey);
}

export async function deleteChannelEntries(channelKey) {
  return queueHistoryMutation(async () => {
    const entries = await readHistory();
    const channelEntries = entries.filter((entry) => entry.channelKey === channelKey);

    if (channelEntries.length === 0) {
      return [];
    }

    await Promise.all(channelEntries.map(deleteHistoryEntryFiles));
    await writeHistoryFile(entries.filter((entry) => entry.channelKey !== channelKey));
    await deleteChannelFolder(channelEntries);
    logger.info('Deleted channel history', {
      channelKey,
      entries: channelEntries.length,
      channelName: channelEntries.find((entry) => entry.channelName)?.channelName || ''
    });
    return channelEntries;
  });
}

export async function saveHistoryEntry(entry) {
  return queueHistoryMutation(async () => {
    const entries = await readHistory();
    const nextEntries = [
      entry,
      ...entries.filter((existing) => existing.id !== entry.id)
    ];
    await writeHistoryFile(nextEntries);
    return entry;
  });
}

export async function updateHistoryEntry(id, patch) {
  return queueHistoryMutation(async () => {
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
    await writeHistoryFile(nextEntries);
    return entry;
  });
}

export async function getHistoryEntry(id) {
  const entries = await readHistory();
  return entries.find((entry) => entry.id === id) || null;
}

export async function deleteHistoryEntry(id) {
  return queueHistoryMutation(async () => {
    const entries = await readHistory();
    const entry = entries.find((existing) => existing.id === id);

    if (!entry) {
      return null;
    }

    await deleteHistoryEntryFiles(entry);
    await writeHistoryFile(entries.filter((existing) => existing.id !== id));
    logger.info('Deleted history entry', {
      id,
      videoTitle: entry.videoTitle,
      url: entry.url
    });
    return entry;
  });
}

export async function setHistoryEntryFavorite(id, favorite) {
  return queueHistoryMutation(async () => {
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
    await writeHistoryFile(nextEntries);
    logger.info('Updated history favorite', {
      id,
      favorite: entry.favorite,
      videoTitle: entry.videoTitle
    });
    return entry;
  });
}

export async function deleteHistoryEntryFiles(entry) {
  if (!entry?.files) {
    return;
  }

  const files = Object.values(entry.files)
    .map((file) => resolveProjectFile(file?.path))
    .filter(Boolean);
  logger.info('Deleting files for overwritten history entry', {
    id: entry.id,
    files: files.map(relativeToProject)
  });
  await deleteFiles(files);
}

async function deleteChannelFolder(entries) {
  const channelFolder = entries.find((entry) => entry.channelFolder)?.channelFolder;

  if (!channelFolder) {
    return;
  }

  if (channelFolder === 'Individual Videos') {
    return;
  }

  const resolvedFolder = path.resolve(config.folders.channels, channelFolder);
  const resolvedChannels = path.resolve(config.folders.channels);

  if (!resolvedFolder.startsWith(`${resolvedChannels}${path.sep}`)) {
    return;
  }

  await fs.rm(resolvedFolder, { recursive: true, force: true });
}

export function toPublicEntry(entry) {
  return {
    id: entry.id,
    url: entry.url,
    videoKey: entry.videoKey,
    videoTitle: entry.videoTitle,
    channelName: entry.channelName || '',
    sourceChannelName: entry.sourceChannelName || '',
    channelKey: entry.channelKey || '',
    channelUrl: entry.channelUrl || '',
    channelFolder: entry.channelFolder || '',
    collectionType: entry.collectionType || (entry.channelKey === INDIVIDUAL_CHANNEL_KEY ? 'video' : 'channel'),
    workflowStatus: entry.workflowStatus || 'COMPLETE',
    workflowError: entry.workflowError || '',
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
        url: `/api/files/${kind}/${encodeURIComponent(file.path || file.name)}`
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
