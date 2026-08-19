import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { relativeToProject } from '../config.js';
import { createTimestamp } from '../utils/timestamp.js';
import { sanitizeFilename } from '../utils/sanitizeFilename.js';
import { classifyYoutubeUrl } from '../utils/validateYoutubeUrl.js';
import { getYoutubeVideoKey } from '../utils/youtubeVideoKey.js';
import {
  downloadMp3,
  fetchChannelVideos,
  fetchVideoMetadata,
  isMembersOnlyVideoError
} from '../services/youtubeService.js';
import { transcribeMp3 } from '../services/whisperService.js';
import { summarizeTranscript } from '../services/summaryService.js';
import { getOAuthStatus } from '../services/oauthLlmService.js';
import { getAccountModelCapabilities } from '../services/accountModelService.js';
import {
  cloneDefaultConfig,
  getSummaryConfig,
  resetSummaryConfig,
  saveSummaryConfig
} from '../services/summaryConfigService.js';
import {
  createOutputTemplate,
  deleteOutputTemplate,
  listOutputTemplates,
  resolveOutputTemplate,
  updateOutputTemplate
} from '../services/outputTemplateService.js';
import {
  deleteChannelEntries,
  deleteHistoryEntry,
  deleteHistoryEntryFiles,
  findChannelEntries,
  findCollectionEntryByVideoKey,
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
import { ensureChannelFolders, ensureIndividualVideoFolders, individualVideosFolderName } from '../services/fileService.js';
import { logger } from '../utils/logger.js';

export const processRouter = express.Router();
const jobs = new Map();
const INDIVIDUAL_CHANNEL_KEY = 'individual-videos';

export function shouldBypassSummary(value) {
  return value === true;
}

export function shouldRefreshSummariesOnly(value) {
  return value === true;
}

processRouter.post('/process', async (req, res) => {
  const { url, overwrite = false } = req.body || {};
  const transcriptionOnly = shouldBypassSummary(req.body?.transcriptionOnly);
  const urlType = classifyYoutubeUrl(url);

  if (urlType === 'invalid') {
    logger.warn('Rejected invalid YouTube URL', { url });
    return res.status(400).json({
      success: false,
      error: 'Enter a valid YouTube video, playlist (with "list="), or channel URL.'
    });
  }

  try {
    const outputTemplate = await resolveOutputTemplate(req.body?.outputTemplateId);
    if (urlType === 'video') {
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

      return startIndividualJob(res, {
        url,
        overwrite,
        existingEntry,
        transcriptionOnly,
        outputTemplate
      });
    }

    return startCollectionJob(res, url, urlType, transcriptionOnly, outputTemplate);
  } catch (error) {
    logger.error('Processing start failed', { url, error });
    return res.status(500).json({
      success: false,
      error: readableWorkflowError(error)
    });
  }
});

function startIndividualJob(res, {
  url,
  overwrite,
  existingEntry,
  transcriptionOnly,
  outputTemplate
}) {
  const jobId = createTimestamp();
  const job = {
    id: jobId,
    type: 'video',
    stage: 'metadata',
    status: 'running',
    url,
    transcriptionOnly,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    result: null,
    error: null
  };
  jobs.set(jobId, job);

  runIndividualProcessJob({
    jobId,
    url,
    overwrite,
    existingEntry,
    transcriptionOnly,
    outputTemplate
  }).catch((error) => {
    logger.error('Unhandled individual processing job failure', { jobId, url, error });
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
}

function startCollectionJob(
  res,
  url,
  collectionType = classifyYoutubeUrl(url),
  transcriptionOnly = false,
  outputTemplate = null
) {
  const runningJob = findRunningCollectionJob(jobs.values());
  if (runningJob) {
    return res.status(409).json({
      success: false,
      error: `A collection is already processing. Wait for "${runningJob.url}" to finish or stop before starting another collection.`
    });
  }

  const jobId = createTimestamp();
  const job = {
    id: jobId,
    type: collectionType,
    stage: 'metadata',
    status: 'running',
    url,
    transcriptionOnly,
    progress: createProgress(),
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    result: null,
    error: null,
    cancelRequested: false,
    cancelRequestedAt: null
  };
  jobs.set(jobId, job);

  runProcessJob({ jobId, url, collectionType, transcriptionOnly, outputTemplate }).catch((error) => {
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
}

export function findRunningCollectionJob(jobValues) {
  return Array.from(jobValues).find(
    (job) => job?.status === 'running' && ['channel', 'playlist'].includes(job.type)
  ) || null;
}

export function findMostRecentRunningJob(jobValues) {
  return Array.from(jobValues)
    .filter((job) => job?.status === 'running')
    .sort((left, right) => (
      new Date(right.startedAt || 0).getTime() - new Date(left.startedAt || 0).getTime()
    ))[0] || null;
}

async function runIndividualProcessJob({
  jobId,
  url,
  overwrite,
  existingEntry,
  transcriptionOnly,
  outputTemplate
}) {
  const requestStartedAt = Date.now();

  try {
    if (existingEntry && overwrite) {
      await deleteHistoryEntryFiles(existingEntry);
    }

    const timestamp = jobId;
    logger.info('Individual video processing started', { timestamp, url });

    updateJob(jobId, { stage: 'metadata' });
    const { title: videoTitle, channelName: sourceChannelName } = await fetchVideoMetadata(url);
    logger.info('Fetched video metadata', { timestamp, videoTitle, channelName: sourceChannelName });

    const folders = await ensureIndividualVideoFolders();
    const safeTitle = sanitizeFilename(videoTitle);
    const baseFilename = `${timestamp}-${safeTitle}`;

    updateJob(jobId, { stage: 'download' });
    const mp3Path = await downloadMp3({ url, baseFilename, outputDir: folders.mp3 });
    logger.info('Downloaded MP3', { timestamp, mp3Path: relativeToProject(mp3Path) });

    updateJob(jobId, { stage: 'transcribe' });
    const transcriptionPath = await transcribeMp3({
      mp3Path,
      baseFilename,
      outputDir: folders.transcription
    });
    logger.info('Created transcription', {
      timestamp,
      transcriptionPath: relativeToProject(transcriptionPath)
    });

    let summaryPath;
    if (!transcriptionOnly) {
      const transcript = await fs.readFile(transcriptionPath, 'utf8');
      updateJob(jobId, { stage: 'summarize' });
      ({ summaryPath } = await summarizeTranscript({
        transcript,
        baseFilename,
        outputDir: folders.summary,
        outputTemplate
      }));
      logger.info('Created summary', {
        timestamp,
        summaryPath: relativeToProject(summaryPath),
        durationMs: Date.now() - requestStartedAt
      });
    } else {
      logger.info('Skipped summary for transcription-only import', { timestamp });
    }

    const entry = await saveHistoryEntry({
      id: existingEntry?.id || timestamp,
      url,
      videoKey: getYoutubeVideoKey(url),
      videoTitle,
      channelName: individualVideosFolderName(),
      sourceChannelName,
      channelKey: INDIVIDUAL_CHANNEL_KEY,
      channelUrl: '',
      channelFolder: individualVideosFolderName(),
      collectionType: 'video',
      workflowStatus: 'COMPLETE',
      favorite: Boolean(existingEntry?.favorite),
      timestamp,
      createdAt: existingEntry?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      files: {
        mp3: fileRecord(mp3Path),
        transcription: fileRecord(transcriptionPath),
        ...(summaryPath ? { summary: fileRecord(summaryPath) } : {})
      }
    });

    updateJob(jobId, {
      status: 'complete',
      stage: 'complete',
      result: await toPublicEntryWithContent(entry)
    });
  } catch (error) {
    logger.error('Individual processing failed', {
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

processRouter.get('/jobs/active', (_req, res) => {
  return res.json({
    success: true,
    job: findMostRecentRunningJob(jobs.values())
  });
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

processRouter.post('/jobs/:id/stop', (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: 'Job not found.'
    });
  }

  if (job.status !== 'running') {
    return res.json({
      success: true,
      job
    });
  }

  updateJob(req.params.id, {
    cancelRequested: true,
    cancelRequestedAt: new Date().toISOString()
  });
  logger.info('Workflow stop requested', {
    jobId: req.params.id,
    url: job.url
  });

  return res.json({
    success: true,
    job: jobs.get(req.params.id)
  });
});

function isStopRequested(jobId) {
  return Boolean(jobs.get(jobId)?.cancelRequested);
}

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
    const savedConfig = await saveSummaryConfig(req.body || {});

    res.json({
      success: true,
      config: savedConfig
    });
  } catch (error) {
    logger.warn('Rejected summary configuration update', { error });
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Invalid summarization configuration.'
    });
  }
});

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

processRouter.get('/output-templates', async (_req, res) => {
  try {
    return res.json({
      success: true,
      templates: await listOutputTemplates()
    });
  } catch (error) {
    logger.error('Failed to read output templates', { error });
    return res.status(500).json({
      success: false,
      error: 'Could not read output templates.'
    });
  }
});

processRouter.post('/output-templates', async (req, res) => {
  try {
    return res.status(201).json({
      success: true,
      template: await createOutputTemplate(req.body || {})
    });
  } catch (error) {
    logger.warn('Rejected output template creation', { error });
    return res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Invalid output template.'
    });
  }
});

processRouter.put('/output-templates/:id', async (req, res) => {
  try {
    return res.json({
      success: true,
      template: await updateOutputTemplate(req.params.id, req.body || {})
    });
  } catch (error) {
    logger.warn('Rejected output template update', { templateId: req.params.id, error });
    return res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Invalid output template.'
    });
  }
});

processRouter.delete('/output-templates/:id', async (req, res) => {
  try {
    const deleted = await deleteOutputTemplate(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Output template not found.' });
    }
    return res.json({ success: true, deleted });
  } catch (error) {
    logger.warn('Rejected output template deletion', { templateId: req.params.id, error });
    return res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Could not delete output template.'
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

processRouter.get('/config/auth-status/:provider', async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();

  if (!['openai', 'anthropic'].includes(provider)) {
    return res.status(400).json({
      success: false,
      error: 'OAuth status is available only for OpenAI and Anthropic account providers.'
    });
  }

  const status = await getOAuthStatus(provider);
  return res.json({
    success: true,
    status
  });
});

processRouter.get('/config/account-models/:provider', async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();

  if (provider !== 'openai') {
    return res.status(400).json({
      success: false,
      error: 'Account model discovery is available only for OpenAI. Anthropic model and effort are configured by the Claude CLI.'
    });
  }

  try {
    const authStatus = await getOAuthStatus(provider);
    if (!authStatus.authenticated) {
      return res.status(401).json({
        success: false,
        error: authStatus.message
      });
    }

    return res.json({
      success: true,
      models: await getAccountModelCapabilities(provider)
    });
  } catch (error) {
    logger.warn('Account model discovery failed', { provider, error });
    return res.status(503).json({
      success: false,
      error: error instanceof Error ? error.message : 'Could not load account models.'
    });
  }
});

async function runProcessJob({
  jobId,
  url,
  collectionType,
  transcriptionOnly = false,
  outputTemplate = null
}) {
  const requestStartedAt = Date.now();

  try {
    const timestamp = jobId;
    logger.info('Collection processing started', { timestamp, url, collectionType });

    updateJob(jobId, { stage: 'metadata' });
    const videos = await fetchChannelVideos(url);
    const {
      name: channelName,
      key: channelKey,
      folder: channelFolder
    } = resolveCollectionDetails({ url, videos, collectionType });
    const folders = await ensureChannelFolders(channelFolder);
    const pendingVideos = [];

    updateJob(jobId, {
      progress: createProgress({
        total: videos.length,
        pending: videos.length
      })
    });

    for (const [index, video] of videos.entries()) {
      const videoKey = video.id || getYoutubeVideoKey(video.url);
      const existingEntry = await findCollectionEntryByVideoKey(channelKey, videoKey);
      let sourceChannelName = '';

      try {
        sourceChannelName = await resolveCollectionSourceChannelName({
          collectionType,
          video,
          existingEntry
        });
      } catch (error) {
        logger.warn('Could not enrich playlist video channel metadata', {
          jobId,
          url: video.url,
          videoTitle: video.title,
          error
        });
      }

      if (['COMPLETE', 'SKIPPED'].includes(existingEntry?.workflowStatus)) {
        if (sourceChannelName && sourceChannelName !== existingEntry.sourceChannelName) {
          await updateHistoryEntry(existingEntry.id, { sourceChannelName });
        }
        updateJobProgress(jobId, {
          pendingDelta: -1,
          ...(existingEntry.workflowStatus === 'SKIPPED'
            ? { skippedDelta: 1 }
            : { completeDelta: 1 })
        });
        continue;
      }

      const entryId = existingEntry?.id || `${timestamp}-${String(index + 1).padStart(4, '0')}`;
      const entry = {
        ...(existingEntry || {}),
        id: entryId,
        url: video.url,
        videoKey,
        videoTitle: video.title,
        channelName,
        sourceChannelName,
        channelKey,
        channelUrl: url,
        channelFolder,
        collectionType,
        workflowStatus: 'PENDING',
        workflowError: '',
        favorite: Boolean(existingEntry?.favorite),
        timestamp: existingEntry?.timestamp || timestamp,
        createdAt: existingEntry?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        files: existingEntry?.files || {}
      };

      await saveHistoryEntry(entry);
      pendingVideos.push(entry);
    }

    let lastCompleteEntry = null;

    for (const entry of pendingVideos) {
      if (isStopRequested(jobId)) {
        logger.info('Collection processing stopped before starting next video', {
          jobId,
          url,
          collectionType,
          nextVideoTitle: entry.videoTitle
        });
        break;
      }

      const generatedFiles = {};

      try {
        updateJob(jobId, {
          stage: 'download',
          progress: {
            ...getJobProgress(jobId),
            pending: Math.max(0, getJobProgress(jobId).pending - 1),
            inProgress: 1,
            currentItem: jobCurrentItem(entry, 'Downloading MP3')
          }
        });

        await deleteHistoryEntryFiles(entry);
        await updateHistoryEntry(entry.id, {
          workflowStatus: 'IN_PROGRESS',
          workflowError: '',
          files: {}
        });
        const safeTitle = sanitizeFilename(entry.videoTitle);
        const baseFilename = `${timestamp}-${safeTitle}`;

        const mp3Path = await downloadMp3({ url: entry.url, baseFilename, outputDir: folders.mp3 });
        generatedFiles.mp3 = fileRecord(mp3Path);
        logger.info('Downloaded MP3', { timestamp, mp3Path: relativeToProject(mp3Path) });

        updateJob(jobId, {
          stage: 'transcribe',
          progress: {
            ...getJobProgress(jobId),
            currentItem: jobCurrentItem(entry, 'Transcribing')
          }
        });
        const transcriptionPath = await transcribeMp3({
          mp3Path,
          baseFilename,
          outputDir: folders.transcription
        });
        generatedFiles.transcription = fileRecord(transcriptionPath);
        logger.info('Created transcription', {
          timestamp,
          transcriptionPath: relativeToProject(transcriptionPath)
        });

        if (!transcriptionOnly) {
          const transcript = await fs.readFile(transcriptionPath, 'utf8');
          updateJob(jobId, {
            stage: 'summarize',
            progress: {
              ...getJobProgress(jobId),
              currentItem: jobCurrentItem(entry, 'Summarizing')
            }
          });
          const { summaryPath } = await summarizeTranscript({
            transcript,
            baseFilename,
            outputDir: folders.summary,
            outputTemplate
          });
          generatedFiles.summary = fileRecord(summaryPath);
          logger.info('Created summary', {
            timestamp,
            summaryPath: relativeToProject(summaryPath)
          });
        } else {
          logger.info('Skipped summary for transcription-only collection import', {
            timestamp,
            videoTitle: entry.videoTitle
          });
        }

        lastCompleteEntry = await updateHistoryEntry(entry.id, {
          workflowStatus: 'COMPLETE',
          workflowError: '',
          files: generatedFiles
        });

        updateJobProgress(jobId, {
          inProgressDelta: -1,
          completeDelta: 1,
          currentItem: jobCurrentItem(lastCompleteEntry, 'Complete')
        });

        if (isStopRequested(jobId)) {
          logger.info('Collection processing stopped after completing current video', {
            jobId,
            url,
            collectionType,
            videoTitle: entry.videoTitle
          });
          break;
        }
      } catch (error) {
        if (isMembersOnlyVideoError(error)) {
          const skippedEntry = await updateHistoryEntry(entry.id, {
            workflowStatus: 'SKIPPED',
            workflowError: 'Skipped because this video is available to channel members only.',
            files: generatedFiles
          });
          updateJobProgress(jobId, {
            inProgressDelta: -1,
            skippedDelta: 1,
            currentItem: jobCurrentItem(skippedEntry || entry, 'Members-only; skipped')
          });
          logger.info('Skipped members-only collection video', {
            jobId,
            url: entry.url,
            collectionType,
            videoTitle: entry.videoTitle
          });
          continue;
        }

        const workflowError = readableWorkflowError(error);
        const failedEntry = await updateHistoryEntry(entry.id, {
          workflowStatus: 'ERROR',
          workflowError,
          files: generatedFiles
        });
        updateJobProgress(jobId, {
          inProgressDelta: -1,
          failedDelta: 1,
          currentItem: jobCurrentItem(failedEntry || entry, 'Failed; continuing')
        });
        logger.error('Collection video processing failed; continuing with next video', {
          jobId,
          url: entry.url,
          collectionType,
          videoTitle: entry.videoTitle,
          error
        });
      }
    }

    if (!lastCompleteEntry) {
      const channelEntries = await findChannelEntries(channelKey);
      lastCompleteEntry = channelEntries.find((entry) => entry.workflowStatus === 'COMPLETE') || null;
    }

    const wasStopped = isStopRequested(jobId);
    const failedCount = getJobProgress(jobId).failed;
    const skippedCount = getJobProgress(jobId).skipped;
    const warnings = [];
    if (failedCount > 0) {
      warnings.push(
        `${failedCount} video${failedCount === 1 ? '' : 's'} failed and remain marked ERROR. Refresh this collection to retry them.`
      );
    }
    if (skippedCount > 0) {
      warnings.push(
        `${skippedCount} members-only video${skippedCount === 1 ? ' was' : 's were'} skipped.`
      );
    }

    updateJob(jobId, {
      status: wasStopped ? 'stopped' : 'complete',
      stage: 'complete',
      warning: warnings.join(' ') || null,
      result: lastCompleteEntry
        ? await toPublicEntryWithContent(lastCompleteEntry)
        : null
    });
    logger.info(wasStopped ? 'Collection processing stopped' : 'Collection processing finished', {
      timestamp,
      url,
      collectionType,
      failedCount,
      skippedCount,
      durationMs: Date.now() - requestStartedAt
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

export async function resolveCollectionSourceChannelName(
  { collectionType, video, existingEntry },
  metadataFetcher = fetchVideoMetadata
) {
  if (collectionType !== 'playlist') {
    return '';
  }

  const knownChannelName = video?.channelName || existingEntry?.sourceChannelName || '';
  if (knownChannelName) {
    return knownChannelName;
  }

  const metadata = await metadataFetcher(video?.url);
  return metadata?.channelName || '';
}

export function resolveCollectionDetails({ url, videos, collectionType }) {
  if (collectionType === 'playlist') {
    const playlistName = videos.find((video) => video.playlistName)?.playlistName || derivePlaylistName(url);
    const playlistId = videos.find((video) => video.playlistId)?.playlistId || getPlaylistId(url) || playlistName;
    const safePlaylistId = sanitizeFilename(playlistId, 18);
    const safePlaylistName = sanitizeFilename(playlistName, 40);

    return {
      name: playlistName,
      key: `playlist-${sanitizeFilename(playlistId, 55)}`,
      folder: `playlist-${safePlaylistName}-${safePlaylistId}`
    };
  }

  const channelName = videos.find((video) => video.channelName)?.channelName || deriveChannelName(url);
  return {
    name: channelName,
    key: sanitizeFilename(videos.find((video) => video.channelId)?.channelId || channelName || url, 64),
    folder: sanitizeFilename(channelName, 64)
  };
}

function getPlaylistId(playlistUrl) {
  try {
    return new URL(playlistUrl).searchParams.get('list') || '';
  } catch {
    return '';
  }
}

function derivePlaylistName(playlistUrl) {
  const playlistId = getPlaylistId(playlistUrl);
  return playlistId ? `YouTube Playlist ${playlistId}` : 'YouTube Playlist';
}

function deriveChannelName(channelUrl) {
  try {
    const parts = new URL(channelUrl).pathname.split('/').filter(Boolean);
    return parts[0]?.startsWith('@') ? parts[0].slice(1) : parts.at(-1) || 'YouTube Channel';
  } catch {
    return 'YouTube Channel';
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

async function refreshCollection(req, res) {
  try {
    const entries = await findChannelEntries(req.params.channelKey);
    const channelUrl = entries.find((entry) => entry.channelUrl)?.channelUrl;
    const transcriptionOnly = shouldBypassSummary(req.body?.transcriptionOnly);
    const summaryOnly = shouldRefreshSummariesOnly(req.body?.summaryOnly);
    const outputTemplate = await resolveOutputTemplate(req.body?.outputTemplateId);

    if (!channelUrl) {
      return res.status(404).json({
        success: false,
        error: 'Collection history not found.'
      });
    }

    if (transcriptionOnly && summaryOnly) {
      return res.status(400).json({
        success: false,
        error: 'Choose either transcription-only or summary-only refresh, not both.'
      });
    }

    if (summaryOnly) {
      return startCollectionSummaryRefreshJob(res, {
        entries,
        channelUrl,
        collectionType: classifyYoutubeUrl(channelUrl),
        outputTemplate
      });
    }

    return startCollectionJob(
      res,
      channelUrl,
      classifyYoutubeUrl(channelUrl),
      transcriptionOnly,
      outputTemplate
    );
  } catch (error) {
    logger.error('Collection refresh start failed', {
      channelKey: req.params.channelKey,
      error
    });
    return res.status(500).json({
      success: false,
      error: readableWorkflowError(error)
    });
  }
}

function startCollectionSummaryRefreshJob(res, {
  entries,
  channelUrl,
  collectionType,
  outputTemplate
}) {
  const runningJob = findRunningCollectionJob(jobs.values());
  if (runningJob) {
    return res.status(409).json({
      success: false,
      error: `A collection is already processing. Wait for "${runningJob.url}" to finish or stop before starting another collection.`
    });
  }

  const jobId = createTimestamp();
  const job = {
    id: jobId,
    type: collectionType,
    mode: 'summary-only',
    stage: 'summarize',
    status: 'running',
    url: channelUrl,
    summaryOnly: true,
    progress: createProgress({ total: entries.length, pending: entries.length }),
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    result: null,
    error: null,
    cancelRequested: false,
    cancelRequestedAt: null
  };
  jobs.set(jobId, job);

  runCollectionSummaryRefreshJob({ jobId, entries, outputTemplate }).catch((error) => {
    logger.error('Unhandled collection summary refresh failure', { jobId, channelUrl, error });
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
}

async function runCollectionSummaryRefreshJob({ jobId, entries, outputTemplate }) {
  const requestStartedAt = Date.now();
  let lastUpdatedEntry = null;

  logger.info('Collection summary-only refresh started', {
    jobId,
    videos: entries.length
  });

  for (const entry of entries) {
    if (isStopRequested(jobId)) {
      break;
    }

    updateJob(jobId, {
      stage: 'summarize',
      progress: {
        ...getJobProgress(jobId),
        pending: Math.max(0, getJobProgress(jobId).pending - 1),
        inProgress: 1,
        currentItem: jobCurrentItem(entry, 'Regenerating summary')
      }
    });

    if (!entry.files?.transcription?.path) {
      updateJobProgress(jobId, {
        inProgressDelta: -1,
        skippedDelta: 1,
        currentItem: jobCurrentItem(entry, 'No transcription; skipped')
      });
      continue;
    }

    try {
      const transcriptionPath = requireProjectFile(
        entry.files.transcription.path,
        'transcription file'
      );
      const transcript = await fs.readFile(transcriptionPath, 'utf8');
      const baseFilename = path.basename(transcriptionPath, path.extname(transcriptionPath));
      const summaryDir = entry.files?.summary?.path
        ? path.dirname(requireProjectFile(entry.files.summary.path, 'summary file'))
        : path.dirname(transcriptionPath).replace(
          `${path.sep}TRANSCRIPTION`,
          `${path.sep}SUMMARY`
        );
      const { summaryPath } = await summarizeTranscript({
        transcript,
        baseFilename,
        outputDir: summaryDir,
        outputTemplate
      });

      lastUpdatedEntry = await updateHistoryEntry(entry.id, {
        files: {
          ...entry.files,
          summary: fileRecord(summaryPath)
        }
      });
      updateJobProgress(jobId, {
        inProgressDelta: -1,
        completeDelta: 1,
        currentItem: jobCurrentItem(lastUpdatedEntry, 'Summary refreshed')
      });
      logger.info('Refreshed collection video summary', {
        jobId,
        historyId: entry.id,
        summaryPath: relativeToProject(summaryPath)
      });
    } catch (error) {
      updateJobProgress(jobId, {
        inProgressDelta: -1,
        failedDelta: 1,
        currentItem: jobCurrentItem(entry, 'Summary refresh failed; continuing')
      });
      logger.error('Collection video summary refresh failed; continuing', {
        jobId,
        historyId: entry.id,
        videoTitle: entry.videoTitle,
        error
      });
    }
  }

  const progress = getJobProgress(jobId);
  const warnings = [];
  if (progress.failed > 0) {
    warnings.push(`${progress.failed} summar${progress.failed === 1 ? 'y' : 'ies'} failed to refresh.`);
  }
  if (progress.skipped > 0) {
    warnings.push(`${progress.skipped} video${progress.skipped === 1 ? ' was' : 's were'} skipped because no transcription was available.`);
  }

  const wasStopped = isStopRequested(jobId);
  updateJob(jobId, {
    status: wasStopped ? 'stopped' : 'complete',
    stage: 'complete',
    warning: warnings.join(' ') || null,
    result: lastUpdatedEntry ? await toPublicEntryWithContent(lastUpdatedEntry) : null
  });
  logger.info(wasStopped
    ? 'Collection summary-only refresh stopped'
    : 'Collection summary-only refresh finished', {
    jobId,
    complete: progress.complete,
    failed: progress.failed,
    skipped: progress.skipped,
    durationMs: Date.now() - requestStartedAt
  });
}

processRouter.post('/collections/:channelKey/refresh', refreshCollection);
processRouter.post('/channels/:channelKey/refresh', refreshCollection);

async function deleteCollection(req, res) {
  try {
    const deletedEntries = await deleteChannelEntries(req.params.channelKey);

    if (deletedEntries.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Collection history not found.'
      });
    }

    return res.json({
      success: true,
      deleted: {
        channelKey: req.params.channelKey,
        count: deletedEntries.length
      }
    });
  } catch (error) {
    logger.error('Collection delete failed', {
      channelKey: req.params.channelKey,
      error
    });
    return res.status(500).json({
      success: false,
      error: readableWorkflowError(error)
    });
  }
}

processRouter.delete('/collections/:channelKey', deleteCollection);
processRouter.delete('/channels/:channelKey', deleteCollection);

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
    const outputTemplate = await resolveOutputTemplate(req.body?.outputTemplateId);

    if (!entry) {
      return res.status(404).json({
        success: false,
        error: 'History entry not found.'
      });
    }

    const jobId = createTimestamp();
    const job = {
      id: jobId,
      type: `refresh-${mode}`,
      mode,
      stage: mode === 'summary' ? 'summarize' : 'transcribe',
      status: 'running',
      url: entry.url,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      result: null,
      error: null
    };
    jobs.set(jobId, job);

    runRefreshJob({ jobId, entry, mode, outputTemplate }).catch((error) => {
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

async function runRefreshJob({ jobId, entry, mode, outputTemplate }) {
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
    const transcriptionDir = path.dirname(transcriptionPath);
    const summaryDir = entry.files?.summary?.path
      ? path.dirname(requireProjectFile(entry.files.summary.path, 'summary file'))
      : transcriptionDir.replace(`${path.sep}TRANSCRIPTION`, `${path.sep}SUMMARY`);

    if (mode === 'transcription') {
      updateJob(jobId, { stage: 'transcribe' });
      await fs.rm(transcriptionPath, { force: true });
      transcriptionPath = await transcribeMp3({ mp3Path, baseFilename, outputDir: transcriptionDir });
      logger.info('Refreshed transcription', {
        jobId,
        historyId: entry.id,
        transcriptionPath: relativeToProject(transcriptionPath)
      });
    }

    updateJob(jobId, { stage: 'summarize' });
    const transcript = await fs.readFile(transcriptionPath, 'utf8');
    const { summary, summaryPath } = await summarizeTranscript({
      transcript,
      baseFilename,
      outputDir: summaryDir,
      outputTemplate
    });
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

processRouter.get('/files/:kind/:filePath', async (req, res) => {
  if (!['mp3', 'transcription', 'summary'].includes(req.params.kind)) {
    return res.status(404).send('Unknown file type.');
  }

  const filePath = resolveProjectFile(req.params.filePath);
  const resolvedChannels = path.resolve(config.folders.channels);
  const resolvedFile = filePath ? path.resolve(filePath) : '';

  if (!filePath || !resolvedFile.startsWith(`${resolvedChannels}${path.sep}`)) {
    return res.status(400).send('Invalid file path.');
  }

  return res.sendFile(resolvedFile);
});

function getJobProgress(jobId) {
  return jobs.get(jobId)?.progress || createProgress();
}

function createProgress(patch = {}) {
  return {
    total: 0,
    pending: 0,
    inProgress: 0,
    complete: 0,
    failed: 0,
    skipped: 0,
    currentItem: null,
    ...patch
  };
}

function updateJobProgress(
  jobId,
  {
    pendingDelta = 0,
    inProgressDelta = 0,
    completeDelta = 0,
    failedDelta = 0,
    skippedDelta = 0,
    currentItem
  } = {}
) {
  const progress = getJobProgress(jobId);
  const nextProgress = {
    ...progress,
    pending: Math.max(0, progress.pending + pendingDelta),
    inProgress: Math.max(0, progress.inProgress + inProgressDelta),
    complete: Math.max(0, progress.complete + completeDelta),
    failed: Math.max(0, progress.failed + failedDelta),
    skipped: Math.max(0, progress.skipped + skippedDelta)
  };

  if (currentItem !== undefined) {
    nextProgress.currentItem = currentItem;
  }

  updateJob(jobId, { progress: nextProgress });
}

function jobCurrentItem(entry, statusDetail) {
  if (!entry) {
    return null;
  }

  return {
    id: entry.id,
    title: entry.videoTitle || entry.url,
    url: entry.url,
    channelName: entry.channelName || '',
    status: entry.workflowStatus || '',
    detail: statusDetail
  };
}

function fileRecord(filePath) {
  return {
    name: path.basename(filePath),
    path: relativeToProject(filePath)
  };
}

export function readableWorkflowError(error) {
  const message = error instanceof Error ? error.message : String(error);

  if (message.includes('yt-dlp') && message.includes('not found on PATH')) {
    return 'yt-dlp was not found on PATH. Install yt-dlp, then restart the app from a new terminal.';
  }

  if (/HTTP Error 403|403: Forbidden/i.test(message)) {
    const attempts = message.match(/after (\d+) attempts/i)?.[1];
    const retryText = attempts ? ` after ${attempts} automatic attempts` : '';
    return `YouTube denied the media download with HTTP 403${retryText}. Update yt-dlp with python -m pip install -U "yt-dlp[default]", use Node.js 22 or newer, then retry or refresh the collection.`;
  }

  if (/HTTP Error 429|429: Too Many Requests/i.test(message)) {
    return 'YouTube rate-limited the download with HTTP 429. Wait before refreshing the collection; failed items remain marked ERROR and will be retried.';
  }

  if (/getaddrinfo failed|name resolution|timed? out|connection (?:reset|aborted|refused)/i.test(message)) {
    return 'The yt-dlp download failed because of a temporary network or DNS problem after automatic retries. Check the connection, then refresh the collection.';
  }

  if (/sign in to confirm you(?:'|’|â€™)?re not a bot/i.test(message)) {
    return 'YouTube blocked the download with an anti-bot sign-in challenge. This is not a members-only video. Pause the collection and resolve yt-dlp YouTube authentication or request-rate requirements before retrying.';
  }

  if (/private video|video unavailable|members-only|sign in to confirm your age|not available in your country/i.test(message)) {
    return 'YouTube reports that this video is unavailable, private, restricted, or requires sign-in. The collection will continue with the remaining videos.';
  }

  if (message.includes('yt-dlp') || /^python failed:/i.test(message)) {
    const detail = extractYtDlpErrorDetail(message);
    return detail
      ? `yt-dlp could not process this video: ${detail}`
      : 'yt-dlp could not process this video. Check log.txt for the captured command error.';
  }

  if (message.includes('whisper')) {
    return message.includes('denied permission')
      ? 'Whisper CLI could not be launched from this server process. Restart the app from a normal PowerShell window with npm start.'
      : 'Whisper CLI failed. Verify Whisper is installed and available on PATH.';
  }

  if (message.includes('denied permission') || message.includes('EPERM') || message.includes('EACCES')) {
    return 'A command could not be launched because the operating system denied permission. Restart the app from a normal PowerShell window with npm start.';
  }

  if (message.includes('LLM') || message.includes('fetch failed') || message.includes('ECONNREFUSED')) {
    return 'LLM summarization failed. Verify the OpenAI API-compatible service is reachable and the model name is configured.';
  }

  if (/Codex|Claude|OAuth/i.test(message)) {
    return message;
  }

  return message || 'The video could not be processed.';
}

export function extractYtDlpErrorDetail(message) {
  const errorLine = String(message || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('ERROR:'))
    .at(-1);

  return errorLine ? errorLine.replace(/^ERROR:\s*/i, '') : '';
}
