import test from 'node:test';
import assert from 'node:assert/strict';
import { readableWorkflowError } from '../src/routes/processRoutes.js';

test('readableWorkflowError maps spawn permission failures', () => {
  assert.equal(
    readableWorkflowError(new Error('spawn EPERM')),
    'A local command could not be launched because the operating system denied permission. Restart the app from a normal PowerShell window with npm start.'
  );
});

test('readableWorkflowError maps missing yt-dlp clearly', () => {
  assert.equal(
    readableWorkflowError(new Error('yt-dlp was not found on PATH')),
    'yt-dlp was not found on PATH. Install yt-dlp, then restart the app from a new terminal.'
  );
});
