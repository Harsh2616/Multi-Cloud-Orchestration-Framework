const auth = require('../services/auth');
const env = require('../config/env');
const logger = require('../services/logger');

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    try {
      req.user = auth.verifyJwt(token);
      return next();
    } catch (err) {
      return res.status(401).json({ error: `Authentication failed: ${err.message}` });
    }
  }

  if (env.AUTH_REQUIRED) {
    return res.status(401).json({ error: 'Authorization Bearer token required' });
  }

  // When AUTH_REQUIRED is false, default to operator context for seamless local usage
  req.user = { sub: 'usr-admin', username: 'admin', role: 'admin', displayName: 'Nexora Ops Admin' };
  next();
}

function authorize(allowedRoles = []) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
    if (allowedRoles.length && !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: `Forbidden: requires role [${allowedRoles.join(', ')}]` });
    }
    next();
  };
}

function validateRequired(fields = []) {
  return (req, res, next) => {
    const missing = fields.filter(f => req.body[f] === undefined || req.body[f] === null || req.body[f] === '');
    if (missing.length) {
      return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
    }
    next();
  };
}

function errorHandler(err, req, res, next) {
  logger.error('Unhandled API error', {
    method: req.method,
    path: req.originalUrl,
    error: err.message
  });
  const status = err.statusCode || 500;
  res.status(status).json({
    error: status === 500 ? 'Internal server error' : err.message
  });
}

module.exports = {
  authenticate,
  authorize,
  validateRequired,
  errorHandler
};
