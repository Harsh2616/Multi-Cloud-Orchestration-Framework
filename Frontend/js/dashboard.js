/**
 * Dashboard — live KPIs, VNF distribution doughnut, 24h resource line,
 * cloud summary, inter-cloud latency, recent orders
 */
const Dashboard = (() => {
  let donut = null, lineChart = null, pollTimer = null;

  async function render() {
    document.getElementById('view-dashboard').innerHTML = `
      <div class="kpi-grid" id="d-kpis"></div>

      <div class="grid-2 mb-16">
        <div class="card">
          <div class="card-header">
            <span class="card-title">VNF Distribution by Type</span>
          </div>
          <div class="chart-box"><canvas id="d-donut"></canvas></div>
        </div>
        <div class="card">
          <div class="card-header">
            <span class="card-title">Live CPU — All Clouds</span>
            <span class="live-badge">● LIVE</span>
          </div>
          <div class="chart-box"><canvas id="d-line"></canvas></div>
        </div>
      </div>

      <div class="grid-3 mb-16">
        <div class="card">
          <div class="card-header"><span class="card-title">Inter-Cloud Latency</span></div>
          <div id="d-latency"></div>
        </div>
        <div class="card" style="grid-column:span 2">
          <div class="card-header">
            <span class="card-title">Cloud Providers</span>
          </div>
          <table class="tbl" id="d-clouds-tbl">
            <thead><tr><th>Cloud</th><th>Provider</th><th>Type</th><th>CPU</th><th>Latency</th><th>VNFs</th><th>Status</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <span class="card-title">Recent Orchestration Orders</span>
          </div>
          <table class="tbl" id="d-orders-tbl">
            <thead><tr><th>Chain</th><th>Action</th><th>Status</th><th>Time</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="card">
          <div class="card-header">
            <span class="card-title">Live Event Feed</span>
            <span class="live-badge">● LIVE</span>
          </div>
          <div id="d-events" style="max-height:220px;overflow-y:auto;font-size:12.5px"></div>
        </div>
      </div>`;

    initLineChart();
    await refresh();
    pollTimer = setInterval(refreshLive, 4000);
  }

  function stop() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (lineChart) { lineChart.destroy(); lineChart = null; }
    if (donut)     { donut.destroy(); donut = null; }
  }

  async function refresh() {
    const [cloudStats, vnfStats, clouds, orchStats, orders] = await Promise.all([
      Api.clouds.stats(),
      Api.vnf.stats(),
      Api.clouds.list(),
      Api.orchestration.stats(),
      Api.orchestration.orders()
    ]);
    renderKpis(cloudStats, vnfStats, orchStats);
    renderDonut(vnfStats.byType);
    renderCloudsTable(clouds);
    renderOrdersTable(orders);
    await refreshLive();
  }

  async function refreshLive() {
    try {
      const snap = await Api.telemetry.live();
      updateLineChart(snap.clouds);
      renderLatency(snap.latency);
      renderEvents(snap.events);
      // Update CPU column in clouds table
      updateCloudsCpu(snap.clouds);
    } catch (_) {}
  }

  function renderKpis(cs, vs, os) {
    const healthy = Math.round((vs.running / Math.max(vs.total, 1)) * 100);
    document.getElementById('d-kpis').innerHTML = [
      { label: 'Cloud Providers',  value: cs.total,        sub: `${cs.connected} connected`,      color: 'blue'   },
      { label: 'Total VNFs',       value: vs.total,        sub: `${vs.running} running`,           color: 'cyan'   },
      { label: 'VNF Health',       value: healthy + '%',   sub: `${vs.warning} warnings`,          color: healthy > 80 ? 'green' : 'yellow' },
      { label: 'Service Chains',   value: os.activeChains, sub: `${os.totalOrders} total orders`,  color: 'purple' },
      { label: 'Completed Orders', value: os.completed,    sub: `${os.failed} failed`,             color: 'green'  },
      { label: 'VNFs by Cloud',    value: cs.totalVnfs,    sub: `${cs.public} pub · ${cs.private} priv`, color: 'orange' }
    ].map(k => `
      <div class="kpi ${k.color}">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value">${k.value}</div>
        <div class="kpi-sub">${k.sub}</div>
      </div>`).join('');
  }

  function renderDonut(byType) {
    const ctx = document.getElementById('d-donut');
    if (!ctx) return;
    if (donut) donut.destroy();
    const labels = Object.keys(byType);
    const data   = Object.values(byType);
    const COLORS = ['#3b82f6','#06b6d4','#10b981','#f59e0b','#8b5cf6'];
    donut = new Chart(ctx, {
      type: 'doughnut',
      data: { labels, datasets: [{ data, backgroundColor: COLORS, borderWidth: 0, hoverOffset: 5 }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: {
          legend: { position: 'right', labels: { color: '#667085', boxWidth: 11, padding: 10, font: { size: 11 } } }
        }
      }
    });
  }

  function initLineChart() {
    const ctx = document.getElementById('d-line');
    if (!ctx) return;
    lineChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          { label: 'AWS',     data: [], borderColor: '#f97316', backgroundColor: 'rgba(249,115,22,.06)', tension: .4, fill: true, pointRadius: 0, borderWidth: 2 },
          { label: 'Azure',   data: [], borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,.06)', tension: .4, fill: true, pointRadius: 0, borderWidth: 2 },
          { label: 'Private', data: [], borderColor: '#8b5cf6', backgroundColor: 'rgba(139,92,246,.06)', tension: .4, fill: true, pointRadius: 0, borderWidth: 2 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 0 },
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { ticks: { color: '#98a2b3', maxTicksLimit: 8, font: { size: 10 } }, grid: { color: 'rgba(148,163,184,0.12)' } },
          y: { min: 0, max: 100, ticks: { color: '#98a2b3', callback: v => v + '%', font: { size: 10 } }, grid: { color: 'rgba(148,163,184,0.12)' } }
        },
        plugins: { legend: { labels: { color: '#667085', boxWidth: 10, font: { size: 11 } } } }
      }
    });
  }

  function updateLineChart(clouds) {
    if (!lineChart) return;
    const ts  = new Date().toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit', second:'2-digit' });
    const ids = ['cloud-aws', 'cloud-azure', 'cloud-private'];
    ids.forEach((id, i) => {
      if (clouds[id]) {
        lineChart.data.datasets[i].data.push(clouds[id].cpu);
        if (lineChart.data.datasets[i].data.length > 30) lineChart.data.datasets[i].data.shift();
      }
    });
    lineChart.data.labels.push(ts);
    if (lineChart.data.labels.length > 30) lineChart.data.labels.shift();
    lineChart.update();
  }

  function renderLatency(latency) {
    document.getElementById('d-latency').innerHTML = Object.entries(latency).map(([path, ms]) => {
      const color = ms > 60 ? 'var(--red)' : ms > 30 ? 'var(--yellow)' : 'var(--green)';
      return `
        <div style="margin-bottom:12px">
          <div class="flex f-btw f-mid mb-16" style="font-size:12px">
            <span class="muted">${path.replace(' → ', ' →\n')}</span>
            <strong style="color:${color}">${ms} ms</strong>
          </div>
          <div class="pbar"><div class="pfill" style="width:${Math.min(ms/100*100,100)}%;background:${color}"></div></div>
        </div>`;
    }).join('');
  }

  function renderCloudsTable(clouds) {
    document.querySelector('#d-clouds-tbl tbody').innerHTML = clouds.map(c => `
      <tr id="drow-${c.id}">
        <td style="color:var(--text)">${c.name}</td>
        <td>${c.provider}</td>
        <td><span class="badge ${c.type === 'public' ? 'b-blue' : 'b-purple'}">${c.type}</span></td>
        <td id="drow-cpu-${c.id}"><span>${c.resources.cpu}%</span></td>
        <td id="drow-lat-${c.id}"><span class="muted">—</span></td>
        <td>${c.vnfCount}</td>
        <td><span class="badge ${c.status === 'connected' ? 'b-green' : c.status === 'degraded' ? 'b-yellow' : 'b-red'}">${c.status}</span></td>
      </tr>`).join('');
  }

  function updateCloudsCpu(clouds) {
    const ids = ['cloud-aws', 'cloud-azure', 'cloud-private'];
    ids.forEach(id => {
      const m    = clouds[id];
      if (!m) return;
      const cpuEl = document.getElementById(`drow-cpu-${id}`);
      const latEl = document.getElementById(`drow-lat-${id}`);
      if (cpuEl) cpuEl.innerHTML = `<span style="color:${m.cpu>80?'var(--red)':m.cpu>60?'var(--yellow)':'var(--text)'};font-weight:600">${m.cpu}%</span>`;
      if (latEl) latEl.innerHTML = `<span style="color:${m.latency>60?'var(--red)':m.latency>30?'var(--yellow)':'var(--green)'}">${m.latency} ms</span>`;
    });
  }

  function renderOrdersTable(orders) {
    const recent = orders.slice(-6).reverse();
    document.querySelector('#d-orders-tbl tbody').innerHTML = recent.length
      ? recent.map(o => `
          <tr>
            <td style="color:var(--text)">${o.chainName || o.vnfId || '—'}</td>
            <td><span class="badge b-blue">${o.action}</span></td>
            <td><span class="badge ${ob(o.status)}">${o.status}</span></td>
            <td class="muted" style="font-size:11.5px">${new Date(o.submittedAt).toLocaleTimeString()}</td>
          </tr>`).join('')
      : `<tr><td colspan="4" class="tbl-empty">No orders yet</td></tr>`;
  }

  function renderEvents(events) {
    document.getElementById('d-events').innerHTML = events.length
      ? events.map(e => `
          <div class="event-row event-${e.level}">
            <span class="event-dot event-dot-${e.level}"></span>
            <span style="color:var(--text-2)">${e.msg}</span>
            <span class="muted" style="margin-left:auto;font-size:10.5px;white-space:nowrap">${new Date(e.timestamp).toLocaleTimeString()}</span>
          </div>`).join('')
      : `<div style="padding:16px;text-align:center;color:var(--text-3)">Waiting for events…</div>`;
  }

  function ob(s) {
    return { COMPLETE:'b-green', FAILED:'b-red', IN_PROGRESS:'b-blue', PENDING:'b-yellow' }[s] || 'b-gray';
  }

  return { render, stop, refresh };
})();
