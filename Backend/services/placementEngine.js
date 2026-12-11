const cloudState = require('../models/cloudState');
const vnfCatalog = require('../models/vnfCatalog');
const telemetry = require('./telemetry');

/**
 * Intelligent VNF Placement Engine
 * Evaluates CPU, memory, network capacity, latency, availability, and deployment requirements
 * to score and select the most suitable cloud for each VNF.
 */
function evaluatePlacement(requirements = {}) {
  const {
    vnfType = 'vRouter',
    minCpu = 2,
    minMemory = 4,
    maxLatencyMs = 100,
    preferredType = null, // 'public' | 'private' | null
    excludeCloudIds = []
  } = requirements;

  const vnfSpec = vnfCatalog.getVnfType(vnfType) || { minCpu, minMemory };
  const reqCpu = requirements.minCpu ?? vnfSpec.minCpu ?? 2;
  const reqMem = requirements.minMemory ?? vnfSpec.minMemory ?? 4;

  const clouds = cloudState.getClouds();
  const liveMetrics = telemetry.getCloudMetrics();

  const candidates = clouds
    .filter(c => !excludeCloudIds.includes(c.id))
    .map(c => {
      const m = liveMetrics[c.id] || {};
      const cpuUsed = m.cpu ?? c.resources?.cpu ?? 50;
      const memUsed = m.memory ?? c.resources?.memory ?? 50;
      const netIn = m.network_in ?? 400;
      const latency = m.latency ?? 15;
      const pktLoss = m.pkt_loss ?? 0.02;

      const cpuHeadroom = Math.max(0, 100 - cpuUsed);
      const memHeadroom = Math.max(0, 100 - memUsed);
      const netCapacityScore = Math.max(0, 100 - Math.min(100, (netIn / 1200) * 100));
      const latencyScore = Math.max(0, 100 - Math.min(100, (latency / maxLatencyMs) * 100));
      const availabilityScore = c.status === 'connected' ? 100 : (c.status === 'degraded' ? 40 : 0);

      // Weighted multi-criteria score (0 - 100)
      let score =
        cpuHeadroom * 0.28 +
        memHeadroom * 0.24 +
        netCapacityScore * 0.16 +
        latencyScore * 0.20 +
        availabilityScore * 0.12;

      if (pktLoss > 0.5) score -= 15;
      if (preferredType && c.type === preferredType) score += 8;
      if (cpuHeadroom < reqCpu * 5 || memHeadroom < reqMem * 3) score -= 25;

      const eligible = c.status !== 'disconnected' && cpuHeadroom >= 10 && memHeadroom >= 10;

      return {
        cloudId: c.id,
        cloudName: c.name,
        provider: c.provider,
        region: c.region,
        type: c.type,
        status: c.status,
        score: parseFloat(Math.max(0, Math.min(100, score)).toFixed(2)),
        eligible,
        metrics: {
          cpuUsed,
          memUsed,
          cpuHeadroom: parseFloat(cpuHeadroom.toFixed(1)),
          memHeadroom: parseFloat(memHeadroom.toFixed(1)),
          latencyMs: latency,
          pktLoss
        },
        rationale: eligible
          ? `CPU headroom ${cpuHeadroom.toFixed(0)}%, Mem headroom ${memHeadroom.toFixed(0)}%, Latency ${latency}ms`
          : `Insufficient capacity or cloud unavailable (${c.status})`
      };
    })
    .sort((a, b) => b.score - a.score);

  const recommended = candidates.find(c => c.eligible) || candidates[0] || null;

  return {
    vnfType,
    requirements: { minCpu: reqCpu, minMemory: reqMem, maxLatencyMs, preferredType },
    recommended,
    candidates,
    evaluatedAt: new Date().toISOString()
  };
}

module.exports = {
  evaluatePlacement
};
