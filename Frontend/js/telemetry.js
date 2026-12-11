/**
 * Live Telemetry View
 * Polls /api/telemetry/live every 4s.
 * Shows: per-cloud live metrics, inter-cloud latency matrix,
 * VNF metrics table, throughput gauges, live event feed, alerts.
 */
const Telemetry = (() => {
  let pollTimer   = null;
  let cpuCharts   = {};
  let trendChart  = null;
  let trendHist   = { 'cloud-aws': [], 'cloud-azure': [], 'cloud-private': [] };
  const MAX_TREND = 30;

  const CLOUD_META = {
    'cloud-aws':     { name: 'AWS US-East',       color: '#f97316', cls: 'aws'   },
    'cloud-azure':   { name: 'Azure West Europe', color: '#3b82f6', cls: 'azure' },
    'cloud-private': { name: 'Private Cloud DC1', color: '#8b5cf6', cls: 'openstack' }
  };

  async function render() {
    document.getElementById('view-telemetry').innerHTML = `
      <!-- Top KPI strip -->
      <div class="kpi-grid" id="tel-kpis"></div>

      <!-- Cloud gauges + latency -->
      <div class="grid-3 mb-16" id="tel-cloud-cards"></div>

      <!-- Trend chart + alerts -->
      <div class="grid-2 mb-16">
        <div class="card">
          <div class="card-header">
            <span class="card-title">CPU Trend — All Clouds (live)</span>
            <span class="live-badge">● LIVE</span>
          </div>
          <div class="chart-box" style="height:200px"><canvas id="tel-trend"></canvas></div>
        </div>
        <div class="card">
          <div class="card-header">
            <span class="card-title">Active Alerts</span>
            <span id="alert-count" class="badge b-red">0</span>
          </div>
          <div id="tel-alerts" style="max-height:220px;overflow-y:auto"></div>
        </div>
      </div>

      <!-- Inter-cloud latency matrix -->
      <div class="grid-2 mb-16">
        <div class="card">
          <div class="card-header"><span class="card-title">Inter-Cloud Latency (ms)</span></div>
          <div id="tel-latency"></div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">Throughput Summary</span></div>
          <div id="tel-throughput"></div>
        </div>
      </div>

      <!-- VNF live metrics table -->
      <div class="card mb-16">
        <div class="card-header">
          <span class="card-title">VNF Live Metrics</span>
          <select class="select" id="tel-vnf-filter" style="width:185px;padding:5px 10px;font-size:12px">
            <option value="">All Clouds</option>
            <option value="cloud-aws">AWS US-East</option>
            <option value="cloud-azure">Azure West Europe</option>
            <option value="cloud-private">Private Cloud DC1</option>
          </select>
        </div>
        <table class="tbl" id="tel-vnf-tbl">
          <thead>
            <tr>
              <th>VNF Name</th><th>Type</th><th>Cloud</th>
              <th>CPU %</th><th>Memory %</th><th>Throughput (Gbps)</th>
              <th>Connections</th><th>Uptime</th><th>Status</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>

      <!-- Live event log -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">Live Event Log</span>
          <span class="live-badge">● LIVE</span>
        </div>
        <div id="tel-events" style="max-height:300px;overflow-y:auto;font-size:12.5px"></div>
      </div>`;

    document.getElementById('tel-vnf-filter').addEventListener('change', () => {});

    // Init trend chart
    initTrendChart();

    // First fetch
    await poll();

    // Start polling every 4s
    pollTimer = setInterval(poll, 4000);
  }

  function stop() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    Object.values(cpuCharts).forEach(c => c.destroy());
    cpuCharts = {};
    if (trendChart) { trendChart.destroy(); trendChart = null; }
  }

  async function poll() {
    try {
      const [snap, instances, vnfMetrics] = await Promise.all([
        Api.telemetry.live(),
        Api.vnf.instances(),
        Api.telemetry.vnf()
      ]);

      renderKpis(snap);
      renderCloudCards(snap.clouds);
      renderAlerts(snap.alerts);
      renderLatency(snap.latency);
      renderThroughput(snap.throughput);
      updateTrend(snap.clouds);
      renderVnfTable(instances, vnfMetrics);
      renderEvents(snap.events);
    } catch (e) {
      console.error('Telemetry poll error:', e);
    }
  }

  function renderKpis(snap) {
    const clouds = Object.values(snap.clouds);
    const avgCpu = Math.round(clouds.reduce((s, c) => s + c.cpu, 0) / clouds.length);
    const avgLat = (clouds.reduce((s, c) => s + c.latency, 0) / clouds.length).toFixed(1);
    const totalIn = (clouds.reduce((s, c) => s + c.network_in, 0) / 1000).toFixed(2);
    const maxPkt  = Math.max(...clouds.map(c => c.pkt_loss)).toFixed(3);

    document.getElementById('tel-kpis').innerHTML = [
      { label: 'Avg Cloud CPU',      value: avgCpu + '%',     sub: 'across 3 clouds',     color: avgCpu > 75 ? 'red' : 'blue'   },
      { label: 'Avg Latency',        value: avgLat + ' ms',   sub: 'cloud endpoints',     color: parseFloat(avgLat) > 40 ? 'yellow' : 'green' },
      { label: 'Total Ingress',      value: totalIn + ' Gbps',sub: 'all clouds combined', color: 'cyan'   },
      { label: 'Max Packet Loss',    value: maxPkt + '%',     sub: 'worst cloud path',    color: parseFloat(maxPkt) > 0.5 ? 'red' : 'green' },
      { label: 'Alerts Active',      value: snap.alerts.length, sub: 'require attention', color: snap.alerts.length > 0 ? 'red' : 'green' },
      { label: 'Events (last min)',  value: snap.events.length, sub: 'live event log',    color: 'purple' }
    ].map(k => `
      <div class="kpi ${k.color}">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value">${k.value}</div>
        <div class="kpi-sub">${k.sub}</div>
      </div>`).join('');
  }

  function renderCloudCards(clouds) {
    const container = document.getElementById('tel-cloud-cards');
    const ids = ['cloud-aws', 'cloud-azure', 'cloud-private'];

    ids.forEach(id => {
      const m    = clouds[id];
      const meta = CLOUD_META[id];
      if (!m) return;

      let card = document.getElementById(`tel-cc-${id}`);
      if (!card) {
        container.innerHTML = ids.map(cid => {
          const mt = CLOUD_META[cid];
          return `<div class="cloud-card ${mt.cls}" id="tel-cc-${cid}"></div>`;
        }).join('');
        card = document.getElementById(`tel-cc-${id}`);
      }

      const cpuColor  = m.cpu     > 80 ? '#ef4444' : m.cpu     > 60 ? '#f59e0b' : '#10b981';
      const latColor  = m.latency > 60 ? '#ef4444' : m.latency > 30 ? '#f59e0b' : '#10b981';

      card.innerHTML = `
        <div class="flex f-btw f-mid mb-16">
          <div>
            <div class="cloud-name">${meta.name}</div>
            <div class="cloud-provider" style="color:var(--text-3);font-size:11px">Updated: ${new Date(m.updatedAt).toLocaleTimeString()}</div>
          </div>
          <div class="live-dot-pulse"></div>
        </div>

        <div class="metric-row">
          <span class="metric-label">CPU</span>
          <span class="metric-val" style="color:${cpuColor}">${m.cpu}%</span>
          <div class="pbar flex-1"><div class="pfill ${m.cpu>80?'red':m.cpu>60?'yellow':'blue'}" style="width:${m.cpu}%"></div></div>
        </div>
        <div class="metric-row">
          <span class="metric-label">Memory</span>
          <span class="metric-val">${m.memory}%</span>
          <div class="pbar flex-1"><div class="pfill green" style="width:${m.memory}%"></div></div>
        </div>
        <div class="metric-row">
          <span class="metric-label">Net In</span>
          <span class="metric-val" style="color:var(--cyan)">${m.network_in} Mbps</span>
          <div class="pbar flex-1"><div class="pfill cyan" style="width:${Math.min(m.network_in/12,100)}%"></div></div>
        </div>
        <div class="metric-row">
          <span class="metric-label">Net Out</span>
          <span class="metric-val">${m.network_out} Mbps</span>
          <div class="pbar flex-1"><div class="pfill blue" style="width:${Math.min(m.network_out/10,100)}%"></div></div>
        </div>

        <div class="flex gap-10 mt-12" style="border-top:1px solid var(--border);padding-top:10px">
          <div class="stat-chip">
            <div class="stat-chip-label">Latency</div>
            <div class="stat-chip-val" style="color:${latColor}">${m.latency} ms</div>
          </div>
          <div class="stat-chip">
            <div class="stat-chip-label">Pkt Loss</div>
            <div class="stat-chip-val" style="color:${parseFloat(m.pkt_loss)>0.5?'var(--red)':'var(--green)'}">${m.pkt_loss}%</div>
          </div>
          <div class="stat-chip">
            <div class="stat-chip-label">Storage</div>
            <div class="stat-chip-val">${m.storage}%</div>
          </div>
        </div>`;
    });
  }

  function initTrendChart() {
    const ctx = document.getElementById('tel-trend');
    if (!ctx) return;
    trendChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          { label: 'AWS',     data: [], borderColor: '#f97316', backgroundColor: 'rgba(249,115,22,.06)',  tension: .4, fill: true, pointRadius: 0, borderWidth: 2 },
          { label: 'Azure',   data: [], borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,.06)',  tension: .4, fill: true, pointRadius: 0, borderWidth: 2 },
          { label: 'Private', data: [], borderColor: '#8b5cf6', backgroundColor: 'rgba(139,92,246,.06)',  tension: .4, fill: true, pointRadius: 0, borderWidth: 2 }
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

  function updateTrend(clouds) {
    if (!trendChart) return;
    const ts = new Date().toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit', second:'2-digit' });

    const ids = ['cloud-aws', 'cloud-azure', 'cloud-private'];
    ids.forEach((id, i) => {
      if (clouds[id]) {
        trendChart.data.datasets[i].data.push(clouds[id].cpu);
        if (trendChart.data.datasets[i].data.length > MAX_TREND)
          trendChart.data.datasets[i].data.shift();
      }
    });

    trendChart.data.labels.push(ts);
    if (trendChart.data.labels.length > MAX_TREND) trendChart.data.labels.shift();
    trendChart.update();
  }

  function renderAlerts(alerts) {
    document.getElementById('alert-count').textContent = alerts.length;
    document.getElementById('tel-alerts').innerHTML = alerts.length
      ? alerts.map(a => `
          <div class="event-row event-${a.level}" style="padding:8px 10px">
            <span class="event-dot event-dot-${a.level}"></span>
            <span>${a.msg}</span>
            <span class="muted" style="margin-left:auto;font-size:11px">${new Date(a.ts).toLocaleTimeString()}</span>
          </div>`).join('')
      : `<div style="padding:20px;text-align:center;color:var(--text-3);font-size:12.5px">✓ No active alerts</div>`;
  }

  function renderLatency(latency) {
    document.getElementById('tel-latency').innerHTML = Object.entries(latency).map(([path, ms]) => {
      const color = ms > 60 ? 'var(--red)' : ms > 30 ? 'var(--yellow)' : 'var(--green)';
      const pct   = Math.min((ms / 120) * 100, 100);
      return `
        <div style="margin-bottom:12px">
          <div class="flex f-btw f-mid mb-16" style="font-size:12.5px">
            <span style="color:var(--text-2)">${path}</span>
            <strong style="color:${color}">${ms} ms</strong>
          </div>
          <div class="pbar"><div class="pfill" style="width:${pct}%;background:${color}"></div></div>
        </div>`;
    }).join('');
  }

  function renderThroughput(tp) {
    document.getElementById('tel-throughput').innerHTML = `
      <div class="flex f-col gap-10" style="padding:6px 0">
        <div class="stat-block">
          <div class="stat-block-label">Total Ingress</div>
          <div class="stat-block-val" style="color:var(--cyan)">${tp.total_ingress} Gbps</div>
        </div>
        <div class="stat-block">
          <div class="stat-block-label">Total Egress</div>
          <div class="stat-block-val" style="color:var(--blue)">${tp.total_egress} Gbps</div>
        </div>
        <div class="stat-block">
          <div class="stat-block-label">Peak Cloud</div>
          <div class="stat-block-val" style="color:var(--orange);font-size:13px">${CLOUD_META[tp.peak_cloud]?.name || tp.peak_cloud}</div>
        </div>
        <div class="stat-block">
          <div class="stat-block-label">Total Bandwidth</div>
          <div class="stat-block-val" style="color:var(--green)">${(parseFloat(tp.total_ingress) + parseFloat(tp.total_egress)).toFixed(2)} Gbps</div>
        </div>
      </div>`;
  }

  function renderVnfTable(instances, vnfMetrics) {
    const filter = document.getElementById('tel-vnf-filter')?.value || '';
    const list   = filter ? instances.filter(v => v.cloudId === filter) : instances;

    document.querySelector('#tel-vnf-tbl tbody').innerHTML = list.map(v => {
      const m = vnfMetrics[v.id] || {};
      const cpuColor = (m.cpu || 0) > 80 ? 'var(--red)' : (m.cpu || 0) > 60 ? 'var(--yellow)' : 'var(--text)';
      const uptime   = m.uptime_sec ? fmtUptime(m.uptime_sec) : v.uptime || '—';
      const conns    = m.connections != null ? m.connections.toLocaleString()
                     : m.routes      != null ? m.routes + ' routes'
                     : m.rps         != null ? m.rps + ' rps'
                     : m.tunnels     != null ? m.tunnels + ' tunnels'
                     : '—';
      return `
        <tr>
          <td style="color:var(--text);font-weight:500">${v.name}</td>
          <td><span class="badge b-blue">${v.type}</span></td>
          <td>${v.cloud}</td>
          <td>
            <div class="flex f-mid gap-6">
              <span style="color:${cpuColor};font-weight:600">${m.cpu ?? v.cpu}%</span>
              <div class="pbar" style="width:55px"><div class="pfill ${(m.cpu||0)>80?'red':(m.cpu||0)>60?'yellow':'blue'}" style="width:${m.cpu??v.cpu}%"></div></div>
            </div>
          </td>
          <td>
            <div class="flex f-mid gap-6">
              <span>${m.memory ?? v.memory}%</span>
              <div class="pbar" style="width:55px"><div class="pfill green" style="width:${m.memory??v.memory}%"></div></div>
            </div>
          </td>
          <td style="color:var(--cyan)">${m.throughput != null ? m.throughput + ' Gbps' : '—'}</td>
          <td class="muted">${conns}</td>
          <td class="muted">${uptime}</td>
          <td><span class="badge ${sb(m.status || v.status)}">${m.status || v.status}</span></td>
        </tr>`;
    }).join('') || `<tr><td colspan="9" class="tbl-empty">No data</td></tr>`;
  }

  function renderEvents(events) {
    document.getElementById('tel-events').innerHTML = events.length
      ? events.map(e => `
          <div class="event-row event-${e.level}">
            <span class="event-dot event-dot-${e.level}"></span>
            <span style="color:var(--text-2)">${e.msg}</span>
            <span class="muted" style="margin-left:auto;font-size:10.5px;white-space:nowrap">${new Date(e.timestamp).toLocaleTimeString()}</span>
          </div>`).join('')
      : `<div style="padding:20px;text-align:center;color:var(--text-3)">Waiting for events…</div>`;
  }

  function fmtUptime(sec) {
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }

  function sb(s) {
    return { running:'b-green', warning:'b-yellow', stopped:'b-red', provisioning:'b-purple' }[s] || 'b-gray';
  }

  return { render, stop };
})();
