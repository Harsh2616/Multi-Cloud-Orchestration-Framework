const express   = require('express');
const router    = express.Router();
const telemetry = require('../services/telemetry');
const anomalyService = require('../services/anomalyService');
const vnfCatalog = require('../models/vnfCatalog');

// GET /api/telemetry/live — full live snapshot (polled every 4s by frontend)
router.get('/live', (req, res) => res.json(telemetry.getLiveSnapshot()));

// GET /api/telemetry/clouds — per-cloud live metrics
router.get('/clouds', (req, res) => res.json(telemetry.getCloudMetrics()));

// GET /api/telemetry/clouds/:id — single cloud metrics
router.get('/clouds/:id', (req, res) => {
  const m = telemetry.getCloudMetric(req.params.id);
  if (!m) return res.status(404).json({ error: 'Cloud metrics not found' });
  res.json(m);
});

// GET /api/telemetry/clouds/:id/history — rolling 30-point history
router.get('/clouds/:id/history', (req, res) => {
  res.json(telemetry.getHistory(req.params.id));
});

// GET /api/telemetry/vnf — all VNF live metrics
router.get('/vnf', (req, res) => res.json(telemetry.getVnfMetrics()));

// GET /api/telemetry/vnf/:id — single VNF metrics
router.get('/vnf/:id', (req, res) => {
  const m = telemetry.getVnfMetric(req.params.id);
  if (!m) return res.status(404).json({ error: 'VNF metrics not found' });
  res.json(m);
});

// GET /api/telemetry/events — live event log
router.get('/events', (req, res) => {
  const limit = parseInt(req.query.limit) || 30;
  res.json(telemetry.getEvents().slice(0, limit));
});

// GET /api/telemetry/alerts — active alerts
router.get('/alerts', (req, res) => res.json(telemetry.getAlerts()));

// GET /api/telemetry/latency — inter-cloud latency matrix
router.get('/latency', (req, res) => res.json(telemetry.getLatencyMatrix()));

// GET /api/telemetry/throughput — throughput summary
router.get('/throughput', (req, res) => res.json(telemetry.getThroughputSummary()));

// GET /api/telemetry/anomalies — latest ML anomaly analysis
router.get('/anomalies', (req, res) => {
  res.json(anomalyService.getLatestAnalysis());
});

// POST /api/telemetry/anomalies/scan — run on-demand Scikit-learn anomaly scan
router.post('/anomalies/scan', async (req, res, next) => {
  try {
    const cloudMetrics = Object.entries(telemetry.getCloudMetrics()).map(([id, m]) => ({ id, ...m }));
    const vnfMetricsMap = telemetry.getVnfMetrics();
    const vnfs = vnfCatalog.getInstances().map(v => ({
      id: v.id,
      name: v.name,
      status: v.status,
      ...(vnfMetricsMap[v.id] || { cpu: v.cpu, memory: v.memory, throughput: 5, pkt_loss: 0.01 })
    }));
    const result = await anomalyService.analyze(cloudMetrics, vnfs);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// GET /api/telemetry/incidents — active & resolved incidents
router.get('/incidents', (req, res) => {
  res.json(anomalyService.getIncidents());
});

module.exports = router;
