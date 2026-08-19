import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cloneDefaultConfig,
  normalizeSummaryConfig
} from '../src/services/summaryConfigService.js';
import {
  buildSummaryPrompt,
  enforceSummaryFormat
} from '../src/services/summaryService.js';

test('normalizeSummaryConfig accepts custom system prompt and output sections', () => {
  const config = normalizeSummaryConfig({
    documentTitle: 'CUSTOM SUMMARY',
    llmProvider: 'openai',
    llmBaseUrl: 'http://127.0.0.1:1234/v1/',
    llmApiKey: 'test-key',
    llmModel: 'test-model',
    openaiModel: 'gpt-5.6-terra',
    openaiReasoningEffort: 'high',
    systemPrompt: 'Use this custom system prompt.',
    strictRules: ['Use GFM only.'],
    sections: [
      {
        heading: 'Custom Overview',
        type: 'bullets',
        instructions: 'Summarize the transcript.',
        fallback: '- Nothing found.'
      },
      {
        heading: 'Custom Table',
        type: 'table',
        columns: ['Item', 'Details'],
        instructions: 'List notable items.',
        fallbackRow: ['None', 'None']
      }
    ]
  });

  assert.equal(config.documentTitle, 'CUSTOM SUMMARY');
  assert.equal(config.llmProvider, 'openai');
  assert.equal(config.llmBaseUrl, 'http://127.0.0.1:1234/v1');
  assert.equal(config.llmApiKey, 'test-key');
  assert.equal(config.llmModel, 'test-model');
  assert.equal(config.openaiModel, 'gpt-5.6-terra');
  assert.equal(config.openaiReasoningEffort, 'high');
  assert.equal(config.systemPrompt, 'Use this custom system prompt.');
  assert.deepEqual(config.strictRules, ['Use GFM only.']);
  assert.equal(config.sections[0].heading, 'Custom Overview');
  assert.deepEqual(config.sections[1].columns, ['Item', 'Details']);
});

test('normalizeSummaryConfig rejects unsupported providers and effort levels', () => {
  assert.throws(
    () => normalizeSummaryConfig({ llmProvider: 'unknown' }),
    /LLM provider must be/
  );
  assert.throws(
    () => normalizeSummaryConfig({ openaiReasoningEffort: 'extreme' }),
    /OpenAI reasoning effort must be/
  );
});

test('buildSummaryPrompt uses configured output structure', () => {
  const config = cloneDefaultConfig();
  config.documentTitle = '';
  config.sections = [
    {
      heading: 'Decisions',
      type: 'table',
      columns: ['Decision', 'Reason'],
      instructions: 'Capture explicit decisions.',
      fallbackRow: ['None', 'None']
    }
  ];

  const prompt = buildSummaryPrompt('transcript text', config);

  assert.doesNotMatch(prompt, /# DECISION SUMMARY/);
  assert.match(prompt, /## Decisions/);
  assert.match(prompt, /\| Decision \| Reason \|/);
  assert.doesNotMatch(prompt, /## Short Overview/);
});

test('enforceSummaryFormat follows configured section order and fallbacks', () => {
  const config = normalizeSummaryConfig({
    documentTitle: 'RESEARCH NOTE',
    systemPrompt: 'Prompt.',
    strictRules: ['Use Markdown.'],
    sections: [
      {
        heading: 'Findings',
        type: 'bullets',
        instructions: 'List findings.',
        fallback: '- No findings.'
      },
      {
        heading: 'Evidence',
        type: 'table',
        columns: ['Claim', 'Support'],
        instructions: 'List evidence.',
        fallbackRow: ['No claim', 'No support']
      }
    ]
  });

  const summary = enforceSummaryFormat('## Findings\nUseful point', config);

  assert.match(summary, /^# RESEARCH NOTE\n\n## Findings\n- Useful point\n\n## Evidence/m);
  assert.match(summary, /\| Claim \| Support \|/);
  assert.match(summary, /\| No claim \| No support \|/);
});
