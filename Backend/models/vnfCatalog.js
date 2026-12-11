const { v4: uuidv4 } = require('uuid');

// 5 VNF types relevant to multi-cloud orchestration
const VNF_TYPES = {
  vFirewall: {
    type: 'vFirewall', name: 'Virtual Firewall',
    vendor: 'OpenFW', version: '3.2.1',
    minCpu: 2, minMemory: 4,
    description: 'Stateful packet inspection and zone-based firewall',
    capabilities: ['stateful-inspection', 'zone-policy', 'rate-limiting']
  },
  vRouter: {
    type: 'vRouter', name: 'Virtual Router',
    vendor: 'VyOS', version: '1.4.0',
    minCpu: 2, minMemory: 2,
    description: 'BGP/OSPF dynamic routing and MPLS',
    capabilities: ['bgp', 'ospf', 'mpls', 'static-routing']
  },
  vLB: {
    type: 'vLB', name: 'Virtual Load Balancer',
    vendor: 'HAProxy', version: '2.8.0',
    minCpu: 2, minMemory: 4,
    description: 'L4/L7 load balancing with health checks',
    capabilities: ['round-robin', 'least-connections', 'ssl-termination', 'health-check']
  },
  vVPN: {
    type: 'vVPN', name: 'Virtual VPN Gateway',
    vendor: 'StrongSwan', version: '5.9.11',
    minCpu: 2, minMemory: 4,
    description: 'IPSec/IKEv2 site-to-site and remote-access VPN',
    capabilities: ['ipsec', 'ikev2', 'site-to-site', 'remote-access']
  },
  vWAN: {
    type: 'vWAN', name: 'Virtual WAN',
    vendor: 'OpenSDWAN', version: '4.0.2',
    minCpu: 4, minMemory: 8,
    description: 'SD-WAN with QoS and multi-path routing across clouds',
    capabilities: ['sd-wan', 'qos', 'multipath', 'wan-optimization']
  }
};

// Deployed VNF instances
const instances = [
  { id: uuidv4(), type: 'vFirewall', name: 'fw-aws-01',     cloudId: 'cloud-aws',     cloud: 'AWS US-East',       status: 'running', cpu: 32, memory: 40, uptime: '12d 4h',  ip: '10.0.1.10' },
  { id: uuidv4(), type: 'vRouter',   name: 'rt-aws-01',     cloudId: 'cloud-aws',     cloud: 'AWS US-East',       status: 'running', cpu: 18, memory: 22, uptime: '12d 4h',  ip: '10.0.1.1'  },
  { id: uuidv4(), type: 'vLB',       name: 'lb-aws-01',     cloudId: 'cloud-aws',     cloud: 'AWS US-East',       status: 'running', cpu: 45, memory: 55, uptime: '8d 2h',   ip: '10.0.1.5'  },
  { id: uuidv4(), type: 'vVPN',      name: 'vpn-aws-01',    cloudId: 'cloud-aws',     cloud: 'AWS US-East',       status: 'running', cpu: 20, memory: 30, uptime: '12d 4h',  ip: '10.0.1.20' },
  { id: uuidv4(), type: 'vWAN',      name: 'wan-aws-01',    cloudId: 'cloud-aws',     cloud: 'AWS US-East',       status: 'warning', cpu: 82, memory: 75, uptime: '5d 1h',   ip: '10.0.1.30' },
  { id: uuidv4(), type: 'vFirewall', name: 'fw-azure-01',   cloudId: 'cloud-azure',   cloud: 'Azure West Europe', status: 'running', cpu: 28, memory: 35, uptime: '20d 6h',  ip: '10.1.0.10' },
  { id: uuidv4(), type: 'vRouter',   name: 'rt-azure-01',   cloudId: 'cloud-azure',   cloud: 'Azure West Europe', status: 'running', cpu: 15, memory: 20, uptime: '20d 6h',  ip: '10.1.0.1'  },
  { id: uuidv4(), type: 'vLB',       name: 'lb-azure-01',   cloudId: 'cloud-azure',   cloud: 'Azure West Europe', status: 'running', cpu: 50, memory: 60, uptime: '10d 3h',  ip: '10.1.0.5'  },
  { id: uuidv4(), type: 'vVPN',      name: 'vpn-azure-01',  cloudId: 'cloud-azure',   cloud: 'Azure West Europe', status: 'stopped', cpu: 0,  memory: 0,  uptime: '—',       ip: '10.1.0.20' },
  { id: uuidv4(), type: 'vFirewall', name: 'fw-private-01', cloudId: 'cloud-private', cloud: 'Private Cloud DC1', status: 'running', cpu: 22, memory: 30, uptime: '45d 10h', ip: '192.168.1.20' },
  { id: uuidv4(), type: 'vRouter',   name: 'rt-private-01', cloudId: 'cloud-private', cloud: 'Private Cloud DC1', status: 'running', cpu: 12, memory: 18, uptime: '45d 10h', ip: '192.168.1.1'  },
  { id: uuidv4(), type: 'vWAN',      name: 'wan-private-01',cloudId: 'cloud-private', cloud: 'Private Cloud DC1', status: 'running', cpu: 38, memory: 45, uptime: '30d 2h',  ip: '192.168.1.30' },
  { id: uuidv4(), type: 'vLB',       name: 'lb-private-01', cloudId: 'cloud-private', cloud: 'Private Cloud DC1', status: 'running', cpu: 42, memory: 50, uptime: '30d 2h',  ip: '192.168.1.5'  },
  { id: uuidv4(), type: 'vVPN',      name: 'vpn-private-01',cloudId: 'cloud-private', cloud: 'Private Cloud DC1', status: 'running', cpu: 25, memory: 32, uptime: '45d 10h', ip: '192.168.1.25' },
  { id: uuidv4(), type: 'vVPN',      name: 'vpn-private-02',cloudId: 'cloud-private', cloud: 'Private Cloud DC1', status: 'running', cpu: 22, memory: 28, uptime: '20d 1h',  ip: '192.168.1.26' }
];

module.exports = {
  VNF_TYPES,
  getCatalog:   ()     => Object.values(VNF_TYPES),
  getVnfType:   (type) => VNF_TYPES[type] || null,
  getInstances: ()     => instances,
  getInstance:  (id)   => instances.find(i => i.id === id),

  createInstance: (data) => {
    if (!VNF_TYPES[data.type]) throw new Error(`Unknown VNF type: ${data.type}`);
    const inst = {
      id: uuidv4(), ...data,
      status: 'provisioning', cpu: 0, memory: 0, uptime: '0h',
      createdAt: new Date().toISOString()
    };
    instances.push(inst);
    setTimeout(() => {
      inst.status = 'running';
      inst.cpu    = Math.floor(Math.random() * 30) + 10;
      inst.memory = Math.floor(Math.random() * 30) + 20;
    }, 3000);
    return inst;
  },

  updateInstance: (id, updates) => {
    const i = instances.findIndex(x => x.id === id);
    if (i === -1) return null;
    instances[i] = { ...instances[i], ...updates };
    return instances[i];
  },

  deleteInstance: (id) => {
    const i = instances.findIndex(x => x.id === id);
    if (i === -1) return false;
    instances.splice(i, 1);
    return true;
  },

  getStats: () => ({
    total:        instances.length,
    running:      instances.filter(i => i.status === 'running').length,
    warning:      instances.filter(i => i.status === 'warning').length,
    stopped:      instances.filter(i => i.status === 'stopped').length,
    provisioning: instances.filter(i => i.status === 'provisioning').length,
    byType: Object.keys(VNF_TYPES).reduce((acc, t) => {
      acc[t] = instances.filter(i => i.type === t).length;
      return acc;
    }, {}),
    byCloud: {
      'AWS US-East':       instances.filter(i => i.cloudId === 'cloud-aws').length,
      'Azure West Europe': instances.filter(i => i.cloudId === 'cloud-azure').length,
      'Private Cloud DC1': instances.filter(i => i.cloudId === 'cloud-private').length
    }
  })
};
