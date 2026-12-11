const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const env = require('../config/env');
const db = require('./db');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(input) {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8');
}

function signJwt(payload) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + env.JWT_EXPIRES_IN_SEC }));
  const sig = crypto.createHmac('sha256', env.JWT_SECRET).update(`${header}.${body}`).digest('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed token');
  const [header, body, sig] = parts;
  const expected = crypto.createHmac('sha256', env.JWT_SECRET).update(`${header}.${body}`).digest('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    throw new Error('Invalid token signature');
  }
  const payload = JSON.parse(base64UrlDecode(body));
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('Token expired');
  }
  return payload;
}

// Default RBAC users (passwords can be overridden via env)
const users = [
  {
    id: 'usr-admin',
    username: 'admin',
    passwordHash: hashPassword(process.env.MCOF_ADMIN_PASSWORD || 'admin123'),
    role: 'admin',
    displayName: 'Nexora Ops Admin'
  },
  {
    id: 'usr-operator',
    username: 'operator',
    passwordHash: hashPassword(process.env.MCOF_OPERATOR_PASSWORD || 'operator123'),
    role: 'operator',
    displayName: 'Cloud Operator'
  },
  {
    id: 'usr-viewer',
    username: 'viewer',
    passwordHash: hashPassword(process.env.MCOF_VIEWER_PASSWORD || 'viewer123'),
    role: 'viewer',
    displayName: 'Read-Only Auditor'
  }
];

function authenticateUser(username, password) {
  const user = users.find(u => u.username === username);
  if (!user || !verifyPassword(password, user.passwordHash)) return null;
  const token = signJwt({ sub: user.id, username: user.username, role: user.role, displayName: user.displayName });
  return {
    token,
    user: { id: user.id, username: user.username, role: user.role, displayName: user.displayName }
  };
}

async function recordAudit(actor, role, action, resource, details = {}, status = 'success') {
  const entry = {
    id: uuidv4(),
    timestamp: new Date().toISOString(),
    actor: actor || 'system',
    role: role || 'system',
    action,
    resource,
    details,
    status
  };
  await db.appendAuditLog(entry);
  return entry;
}

module.exports = {
  signJwt,
  verifyJwt,
  authenticateUser,
  recordAudit,
  listUsers: () => users.map(({ id, username, role, displayName }) => ({ id, username, role, displayName }))
};
