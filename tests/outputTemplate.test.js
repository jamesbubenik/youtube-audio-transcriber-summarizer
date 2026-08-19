import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';
import {
  createDefaultOutputTemplate,
  deleteOutputTemplate,
  normalizeOutputFields,
  resolveOutputTemplate,
  updateOutputTemplate
} from '../src/services/outputTemplateService.js';
import { cloneDefaultConfig } from '../src/services/summaryConfigService.js';

test('normalizeOutputFields keeps only reusable output configuration', () => {
  const output = normalizeOutputFields({
    llmProvider: 'openai',
    llmApiKey: 'must-not-be-copied',
    systemPrompt: 'Create a decision brief.',
    strictRules: ['Use Markdown.', 'Cite transcript evidence.'],
    sections: [
      {
        heading: 'Decisions',
        type: 'bullets',
        instructions: 'List explicit decisions.',
        fallback: '- No decisions.'
      }
    ]
  });

  assert.deepEqual(Object.keys(output), ['systemPrompt', 'strictRules', 'sections']);
  assert.equal(output.systemPrompt, 'Create a decision brief.');
  assert.deepEqual(output.strictRules, ['Use Markdown.', 'Cite transcript evidence.']);
  assert.equal(output.sections[0].heading, 'Decisions');
  assert.equal(Object.hasOwn(output, 'llmApiKey'), false);
});

test('normalizeOutputFields validates output section JSON structure', () => {
  assert.throws(
    () => normalizeOutputFields({
      systemPrompt: 'Prompt.',
      strictRules: ['Rule.'],
      sections: [{ heading: '', type: 'bullets' }]
    }),
    /missing a heading/
  );
});

test('built-in Default template matches Reset Defaults and is read-only metadata', () => {
  const template = createDefaultOutputTemplate();
  const defaults = normalizeOutputFields(cloneDefaultConfig());

  assert.equal(template.id, 'default');
  assert.equal(template.name, 'Default');
  assert.equal(template.isDefault, true);
  assert.deepEqual(normalizeOutputFields(template), defaults);
});

test('resolving Default ignores the previously saved summary configuration', async () => {
  const originalPath = config.summaryConfigFilePath;
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'vidsift-output-template-'));
  config.summaryConfigFilePath = path.join(tempDirectory, 'summary-config.json');

  try {
    await fs.writeFile(config.summaryConfigFilePath, JSON.stringify({
      ...cloneDefaultConfig(),
      systemPrompt: 'Previously saved custom prompt.'
    }));

    const resolved = await resolveOutputTemplate('default');

    assert.equal(resolved.systemPrompt, cloneDefaultConfig().systemPrompt);
    assert.notEqual(resolved.systemPrompt, 'Previously saved custom prompt.');
  } finally {
    config.summaryConfigFilePath = originalPath;
    await fs.rm(tempDirectory, { recursive: true, force: true });
  }
});

test('built-in Default template cannot be updated or deleted', async () => {
  await assert.rejects(
    updateOutputTemplate('default', { name: 'Changed' }),
    /cannot be changed/
  );
  await assert.rejects(
    deleteOutputTemplate('default'),
    /cannot be deleted/
  );
});
