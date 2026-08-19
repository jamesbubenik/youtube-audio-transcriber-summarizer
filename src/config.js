import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

export const config = {
  projectRoot,
  host: process.env.HOST || '127.0.0.1',
  port: Number.parseInt(process.env.PORT || '3000', 10),
  llmBaseUrl: process.env.LLM_BASE_URL || 'http://127.0.0.1:1234/v1',
  llmModel: process.env.LLM_MODEL || 'model-name',
  llmTimeoutMs: parseNonNegativeInteger(process.env.LLM_TIMEOUT_MS, 0),
  whisperModel: process.env.WHISPER_MODEL || 'turbo',
  logLevel: process.env.LOG_LEVEL || 'DEBUG',
  logFilePath: path.join(projectRoot, 'log.txt'),
  logMaxBytes: 5 * 1024 * 1024,
  historyFilePath: path.join(projectRoot, 'DATA', 'history.json'),
  summaryConfigFilePath: path.join(projectRoot, 'DATA', 'summary-config.json'),
  outputTemplatesFilePath: path.join(projectRoot, 'DATA', 'output-templates.json'),
  folders: {
    channels: path.join(projectRoot, 'CHANNELS')
  }
};

function parseNonNegativeInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export function relativeToProject(filePath) {
  return path.relative(projectRoot, filePath).replaceAll(path.sep, '/');
}
