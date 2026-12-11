/**
 * VNF Manager — catalog (5 types) + instance lifecycle
 */
const VnfManager = (() => {
  let catalog = [], instances = [];

  const ICONS = { vFirewall:'🛡', vRouter:'⇄', vLB:'⚖', vVPN:'🔒', vWAN:'🌐' };

  async function render() {
    document.getElementById('view-vnf').innerHTML = `
      <div class="sec-hdr">
        <span class="sec-title">VNF Manager</span>
        <button class="btn btn-primary btn-sm" id="vnf-deploy-btn">+ Deploy VNF</button>
      </div>

      <div class="catalog-grid" id="vnf-catalog"></div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Deployed Instances</span>
          <div class="flex gap-10">
            <select class="select" id="vnf-f-status" style="width:130px;padding:5px 10px;font-size:12px">
              <option value="">All Status</option>
              <option value="running">Running</option>
              <option value="warning">Warning</option>
              <option value="stopped">Stopped</option>
            </select>
            <select class="select" id="vnf-f-cloud" style="width:185px;padding:5px 10px;font-size:12px">
              <option value="">All Clouds</option>
              <option value="cloud-aws">AWS US-East</option>
              <option value="cloud-azure">Azure West Europe</option>
              <option value="cloud-private">Private Cloud DC1</option>
            </select>
          </div>
        </div>
        <table class="tbl" id="vnf-tbl">
          <thead>
            <tr><th>Name</th><th>Type</th><th>Cloud</th><th>IP</th><th>CPU</th><th>Memory</th><th>Uptime</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>`;

    document.getElementById('vnf-deploy-btn').addEventListener('click', showDeployModal);
    document.getElementById('vnf-f-status').addEventListener('change', applyFilter);
    document.getElementById('vnf-f-cloud').addEventListener('change', applyFilter);
    await refresh();
  }

  async function refresh() {
    [catalog, instances] = await Promise.all([Api.vnf.catalog(), Api.vnf.instances()]);
    renderCatalog();
    renderTable(instances);
  }

  function renderCatalog() {
    document.getElementById('vnf-catalog').innerHTML = catalog.map(v => `
      <div class="catalog-tile" onclick="VnfManager.showTypeDetail('${v.type}')">
        <div class="tile-icon">${ICONS[v.type] || '⬡'}</div>
        <div class="tile-name">${v.name}</div>
        <div class="tile-meta">${v.vendor} v${v.version}</div>
        <div class="tile-meta mt-6">${v.minCpu} vCPU · ${v.minMemory} GB RAM</div>
      </div>`).join('');
  }

  function renderTable(list) {
    document.querySelector('#vnf-tbl tbody').innerHTML = list.length
      ? list.map(v => `
          <tr>
            <td style="color:var(--text)">${v.name}</td>
            <td><span class="badge b-blue">${v.type}</span></td>
            <td>${v.cloud}</td>
            <td class="mono" style="font-size:11.5px">${v.ip || '—'}</td>
            <td>
              <div class="flex f-mid gap-6">
                <span>${v.cpu}%</span>
                <div class="pbar" style="width:60px"><div class="pfill ${v.cpu > 80 ? 'red' : 'blue'}" style="width:${v.cpu}%"></div></div>
              </div>
            </td>
            <td>
              <div class="flex f-mid gap-6">
                <span>${v.memory}%</span>
                <div class="pbar" style="width:60px"><div class="pfill ${v.memory > 80 ? 'red' : 'green'}" style="width:${v.memory}%"></div></div>
              </div>
            </td>
            <td class="muted">${v.uptime}</td>
            <td><span class="badge ${sb(v.status)}">${v.status}</span></td>
            <td>
              <div class="flex gap-6">
                ${v.status === 'stopped'
                  ? `<button class="btn btn-ghost btn-sm" onclick="VnfManager.start('${v.id}')">▶ Start</button>`
                  : `<button class="btn btn-ghost btn-sm" onclick="VnfManager.stop('${v.id}')">⏹ Stop</button>`}
                <button class="btn btn-ghost btn-sm" onclick="VnfManager.heal('${v.id}')">⟳ Heal</button>
                <button class="btn btn-danger btn-sm" onclick="VnfManager.del('${v.id}')">✕</button>
              </div>
            </td>
          </tr>`).join('')
      : `<tr><td colspan="9" class="tbl-empty">No instances found</td></tr>`;
  }

  function sb(s) {
    return { running:'b-green', warning:'b-yellow', stopped:'b-red', provisioning:'b-purple' }[s] || 'b-gray';
  }

  function applyFilter() {
    const st = document.getElementById('vnf-f-status').value;
    const cl = document.getElementById('vnf-f-cloud').value;
    renderTable(instances.filter(v =>
      (!st || v.status === st) && (!cl || v.cloudId === cl)
    ));
  }

  function showDeployModal() {
    const typeOpts  = catalog.map(v => `<option value="${v.type}">${v.name}</option>`).join('');
    const cloudOpts = [
      ['cloud-aws',    'AWS US-East'],
      ['cloud-azure',  'Azure West Europe'],
      ['cloud-private','Private Cloud DC1']
    ].map(([id, n]) => `<option value="${id}" data-name="${n}">${n}</option>`).join('');

    App.showModal(`
      <div class="modal-title">Deploy VNF Instance</div>
      <div class="form-group">
        <label class="label">VNF Type</label>
        <select class="select" id="dep-type">${typeOpts}</select>
      </div>
      <div class="form-group">
        <label class="label">Instance Name</label>
        <input class="input" id="dep-name" placeholder="e.g. fw-aws-02"/>
      </div>
      <div class="form-group">
        <label class="label">Target Cloud</label>
        <select class="select" id="dep-cloud">${cloudOpts}</select>
      </div>
      <div class="form-group">
        <label class="label">Management IP (optional)</label>
        <input class="input" id="dep-ip" placeholder="e.g. 10.0.1.50"/>
      </div>
      <div class="flex gap-10 mt-16">
        <button class="btn btn-primary" id="dep-ok">Deploy</button>
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
      </div>`);

    document.getElementById('dep-ok').addEventListener('click', async () => {
      const type    = document.getElementById('dep-type').value;
      const name    = document.getElementById('dep-name').value.trim();
      const cloudId = document.getElementById('dep-cloud').value;
      const cloud   = document.getElementById('dep-cloud').selectedOptions[0].dataset.name;
      const ip      = document.getElementById('dep-ip').value.trim();
      if (!name) { App.toast('Instance name is required', 'warning'); return; }
      try {
        await Api.vnf.create({ type, name, cloud, cloudId, ip: ip || undefined });
        App.toast(`VNF "${name}" provisioning…`, 'success');
        App.closeModal();
        await refresh();
      } catch (e) { App.toast(e.message, 'error'); }
    });
  }

  function showTypeDetail(type) {
    const v = catalog.find(c => c.type === type);
    if (!v) return;
    App.showModal(`
      <div class="modal-title">${ICONS[v.type] || ''} ${v.name}</div>
      <p style="color:var(--text-2);margin-bottom:14px">${v.description}</p>
      <div class="flex gap-14 mb-16" style="flex-wrap:wrap;font-size:13px">
        <span><span class="muted">Vendor:</span> ${v.vendor}</span>
        <span><span class="muted">Version:</span> ${v.version}</span>
        <span><span class="muted">Min CPU:</span> ${v.minCpu} vCPU</span>
        <span><span class="muted">Min RAM:</span> ${v.minMemory} GB</span>
      </div>
      <div class="form-group">
        <div class="label">Capabilities</div>
        <div class="flex gap-6" style="flex-wrap:wrap">${v.capabilities.map(c => `<span class="badge b-cyan">${c}</span>`).join('')}</div>
      </div>`);
  }

  async function start(id) {
    try { await Api.vnf.start(id); App.toast('VNF started', 'success'); await refresh(); }
    catch (e) { App.toast(e.message, 'error'); }
  }

  async function stop(id) {
    try { await Api.vnf.stop(id); App.toast('VNF stopped', 'info'); await refresh(); }
    catch (e) { App.toast(e.message, 'error'); }
  }

  async function heal(id) {
    try {
      await Api.orchestration.heal(id);
      App.toast('Heal request submitted to ONAP SO', 'info');
    } catch (e) { App.toast(e.message, 'error'); }
  }

  async function del(id) {
    if (!confirm('Terminate this VNF?')) return;
    try { await Api.vnf.delete(id); App.toast('VNF terminated', 'info'); await refresh(); }
    catch (e) { App.toast(e.message, 'error'); }
  }

  return { render, refresh, showTypeDetail, start, stop, heal, del };
})();
