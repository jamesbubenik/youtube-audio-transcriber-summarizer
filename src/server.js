import express from 'express';
import path from 'node:path';
import { config } from './config.js';
import { ensureOutputFolders } from './services/fileService.js';
import { processRouter } from './routes/processRoutes.js';
import { logger } from './utils/logger.js';

const app = express();

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(config.projectRoot, 'public'), {
  etag: false,
  maxAge: 0,
  setHeaders(res) {
    res.setHeader('Cache-Control', 'no-store');
  }
}));
app.get('/vendor/marked.esm.js', (_req, res) => {
  res.sendFile(path.join(config.projectRoot, 'node_modules', 'marked', 'lib', 'marked.esm.js'));
});
app.get('/vendor/purify.es.mjs', (_req, res) => {
  res.sendFile(path.join(config.projectRoot, 'node_modules', 'dompurify', 'dist', 'purify.es.mjs'));
});
app.use('/api', processRouter);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

await ensureOutputFolders();
logger.info('Output folders ready', config.folders);

app.listen(config.port, config.host, () => {
  const url = `http://${config.host}:${config.port}`;
  logger.info('Server started', {
    url,
    logLevel: config.logLevel,
    logFilePath: config.logFilePath
  });
  console.log(`youtube-audio-transcriber-summarizer running at ${url}`);
});
