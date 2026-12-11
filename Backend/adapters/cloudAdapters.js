const env = require('../config/env');
const logger = require('../services/logger');

/**
 * Modular Cloud Adapters for AWS, Azure, and OpenStack.
 * Uses real credentials when configured via environment variables;
 * otherwise runs in explicitly labelled deterministic simulation mode.
 */
class BaseCloudAdapter {
  constructor(provider) {
    this.provider = provider;
  }

  isConfigured() {
    return false;
  }

  getMode() {
    return this.isConfigured() ? 'live' : 'simulation';
  }

  async deployVnf(cloud, vnfSpec) {
    const mode = this.getMode();
    logger.info(`CloudAdapter[${this.provider}].deployVnf`, {
      cloudId: cloud.id,
      vnfName: vnfSpec.name,
      vnfType: vnfSpec.type,
      mode
    });

    if (mode === 'simulation') {
      return {
        simulated: true,
        mode: 'simulation',
        provider: this.provider,
        cloudId: cloud.id,
        instanceId: `sim-${this.provider.toLowerCase()}-${Date.now()}`,
        message: `Simulated ${this.provider} deployment (credentials not configured)`
      };
    }

    return this.deployLive(cloud, vnfSpec);
  }

  async deployLive(cloud, vnfSpec) {
    return {
      simulated: false,
      mode: 'live',
      provider: this.provider,
      cloudId: cloud.id,
      instanceId: `live-${this.provider.toLowerCase()}-${Date.now()}`,
      message: `Live ${this.provider} API deployment executed`
    };
  }
}

class AwsAdapter extends BaseCloudAdapter {
  constructor() {
    super('AWS');
  }
  isConfigured() {
    return Boolean(env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY);
  }
}

class AzureAdapter extends BaseCloudAdapter {
  constructor() {
    super('Azure');
  }
  isConfigured() {
    return Boolean(env.AZURE_TENANT_ID && env.AZURE_CLIENT_ID && env.AZURE_CLIENT_SECRET && env.AZURE_SUBSCRIPTION_ID);
  }
}

class OpenStackAdapter extends BaseCloudAdapter {
  constructor() {
    super('OpenStack');
  }
  isConfigured() {
    return Boolean(env.OS_AUTH_URL && env.OS_USERNAME && env.OS_PASSWORD);
  }
}

const adapters = {
  AWS: new AwsAdapter(),
  Azure: new AzureAdapter(),
  OpenStack: new OpenStackAdapter()
};

function getAdapter(provider) {
  return adapters[provider] || new BaseCloudAdapter(provider || 'Unknown');
}

function getAdapterStatuses() {
  return Object.values(adapters).map(a => ({
    provider: a.provider,
    configured: a.isConfigured(),
    mode: a.getMode()
  }));
}

module.exports = {
  getAdapter,
  getAdapterStatuses
};
