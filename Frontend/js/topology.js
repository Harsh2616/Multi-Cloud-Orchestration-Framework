/**
 * Topology — D3.js force-directed graph
 * Nodes: 3 clouds + VNF instances
 * Links: VNF → its cloud, cloud↔cloud (inter-cloud links via vVPN/vWAN)
 */
const Topology = (() => {
  let sim = null;

  async function render() {
    document.getElementById('view-topology').innerHTML = `
      <div class="sec-hdr">
        <span class="sec-title">Multi-Cloud Network Topology</span>
        <div class="flex gap-10">
          <select class="select" id="topo-filter" style="width:170px;padding:5px 10px;font-size:12px">
            <option value="all">All Nodes</option>
            <option value="cloud">Clouds Only</option>
            <option value="vnf">VNFs Only</option>
          </select>
          <button class="btn btn-ghost btn-sm" id="topo-reset">↺ Reset</button>
        </div>
      </div>
      <svg id="topo-svg" aria-label="Multi-cloud topology graph" role="img"></svg>
      <div class="flex gap-14 mt-12" style="flex-wrap:wrap;font-size:12px">
        ${[
          ['#f97316','AWS Cloud'],['#3b82f6','Azure Cloud'],['#8b5cf6','Private Cloud'],
          ['#10b981','VNF Running'],['#f59e0b','VNF Warning'],['#ef4444','VNF Stopped']
        ].map(([c,l]) => `
          <div class="flex f-mid gap-6">
            <svg width="12" height="12"><circle cx="6" cy="6" r="6" fill="${c}"/></svg>
            <span class="muted">${l}</span>
          </div>`).join('')}
      </div>`;

    document.getElementById('topo-filter').addEventListener('change', e => applyFilter(e.target.value));
    document.getElementById('topo-reset').addEventListener('click', render);
    await buildGraph();
  }

  async function buildGraph() {
    const [clouds, instances] = await Promise.all([Api.clouds.list(), Api.vnf.instances()]);

    const nodes = [], links = [];

    // Cloud nodes
    clouds.forEach(c => {
      nodes.push({ id: c.id, label: c.name, kind: 'cloud', provider: c.provider, status: c.status });
    });

    // VNF nodes
    instances.forEach(v => {
      nodes.push({ id: v.id, label: v.name, kind: 'vnf', type: v.type, status: v.status, cloudId: v.cloudId });
      if (v.cloudId) links.push({ source: v.cloudId, target: v.id, type: 'hosting' });
    });

    // Inter-cloud links (via vVPN / vWAN instances that span clouds)
    const cloudIds = clouds.map(c => c.id);
    for (let i = 0; i < cloudIds.length; i++) {
      for (let j = i + 1; j < cloudIds.length; j++) {
        links.push({ source: cloudIds[i], target: cloudIds[j], type: 'interconnect' });
      }
    }

    draw(nodes, links);
  }

  function draw(nodes, links) {
    const svg = d3.select('#topo-svg');
    svg.selectAll('*').remove();

    const el = document.getElementById('topo-svg');
    const W  = el.clientWidth  || 900;
    const H  = el.clientHeight || 560;

    svg.attr('viewBox', `0 0 ${W} ${H}`);

    const g = svg.append('g');
    svg.call(d3.zoom().scaleExtent([0.25, 3]).on('zoom', ev => g.attr('transform', ev.transform)));

    sim = d3.forceSimulation(nodes)
      .force('link',    d3.forceLink(links).id(d => d.id).distance(d => d.type === 'interconnect' ? 200 : 100))
      .force('charge',  d3.forceManyBody().strength(-300))
      .force('center',  d3.forceCenter(W / 2, H / 2))
      .force('collide', d3.forceCollide(50));

    // Links
    const link = g.append('g').selectAll('line').data(links).enter().append('line')
      .attr('class', 't-link')
      .attr('stroke', d => d.type === 'interconnect' ? 'rgba(7,136,169,0.45)' : 'rgba(148,163,184,0.28)')
      .attr('stroke-width', d => d.type === 'interconnect' ? 2 : 1.2)
      .attr('stroke-dasharray', d => d.type === 'interconnect' ? '6 4' : null);

    // Nodes
    const node = g.append('g').selectAll('g').data(nodes).enter().append('g')
      .attr('class', 't-node')
      .call(d3.drag()
        .on('start', (ev, d) => { if (!ev.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
        .on('drag',  (ev, d) => { d.fx = ev.x; d.fy = ev.y; })
        .on('end',   (ev, d) => { if (!ev.active) sim.alphaTarget(0); d.fx = null; d.fy = null; })
      )
      .on('click', (ev, d) => showDetail(d));

    node.append('circle')
      .attr('r',      d => d.kind === 'cloud' ? 26 : 14)
      .attr('fill',   d => nodeColor(d))
      .attr('stroke', d => d.kind === 'cloud' ? 'rgba(37,99,235,0.18)' : 'transparent')
      .attr('stroke-width', 2);

    node.append('text')
      .attr('dy', d => d.kind === 'cloud' ? 42 : 28)
      .attr('text-anchor', 'middle')
      .text(d => d.label.length > 14 ? d.label.slice(0, 13) + '…' : d.label);

    sim.on('tick', () => {
      link
        .attr('x1', d => d.source.x).attr('y1', d => d.source.y)
        .attr('x2', d => d.target.x).attr('y2', d => d.target.y);
      node.attr('transform', d => `translate(${d.x},${d.y})`);
    });
  }

  function nodeColor(d) {
    if (d.kind === 'cloud') {
      return { AWS: '#f97316', Azure: '#3b82f6', OpenStack: '#8b5cf6' }[d.provider] || '#3b82f6';
    }
    return { running: '#10b981', warning: '#f59e0b', stopped: '#ef4444', provisioning: '#8b5cf6' }[d.status] || '#94a3b8';
  }

  function applyFilter(type) {
    d3.selectAll('.t-node').style('opacity', d => type === 'all' || d.kind === type ? 1 : 0.1);
  }

  function showDetail(d) {
    const sb = s => ({ connected:'b-green', running:'b-green', warning:'b-yellow', degraded:'b-yellow', stopped:'b-red' }[s] || 'b-gray');
    App.showModal(`
      <div class="modal-title">${d.label}</div>
      <div style="display:flex;flex-direction:column;gap:10px;font-size:13px">
        <div><span class="muted">Kind:</span> <strong>${d.kind === 'cloud' ? 'Cloud Provider' : d.type}</strong></div>
        <div><span class="muted">Status:</span> <span class="badge ${sb(d.status)}">${d.status}</span></div>
        ${d.provider ? `<div><span class="muted">Provider:</span> ${d.provider}</div>` : ''}
      </div>`);
  }

  return { render };
})();
