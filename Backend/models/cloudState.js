const { v4: uuidv4 } = require('uuid');

// Three cloud providers: AWS, Azure, Private (OpenStack)
const clouds = [
  {
    id: 'cloud-aws',
    name: 'AWS US-East',
    provider: 'AWS',
    region: 'us-east-1',
    type: 'public',
    status: 'connected',
    resources: { cpu: 62, memory: 55, storage: 40, network: 70 },
    vnfCount: 5,
    endpoint: 'https://ec2.us-east-1.amazonaws.com'
  },
  {
    id: 'cloud-azure',
    name: 'Azure West Europe',
    provider: 'Azure',
    region: 'westeurope',
    type: 'public',
    status: 'connected',
    resources: { cpu: 48, memory: 60, storage: 55, network: 45 },
    vnfCount: 4,
    endpoint: 'https://management.azure.com'
  },
  {
    id: 'cloud-private',
    name: 'Private Cloud DC1',
    provider: 'OpenStack',
    region: 'datacenter-1',
    type: 'private',
    status: 'connected',
    resources: { cpu: 35, memory: 42, storage: 75, network: 30 },
    vnfCount: 6,
    endpoint: 'http://192.168.1.10:5000/v3'
  }
];

// 24-hour resource history per cloud
const resourceHistory = {};
clouds.forEach(c => {
  resourceHistory[c.id] = Array.from({ length: 24 }, (_, i) => ({
    hour: i,
    label: `${String(i).padStart(2, '0')}:00`,
    cpu:     Math.floor(Math.random() * 35) + 30,
    memory:  Math.floor(Math.random() * 30) + 30,
    network: Math.floor(Math.random() * 40) + 20
  }));
});

module.exports = {
  getClouds: ()     => clouds,
  getCloud:  (id)   => clouds.find(c => c.id === id),

  addCloud: (data) => {
    const cloud = { id: uuidv4(), ...data, vnfCount: 0, status: 'connecting' };
    clouds.push(cloud);
    resourceHistory[cloud.id] = [];
    return cloud;
  },

  updateCloud: (id, updates) => {
    const i = clouds.findIndex(c => c.id === id);
    if (i === -1) return null;
    clouds[i] = { ...clouds[i], ...updates };
    return clouds[i];
  },

  deleteCloud: (id) => {
    const i = clouds.findIndex(c => c.id === id);
    if (i === -1) return false;
    clouds.splice(i, 1);
    delete resourceHistory[id];
    return true;
  },

  getHistory: (id) => resourceHistory[id] || [],

  getStats: () => ({
    total:       clouds.length,
    connected:   clouds.filter(c => c.status === 'connected').length,
    degraded:    clouds.filter(c => c.status === 'degraded').length,
    totalVnfs:   clouds.reduce((s, c) => s + c.vnfCount, 0),
    public:      clouds.filter(c => c.type === 'public').length,
    private:     clouds.filter(c => c.type === 'private').length
  })
};
