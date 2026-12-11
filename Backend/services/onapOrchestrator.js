/**
 * ONAP SO (Service Orchestrator) — simulates ONAP SO REST API behaviour.
 * Handles VNF service chain lifecycle: instantiate → configure → activate → delete.
 */
const { v4: uuidv4 } = require('uuid');
const placementEngine = require('./placementEngine');
const cloudAdapters = require('../adapters/cloudAdapters');
const cloudState = require('../models/cloudState');
const yangModels = require('../models/yangModels');
const selfHealing = require('./selfHealing');
const logger = require('./logger');

// Pre-defined service chain templates
const TEMPLATES = [
  {
    id: 'tmpl-cloud-connect',
    name: 'Multi-Cloud Connectivity',
    description: 'vVPN → vRouter → vWAN: secure overlay across AWS, Azure and Private cloud',
    vnfSequence: ['vVPN', 'vRouter', 'vWAN'],
    category: 'connectivity',
    estimatedSec: 12
  },
  {
    id: 'tmpl-edge-security',
    name: 'Edge Security Chain',
    description: 'vFirewall → vRouter: perimeter defence on each cloud edge',
    vnfSequence: ['vFirewall', 'vRouter'],
    category: 'security',
    estimatedSec: 8
  },
  {
    id: 'tmpl-app-delivery',
    name: 'Application Delivery',
    description: 'vLB → vFirewall → vRouter: scalable app delivery with firewall protection',
    vnfSequence: ['vLB', 'vFirewall', 'vRouter'],
    category: 'application',
    estimatedSec: 10
  },
  {
    id: 'tmpl-wan-opt',
    name: 'WAN Optimisation',
    description: 'vWAN → vRouter → vLB: distributed WAN optimisation with load balancing',
    vnfSequence: ['vWAN', 'vRouter', 'vLB'],
    category: 'wan',
    estimatedSec: 14
  },
  {
    id: 'tmpl-full-stack',
    name: 'Full Network Stack',
    description: 'vVPN → vFirewall → vRouter → vLB → vWAN: complete multi-cloud network stack',
    vnfSequence: ['vVPN', 'vFirewall', 'vRouter', 'vLB', 'vWAN'],
    category: 'full-stack',
    estimatedSec: 20
  }
];

// Active service chains
const chains = [
  {
    id: uuidv4(),
    templateId: 'tmpl-cloud-connect',
    name: 'prod-cloud-connect',
    description: 'Production multi-cloud connectivity',
    vnfSequence: ['vVPN', 'vRouter', 'vWAN'],
    clouds: ['AWS US-East', 'Azure West Europe', 'Private Cloud DC1'],
    status: 'active',
    createdAt: new Date(Date.now() - 15 * 86400000).toISOString()
  },
  {
    id: uuidv4(),
    templateId: 'tmpl-edge-security',
    name: 'prod-edge-fw',
    description: 'Edge firewall on AWS and Azure',
    vnfSequence: ['vFirewall', 'vRouter'],
    clouds: ['AWS US-East', 'Azure West Europe'],
    status: 'active',
    createdAt: new Date(Date.now() - 10 * 86400000).toISOString()
  },
  {
    id: uuidv4(),
    templateId: 'tmpl-app-delivery',
    name: 'prod-app-delivery',
    description: 'App delivery on private cloud',
    vnfSequence: ['vLB', 'vFirewall', 'vRouter'],
    clouds: ['Private Cloud DC1'],
    status: 'active',
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString()
  }
];

// Service orders log
const orders = [];

function simulateOrder(orderId, delayMs) {
  const order = orders.find(o => o.requestId === orderId);
  if (!order) return;
  setTimeout(async () => {
    order.status = 'IN_PROGRESS';
    order.message = 'Evaluating placement & orchestrating VNF chain…';

    // Dynamic multi-cloud placement if clouds not explicitly pinned
    if (order.action === 'CREATE' && (!order.clouds || order.clouds.length === 0 || order.autoPlace)) {
      const placements = [];
      const selectedClouds = new Set();
      for (const vnfType of (order.vnfSequence || [])) {
        const evalRes = placementEngine.evaluatePlacement({ vnfType });
        if (evalRes.recommended) {
          selectedClouds.add(evalRes.recommended.cloudName);
          const cloudObj = cloudState.getCloud(evalRes.recommended.cloudId);
          const adapter = cloudAdapters.getAdapter(evalRes.recommended.provider);
          const deployRes = await adapter.deployVnf(cloudObj, { name: `${order.chainName}-${vnfType}`, type: vnfType });
          placements.push({
            vnfType,
            cloudId: evalRes.recommended.cloudId,
            cloudName: evalRes.recommended.cloudName,
            score: evalRes.recommended.score,
            mode: deployRes.mode
          });
        }
      }
      order.clouds = Array.from(selectedClouds);
      order.placements = placements;
    }
  }, 1200);

  setTimeout(() => {
    order.status = 'COMPLETE';
    order.message = order.placements?.length
      ? `Service chain deployed across ${order.clouds.join(', ')} (${order.placements[0].mode} mode)`
      : 'Service chain successfully deployed';
    order.completedAt = new Date().toISOString();
    if (order.action === 'CREATE') {
      chains.push({
        id: uuidv4(),
        templateId: order.templateId,
        name: order.chainName,
        description: order.description || '',
        vnfSequence: order.vnfSequence || [],
        clouds: order.clouds || [],
        placements: order.placements || [],
        status: 'active',
        createdAt: new Date().toISOString()
      });
    }
    logger.info('Orchestration order completed', { requestId: order.requestId, action: order.action, clouds: order.clouds });
  }, Math.min(delayMs, 4500));
}

module.exports = {
  getTemplates: () => TEMPLATES,

  getChains: () => chains,
  getChain:  (id) => chains.find(c => c.id === id),

  deleteChain: (id) => {
    const i = chains.findIndex(c => c.id === id);
    if (i === -1) return false;
    chains.splice(i, 1);
    return true;
  },

  submitOrder: (data) => {
    // Pre-orchestration YANG validation if yangConfig is provided
    if (data.yangConfig && data.yangConfig.module) {
      const yangRes = yangModels.validate(data.yangConfig.module, data.yangConfig.data || {});
      if (!yangRes.valid) {
        const err = new Error(`YANG pre-orchestration validation failed: ${yangRes.errors.join('; ')}`);
        err.statusCode = 422;
        throw err;
      }
    }

    const tmpl  = TEMPLATES.find(t => t.id === data.templateId);
    const order = {
      requestId:   uuidv4(),
      action:      'CREATE',
      chainName:   data.name,
      description: data.description || '',
      templateId:  data.templateId,
      vnfSequence: data.vnfSequence || tmpl?.vnfSequence || [],
      clouds:      data.clouds || [],
      autoPlace:   data.autoPlace !== false,
      status:      'PENDING',
      message:     'Request accepted',
      submittedAt: new Date().toISOString(),
      completedAt: null
    };
    orders.push(order);
    simulateOrder(order.requestId, (tmpl?.estimatedSec || 10) * 1000);
    return order;
  },

  getOrders:   () => orders,
  getOrder:    (id) => orders.find(o => o.requestId === id),

  scaleVnf: (vnfId, direction) => {
    const order = {
      requestId:   uuidv4(),
      action:      `SCALE_${direction.toUpperCase()}`,
      vnfId,
      status:      'PENDING',
      message:     `Scale-${direction} submitted`,
      submittedAt: new Date().toISOString(),
      completedAt: null
    };
    orders.push(order);
    simulateOrder(order.requestId, 4000);
    return order;
  },

  healVnf: (vnfId) => {
    const order = {
      requestId:   uuidv4(),
      action:      'HEAL',
      vnfId,
      status:      'PENDING',
      message:     'Self-healing workflow initiated',
      submittedAt: new Date().toISOString(),
      completedAt: null
    };
    orders.push(order);
    selfHealing.healVnf(vnfId).then(res => {
      order.status = res.ok ? 'COMPLETE' : 'FAILED';
      order.message = res.event ? res.event.details : (res.error || 'Healing finished');
      order.completedAt = new Date().toISOString();
    }).catch(err => {
      order.status = 'FAILED';
      order.message = err.message;
      order.completedAt = new Date().toISOString();
    });
    return order;
  },

  getStats: () => ({
    activeChains:  chains.length,
    totalOrders:   orders.length,
    pending:       orders.filter(o => o.status === 'PENDING').length,
    inProgress:    orders.filter(o => o.status === 'IN_PROGRESS').length,
    completed:     orders.filter(o => o.status === 'COMPLETE').length,
    failed:        orders.filter(o => o.status === 'FAILED').length
  })
};
