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
  lmStudioBaseUrl: process.env.LM_STUDIO_BASE_URL || 'http://localhost:1234/v1',
  lmStudioModel: process.env.LM_STUDIO_MODEL || 'local-model',
  whisperModel: process.env.WHISPER_MODEL || 'turbo',
  logLevel: process.env.LOG_LEVEL || 'ERROR',
  logFilePath: path.join(projectRoot, 'log.txt'),
  logMaxBytes: 5 * 1024 * 1024,
  historyFilePath: path.join(projectRoot, 'DATA', 'history.json'),
  summaryConfigFilePath: path.join(projectRoot, 'DATA', 'summary-config.json'),
  folders: {
    mp3: path.join(projectRoot, 'MP3'),
    transcription: path.join(projectRoot, 'TRANSCRIPTION'),
    summary: path.join(projectRoot, 'SUMMARY')
  }
};

export function relativeToProject(filePath) {
  return path.relative(projectRoot, filePath).replaceAll(path.sep, '/');
}
