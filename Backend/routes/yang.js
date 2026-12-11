const express = require('express');
const router  = express.Router();
const yang    = require('../models/yangModels');

// GET /api/yang/modules
router.get('/modules', (req, res) => res.json(yang.getModules()));

// GET /api/yang/modules/stats
router.get('/modules/stats', (req, res) => res.json(yang.getStats()));

// GET /api/yang/modules/:name
router.get('/modules/:name', (req, res) => {
  const m = yang.getModule(req.params.name);
  if (!m) return res.status(404).json({ error: 'Module not found' });
  res.json(m);
});

// POST /api/yang/validate
router.post('/validate', (req, res) => {
  const { module, data } = req.body;
  if (!module || data === undefined) return res.status(400).json({ error: 'module and data required' });
  const result = yang.validate(module, data);
  res.status(result.valid ? 200 : 422).json(result);
});

// GET /api/yang/datastore/:store
router.get('/datastore/:store', (req, res) => {
  if (!['running', 'candidate', 'operational'].includes(req.params.store))
    return res.status(400).json({ error: 'Invalid datastore' });
  res.json(yang.getDatastore(req.params.store));
});

// PATCH /api/yang/datastore/:store
router.patch('/datastore/:store', (req, res) => {
  if (!['running', 'candidate', 'operational'].includes(req.params.store))
    return res.status(400).json({ error: 'Invalid datastore' });
  res.json(yang.setDatastore(req.params.store, req.body));
});

module.exports = router;
