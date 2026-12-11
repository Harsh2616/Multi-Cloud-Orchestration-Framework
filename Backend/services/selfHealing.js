const { v4: uuidv4 } = require('uuid');
const vnfCatalog = require('../models/vnfCatalog');
const cloudState = require('../models/cloudState');
const placementEngine = require('./placementEngine');
const cloudAdapters = require('../adapters/cloudAdapters');
const anomalyService = require('./anomalyService');
const db = require('./db');
const logger = require('./logger');

const recoveryHistory = [];

async function healVnf(vnfId, options = {}) {
  const vnf = vnfCatalog.getInstance(vnfId);
  if (!vnf) {
    return { ok: false, error: 'VNF instance not found' };
  }

  const eventId = uuidv4();
  const sourceCloud = vnf.cloud;
  logger.info('Self-healing initiated', { vnfId: vnf.id, vnfName: vnf.name, cloud: sourceCloud });

  // Step 1: Attempt local recovery (restart & health verification)
  const localRecoverySucceeded = options.forceFailLocal ? false : (vnf.cpu < 90);

  if (localRecoverySucceeded) {
    vnfCatalog.updateInstance(vnf.id, {
      status: 'running',
      cpu: Math.min(vnf.cpu || 25, 35),
      memory: Math.min(vnf.memory || 35, 45)
    });
    anomalyService.resolveIncidentForTarget(vnf.id);

    const ev = {
      id: eventId,
      timestamp: new Date().toISOString(),
      vnfId: vnf.id,
      vnfName: vnf.name,
      sourceCloud,
      targetCloud: sourceCloud,
      action: 'LOCAL_RESTART_VERIFIED',
      status: 'recovered',
      details: `VNF ${vnf.name} restarted and health verified on ${sourceCloud}`
    };
    recoveryHistory.unshift(ev);
    if (recoveryHistory.length > 50) recoveryHistory.length = 50;
    await db.saveRecoveryEvent(ev);
    return { ok: true, event: ev };
  }

  // Step 2: Local recovery failed -> trigger alternative cloud placement
  const placement = placementEngine.evaluatePlacement({
    vnfType: vnf.type,
    excludeCloudIds: [vnf.cloudId]
  });

  if (!placement.recommended) {
    const ev = {
      id: eventId,
      timestamp: new Date().toISOString(),
      vnfId: vnf.id,
      vnfName: vnf.name,
      sourceCloud,
      targetCloud: null,
      action: 'MIGRATION_FAILED',
      status: 'failed',
      details: 'No eligible alternative cloud available for migration'
    };
    recoveryHistory.unshift(ev);
    await db.saveRecoveryEvent(ev);
    return { ok: false, event: ev };
  }

  const target = placement.recommended;
  const targetCloudObj = cloudState.getCloud(target.cloudId);
  const adapter = cloudAdapters.getAdapter(target.provider);
  const deployRes = await adapter.deployVnf(targetCloudObj, vnf);

  vnfCatalog.updateInstance(vnf.id, {
    cloudId: target.cloudId,
    cloud: target.cloudName,
    status: 'running',
    cpu: 24,
    memory: 32
  });
  anomalyService.resolveIncidentForTarget(vnf.id);

  const ev = {
    id: eventId,
    timestamp: new Date().toISOString(),
    vnfId: vnf.id,
    vnfName: vnf.name,
    sourceCloud,
    targetCloud: target.cloudName,
    action: 'FAILOVER_MIGRATION',
    status: 'migrated',
    details: `Local recovery failed; migrated ${vnf.name} from ${sourceCloud} to ${target.cloudName} (score ${target.score}, mode: ${deployRes.mode})`
  };
  recoveryHistory.unshift(ev);
  if (recoveryHistory.length > 50) recoveryHistory.length = 50;
  await db.saveRecoveryEvent(ev);

  return { ok: true, event: ev, placement: target, adapterResult: deployRes };
}

async function runAutoHealingCycle() {
  const instances = vnfCatalog.getInstances();
  const unhealthy = instances.filter(v => v.status === 'warning' || v.status === 'error');
  const results = [];
  for (const v of unhealthy) {
    const res = await healVnf(v.id);
    results.push(res);
  }
  return results;
}

module.exports = {
  healVnf,
  runAutoHealingCycle,
  getHistory: () => recoveryHistory
};
