const express = require('express');
const router  = express.Router();
const catalog = require('../models/vnfCatalog');

// GET /api/vnf/catalog
router.get('/catalog', (req, res) => res.json(catalog.getCatalog()));

// GET /api/vnf/catalog/:type
router.get('/catalog/:type', (req, res) => {
  const t = catalog.getVnfType(req.params.type);
  if (!t) return res.status(404).json({ error: 'VNF type not found' });
  res.json(t);
});

// GET /api/vnf/instances/stats
router.get('/instances/stats', (req, res) => res.json(catalog.getStats()));

// GET /api/vnf/instances
router.get('/instances', (req, res) => {
  let list = catalog.getInstances();
  if (req.query.cloudId) list = list.filter(i => i.cloudId === req.query.cloudId);
  if (req.query.status)  list = list.filter(i => i.status  === req.query.status);
  if (req.query.type)    list = list.filter(i => i.type    === req.query.type);
  res.json(list);
});

// GET /api/vnf/instances/:id
router.get('/instances/:id', (req, res) => {
  const i = catalog.getInstance(req.params.id);
  if (!i) return res.status(404).json({ error: 'Instance not found' });
  res.json(i);
});

// POST /api/vnf/instances
router.post('/instances', (req, res) => {
  const { type, name, cloud, cloudId } = req.body;
  if (!type || !name || !cloud) return res.status(400).json({ error: 'type, name, cloud required' });
  try { res.status(201).json(catalog.createInstance(req.body)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// PATCH /api/vnf/instances/:id
router.patch('/instances/:id', (req, res) => {
  const u = catalog.updateInstance(req.params.id, req.body);
  if (!u) return res.status(404).json({ error: 'Instance not found' });
  res.json(u);
});

// DELETE /api/vnf/instances/:id
router.delete('/instances/:id', (req, res) => {
  if (!catalog.deleteInstance(req.params.id)) return res.status(404).json({ error: 'Instance not found' });
  res.json({ message: 'VNF terminated' });
});

// POST /api/vnf/instances/:id/start
router.post('/instances/:id/start', (req, res) => {
  const u = catalog.updateInstance(req.params.id, { status: 'running' });
  if (!u) return res.status(404).json({ error: 'Instance not found' });
  res.json(u);
});

// POST /api/vnf/instances/:id/stop
router.post('/instances/:id/stop', (req, res) => {
  const u = catalog.updateInstance(req.params.id, { status: 'stopped', cpu: 0, memory: 0 });
  if (!u) return res.status(404).json({ error: 'Instance not found' });
  res.json(u);
});

module.exports = router;
