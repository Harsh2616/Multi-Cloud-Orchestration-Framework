/**
 * Cloud Inventory — AWS, Azure, Private Cloud cards with resource bars,
 * per-cloud VNF list, add/remove cloud
 */
const Clouds = (() => {

  async function render() {
    document.getElementById('view-clouds').innerHTML = `
      <div class="sec-hdr">
        <span class="sec-title">Cloud Inventory</span>
        <button class="btn btn-primary btn-sm" id="add-cloud-btn">+ Register Cloud</button>
      </div>
      <div class="cloud-grid" id="cloud-cards"></div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">VNF Instances across Clouds</span>
          <select class="select" id="cloud-filter" style="width:200px;padding:5px 10px;font-size:12px">
            <option value="">All Clouds</option>
            <option value="cloud-aws">AWS US-East</option>
            <option value="cloud-azure">Azure West Europe</option>
            <option value="cloud-private">Private Cloud DC1</option>
          </select>
        </div>
        <table class="tbl" id="cloud-vnf-tbl">
          <thead><tr><th>Name</th><th>Type</th><th>Cloud</th><th>IP</th><th>CPU</th><th>Memory</th><th>Status</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>`;

    document.getElementById('add-cloud-btn').addEventListener('click', showAddModal);
    document.getElementById('cloud-filter').addEventListener('change', e => loadVnfs(e.target.value));
    await refresh();
  }

  async function refresh() {
    const clouds = await Api.clouds.list();
    renderCards(clouds);
    await loadVnfs('');
  }

  const PROVIDER_CLASS = { AWS: 'aws', Azure: 'azure', OpenStack: 'openstack' };

  function renderCards(clouds) {
    document.getElementById('cloud-cards').innerHTML = clouds.map(c => `
      <div class="cloud-card ${PROVIDER_CLASS[c.provider] || ''}">
        <div class="flex f-btw f-mid mb-20" style="gap:10px">
          <div>
            <div class="cloud-name">${c.name}</div>
            <div class="cloud-provider">${c.provider} · ${c.region} · <span class="badge ${c.type === 'public' ? 'b-blue' : 'b-purple'}" style="font-size:9.5px">${c.type}</span></div>
          </div>
          <span class="badge ${c.status === 'connected' ? 'b-green' : c.status === 'degraded' ? 'b-yellow' : 'b-red'}">${c.status}</span>
        </div>

        ${['cpu','memory','storage','network'].map(r => `
          <div class="resource-row">
            <div class="resource-label"><span>${r.toUpperCase()}</span><span>${c.resources[r]}%</span></div>
            <div class="pbar"><div class="pfill ${c.resources[r] > 80 ? 'red' : c.resources[r] > 60 ? 'yellow' : 'blue'}" style="width:${c.resources[r]}%"></div></div>
          </div>`).join('')}

        <div class="flex f-btw mt-12" style="font-size:11.5px">
          <span class="muted">VNFs deployed: <strong style="color:var(--text)">${c.vnfCount}</strong></span>
          <div class="flex gap-6">
            <button class="btn btn-ghost btn-sm" onclick="Clouds.showHistory('${c.id}','${c.name}')">History</button>
            <button class="btn btn-danger btn-sm" onclick="Clouds.removeCloud('${c.id}')">✕</button>
          </div>
        </div>
      </div>`).join('');
  }

  async function loadVnfs(cloudId) {
    const q = cloudId ? { cloudId } : {};
    const vnfs = await Api.vnf.instances(q);
    document.querySelector('#cloud-vnf-tbl tbody').innerHTML = vnfs.length
      ? vnfs.map(v => `
          <tr>
            <td style="color:var(--text)">${v.name}</td>
            <td><span class="badge b-blue">${v.type}</span></td>
            <td>${v.cloud}</td>
            <td class="mono" style="font-size:11.5px">${v.ip || '—'}</td>
            <td>
              <div class="flex f-mid gap-6">
                <span>${v.cpu}%</span>
                <div class="pbar" style="width:65px"><div class="pfill ${v.cpu > 80 ? 'red' : 'blue'}" style="width:${v.cpu}%"></div></div>
              </div>
            </td>
            <td>
              <div class="flex f-mid gap-6">
                <span>${v.memory}%</span>
                <div class="pbar" style="width:65px"><div class="pfill ${v.memory > 80 ? 'red' : 'green'}" style="width:${v.memory}%"></div></div>
              </div>
            </td>
            <td><span class="badge ${sBadge(v.status)}">${v.status}</span></td>
          </tr>`).join('')
      : `<tr><td colspan="7" class="tbl-empty">No VNFs found</td></tr>`;
  }

  function sBadge(s) {
    return { running: 'b-green', warning: 'b-yellow', stopped: 'b-red', provisioning: 'b-purple' }[s] || 'b-gray';
  }

  async function showHistory(id, name) {
    const history = await Api.clouds.history(id);
    const rows = history.slice(-8).map(h =>
      `<tr><td>${h.label}</td><td>${h.cpu}%</td><td>${h.memory}%</td><td>${h.network}%</td></tr>`
    ).join('');
    App.showModal(`
      <div class="modal-title">Resource History — ${name}</div>
      <table class="tbl">
        <thead><tr><th>Hour</th><th>CPU</th><th>Memory</th><th>Network</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`);
  }

  function showAddModal() {
    App.showModal(`
      <div class="modal-title">Register Cloud Provider</div>
      <div class="form-group">
        <label class="label">Display Name</label>
        <input class="input" id="ac-name" placeholder="e.g. AWS EU-West"/>
      </div>
      <div class="form-group">
        <label class="label">Provider</label>
        <select class="select" id="ac-provider">
          <option value="AWS">AWS</option>
          <option value="Azure">Azure</option>
          <option value="OpenStack">OpenStack (Private)</option>
        </select>
      </div>
      <div class="form-group">
        <label class="label">Region / Zone</label>
        <input class="input" id="ac-region" placeholder="e.g. eu-west-1"/>
      </div>
      <div class="form-group">
        <label class="label">Type</label>
        <select class="select" id="ac-type">
          <option value="public">Public</option>
          <option value="private">Private</option>
        </select>
      </div>
      <div class="form-group">
        <label class="label">API Endpoint (optional)</label>
        <input class="input" id="ac-endpoint" placeholder="https://…"/>
      </div>
      <div class="flex gap-10 mt-16">
        <button class="btn btn-primary" id="ac-save">Register</button>
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
      </div>`);

    document.getElementById('ac-save').addEventListener('click', async () => {
      const name     = document.getElementById('ac-name').value.trim();
      const provider = document.getElementById('ac-provider').value;
      const region   = document.getElementById('ac-region').value.trim();
      const type     = document.getElementById('ac-type').value;
      const endpoint = document.getElementById('ac-endpoint').value.trim();
      if (!name || !region) { App.toast('Name and region are required', 'warning'); return; }
      try {
        await Api.clouds.create({ name, provider, region, type, endpoint,
          resources: { cpu: 0, memory: 0, storage: 0, network: 0 } });
        App.toast(`Cloud "${name}" registered`, 'success');
        App.closeModal();
        await refresh();
      } catch (e) { App.toast(e.message, 'error'); }
    });
  }

  async function removeCloud(id) {
    if (!confirm('Remove this cloud provider?')) return;
    try {
      await Api.clouds.delete(id);
      App.toast('Cloud removed', 'info');
      await refresh();
    } catch (e) { App.toast(e.message, 'error'); }
  }

  return { render, refresh, showHistory, removeCloud };
})();
