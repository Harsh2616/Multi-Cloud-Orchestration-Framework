/**
 * Telemetry Engine — simulates live VNF & cloud metrics
 * Updates every 4 seconds. Consumers poll /api/telemetry/live
 */
const { v4: uuidv4 } = require('uuid');

// ── Dataset: realistic baseline per cloud ──────────────────────────────────
const CLOUD_BASELINES = {
  'cloud-aws':     { cpu: 58, memory: 52, network_in: 820, network_out: 640, latency: 12, pkt_loss: 0.02 },
  'cloud-azure':   { cpu: 46, memory: 61, network_in: 540, network_out: 410, latency: 18, pkt_loss: 0.05 },
  'cloud-private': { cpu: 34, memory: 44, network_in: 310, network_out: 280, latency: 3,  pkt_loss: 0.01 }
};

// ── Dataset: realistic baseline per VNF type ──────────────────────────────
const VNF_BASELINES = {
  vFirewall: { cpu: 30, memory: 38, throughput_gbps: 4.2,  connections: 18400, drops: 12    },
  vRouter:   { cpu: 18, memory: 24, throughput_gbps: 9.8,  connections: 0,     routes: 2840 },
  vLB:       { cpu: 45, memory: 55, throughput_gbps: 6.1,  connections: 42000, rps: 8200    },
  vVPN:      { cpu: 22, memory: 32, throughput_gbps: 1.8,  tunnels: 14,        pkt_loss: 0.03 },
  vWAN:      { cpu: 38, memory: 46, throughput_gbps: 12.4, sites: 8,           utilisation: 62 }
};

// ── Live state ─────────────────────────────────────────────────────────────
const cloudMetrics  = {};
const vnfMetrics    = {};
const eventLog      = [];
const alertLog      = [];

// 24-hour historical buckets (rolling)
const cloudHistory  = { 'cloud-aws': [], 'cloud-azure': [], 'cloud-private': [] };

// ── Helpers ────────────────────────────────────────────────────────────────
function jitter(base, pct = 0.12) {
  const delta = base * pct;
  return Math.max(0, parseFloat((base + (Math.random() - 0.5) * 2 * delta).toFixed(2)));
}
function spike(base, pct = 0.12, spikePct = 0.35) {
  // occasional spike
  const roll = Math.random();
  if (roll > 0.96) return parseFloat((base * (1 + spikePct)).toFixed(2));
  return jitter(base, pct);
}
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

// ── Initialise 24h history ─────────────────────────────────────────────────
Object.keys(cloudHistory).forEach(id => {
  const b = CLOUD_BASELINES[id];
  for (let h = 0; h < 24; h++) {
    cloudHistory[id].push({
      hour:    h,
      label:   `${String(h).padStart(2,'0')}:00`,
      cpu:     clamp(Math.round(jitter(b.cpu, 0.25)), 10, 95),
      memory:  clamp(Math.round(jitter(b.memory, 0.20)), 15, 90),
      network: clamp(Math.round(jitter(b.network_in / 10, 0.30)), 5, 100),
      latency: clamp(parseFloat(jitter(b.latency, 0.30).toFixed(1)), 1, 120)
    });
  }
});

// ── Seed initial metrics ───────────────────────────────────────────────────
function initCloudMetrics() {
  Object.entries(CLOUD_BASELINES).forEach(([id, b]) => {
    cloudMetrics[id] = {
      cpu:         clamp(Math.round(jitter(b.cpu)), 5, 95),
      memory:      clamp(Math.round(jitter(b.memory)), 5, 95),
      network_in:  jitter(b.network_in),
      network_out: jitter(b.network_out),
      latency:     parseFloat(jitter(b.latency).toFixed(1)),
      pkt_loss:    parseFloat(jitter(b.pkt_loss, 0.5).toFixed(3)),
      storage:     clamp(Math.round(jitter(40, 0.1)), 10, 90),
      updatedAt:   new Date().toISOString()
    };
  });
}

function initVnfMetrics(instances) {
  instances.forEach(v => {
    const b = VNF_BASELINES[v.type] || VNF_BASELINES.vRouter;
    vnfMetrics[v.id] = {
      cpu:          clamp(Math.round(jitter(b.cpu, 0.20)), 2, 95),
      memory:       clamp(Math.round(jitter(b.memory, 0.15)), 5, 90),
      throughput:   parseFloat(jitter(b.throughput_gbps, 0.18).toFixed(2)),
      connections:  b.connections ? Math.round(jitter(b.connections, 0.12)) : undefined,
      routes:       b.routes      ? Math.round(jitter(b.routes, 0.05))      : undefined,
      rps:          b.rps         ? Math.round(jitter(b.rps, 0.15))         : undefined,
      tunnels:      b.tunnels     ? Math.round(jitter(b.tunnels, 0.10))     : undefined,
      drops:        b.drops       ? Math.round(jitter(b.drops, 0.40))       : undefined,
      pkt_loss:     b.pkt_loss    ? parseFloat(jitter(b.pkt_loss, 0.5).toFixed(3)) : undefined,
      utilisation:  b.utilisation ? Math.round(jitter(b.utilisation, 0.10)) : undefined,
      uptime_sec:   Math.floor(Math.random() * 1000000) + 86400,
      status:       v.status,
      updatedAt:    new Date().toISOString()
    };
  });
}

// ── Tick: update live metrics ──────────────────────────────────────────────
const EVENT_TEMPLATES = [
  (c) => ({ level: 'info',    source: c, msg: `BGP session re-established on ${c}` }),
  (c) => ({ level: 'info',    source: c, msg: `OSPF route update received — ${Math.floor(Math.random()*200)+50} prefixes` }),
  (c) => ({ level: 'warn',    source: c, msg: `CPU spike detected on ${c} — ${Math.floor(Math.random()*20)+75}%` }),
  (c) => ({ level: 'info',    source: c, msg: `vVPN tunnel re-keyed (IKEv2) on ${c}` }),
  (c) => ({ level: 'info',    source: c, msg: `Load balancer health-check recovered — ${Math.floor(Math.random()*3)+1} backend(s)` }),
  (c) => ({ level: 'warn',    source: c, msg: `Packet loss elevated: ${(Math.random()*2+0.5).toFixed(2)}% on ${c}` }),
  (c) => ({ level: 'info',    source: c, msg: `SD-WAN path switch — failover to backup link on ${c}` }),
  (c) => ({ level: 'success', source: c, msg: `YANG config pushed successfully to ${c}` }),
  (c) => ({ level: 'info',    source: c, msg: `ONAP SO heartbeat acknowledged from ${c}` }),
  (c) => ({ level: 'error',   source: c, msg: `Latency threshold exceeded: ${(Math.random()*80+40).toFixed(0)}ms on ${c}` }),
  (c) => ({ level: 'info',    source: c, msg: `NAT table flushed — ${Math.floor(Math.random()*5000)+1000} entries cleared` }),
  (c) => ({ level: 'success', source: c, msg: `VNF instance auto-scaled (scale-out) on ${c}` })
];

const CLOUD_NAMES = ['AWS US-East', 'Azure West Europe', 'Private Cloud DC1'];

function tick(instances) {
  const now = new Date().toISOString();

  // Update cloud metrics
  Object.entries(CLOUD_BASELINES).forEach(([id, b]) => {
    const prev = cloudMetrics[id] || {};
    cloudMetrics[id] = {
      cpu:         clamp(Math.round(spike(b.cpu, 0.10, 0.30)), 5, 98),
      memory:      clamp(Math.round(jitter(b.memory, 0.08)), 5, 95),
      network_in:  parseFloat(spike(b.network_in, 0.15, 0.40).toFixed(1)),
      network_out: parseFloat(jitter(b.network_out, 0.12).toFixed(1)),
      latency:     clamp(parseFloat(spike(b.latency, 0.20, 0.60).toFixed(1)), 1, 200),
      pkt_loss:    clamp(parseFloat(jitter(b.pkt_loss, 0.50).toFixed(4)), 0, 5),
      storage:     prev.storage || 40,
      updatedAt:   now
    };
    // Alerts
    if (cloudMetrics[id].cpu > 85)     pushAlert('warn',  `High CPU on ${id}: ${cloudMetrics[id].cpu}%`);
    if (cloudMetrics[id].latency > 60)  pushAlert('error', `High latency on ${id}: ${cloudMetrics[id].latency}ms`);
  });

  // Update VNF metrics
  instances.forEach(v => {
    if (v.status === 'stopped') return;
    const b = VNF_BASELINES[v.type] || VNF_BASELINES.vRouter;
    const prev = vnfMetrics[v.id] || {};
    vnfMetrics[v.id] = {
      cpu:         clamp(Math.round(spike(b.cpu, 0.12, 0.28)), 1, 98),
      memory:      clamp(Math.round(jitter(b.memory, 0.08)), 5, 95),
      throughput:  parseFloat(jitter(b.throughput_gbps, 0.15).toFixed(2)),
      connections: b.connections ? Math.round(spike(b.connections, 0.12, 0.25)) : undefined,
      routes:      b.routes      ? Math.round(jitter(b.routes, 0.03))            : undefined,
      rps:         b.rps         ? Math.round(spike(b.rps, 0.15, 0.30))          : undefined,
      tunnels:     b.tunnels     ? prev.tunnels || b.tunnels                      : undefined,
      drops:       b.drops       ? Math.round(spike(b.drops, 0.40, 1.0))         : undefined,
      pkt_loss:    b.pkt_loss    ? clamp(parseFloat(jitter(b.pkt_loss,0.5).toFixed(4)),0,5) : undefined,
      utilisation: b.utilisation ? clamp(Math.round(jitter(b.utilisation,0.10)),0,100) : undefined,
      uptime_sec:  (prev.uptime_sec || 0) + 4,
      status:      v.status,
      updatedAt:   now
    };
  });

  // Random event ~30% chance per tick
  if (Math.random() < 0.30) {
    const cloud = CLOUD_NAMES[Math.floor(Math.random() * CLOUD_NAMES.length)];
    const tmpl  = EVENT_TEMPLATES[Math.floor(Math.random() * EVENT_TEMPLATES.length)];
    const ev    = tmpl(cloud);
    ev.id        = uuidv4();
    ev.timestamp = now;
    eventLog.unshift(ev);
    if (eventLog.length > 120) eventLog.pop();
  }

  // Rolling history (keep last 24 points per cloud)
  Object.keys(cloudHistory).forEach(id => {
    const m = cloudMetrics[id];
    if (!m) return;
    cloudHistory[id].push({
      label:   new Date().toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit', second:'2-digit' }),
      cpu:     m.cpu,
      memory:  m.memory,
      network: Math.round(m.network_in / 10),
      latency: m.latency
    });
    if (cloudHistory[id].length > 30) cloudHistory[id].shift();
  });
}

function pushAlert(level, msg) {
  alertLog.unshift({ id: uuidv4(), level, msg, ts: new Date().toISOString() });
  if (alertLog.length > 50) alertLog.pop();
}

// ── Inter-cloud latency matrix (ms) ───────────────────────────────────────
function getLatencyMatrix() {
  return {
    'AWS US-East → Azure West Europe':  parseFloat((jitter(42, 0.08)).toFixed(1)),
    'AWS US-East → Private Cloud DC1':  parseFloat((jitter(28, 0.10)).toFixed(1)),
    'Azure West Europe → Private Cloud DC1': parseFloat((jitter(35, 0.09)).toFixed(1))
  };
}

// ── Throughput summary (Gbps) ─────────────────────────────────────────────
function getThroughputSummary() {
  return {
    total_ingress:  parseFloat((Object.values(cloudMetrics).reduce((s, m) => s + (m.network_in || 0), 0) / 1000).toFixed(2)),
    total_egress:   parseFloat((Object.values(cloudMetrics).reduce((s, s2) => s + (s2.network_out || 0), 0) / 1000).toFixed(2)),
    peak_cloud:     Object.entries(cloudMetrics).sort((a,b) => b[1].network_in - a[1].network_in)[0]?.[0] || '—'
  };
}

module.exports = {
  init: (instances) => {
    initCloudMetrics();
    initVnfMetrics(instances);
    setInterval(() => tick(instances), 4000);
  },
  getCloudMetrics:     ()  => cloudMetrics,
  getCloudMetric:      (id)=> cloudMetrics[id] || null,
  getVnfMetrics:       ()  => vnfMetrics,
  getVnfMetric:        (id)=> vnfMetrics[id] || null,
  getEvents:           ()  => eventLog,
  getAlerts:           ()  => alertLog,
  getHistory:          (id)=> cloudHistory[id] || [],
  getAllHistory:        ()  => cloudHistory,
  getLatencyMatrix:    ()  => getLatencyMatrix(),
  getThroughputSummary:()  => getThroughputSummary(),
  getLiveSnapshot: () => ({
    clouds:    cloudMetrics,
    latency:   getLatencyMatrix(),
    throughput:getThroughputSummary(),
    alerts:    alertLog.slice(0, 5),
    events:    eventLog.slice(0, 10),
    updatedAt: new Date().toISOString()
  })
};
