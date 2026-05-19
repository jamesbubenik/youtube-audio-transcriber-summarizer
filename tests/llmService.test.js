import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLmStudioRestUrl,
  loadLmStudioModel,
  unloadLmStudioModel
} from '../src/services/llmService.js';

test('buildLmStudioRestUrl maps OpenAI base URL to LM Studio REST URL', () => {
  assert.equal(
    buildLmStudioRestUrl('http://localhost:1234/v1', '/api/v1/models/unload'),
    'http://localhost:1234/api/v1/models/unload'
  );
});

test('unloadLmStudioModel sends previous model instance id to LM Studio', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      text: async () => ''
    };
  };

  const result = await unloadLmStudioModel({
    baseUrl: 'http://localhost:1234/v1',
    apiKey: 'test-key',
    model: 'old-model'
  }, fetchImpl);

  assert.equal(result.success, true);
  assert.equal(result.model, 'old-model');
  assert.equal(calls[0].url, 'http://localhost:1234/api/v1/models/unload');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-key');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    instance_id: 'old-model'
  });
});

test('unloadLmStudioModel returns readable error when LM Studio rejects unload', async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 404,
    text: async () => 'model not found'
  });

  const result = await unloadLmStudioModel({
    baseUrl: 'http://localhost:1234/v1',
    apiKey: '',
    model: 'old-model'
  }, fetchImpl);

  assert.equal(result.success, false);
  assert.equal(result.error, 'model not found');
});

test('loadLmStudioModel sends selected model id to LM Studio', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        instance_id: 'new-model',
        status: 'loaded'
      })
    };
  };

  const result = await loadLmStudioModel({
    baseUrl: 'http://localhost:1234/v1',
    apiKey: 'test-key',
    model: 'new-model'
  }, fetchImpl);

  assert.equal(result.success, true);
  assert.equal(result.model, 'new-model');
  assert.equal(result.response.status, 'loaded');
  assert.equal(calls[0].url, 'http://localhost:1234/api/v1/models/load');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-key');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    model: 'new-model'
  });
});

test('loadLmStudioModel returns readable error when LM Studio rejects load', async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 404,
    text: async () => 'model unavailable'
  });

  const result = await loadLmStudioModel({
    baseUrl: 'http://localhost:1234/v1',
    apiKey: '',
    model: 'new-model'
  }, fetchImpl);

  assert.equal(result.success, false);
  assert.equal(result.error, 'model unavailable');
});
