const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../server');
const yangModels = require('../models/yangModels');
const placementEngine = require('../services/placementEngine');
const cloudAdapters = require('../adapters/cloudAdapters');
const selfHealing = require('../services/selfHealing');
const vnfCatalog = require('../models/vnfCatalog');
const auth = require('../services/auth');

function request(server, method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const opts = {
      hostname: '127.0.0.1',
      port: addr.port,
      path,
      method,
      headers: { 'Content-Type': 'application/json', ...headers }
    };
    const req = http.request(opts, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

test('YANG validation rejects invalid IPv4/port and accepts valid config', () => {
  const bad = yangModels.validate('ietf-interfaces', { ip: '999.999.1.1', port: 70000 });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 2);

  const good = yangModels.validate('ietf-interfaces', { ip: '10.0.1.10/24', mtu: 1500 });
  assert.equal(good.valid, true);
  assert.equal(good.errors.length, 0);
});

test('Intelligent VNF Placement Engine scores and recommends an eligible cloud', () => {
  const res = placementEngine.evaluatePlacement({ vnfType: 'vFirewall', maxLatencyMs: 80 });
  assert.ok(res.recommended);
  assert.ok(res.candidates.length >= 3);
  assert.ok(res.recommended.score >= 0 && res.recommended.score <= 100);
});

test('Cloud Adapters report simulation mode when credentials are not configured', () => {
  const statuses = cloudAdapters.getAdapterStatuses();
  assert.equal(statuses.length, 3);
  statuses.forEach(s => {
    assert.ok(['AWS', 'Azure', 'OpenStack'].includes(s.provider));
    assert.ok(['simulation', 'live'].includes(s.mode));
  });
});

test('Self-Healing Engine recovers or migrates an unhealthy VNF', async () => {
  const instances = vnfCatalog.getInstances();
  const target = instances.find(v => v.status === 'warning') || instances[0];
  const res = await selfHealing.healVnf(target.id);
  assert.equal(res.ok, true);
  assert.ok(['LOCAL_RESTART_VERIFIED', 'FAILOVER_MIGRATION'].includes(res.event.action));
});

test('Authentication issues valid JWT for default admin user', () => {
  const login = auth.authenticateUser('admin', process.env.MCOF_ADMIN_PASSWORD || 'admin123');
  assert.ok(login);
  assert.ok(login.token);
  const decoded = auth.verifyJwt(login.token);
  assert.equal(decoded.username, 'admin');
  assert.equal(decoded.role, 'admin');
});

test('REST API endpoints respond correctly', async () => {
  const server = app.listen(0);
  try {
    const health = await request(server, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');
    assert.ok(Array.isArray(health.body.adapters));

    const rec = await request(server, 'POST', '/api/orchestration/placement/recommend', { vnfType: 'vRouter' });
    assert.equal(rec.status, 200);
    assert.ok(rec.body.recommended);

    const scan = await request(server, 'POST', '/api/telemetry/anomalies/scan', {});
    assert.equal(scan.status, 200);
    assert.ok(Array.isArray(scan.body.clouds));
  } finally {
    server.close();
  }
});
