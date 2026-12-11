const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Lightweight .env loader (no external dependency required)
function loadDotEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const ephemeralSecret = crypto.randomBytes(32).toString('hex');

module.exports = {
  PORT: parseInt(process.env.PORT, 10) || 3001,
  NODE_ENV: process.env.NODE_ENV || 'development',
  JWT_SECRET: process.env.JWT_SECRET || ephemeralSecret,
  JWT_EXPIRES_IN_SEC: parseInt(process.env.JWT_EXPIRES_IN_SEC, 10) || 86400,
  AUTH_REQUIRED: process.env.AUTH_REQUIRED === 'true',
  DATABASE_URL: process.env.DATABASE_URL || '',
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  PYTHON_BIN: process.env.PYTHON_BIN || 'python',

  // Real cloud adapter credentials (never hardcoded)
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || '',
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || '',
  AWS_REGION: process.env.AWS_REGION || 'us-east-1',

  AZURE_TENANT_ID: process.env.AZURE_TENANT_ID || '',
  AZURE_CLIENT_ID: process.env.AZURE_CLIENT_ID || '',
  AZURE_CLIENT_SECRET: process.env.AZURE_CLIENT_SECRET || '',
  AZURE_SUBSCRIPTION_ID: process.env.AZURE_SUBSCRIPTION_ID || '',

  OS_AUTH_URL: process.env.OS_AUTH_URL || '',
  OS_USERNAME: process.env.OS_USERNAME || '',
  OS_PASSWORD: process.env.OS_PASSWORD || '',
  OS_PROJECT_NAME: process.env.OS_PROJECT_NAME || 'admin'
};
