import spawn from 'cross-spawn';
import { config } from '../config.js';

const DISCOVERY_TIMEOUT_MS = 15_000;
const CODEX_API_KEY_ENV = ['OPENAI_API_KEY', 'CODEX_API_KEY'];

export async function getAccountModelCapabilities(provider) {
  if (provider === 'openai') {
    const response = await requestCodexAppServerModels();
    return normalizeCodexModels(response.data);
  }

  throw new Error('Model discovery is available only for OpenAI. Anthropic model and effort are configured by the Claude CLI.');
}

export function normalizeCodexModels(models = []) {
  return models
    .filter((model) => !model.hidden && model.model)
    .map((model) => ({
      id: model.model,
      label: model.displayName || model.model,
      isDefault: Boolean(model.isDefault),
      defaultEffort: model.defaultReasoningEffort || '',
      efforts: (model.supportedReasoningEfforts || [])
        .map((option) => option.reasoningEffort)
        .filter(Boolean)
    }));
}

function requestCodexAppServerModels() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    CODEX_API_KEY_ENV.forEach((name) => delete env[name]);

    const child = spawn('codex', ['app-server', '--stdio'], {
      cwd: config.projectRoot,
      env,
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let buffer = '';
    let settled = false;
    let initialized = false;
    let stderr = '';

    const finish = (error, value) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      child.kill();
      error ? reject(error) : resolve(value);
    };

    const send = (id, method, params) => {
      child.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
    };

    const timeout = setTimeout(() => {
      finish(new Error('Timed out while asking Codex for available models.'));
    }, DISCOVERY_TIMEOUT_MS);

    child.on('error', (error) => finish(new Error(`Could not start Codex model discovery: ${error.message}`)));
    child.on('close', (code) => {
      if (!settled) {
        finish(new Error(stderr.trim() || `Codex model discovery stopped with exit code ${code}.`));
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.trim()) {
          continue;
        }

        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }

        if (message.error) {
          finish(new Error(message.error.message || 'Codex model discovery failed.'));
          return;
        }

        if (message.id === 1 && !initialized) {
          initialized = true;
          send(2, 'model/list', { includeHidden: false, limit: 100 });
          continue;
        }

        if (message.id === 2) {
          finish(null, message.result || { data: [] });
          return;
        }
      }
    });

    send(1, 'initialize', {
      clientInfo: {
        name: 'VidSift',
        version: '1.0.0'
      }
    });
  });
}
