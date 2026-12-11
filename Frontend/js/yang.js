/**
 * YANG Model Explorer + JSON Validator
 * Browse IETF YANG modules used for multi-cloud VNF configuration
 */
const Yang = (() => {
  let modules = [];

  async function render() {
    document.getElementById('view-yang').innerHTML = `
      <div class="sec-hdr">
        <span class="sec-title">YANG Data Models</span>
      </div>

      <div class="kpi-grid" id="yang-kpis" style="grid-template-columns:repeat(3,1fr);margin-bottom:20px"></div>

      <div class="grid-2">
        <!-- Left: module list -->
        <div class="card">
          <div class="card-header"><span class="card-title">IETF YANG Modules</span></div>
          <div id="yang-list"></div>
        </div>

        <!-- Right: detail + validator -->
        <div>
          <div class="card mb-16" id="yang-detail">
            <div class="card-header"><span class="card-title">Module Detail</span></div>
            <p class="muted" style="font-size:12.5px">Select a module to inspect its schema tree.</p>
          </div>

          <div class="card">
            <div class="card-header"><span class="card-title">YANG JSON Validator</span></div>
            <div class="form-group">
              <label class="label">Target Module</label>
              <select class="select" id="val-module"></select>
            </div>
            <div class="form-group">
              <label class="label">JSON Data</label>
              <textarea class="textarea" id="val-data" rows="7" placeholder='{"key": "value"}'></textarea>
            </div>
            <div class="flex gap-10">
              <button class="btn btn-primary btn-sm" id="val-run">Validate</button>
              <button class="btn btn-ghost btn-sm" id="val-sample">Load Sample</button>
            </div>
            <div id="val-result" class="mt-12"></div>
          </div>
        </div>
      </div>`;

    document.getElementById('val-run').addEventListener('click', runValidation);
    document.getElementById('val-sample').addEventListener('click', loadSample);
    await refresh();
  }

  async function refresh() {
    modules = await Api.yang.modules();
    const stats = await Api.yang.stats();
    renderKpis(stats);
    renderList();
    populateSelect();
  }

  function renderKpis(s) {
    document.getElementById('yang-kpis').innerHTML = [
      { label: 'Modules Loaded',  value: s.total, sub: 'IETF standards',       color: 'cyan'   },
      { label: 'RFC References',  value: s.rfcs,  sub: 'Referenced standards',  color: 'blue'   },
      { label: 'Data Model Type', value: 'YANG',  sub: 'RFC 6020 / RFC 7950',  color: 'purple' }
    ].map(k => `
      <div class="kpi ${k.color}">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value">${k.value}</div>
        <div class="kpi-sub">${k.sub}</div>
      </div>`).join('');
  }

  function renderList() {
    document.getElementById('yang-list').innerHTML = modules.map(m => `
      <div class="flex f-btw f-mid" style="padding:10px 0;border-bottom:1px solid var(--border);cursor:pointer"
           onclick="Yang.showDetail('${m.name}')">
        <div>
          <div style="font-weight:600;color:var(--text);font-size:13px">${m.name}</div>
          <div style="font-size:11.5px;color:var(--text-2)">${m.description}</div>
        </div>
        <div class="flex gap-6 f-mid">
          <span class="badge b-blue">${m.rfc}</span>
          <span class="muted" style="font-size:11px">${m.revision}</span>
        </div>
      </div>`).join('');
  }

  function populateSelect() {
    document.getElementById('val-module').innerHTML =
      modules.map(m => `<option value="${m.name}">${m.name}</option>`).join('');
  }

  function showDetail(name) {
    const m = modules.find(x => x.name === name);
    if (!m) return;

    const treeText = buildTreeText(m.tree || [], 0);

    document.getElementById('yang-detail').innerHTML = `
      <div class="card-header">
        <span class="card-title">${m.name}</span>
        <span class="badge b-blue">${m.rfc}</span>
      </div>
      <div style="font-size:13px;display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
        <div><span class="muted">Namespace:</span>
          <span class="mono" style="font-size:11px;color:var(--cyan);word-break:break-all">${m.namespace || 'urn:ietf:params:xml:ns:yang:' + m.name}</span>
        </div>
        <div class="flex gap-14">
          <span><span class="muted">Prefix:</span> ${m.prefix}</span>
          <span><span class="muted">Revision:</span> ${m.revision}</span>
        </div>
        ${m.imports?.length ? `<div><span class="muted">Imports:</span> ${m.imports.map(i => `<span class="badge b-gray" style="margin-right:4px">${i}</span>`).join('')}</div>` : ''}
        <div style="color:var(--text-2);font-size:12.5px">${m.description}</div>
      </div>
      <div class="label">Schema Tree</div>
      <div class="yang-tree">${treeText}</div>`;
  }

  function buildTreeText(tree, depth) {
    return tree.map(n => {
      const indent = '  '.repeat(depth);
      let out = `${indent}+--${n.type}  <span style="color:var(--text)">${n.node}</span>`;
      if (n.leafs?.length)    out += `\n${indent}    leafs: [${n.leafs.join(', ')}]`;
      if (n.children?.length) out += '\n' + buildTreeText(n.children, depth + 1);
      return out;
    }).join('\n');
  }

  function loadSample() {
    const name = document.getElementById('val-module').value;
    const m    = modules.find(x => x.name === name);
    if (m?.sampleConfig) {
      document.getElementById('val-data').value = JSON.stringify(m.sampleConfig, null, 2);
    }
  }

  async function runValidation() {
    const mod    = document.getElementById('val-module').value;
    const raw    = document.getElementById('val-data').value.trim();
    const result = document.getElementById('val-result');
    if (!raw) { App.toast('Enter JSON data', 'warning'); return; }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      result.innerHTML = `<div class="badge b-red" style="padding:8px 12px">✕ Invalid JSON: ${e.message}</div>`;
      return;
    }

    try {
      const res = await Api.yang.validate(mod, parsed);
      if (res.valid) {
        result.innerHTML = `<div class="badge b-green" style="padding:8px 12px;font-size:13px">✓ Valid — conforms to <strong>${mod}</strong></div>`;
      } else {
        result.innerHTML = `
          <div class="badge b-red" style="padding:8px 12px;margin-bottom:8px">✕ Validation Failed</div>
          <ul style="color:var(--red);font-size:12px;padding-left:16px;margin-top:6px">
            ${res.errors.map(e => `<li>${e}</li>`).join('')}
          </ul>`;
      }
    } catch (e) {
      result.innerHTML = `<div class="badge b-red" style="padding:8px 12px">Error: ${e.message}</div>`;
    }
  }

  return { render, refresh, showDetail };
})();
