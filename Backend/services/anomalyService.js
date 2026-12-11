const { spawn } = require('child_process');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const env = require('../config/env');
const logger = require('./logger');
const db = require('./db');

const SCRIPT_PATH = path.join(__dirname, '..', 'ml', 'anomaly_detector.py');

let latestAnalysis = {
  engine: 'pending',
  timestamp: null,
  clouds: [],
  vnfs: []
};
const activeIncidents = [];

function runPythonDetector(payload) {
  return new Promise((resolve, reject) => {
    const proc = spawn(env.PYTHON_BIN, [SCRIPT_PATH], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error('Python anomaly detector timed out'));
    }, 8000);

    proc.stdout.on('data', chunk => { stdout += chunk.toString(); });
    proc.stderr.on('data', chunk => { stderr += chunk.toString(); });
    proc.on('error', err => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) {
        return reject(new Error(stderr || `Python exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        reject(new Error(`Invalid JSON from anomaly detector: ${e.message}`));
      }
    });

    proc.stdin.write(JSON.stringify(payload));
    proc.stdin.end();
  });
}

function fallbackDetect(payload) {
  const clouds = (payload.clouds || []).map(c => {
    const reasons = [];
    if (c.cpu >= 82) reasons.push(`High CPU utilization (${c.cpu}%)`);
    if (c.memory >= 82) reasons.push(`High Memory utilization (${c.memory}%)`);
    if (c.latency >= 45) reasons.push(`Elevated latency (${c.latency} ms)`);
    if (c.pkt_loss >= 0.8) reasons.push(`Packet loss (${c.pkt_loss}%)`);
    return {
      id: c.id,
      name: c.name || c.id,
      anomaly: reasons.length > 0,
      score: reasons.length * 0.35,
      severity: c.cpu >= 90 || c.latency >= 75 ? 'critical' : (reasons.length ? 'warning' : 'normal'),
      reasons
    };
  });

  const vnfs = (payload.vnfs || []).map(v => {
    const reasons = [];
    if (v.cpu >= 80) reasons.push(`VNF CPU saturation (${v.cpu}%)`);
    if (v.memory >= 80) reasons.push(`VNF Memory pressure (${v.memory}%)`);
    if (v.status === 'warning' || v.status === 'error') reasons.push(`VNF health state: ${v.status}`);
    return {
      id: v.id,
      name: v.name || v.id,
      anomaly: reasons.length > 0,
      score: reasons.length * 0.35,
      severity: v.cpu >= 90 || v.status === 'error' ? 'critical' : (reasons.length ? 'warning' : 'normal'),
      reasons
    };
  });

  return { engine: 'statistical-fallback', clouds, vnfs };
}

async function analyze(clouds, vnfs) {
  const payload = { clouds, vnfs };
  let result;
  try {
    result = await runPythonDetector(payload);
  } catch (err) {
    logger.warn('ML anomaly detector fallback triggered', { error: err.message });
    result = fallbackDetect(payload);
  }

  latestAnalysis = {
    ...result,
    timestamp: new Date().toISOString()
  };

  // Record new incidents for detected anomalies
  const allAnomalies = [
    ...result.clouds.filter(c => c.anomaly).map(c => ({ ...c, targetType: 'cloud' })),
    ...result.vnfs.filter(v => v.anomaly).map(v => ({ ...v, targetType: 'vnf' }))
  ];

  for (const item of allAnomalies) {
    const existing = activeIncidents.find(i => i.targetId === item.id && i.status === 'open');
    if (!existing) {
      const incident = {
        id: uuidv4(),
        timestamp: new Date().toISOString(),
        targetId: item.id,
        targetName: item.name,
        targetType: item.targetType,
        severity: item.severity,
        anomalyScore: item.score,
        reason: item.reasons.join('; '),
        status: 'open'
      };
      activeIncidents.unshift(incident);
      if (activeIncidents.length > 50) activeIncidents.length = 50;
      await db.saveIncident(incident);
    }
  }

  return latestAnalysis;
}

function resolveIncidentForTarget(targetId) {
  activeIncidents.forEach(i => {
    if (i.targetId === targetId && i.status === 'open') {
      i.status = 'resolved';
      i.resolvedAt = new Date().toISOString();
    }
  });
}

module.exports = {
  analyze,
  getLatestAnalysis: () => latestAnalysis,
  getIncidents: () => activeIncidents,
  resolveIncidentForTarget
};
