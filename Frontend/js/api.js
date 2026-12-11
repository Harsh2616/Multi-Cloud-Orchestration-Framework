/**
 * REST API Client — all backend calls go through here
 */
const API_BASE = '/api';

const Api = (() => {
  async function req(path, opts = {}) {
    const token = localStorage.getItem('mcof_token');
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(API_BASE + path, {
      ...opts,
      headers
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { msg = (await res.json()).error || msg; } catch (_) {}
      throw new Error(msg);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  const get   = p       => req(p);
  const post  = (p, b)  => req(p, { method: 'POST',   body: JSON.stringify(b) });
  const patch = (p, b)  => req(p, { method: 'PATCH',  body: JSON.stringify(b) });
  const del   = p       => req(p, { method: 'DELETE' });

  return {
    health: () => get('/health'),

    clouds: {
      list:    ()        => get('/clouds'),
      stats:   ()        => get('/clouds/stats'),
      get:     id        => get(`/clouds/${id}`),
      history: id        => get(`/clouds/${id}/history`),
      create:  data      => post('/clouds', data),
      update:  (id, d)   => patch(`/clouds/${id}`, d),
      delete:  id        => del(`/clouds/${id}`)
    },

    vnf: {
      catalog:   ()          => get('/vnf/catalog'),
      stats:     ()          => get('/vnf/instances/stats'),
      instances: (q = {})    => get('/vnf/instances?' + new URLSearchParams(q)),
      get:       id          => get(`/vnf/instances/${id}`),
      create:    data        => post('/vnf/instances', data),
      update:    (id, d)     => patch(`/vnf/instances/${id}`, d),
      delete:    id          => del(`/vnf/instances/${id}`),
      start:     id          => post(`/vnf/instances/${id}/start`),
      stop:      id          => post(`/vnf/instances/${id}/stop`)
    },

    auth: {
      login:     (username, password) => post('/auth/login', { username, password }),
      me:        ()                   => get('/auth/me'),
      auditLogs: (limit = 50)         => get(`/auth/audit-logs?limit=${limit}`)
    },

    orchestration: {
      templates:          ()         => get('/orchestration/templates'),
      chains:             ()         => get('/orchestration/chains'),
      chain:              id         => get(`/orchestration/chains/${id}`),
      delChain:           id         => del(`/orchestration/chains/${id}`),
      orders:             ()         => get('/orchestration/orders'),
      submit:             data       => post('/orchestration/orders', data),
      orderStatus:        id         => get(`/orchestration/orders/${id}`),
      scale:              (id, dir)  => post(`/orchestration/vnf/${id}/scale`, { direction: dir }),
      heal:               id         => post(`/orchestration/vnf/${id}/heal`),
      stats:              ()         => get('/orchestration/stats'),
      recommendPlacement: (req)      => post('/orchestration/placement/recommend', req),
      adapters:           ()         => get('/orchestration/adapters'),
      healingHistory:     ()         => get('/orchestration/healing/history'),
      runHealing:         ()         => post('/orchestration/healing/run', {})
    },

    yang: {
      modules:  ()           => get('/yang/modules'),
      stats:    ()           => get('/yang/modules/stats'),
      module:   name         => get(`/yang/modules/${name}`),
      validate: (mod, data)  => post('/yang/validate', { module: mod, data }),
      datastore:(store)      => get(`/yang/datastore/${store}`)
    },

    telemetry: {
      live:          ()   => get('/telemetry/live'),
      clouds:        ()   => get('/telemetry/clouds'),
      cloud:         id   => get(`/telemetry/clouds/${id}`),
      cloudHist:     id   => get(`/telemetry/clouds/${id}/history`),
      vnf:           ()   => get('/telemetry/vnf'),
      vnfOne:        id   => get(`/telemetry/vnf/${id}`),
      events:        (n)  => get(`/telemetry/events?limit=${n || 30}`),
      alerts:        ()   => get('/telemetry/alerts'),
      latency:       ()   => get('/telemetry/latency'),
      throughput:    ()   => get('/telemetry/throughput'),
      anomalies:     ()   => get('/telemetry/anomalies'),
      scanAnomalies: ()   => post('/telemetry/anomalies/scan', {}),
      incidents:     ()   => get('/telemetry/incidents')
    }
  };
})();
