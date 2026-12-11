const fs = require('fs');
const path = require('path');
const env = require('../config/env');

const LOG_DIR = path.join(__dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'mcof.log');

if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const currentLevel = LEVELS[env.LOG_LEVEL] ?? LEVELS.info;

function writeLog(level, message, meta = {}) {
  if ((LEVELS[level] ?? 2) > currentLevel) return;

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'mcof-backend',
    message,
    ...meta
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }

  try {
    fs.appendFileSync(LOG_FILE, line + '\n');
  } catch (_) {
    // Ignore file write errors in constrained environments
  }
}

module.exports = {
  error: (msg, meta) => writeLog('error', msg, meta),
  warn: (msg, meta) => writeLog('warn', msg, meta),
  info: (msg, meta) => writeLog('info', msg, meta),
  debug: (msg, meta) => writeLog('debug', msg, meta)
};
