const express = require('express');
const router  = express.Router();
const clouds  = require('../models/cloudState');

// GET /api/clouds
router.get('/', (req, res) => res.json(clouds.getClouds()));

// GET /api/clouds/stats
router.get('/stats', (req, res) => res.json(clouds.getStats()));

// GET /api/clouds/:id
router.get('/:id', (req, res) => {
  const c = clouds.getCloud(req.params.id);
  if (!c) return res.status(404).json({ error: 'Cloud not found' });
  res.json(c);
});

// GET /api/clouds/:id/history
router.get('/:id/history', (req, res) => {
  res.json(clouds.getHistory(req.params.id));
});

// POST /api/clouds
router.post('/', (req, res) => {
  const { name, provider, region, type, endpoint } = req.body;
  if (!name || !provider || !region) return res.status(400).json({ error: 'name, provider, region required' });
  res.status(201).json(clouds.addCloud({ name, provider, region, type: type || 'public', endpoint: endpoint || '', resources: { cpu: 0, memory: 0, storage: 0, network: 0 } }));
});

// PATCH /api/clouds/:id
router.patch('/:id', (req, res) => {
  const updated = clouds.updateCloud(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Cloud not found' });
  res.json(updated);
});

// DELETE /api/clouds/:id
router.delete('/:id', (req, res) => {
  if (!clouds.deleteCloud(req.params.id)) return res.status(404).json({ error: 'Cloud not found' });
  res.json({ message: 'Cloud removed' });
});

module.exports = router;
