const express = require('express');
const router  = express.Router();
const onap    = require('../services/onapOrchestrator');
const placementEngine = require('../services/placementEngine');
const cloudAdapters = require('../adapters/cloudAdapters');
const selfHealing = require('../services/selfHealing');

// GET /api/orchestration/templates
router.get('/templates', (req, res) => res.json(onap.getTemplates()));

// GET /api/orchestration/chains
router.get('/chains', (req, res) => res.json(onap.getChains()));

// GET /api/orchestration/chains/:id
router.get('/chains/:id', (req, res) => {
  const c = onap.getChain(req.params.id);
  if (!c) return res.status(404).json({ error: 'Chain not found' });
  res.json(c);
});

// DELETE /api/orchestration/chains/:id
router.delete('/chains/:id', (req, res) => {
  if (!onap.deleteChain(req.params.id)) return res.status(404).json({ error: 'Chain not found' });
  res.json({ message: 'Service chain deleted' });
});

// POST /api/orchestration/orders
router.post('/orders', (req, res) => {
  const { name, templateId, clouds } = req.body;
  if (!name || !templateId) return res.status(400).json({ error: 'name and templateId required' });
  res.status(202).json(onap.submitOrder({ ...req.body, clouds: clouds || [] }));
});

// GET /api/orchestration/orders
router.get('/orders', (req, res) => res.json(onap.getOrders()));

// GET /api/orchestration/orders/:id
router.get('/orders/:id', (req, res) => {
  const o = onap.getOrder(req.params.id);
  if (!o) return res.status(404).json({ error: 'Order not found' });
  res.json(o);
});

// POST /api/orchestration/vnf/:id/scale
router.post('/vnf/:id/scale', (req, res) => {
  const { direction } = req.body;
  if (!['in', 'out'].includes(direction)) return res.status(400).json({ error: "direction must be 'in' or 'out'" });
  res.status(202).json(onap.scaleVnf(req.params.id, direction));
});

// POST /api/orchestration/vnf/:id/heal
router.post('/vnf/:id/heal', (req, res) => {
  res.status(202).json(onap.healVnf(req.params.id));
});

// GET /api/orchestration/stats
router.get('/stats', (req, res) => res.json(onap.getStats()));

// POST /api/orchestration/placement/recommend
router.post('/placement/recommend', (req, res) => {
  res.json(placementEngine.evaluatePlacement(req.body || {}));
});

// GET /api/orchestration/adapters
router.get('/adapters', (req, res) => {
  res.json(cloudAdapters.getAdapterStatuses());
});

// GET /api/orchestration/healing/history
router.get('/healing/history', (req, res) => {
  res.json(selfHealing.getHistory());
});

// POST /api/orchestration/healing/run
router.post('/healing/run', async (req, res, next) => {
  try {
    const results = await selfHealing.runAutoHealingCycle();
    res.json({ healedCount: results.filter(r => r.ok).length, results });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
