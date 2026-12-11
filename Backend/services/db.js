const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const logger = require('./logger');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_FILE = path.join(DATA_DIR, 'mcof_store.json');

let pgPool = null;
let mode = 'file-store';

async function init() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (env.DATABASE_URL) {
    try {
      const { Pool } = require('pg');
      pgPool = new Pool({ connectionString: env.DATABASE_URL });
      await pgPool.query('SELECT 1');
      await ensurePgSchema();
      mode = 'postgresql';
      logger.info('PostgreSQL persistence initialized');
      return;
    } catch (err) {
      logger.warn('PostgreSQL unavailable, falling back to file-backed persistence', { error: err.message });
      pgPool = null;
    }
  } else {
    logger.info('DATABASE_URL not set, using file-backed persistence store', { path: STORE_FILE });
  }

  if (!fs.existsSync(STORE_FILE)) {
    fs.writeFileSync(STORE_FILE, JSON.stringify({
      users: [],
      auditLogs: [],
      incidents: [],
      recoveryEvents: [],
      placementHistory: []
    }, null, 2));
  }
}

async function ensurePgSchema() {
  if (!pgPool) return;
  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      display_name TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      timestamp TIMESTAMPTZ DEFAULT NOW(),
      actor TEXT NOT NULL,
      role TEXT NOT NULL,
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      details JSONB DEFAULT '{}'::jsonb,
      status TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      timestamp TIMESTAMPTZ DEFAULT NOW(),
      target_id TEXT NOT NULL,
      target_name TEXT NOT NULL,
      target_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      anomaly_score DOUBLE PRECISION,
      reason TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS recovery_events (
      id TEXT PRIMARY KEY,
      timestamp TIMESTAMPTZ DEFAULT NOW(),
      vnf_id TEXT NOT NULL,
      vnf_name TEXT NOT NULL,
      source_cloud TEXT NOT NULL,
      target_cloud TEXT,
      action TEXT NOT NULL,
      status TEXT NOT NULL,
      details TEXT
    );
  `);
}

function readStore() {
  try {
    if (!fs.existsSync(STORE_FILE)) return { users: [], auditLogs: [], incidents: [], recoveryEvents: [], placementHistory: [] };
    return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
  } catch (_) {
    return { users: [], auditLogs: [], incidents: [], recoveryEvents: [], placementHistory: [] };
  }
}

function writeStore(data) {
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2));
  } catch (err) {
    logger.error('Failed to write persistence store', { error: err.message });
  }
}

async function appendAuditLog(entry) {
  if (pgPool) {
    try {
      await pgPool.query(
        'INSERT INTO audit_logs (id, timestamp, actor, role, action, resource, details, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [entry.id, entry.timestamp, entry.actor, entry.role, entry.action, entry.resource, JSON.stringify(entry.details || {}), entry.status]
      );
      return;
    } catch (err) {
      logger.error('PG audit log insert failed', { error: err.message });
    }
  }
  const store = readStore();
  store.auditLogs = store.auditLogs || [];
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 500) store.auditLogs.length = 500;
  writeStore(store);
}

async function getAuditLogs(limit = 50) {
  if (pgPool) {
    try {
      const { rows } = await pgPool.query('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT $1', [limit]);
      return rows;
    } catch (err) {
      logger.error('PG audit log query failed', { error: err.message });
    }
  }
  const store = readStore();
  return (store.auditLogs || []).slice(0, limit);
}

async function saveIncident(incident) {
  if (pgPool) {
    try {
      await pgPool.query(
        'INSERT INTO incidents (id, timestamp, target_id, target_name, target_type, severity, anomaly_score, reason, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [incident.id, incident.timestamp, incident.targetId, incident.targetName, incident.targetType, incident.severity, incident.anomalyScore, incident.reason, incident.status]
      );
      return;
    } catch (err) {
      logger.error('PG incident insert failed', { error: err.message });
    }
  }
  const store = readStore();
  store.incidents = store.incidents || [];
  store.incidents.unshift(incident);
  if (store.incidents.length > 200) store.incidents.length = 200;
  writeStore(store);
}

async function saveRecoveryEvent(ev) {
  if (pgPool) {
    try {
      await pgPool.query(
        'INSERT INTO recovery_events (id, timestamp, vnf_id, vnf_name, source_cloud, target_cloud, action, status, details) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [ev.id, ev.timestamp, ev.vnfId, ev.vnfName, ev.sourceCloud, ev.targetCloud || null, ev.action, ev.status, ev.details || '']
      );
      return;
    } catch (err) {
      logger.error('PG recovery event insert failed', { error: err.message });
    }
  }
  const store = readStore();
  store.recoveryEvents = store.recoveryEvents || [];
  store.recoveryEvents.unshift(ev);
  if (store.recoveryEvents.length > 200) store.recoveryEvents.length = 200;
  writeStore(store);
}

module.exports = {
  init,
  getMode: () => mode,
  readStore,
  writeStore,
  appendAuditLog,
  getAuditLogs,
  saveIncident,
  saveRecoveryEvent
};
