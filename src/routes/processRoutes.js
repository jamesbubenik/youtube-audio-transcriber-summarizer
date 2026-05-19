import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { relativeToProject } from '../config.js';
import { createTimestamp } from '../utils/timestamp.js';
import { sanitizeFilename } from '../utils/sanitizeFilename.js';
import { validateYoutubeUrl } from '../utils/validateYoutubeUrl.js';
import { getYoutubeVideoKey } from '../utils/youtubeVideoKey.js';
import { fetchVideoMetadata, downloadMp3 } from '../services/youtubeService.js';
import { transcribeMp3 } from '../services/whisperService.js';
import { summarizeTranscript } from '../services/summaryService.js';
import {
  cloneDefaultConfig,
  getSummaryConfig,
  resetSummaryConfig,
  saveSummaryConfig
} from '../services/summaryConfigService.js';
import {
  loadLmStudioModel,
  unloadLmStudioModel
} from '../services/llmService.js';
import {
  deleteHistoryEntry,
  deleteHistoryEntryFiles,
  findHistoryByUrl,
  getHistoryEntry,
  readHistory,
  resolveProjectFile,
  saveHistoryEntry,
  setHistoryEntryFavorite,
  toPublicEntry,
  toPublicEntryWithContent,
  updateHistoryEntry
} from '../services/historyService.js';
import { logger } from '../utils/logger.js';

export const processRouter = express.Router();
const jobs = new Map();

processRouter.post('/process', async (req, res) => {
  const { url, overwrite = false } = req.body || {};

  if (!validateYoutubeUrl(url)) {
    logger.warn('Rejected invalid YouTube URL', { url });
    return res.status(400).json({
      success: false,
      error: 'Enter a valid YouTube URL.'
    });
  }

  try {
    const existingEntry = await findHistoryByUrl(url);
    if (existingEntry && !overwrite) {
      logger.info('Duplicate YouTube URL detected', {
        url,
        existingId: existingEntry.id
      });
      return res.status(409).json({
        success: false,
        duplicate: true,
        error: 'This YouTube URL has already been processed.',
        existing: await toPublicEntryWithContent(existingEntry)
      });
    }

    const jobId = createTimestamp();
    const job = {
      id: jobId,
      stage: 'metadata',
      status: 'running',
      url,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      result: null,
      error: null
    };
    jobs.set(jobId, job);

    runProcessJob({ jobId, url, overwrite, existingEntry }).catch((error) => {
      logger.error('Unhandled processing job failure', { jobId, url, error });
      updateJob(jobId, {
        status: 'error',
        stage: 'error',
        error: readableWorkflowError(error)
      });
    });

    return res.status(202).json({
      success: true,
      jobId,
      stage: job.stage,
      status: job.status
    });
  } catch (error) {
    logger.error('Processing start failed', { url, error });
    return res.status(500).json({
      success: false,
      error: readableWorkflowError(error)
    });
  }
});

processRouter.get('/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: 'Job not found.'
    });
  }

  return res.json({
    success: true,
    job
  });
});

processRouter.get('/config', async (_req, res) => {
  try {
    res.json({
      success: true,
      config: await getSummaryConfig(),
      defaults: cloneDefaultConfig()
    });
  } catch (error) {
    logger.error('Failed to read summary configuration', { error });
    res.status(500).json({
      success: false,
      error: 'Could not read summarization configuration.'
    });
  }
});

processRouter.put('/config', async (req, res) => {
  try {
    const previousConfig = await getSummaryConfig();
    const savedConfig = await saveSummaryConfig(req.body || {});
    const unload = await maybeUnloadPreviousModel(previousConfig, savedConfig);
    const load = await maybeLoadNewModel(previousConfig, savedConfig, unload);

    res.json({
      success: true,
      config: savedConfig,
      unload,
      load
    });
  } catch (error) {
    logger.warn('Rejected summary configuration update', { error });
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Invalid summarization configuration.'
    });
  }
});

async function maybeUnloadPreviousModel(previousConfig, savedConfig) {
  const previousModel = previousConfig?.llmModel;
  const nextModel = savedConfig?.llmModel;

  if (!previousModel || !nextModel || previousModel === nextModel) {
    return {
      attempted: false
    };
  }

  try {
    const result = await unloadLmStudioModel({
      baseUrl: previousConfig.llmBaseUrl,
      apiKey: previousConfig.llmApiKey,
      model: previousModel
    });

    if (result.success) {
      logger.info('Unloaded previous LM Studio model', {
        previousModel,
        nextModel
      });
    } else {
      logger.warn('LM Studio previous model unload failed', {
        previousModel,
        nextModel,
        error: result.error
      });
    }

    return result;
  } catch (error) {
    logger.warn('LM Studio previous model unload failed', {
      previousModel,
      nextModel,
      error
    });

    return {
      attempted: true,
      success: false,
      model: previousModel,
      error: error instanceof Error ? error.message : 'Could not unload previous LM Studio model.'
    };
  }
}

async function maybeLoadNewModel(previousConfig, savedConfig, unload) {
  const previousModel = previousConfig?.llmModel;
  const nextModel = savedConfig?.llmModel;

  if (!nextModel || previousModel === nextModel) {
    return {
      attempted: false
    };
  }

  if (unload?.attempted && !unload.success) {
    return {
      attempted: false,
      skipped: true,
      error: 'Skipped loading the new model because the previous model could not be unloaded.'
    };
  }

  try {
    const result = await loadLmStudioModel({
      baseUrl: savedConfig.llmBaseUrl,
      apiKey: savedConfig.llmApiKey,
      model: nextModel
    });

    if (result.success) {
      logger.info('Loaded new LM Studio model', {
        previousModel,
        nextModel
      });
    } else {
      logger.warn('LM Studio new model load failed', {
        previousModel,
        nextModel,
        error: result.error
      });
    }

    return result;
  } catch (error) {
    logger.warn('LM Studio new model load failed', {
      previousModel,
      nextModel,
      error
    });

    return {
      attempted: true,
      success: false,
      model: nextModel,
      error: error instanceof Error ? error.message : 'Could not load new LM Studio model.'
    };
  }
}

processRouter.post('/config/reset', async (_req, res) => {
  try {
    res.json({
      success: true,
      config: await resetSummaryConfig()
    });
  } catch (error) {
    logger.error('Failed to reset summary configuration', { error });
    res.status(500).json({
      success: false,
      error: 'Could not reset summarization configuration.'
    });
  }
});

processRouter.post('/config/models', async (req, res) => {
  try {
    const baseUrl = String(req.body?.llmBaseUrl || '').trim().replace(/\/+$/, '');
    const apiKey = String(req.body?.llmApiKey || '').trim();

    if (!baseUrl) {
      return res.status(400).json({
        success: false,
        error: 'LLM base URL is required.'
      });
    }

    const headers = {};
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const response = await fetch(`${baseUrl}/models`, { headers });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        error: data?.error?.message || `Could not load models from ${baseUrl}.`
      });
    }

    const models = Array.isArray(data?.data)
      ? data.data.map((model) => model.id).filter(Boolean).sort()
      : [];

    return res.json({
      success: true,
      models
    });
  } catch (error) {
    logger.error('Loading LLM models failed', { error });
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Could not load LLM models.'
    });
  }
});

async function runProcessJob({ jobId, url, overwrite, existingEntry }) {
  const requestStartedAt = Date.now();

  try {
    if (existingEntry && overwrite) {
      await deleteHistoryEntryFiles(existingEntry);
    }

    const timestamp = jobId;
    logger.info('Processing started', { timestamp, url });

    updateJob(jobId, { stage: 'metadata' });
    const { title: videoTitle, channelName } = await fetchVideoMetadata(url);
    logger.info('Fetched video metadata', { timestamp, videoTitle, channelName });

    const safeTitle = sanitizeFilename(videoTitle);
    const baseFilename = `${timestamp}-${safeTitle}`;

    updateJob(jobId, { stage: 'download' });
    const mp3Path = await downloadMp3({ url, baseFilename });
    logger.info('Downloaded MP3', { timestamp, mp3Path: relativeToProject(mp3Path) });

    updateJob(jobId, { stage: 'transcribe' });
    const transcriptionPath = await transcribeMp3({ mp3Path, baseFilename });
    logger.info('Created transcription', {
      timestamp,
      transcriptionPath: relativeToProject(transcriptionPath)
    });

    const transcript = await fs.readFile(transcriptionPath, 'utf8');
    updateJob(jobId, { stage: 'summarize' });
    const { summary, summaryPath } = await summarizeTranscript({ transcript, baseFilename });
    logger.info('Created summary', {
      timestamp,
      summaryPath: relativeToProject(summaryPath),
      durationMs: Date.now() - requestStartedAt
    });

    const entry = await saveHistoryEntry({
      id: timestamp,
      url,
      videoKey: getYoutubeVideoKey(url),
      videoTitle,
      channelName,
      favorite: Boolean(existingEntry?.favorite),
      timestamp,
      createdAt: existingEntry?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      files: {
        mp3: fileRecord(mp3Path),
        transcription: fileRecord(transcriptionPath),
        summary: fileRecord(summaryPath)
      }
    });

    updateJob(jobId, {
      status: 'complete',
      stage: 'complete',
      result: await toPublicEntryWithContent(entry)
    });
  } catch (error) {
    logger.error('Processing failed', {
      jobId,
      url,
      durationMs: Date.now() - requestStartedAt,
      error
    });
    updateJob(jobId, {
      status: 'error',
      stage: 'error',
      error: readableWorkflowError(error)
    });
  }
}

function updateJob(jobId, patch) {
  const job = jobs.get(jobId);
  if (!job) {
    return;
  }

  jobs.set(jobId, {
    ...job,
    ...patch,
    updatedAt: new Date().toISOString()
  });
}

processRouter.get('/history', async (_req, res) => {
  const entries = await readHistory();
  res.json({
    success: true,
    entries: entries.map(toPublicEntry)
  });
});

processRouter.get('/history/:id', async (req, res) => {
  const entry = await getHistoryEntry(req.params.id);

  if (!entry) {
    return res.status(404).json({
      success: false,
      error: 'History entry not found.'
    });
  }

  return res.json({
    success: true,
    entry: await toPublicEntryWithContent(entry)
  });
});

processRouter.post('/history/:id/refresh-summary', async (req, res) => {
  return startRefreshJob(req, res, 'summary');
});

processRouter.post('/history/:id/refresh-transcription', async (req, res) => {
  return startRefreshJob(req, res, 'transcription');
});

processRouter.patch('/history/:id/transcription', async (req, res) => {
  try {
    const entry = await getHistoryEntry(req.params.id);

    if (!entry) {
      return res.status(404).json({
        success: false,
        error: 'History entry not found.'
      });
    }

    const transcription = req.body?.transcription;
    if (typeof transcription !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Transcription must be provided as text.'
      });
    }

    const transcriptionPath = requireProjectFile(entry.files?.transcription?.path, 'transcription file');
    await fs.writeFile(transcriptionPath, transcription, 'utf8');
    const updatedEntry = await updateHistoryEntry(entry.id, {
      files: {
        ...entry.files,
        transcription: fileRecord(transcriptionPath)
      }
    });
    logger.info('Saved edited transcription', {
      historyId: entry.id,
      transcriptionPath: relativeToProject(transcriptionPath),
      transcriptionCharacters: transcription.length
    });

    return res.json({
      success: true,
      entry: await toPublicEntryWithContent(updatedEntry)
    });
  } catch (error) {
    logger.error('Saving transcription failed', {
      historyId: req.params.id,
      error
    });
    return res.status(500).json({
      success: false,
      error: readableWorkflowError(error)
    });
  }
});

processRouter.delete('/history/:id', async (req, res) => {
  const entry = await deleteHistoryEntry(req.params.id);

  if (!entry) {
    return res.status(404).json({
      success: false,
      error: 'History entry not found.'
    });
  }

  return res.json({
    success: true,
    deleted: toPublicEntry(entry)
  });
});

async function startRefreshJob(req, res, mode) {
  try {
    const entry = await getHistoryEntry(req.params.id);

    if (!entry) {
      return res.status(404).json({
        success: false,
        error: 'History entry not found.'
      });
    }

    const jobId = createTimestamp();
    const job = {
      id: jobId,
      stage: mode === 'summary' ? 'summarize' : 'transcribe',
      status: 'running',
      url: entry.url,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      result: null,
      error: null
    };
    jobs.set(jobId, job);

    runRefreshJob({ jobId, entry, mode }).catch((error) => {
      logger.error('Unhandled refresh job failure', {
        jobId,
        historyId: entry.id,
        mode,
        error
      });
      updateJob(jobId, {
        status: 'error',
        stage: 'error',
        error: readableWorkflowError(error)
      });
    });

    return res.status(202).json({
      success: true,
      jobId,
      stage: job.stage,
      status: job.status
    });
  } catch (error) {
    logger.error('Refresh start failed', {
      historyId: req.params.id,
      mode,
      error
    });
    return res.status(500).json({
      success: false,
      error: readableWorkflowError(error)
    });
  }
}

async function runRefreshJob({ jobId, entry, mode }) {
  const requestStartedAt = Date.now();

  try {
    logger.info('Refresh started', {
      jobId,
      historyId: entry.id,
      mode,
      videoTitle: entry.videoTitle
    });

    const mp3Path = requireProjectFile(entry.files?.mp3?.path, 'MP3 file');
    let transcriptionPath = requireProjectFile(entry.files?.transcription?.path, 'transcription file');
    const baseFilename = path.basename(transcriptionPath, path.extname(transcriptionPath));

    if (mode === 'transcription') {
      updateJob(jobId, { stage: 'transcribe' });
      await fs.rm(transcriptionPath, { force: true });
      transcriptionPath = await transcribeMp3({ mp3Path, baseFilename });
      logger.info('Refreshed transcription', {
        jobId,
        historyId: entry.id,
        transcriptionPath: relativeToProject(transcriptionPath)
      });
    }

    updateJob(jobId, { stage: 'summarize' });
    const transcript = await fs.readFile(transcriptionPath, 'utf8');
    const { summary, summaryPath } = await summarizeTranscript({ transcript, baseFilename });
    logger.info('Refreshed summary', {
      jobId,
      historyId: entry.id,
      summaryPath: relativeToProject(summaryPath),
      durationMs: Date.now() - requestStartedAt
    });

    const updatedEntry = await updateHistoryEntry(entry.id, {
      files: {
        ...entry.files,
        transcription: fileRecord(transcriptionPath),
        summary: fileRecord(summaryPath)
      }
    });

    updateJob(jobId, {
      status: 'complete',
      stage: 'complete',
      result: await toPublicEntryWithContent(updatedEntry)
    });
  } catch (error) {
    logger.error('Refresh failed', {
      jobId,
      historyId: entry.id,
      mode,
      durationMs: Date.now() - requestStartedAt,
      error
    });
    updateJob(jobId, {
      status: 'error',
      stage: 'error',
      error: readableWorkflowError(error)
    });
  }
}

function requireProjectFile(relativePath, label) {
  const filePath = resolveProjectFile(relativePath);

  if (!filePath) {
    throw new Error(`The ${label} path is invalid.`);
  }

  return filePath;
}

processRouter.patch('/history/:id/favorite', async (req, res) => {
  const entry = await setHistoryEntryFavorite(req.params.id, req.body?.favorite);

  if (!entry) {
    return res.status(404).json({
      success: false,
      error: 'History entry not found.'
    });
  }

  return res.json({
    success: true,
    entry: toPublicEntry(entry)
  });
});

processRouter.get('/files/:kind/:filename', async (req, res) => {
  const folder = {
    mp3: config.folders.mp3,
    transcription: config.folders.transcription,
    summary: config.folders.summary
  }[req.params.kind];

  if (!folder) {
    return res.status(404).send('Unknown file type.');
  }

  const filename = path.basename(req.params.filename);
  const filePath = path.join(folder, filename);
  const resolvedFolder = path.resolve(folder);
  const resolvedFile = path.resolve(filePath);

  if (!resolvedFile.startsWith(`${resolvedFolder}${path.sep}`)) {
    return res.status(400).send('Invalid file path.');
  }

  return res.sendFile(resolvedFile);
});

function fileRecord(filePath) {
  return {
    name: path.basename(filePath),
    path: relativeToProject(filePath)
  };
}

export function readableWorkflowError(error) {
  const message = error instanceof Error ? error.message : String(error);

  if (message.includes('yt-dlp')) {
    return message.includes('not found on PATH')
      ? 'yt-dlp was not found on PATH. Install yt-dlp, then restart the app from a new terminal.'
      : 'yt-dlp failed. Verify it is installed, available on PATH, and can access the video.';
  }

  if (message.includes('whisper')) {
    return message.includes('denied permission')
      ? 'Whisper CLI could not be launched from this server process. Restart the app from a normal PowerShell window with npm start.'
      : 'Whisper CLI failed. Verify Whisper is installed and available on PATH.';
  }

  if (message.includes('denied permission') || message.includes('EPERM') || message.includes('EACCES')) {
    return 'A local command could not be launched because the operating system denied permission. Restart the app from a normal PowerShell window with npm start.';
  }

  if (message.includes('LM Studio') || message.includes('fetch failed') || message.includes('ECONNREFUSED')) {
    return 'LM Studio summarization failed. Verify the local server is running and the model name is configured.';
  }

  return message || 'The video could not be processed.';
}
