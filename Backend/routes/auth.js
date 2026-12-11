const express = require('express');
const router = express.Router();
const auth = require('../services/auth');
const db = require('../services/db');
const { authenticate, authorize, validateRequired } = require('../middleware/authMiddleware');

// POST /api/auth/login
router.post('/login', validateRequired(['username', 'password']), async (req, res) => {
  const { username, password } = req.body;
  const result = auth.authenticateUser(username, password);
  if (!result) {
    await auth.recordAudit(username, 'unknown', 'LOGIN_FAILED', 'auth', {}, 'failed');
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  await auth.recordAudit(result.user.username, result.user.role, 'LOGIN_SUCCESS', 'auth', {}, 'success');
  res.json(result);
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

// GET /api/auth/users (admin only)
router.get('/users', authenticate, authorize(['admin']), (req, res) => {
  res.json(auth.listUsers());
});

// GET /api/auth/audit-logs
router.get('/audit-logs', authenticate, authorize(['admin', 'operator']), async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
  const logs = await db.getAuditLogs(limit);
  res.json(logs);
});

module.exports = router;
