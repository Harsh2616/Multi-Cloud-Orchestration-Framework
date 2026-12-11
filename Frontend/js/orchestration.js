/**
 * Orchestration — ONAP SO service chain management
 * Templates → Deploy → Active Chains → Orders log
 */
const Orchestration = (() => {
  let templates = [], chains = [], orders = [];

  const CAT_BADGE = {
    connectivity: 'b-cyan', security: 'b-red',
    application: 'b-green', wan: 'b-yellow', 'full-stack': 'b-purple'
  };

  async function render() {
    document.getElementById('view-orchestration').innerHTML = `
      <div class="sec-hdr">
        <span class="sec-title">ONAP Service Orchestration</span>
        <button class="btn btn-primary btn-sm" id="orch-new-btn">+ Deploy Chain</button>
      </div>

      <div class="kpi-grid" id="orch-kpis"></div>

      <div class="card mb-16">
        <div class="card-header"><span class="card-title">Service Templates</span></div>
        <div id="orch-templates" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px"></div>
      </div>

      <div class="card mb-16">
        <div class="card-header">
          <span class="card-title">Active Service Chains</span>
          <button class="btn btn-ghost btn-sm" id="orch-refresh-btn">↻ Refresh</button>
        </div>
        <table class="tbl" id="orch-chains-tbl">
          <thead><tr><th>Chain Name</th><th>VNF Sequence</th><th>Clouds</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Order History (ONAP SO Requests)</span></div>
        <table class="tbl" id="orch-orders-tbl">
          <thead><tr><th>Request ID</th><th>Action</th><th>Chain / VNF</th><th>Status</th><th>Message</th><th>Submitted</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>`;

    document.getElementById('orch-new-btn').addEventListener('click', showDeployModal);
    document.getElementById('orch-refresh-btn').addEventListener('click', refresh);
    await refresh();
  }

  async function refresh() {
    [templates, chains, orders] = await Promise.all([
      Api.orchestration.templates(),
      Api.orchestration.chains(),
      Api.orchestration.orders()
    ]);
    const stats = await Api.orchestration.stats();
    renderKpis(stats);
    renderTemplates();
    renderChains();
    renderOrders();
  }

  function renderKpis(s) {
    document.getElementById('orch-kpis').innerHTML = [
      { label: 'Active Chains',  value: s.activeChains, color: 'cyan'   },
      { label: 'Total Orders',   value: s.totalOrders,  color: 'blue'   },
      { label: 'In Progress',    value: s.inProgress,   color: 'yellow' },
      { label: 'Completed',      value: s.completed,    color: 'green'  },
      { label: 'Failed',         value: s.failed,       color: 'red'    }
    ].map(k => `
      <div class="kpi ${k.color}">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value">${k.value}</div>
      </div>`).join('');
  }

  function renderTemplates() {
    document.getElementById('orch-templates').innerHTML = templates.map(t => `
      <div class="card" style="padding:14px">
        <div class="flex f-btw f-mid mb-16">
          <span class="badge ${CAT_BADGE[t.category] || 'b-gray'}">${t.category}</span>
          <span class="muted" style="font-size:11px">~${t.estimatedSec}s</span>
        </div>
        <div style="font-weight:600;color:var(--text);margin-bottom:5px">${t.name}</div>
        <div style="font-size:11.5px;color:var(--text-2);margin-bottom:10px">${t.description}</div>
        <div class="flex gap-6" style="flex-wrap:wrap">
          ${t.vnfSequence.map((v, i) => `
            <span style="font-size:11.5px;color:var(--cyan)">${v}${i < t.vnfSequence.length - 1 ? ' →' : ''}</span>
          `).join('')}
        </div>
      </div>`).join('');
  }

  function renderChains() {
    document.querySelector('#orch-chains-tbl tbody').innerHTML = chains.length
      ? chains.map(c => `
          <tr>
            <td style="color:var(--text);font-weight:500">${c.name}</td>
            <td style="color:var(--cyan);font-size:12px">${(c.vnfSequence || []).join(' → ')}</td>
            <td style="font-size:12px">${(c.clouds || []).join(', ') || '—'}</td>
            <td><span class="badge ${c.status === 'active' ? 'b-green' : 'b-yellow'}">${c.status}</span></td>
            <td class="muted" style="font-size:11.5px">${new Date(c.createdAt).toLocaleDateString()}</td>
            <td><button class="btn btn-danger btn-sm" onclick="Orchestration.teardown('${c.id}')">✕ Teardown</button></td>
          </tr>`).join('')
      : `<tr><td colspan="6" class="tbl-empty">No active service chains</td></tr>`;
  }

  function renderOrders() {
    const recent = orders.slice(-10).reverse();
    document.querySelector('#orch-orders-tbl tbody').innerHTML = recent.length
      ? recent.map(o => `
          <tr>
            <td class="mono" style="font-size:11px;color:var(--text-3)">${o.requestId.slice(0,8)}…</td>
            <td><span class="badge b-blue">${o.action}</span></td>
            <td style="color:var(--text)">${o.chainName || o.vnfId || '—'}</td>
            <td><span class="badge ${obadge(o.status)}">${o.status}</span></td>
            <td style="font-size:11.5px;color:var(--text-2)">${o.message}</td>
            <td class="muted" style="font-size:11.5px">${new Date(o.submittedAt).toLocaleTimeString()}</td>
          </tr>`).join('')
      : `<tr><td colspan="6" class="tbl-empty">No orders yet</td></tr>`;
  }

  function obadge(s) {
    return { COMPLETE:'b-green', FAILED:'b-red', IN_PROGRESS:'b-blue', PENDING:'b-yellow' }[s] || 'b-gray';
  }

  function showDeployModal() {
    const tmplOpts = templates.map(t => `<option value="${t.id}">${t.name}</option>`).join('');
    const cloudCheckboxes = [
      ['AWS US-East',       'cloud-aws'],
      ['Azure West Europe', 'cloud-azure'],
      ['Private Cloud DC1', 'cloud-private']
    ].map(([n, id]) => `
      <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
        <input type="checkbox" value="${n}" checked style="accent-color:var(--blue)"/> ${n}
      </label>`).join('');

    App.showModal(`
      <div class="modal-title">Deploy Service Chain via ONAP SO</div>
      <div class="form-group">
        <label class="label">Service Template</label>
        <select class="select" id="oc-tmpl" onchange="Orchestration._previewSeq(this.value)">${tmplOpts}</select>
      </div>
      <div class="form-group">
        <label class="label">Chain Name</label>
        <input class="input" id="oc-name" placeholder="e.g. prod-connect-01"/>
      </div>
      <div class="form-group">
        <label class="label">Description</label>
        <input class="input" id="oc-desc" placeholder="Optional description"/>
      </div>
      <div class="form-group">
        <label class="label">Target Clouds</label>
        <div id="oc-clouds">${cloudCheckboxes}</div>
      </div>
      <div id="oc-seq-preview" style="margin-bottom:14px;font-size:12px;color:var(--cyan)"></div>
      <div class="flex gap-10">
        <button class="btn btn-primary" id="oc-submit">Submit to ONAP SO</button>
        <button class="btn btn-ghost" onclick="App.closeModal()">Cancel</button>
      </div>`);

    // Show initial sequence preview
    if (templates.length) _previewSeq(templates[0].id);

    document.getElementById('oc-submit').addEventListener('click', async () => {
      const templateId = document.getElementById('oc-tmpl').value;
      const name       = document.getElementById('oc-name').value.trim();
      const description= document.getElementById('oc-desc').value.trim();
      const clouds     = [...document.querySelectorAll('#oc-clouds input:checked')].map(i => i.value);
      if (!name)          { App.toast('Chain name is required', 'warning'); return; }
      if (!clouds.length) { App.toast('Select at least one cloud', 'warning'); return; }
      const tmpl = templates.find(t => t.id === templateId);
      try {
        const order = await Api.orchestration.submit({ name, description, templateId, vnfSequence: tmpl?.vnfSequence, clouds });
        App.toast(`Order ${order.requestId.slice(0,8)}… submitted to ONAP SO`, 'success');
        App.closeModal();
        // Poll for result
        pollOrder(order.requestId);
        await refresh();
      } catch (e) { App.toast(e.message, 'error'); }
    });
  }

  function _previewSeq(tmplId) {
    const t   = templates.find(x => x.id === tmplId);
    const el  = document.getElementById('oc-seq-preview');
    if (!t || !el) return;
    el.textContent = 'VNF Sequence: ' + t.vnfSequence.join(' → ');
  }

  function pollOrder(requestId) {
    let tries = 0;
    const iv = setInterval(async () => {
      if (++tries > 20) { clearInterval(iv); return; }
      try {
        const o = await Api.orchestration.orderStatus(requestId);
        if (o.status === 'COMPLETE') {
          App.toast(`Chain deployed successfully ✓`, 'success');
          clearInterval(iv);
          await refresh();
        } else if (o.status === 'FAILED') {
          App.toast(`Orchestration failed: ${o.message}`, 'error');
          clearInterval(iv);
          await refresh();
        }
      } catch (_) { clearInterval(iv); }
    }, 2000);
  }

  async function teardown(id) {
    if (!confirm('Teardown this service chain?')) return;
    try {
      await Api.orchestration.delChain(id);
      App.toast('Service chain torn down', 'info');
      await refresh();
    } catch (e) { App.toast(e.message, 'error'); }
  }

  return { render, refresh, teardown, _previewSeq };
})();
