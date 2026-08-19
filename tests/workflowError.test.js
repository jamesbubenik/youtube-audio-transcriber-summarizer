import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYtDlpErrorDetail,
  readableWorkflowError
} from '../src/routes/processRoutes.js';

test('readableWorkflowError maps spawn permission failures', () => {
  assert.equal(
    readableWorkflowError(new Error('spawn EPERM')),
    'A command could not be launched because the operating system denied permission. Restart the app from a normal PowerShell window with npm start.'
  );
});

test('readableWorkflowError maps missing yt-dlp clearly', () => {
  assert.equal(
    readableWorkflowError(new Error('yt-dlp was not found on PATH')),
    'yt-dlp was not found on PATH. Install yt-dlp, then restart the app from a new terminal.'
  );
});

test('readableWorkflowError preserves an exhausted YouTube 403 diagnosis', () => {
  assert.equal(
    readableWorkflowError(new Error(
      'yt-dlp download failed after 3 attempts. python failed: ERROR: unable to download video data: HTTP Error 403: Forbidden'
    )),
    'YouTube denied the media download with HTTP 403 after 3 automatic attempts. Update yt-dlp with python -m pip install -U "yt-dlp[default]", use Node.js 22 or newer, then retry or refresh the collection.'
  );
});

test('readableWorkflowError identifies transient DNS failures', () => {
  assert.equal(
    readableWorkflowError(new Error('python failed: ERROR: getaddrinfo failed')),
    'The yt-dlp download failed because of a temporary network or DNS problem after automatic retries. Check the connection, then refresh the collection.'
  );
});

test('readableWorkflowError reports permanent unavailable videos without a PATH hint', () => {
  assert.equal(
    readableWorkflowError(new Error('python failed: ERROR: [youtube] abc: Private video')),
    'YouTube reports that this video is unavailable, private, restricted, or requires sign-in. The collection will continue with the remaining videos.'
  );
});

test('readableWorkflowError distinguishes an anti-bot challenge from members-only content', () => {
  assert.equal(
    readableWorkflowError(new Error('ERROR: Sign in to confirm you’re not a bot')),
    'YouTube blocked the download with an anti-bot sign-in challenge. This is not a members-only video. Pause the collection and resolve yt-dlp YouTube authentication or request-rate requirements before retrying.'
  );
});

test('extractYtDlpErrorDetail returns the final yt-dlp error line', () => {
  assert.equal(
    extractYtDlpErrorDetail('WARNING: first\nERROR: first error\nERROR: final error'),
    'final error'
  );
});
