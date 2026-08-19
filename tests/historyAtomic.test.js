import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../src/config.js';
import {
  readHistory,
  saveHistoryEntry,
  writeHistory
} from '../src/services/historyService.js';

test('concurrent history mutations remain valid and retain every entry', async () => {
  const originalHistoryFilePath = config.historyFilePath;
  const testDirectory = await fs.mkdtemp(path.join(config.projectRoot, 'DATA', 'history-test-'));
  config.historyFilePath = path.join(testDirectory, 'history.json');

  try {
    await writeHistory([]);
    const entries = Array.from({ length: 20 }, (_, index) => ({
      id: `entry-${index}`,
      videoKey: `video-${index}`,
      videoTitle: `Video ${index}`
    }));

    await Promise.all(entries.map((entry) => saveHistoryEntry(entry)));

    const persistedEntries = await readHistory();
    assert.equal(persistedEntries.length, entries.length);
    assert.deepEqual(
      new Set(persistedEntries.map((entry) => entry.id)),
      new Set(entries.map((entry) => entry.id))
    );

    const rawHistory = await fs.readFile(config.historyFilePath, 'utf8');
    assert.doesNotThrow(() => JSON.parse(rawHistory));
  } finally {
    config.historyFilePath = originalHistoryFilePath;
    await fs.rm(testDirectory, { recursive: true, force: true });
  }
});
