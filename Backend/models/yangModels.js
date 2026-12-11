/**
 * IETF YANG module definitions used for multi-cloud VNF configuration.
 * RFC 8343 (interfaces), RFC 8349 (routing), RFC 8345 (network topology),
 * RFC 8344 (IP), RFC 7317 (system)
 */

const modules = [
  {
    name: 'ietf-interfaces',
    prefix: 'if',
    revision: '2018-02-20',
    rfc: 'RFC 8343',
    description: 'Network interface management — configure VNF data-plane ports',
    imports: ['ietf-yang-types', 'iana-if-type'],
    tree: [
      {
        node: 'interfaces', type: 'container',
        children: [
          { node: 'interface', type: 'list [name]',
            leafs: ['name', 'description', 'type', 'enabled', 'oper-status'] }
        ]
      }
    ],
    sampleConfig: {
      "ietf-interfaces:interfaces": {
        "interface": [
          { "name": "eth0", "type": "iana-if-type:ethernetCsmacd", "enabled": true },
          { "name": "eth1", "type": "iana-if-type:ethernetCsmacd", "enabled": true }
        ]
      }
    }
  },
  {
    name: 'ietf-ip',
    prefix: 'ip',
    revision: '2018-02-22',
    rfc: 'RFC 8344',
    description: 'IPv4/IPv6 address assignment for VNF interfaces',
    imports: ['ietf-interfaces', 'ietf-inet-types'],
    tree: [
      {
        node: 'ipv4 (augments interface)', type: 'container',
        children: [
          { node: 'address', type: 'list [ip]', leafs: ['ip', 'prefix-length'] }
        ]
      }
    ],
    sampleConfig: {
      "ietf-ip:ipv4": {
        "address": [
          { "ip": "10.0.1.10", "prefix-length": 24 }
        ]
      }
    }
  },
  {
    name: 'ietf-routing',
    prefix: 'rt',
    revision: '2018-03-13',
    rfc: 'RFC 8349',
    description: 'Routing protocol configuration for vRouter across clouds',
    imports: ['ietf-interfaces', 'ietf-inet-types'],
    tree: [
      {
        node: 'routing', type: 'container',
        children: [
          { node: 'router-id',              type: 'leaf (yang:dotted-quad)', leafs: [] },
          { node: 'control-plane-protocols', type: 'container', leafs: [] },
          { node: 'ribs',                   type: 'container', leafs: [] }
        ]
      }
    ],
    sampleConfig: {
      "ietf-routing:routing": {
        "router-id": "10.0.0.1",
        "control-plane-protocols": {
          "control-plane-protocol": [
            { "type": "ietf-ospf:ospfv2", "name": "ospf-main" }
          ]
        }
      }
    }
  },
  {
    name: 'ietf-network',
    prefix: 'nw',
    revision: '2018-02-26',
    rfc: 'RFC 8345',
    description: 'Multi-cloud network topology — nodes and links across AWS/Azure/Private',
    imports: ['ietf-inet-types', 'ietf-yang-types'],
    tree: [
      {
        node: 'networks', type: 'container',
        children: [
          { node: 'network', type: 'list [network-id]',
            leafs: ['network-id', 'network-types'],
            children: [
              { node: 'node', type: 'list [node-id]', leafs: ['node-id', 'termination-point'] },
              { node: 'link', type: 'list [link-id]', leafs: ['link-id', 'source', 'destination'] }
            ]
          }
        ]
      }
    ],
    sampleConfig: {
      "ietf-network:networks": {
        "network": [
          {
            "network-id": "multi-cloud-overlay",
            "node": [
              { "node-id": "aws-node-1" },
              { "node-id": "azure-node-1" },
              { "node-id": "private-node-1" }
            ],
            "link": [
              { "link-id": "aws-to-azure",   "source": { "source-node": "aws-node-1" },     "destination": { "dest-node": "azure-node-1" } },
              { "link-id": "aws-to-private",  "source": { "source-node": "aws-node-1" },     "destination": { "dest-node": "private-node-1" } },
              { "link-id": "azure-to-private","source": { "source-node": "azure-node-1" },   "destination": { "dest-node": "private-node-1" } }
            ]
          }
        ]
      }
    }
  },
  {
    name: 'ietf-system',
    prefix: 'sys',
    revision: '2014-08-06',
    rfc: 'RFC 7317',
    description: 'System-level config (hostname, NTP, DNS) for VNF instances',
    imports: ['ietf-inet-types', 'ietf-yang-types'],
    tree: [
      {
        node: 'system', type: 'container',
        children: [
          { node: 'hostname',     type: 'leaf', leafs: [] },
          { node: 'clock',        type: 'container', leafs: [] },
          { node: 'ntp',          type: 'container', leafs: [] },
          { node: 'dns-resolver', type: 'container', leafs: [] }
        ]
      }
    ],
    sampleConfig: {
      "ietf-system:system": {
        "hostname": "vnf-node-01",
        "dns-resolver": {
          "server": [{ "name": "primary", "udp-and-tcp": { "address": "8.8.8.8" } }]
        },
        "ntp": {
          "server": [{ "name": "ntp1", "udp": { "address": "pool.ntp.org" } }]
        }
      }
    }
  }
];

const datastore = { running: {}, candidate: {}, operational: {} };

module.exports = {
  getModules:  ()     => modules,
  getModule:   (name) => modules.find(m => m.name === name),

  validate: (moduleName, data) => {
    const mod = modules.find(m => m.name === moduleName);
    if (!mod) return { valid: false, errors: [`Module '${moduleName}' not found`] };
    const errors = [];
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return { valid: false, errors: ['Data must be a JSON object'], module: moduleName };
    }
    if (Object.keys(data).length === 0) {
      errors.push('Data object is empty');
    }

    const ipv4Re = /^(25[0-5]|2[0-4]\d|[01]?\d\d?)(\.(25[0-5]|2[0-4]\d|[01]?\d\d?)){3}(\/([0-9]|[1-2]\d|3[0-2]))?$/;
    const walk = (obj, prefix = '') => {
      for (const [k, v] of Object.entries(obj)) {
        const keyPath = prefix ? `${prefix}.${k}` : k;
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
          walk(v, keyPath);
        } else {
          if ((k === 'ip' || k === 'prefix' || k === 'cidr' || k === 'address' || k === 'gateway') && typeof v === 'string') {
            if (!ipv4Re.test(v)) errors.push(`Invalid IPv4/CIDR at '${keyPath}': ${v}`);
          }
          if (k === 'port' && (typeof v !== 'number' || v < 1 || v > 65535)) {
            errors.push(`Invalid TCP/UDP port at '${keyPath}': ${v} (must be 1-65535)`);
          }
          if (k === 'mtu' && (typeof v !== 'number' || v < 68 || v > 9000)) {
            errors.push(`Invalid MTU at '${keyPath}': ${v} (must be 68-9000)`);
          }
          if (k === 'asn' && (typeof v !== 'number' || v < 1 || v > 4294967295)) {
            errors.push(`Invalid BGP ASN at '${keyPath}': ${v}`);
          }
        }
      }
    };
    walk(data);

    return {
      valid: errors.length === 0,
      errors,
      module: moduleName,
      rfc: mod.rfc,
      validatedAt: new Date().toISOString()
    };
  },

  getDatastore:  (store) => datastore[store] || {},
  setDatastore:  (store, data) => { datastore[store] = { ...datastore[store], ...data }; return datastore[store]; },

  getStats: () => ({
    total:    modules.length,
    rfcs:     [...new Set(modules.map(m => m.rfc))].length
  })
};
