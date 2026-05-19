import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

export const LOG_LEVELS = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40
};

const loggerState = {
  level: normalizeLogLevel(config.logLevel),
  filePath: config.logFilePath,
  maxBytes: config.logMaxBytes
};

export function normalizeLogLevel(level) {
  const normalized = String(level || 'ERROR').trim().toUpperCase();
  return Object.hasOwn(LOG_LEVELS, normalized) ? normalized : 'ERROR';
}

export function shouldLog(messageLevel, configuredLevel = loggerState.level) {
  return LOG_LEVELS[normalizeLogLevel(messageLevel)] >= LOG_LEVELS[normalizeLogLevel(configuredLevel)];
}

export const logger = {
  debug(message, meta) {
    writeLog('DEBUG', message, meta);
  },

  info(message, meta) {
    writeLog('INFO', message, meta);
  },

  warn(message, meta) {
    writeLog('WARN', message, meta);
  },

  error(message, meta) {
    writeLog('ERROR', message, meta);
  }
};

function writeLog(level, message, meta) {
  const normalizedLevel = normalizeLogLevel(level);

  if (!shouldLog(normalizedLevel)) {
    return;
  }

  try {
    rotateIfNeeded();
    fs.appendFileSync(loggerState.filePath, formatLine(normalizedLevel, message, meta), 'utf8');
  } catch (error) {
    console.error('Logging failed:', error);
  }
}

function rotateIfNeeded() {
  if (!fs.existsSync(loggerState.filePath)) {
    return;
  }

  const { size } = fs.statSync(loggerState.filePath);

  if (size < loggerState.maxBytes) {
    return;
  }

  const parsed = path.parse(loggerState.filePath);
  const rotatedPath = path.join(parsed.dir, `${parsed.name}.1${parsed.ext}`);

  if (fs.existsSync(rotatedPath)) {
    fs.rmSync(rotatedPath, { force: true });
  }

  fs.renameSync(loggerState.filePath, rotatedPath);
}

function formatLine(level, message, meta) {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta === undefined ? {} : { meta: serializeMeta(meta) })
  };

  return `${JSON.stringify(payload)}\n`;
}

function serializeMeta(meta) {
  if (meta instanceof Error) {
    return {
      name: meta.name,
      message: meta.message,
      stack: meta.stack
    };
  }

  if (Array.isArray(meta)) {
    return meta.map(serializeMeta);
  }

  if (meta && typeof meta === 'object') {
    return Object.fromEntries(
      Object.entries(meta).map(([key, value]) => [key, serializeMeta(value)])
    );
  }

  return meta;
}
