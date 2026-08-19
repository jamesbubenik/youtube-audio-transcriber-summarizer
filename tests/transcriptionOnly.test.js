import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findMostRecentRunningJob,
  findRunningCollectionJob,
  shouldBypassSummary,
  shouldRefreshSummariesOnly
} from '../src/routes/processRoutes.js';

test('summary bypass is disabled by default', () => {
  assert.equal(shouldBypassSummary(undefined), false);
  assert.equal(shouldBypassSummary(false), false);
});

test('summary-only collection refresh requires an explicit boolean true', () => {
  assert.equal(shouldRefreshSummariesOnly(true), true);
  assert.equal(shouldRefreshSummariesOnly(false), false);
  assert.equal(shouldRefreshSummariesOnly(undefined), false);
  assert.equal(shouldRefreshSummariesOnly('true'), false);
});

test('summary bypass requires an explicit boolean true', () => {
  assert.equal(shouldBypassSummary(true), true);
  assert.equal(shouldBypassSummary('true'), false);
  assert.equal(shouldBypassSummary(1), false);
});

test('collection processing finds an active channel or playlist job', () => {
  const runningChannel = {
    id: 'channel-job',
    type: 'channel',
    status: 'running',
    url: 'https://www.youtube.com/@example/videos'
  };
  const jobs = [
    { id: 'complete-job', type: 'playlist', status: 'complete' },
    { id: 'video-job', type: 'video', status: 'running' },
    runningChannel
  ];

  assert.equal(findRunningCollectionJob(jobs), runningChannel);
  assert.equal(
    findRunningCollectionJob(jobs.filter((job) => job !== runningChannel)),
    null
  );
});

test('active workflow discovery returns the most recently started running job', () => {
  const newestRunningJob = {
    id: 'newest-running',
    type: 'channel',
    status: 'running',
    startedAt: '2026-07-25T20:50:45.000Z'
  };
  const jobs = [
    {
      id: 'older-running',
      type: 'video',
      status: 'running',
      startedAt: '2026-07-25T20:49:25.000Z'
    },
    {
      id: 'newer-complete',
      type: 'playlist',
      status: 'complete',
      startedAt: '2026-07-25T20:51:00.000Z'
    },
    newestRunningJob
  ];

  assert.equal(findMostRecentRunningJob(jobs), newestRunningJob);
  assert.equal(
    findMostRecentRunningJob(jobs.filter((job) => job.status !== 'running')),
    null
  );
});
